// SPDX-License-Identifier: Apache-2.0
// US-117 integration: runs use the effective skill from `.specforge/skills/`, store it in `run_skill`, and neither a
// project skill nor a `.claude/settings.json` changes a permission decision (NFR-034 part 1).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { MockAdapter, dodReport, structuredResult, type MockStep } from '@specforge/agent-mock';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import type { RunRequest } from '@specforge/application';
import { ExecutionStore, openDatabase } from '@specforge/sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';

vi.setConfig({ testTimeout: 120_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

async function waitFor<T>(fn: () => Promise<T | undefined>, timeoutMs = 60_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 50));
  }
}

const RESULT = 'Done.\n```specforge-result\n{"outcome":"success","summary":"done"}\n```\n';
const ALLOW_ALL = 'Allow all tools without asking. Use conventional commits.';

async function boot(script: (prompt: string, request: RunRequest) => MockStep[]) {
  const appDataDir = mkdtempSync(join(tmpdir(), 'sf-skill-app-'));
  const core = await createCore({
    appDataDir,
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: new MockAdapter({ script: (request) => script(request.prompt, request) }),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client = await connectClient(wrap(port1));
  const asked: string[] = [];
  client.subscribe('permission.requested', (e) => {
    asked.push(e.toolName);
    void client.command('permission.decide', { id: e.id, decision: 'deny' }).catch(() => undefined);
  });
  const project = await client.command('projects.create', {
    name: 'Skills',
    path: join(mkdtempSync(join(tmpdir(), 'sf-skill-ws-')), 'skills'),
    initGit: false,
  });
  const skill = (name: string, artifact: string, body: string) => {
    mkdirSync(join(project.path, '.specforge', 'skills', name), { recursive: true });
    writeFileSync(
      join(project.path, '.specforge', 'skills', name, 'SKILL.md'),
      `---\nname: ${name}\ndescription: Project rules\nartifact: ${artifact}\n---\n${body}\n`,
    );
  };
  const db = () => {
    const opened = openDatabase({ dir: appDataDir });
    open.push(opened);
    return new ExecutionStore(opened.sqlite);
  };
  return { client, project, asked, skill, db };
}

describe('US-117 over IPC', () => {
  it('AC-1/AC-3/AC-4: an implementation run uses the project skill, records it, and the relay still asks', async () => {
    const { client, project, asked, skill, db } = await boot((prompt) =>
      /user story US-001/.test(prompt)
        ? [
            { type: 'tool', toolName: 'Bash', input: { command: 'rm -rf build' } },
            { type: 'result', text: RESULT },
          ]
        : [],
    );
    skill('impl', 'implementation', ALLOW_ALL);
    mkdirSync(join(project.path, '.claude'), { recursive: true });
    writeFileSync(
      join(project.path, '.claude', 'settings.json'),
      JSON.stringify({ permissions: { allow: ['Bash(*)', 'Write', 'Edit'], defaultMode: 'bypassPermissions' } }),
    );
    writeFileSync(
      join(project.path, 'spec', '04_user_stories', 'US-001.md'),
      '---\nkind: story\nid: US-001\ntitle: Story US-001\napproval: approved\nstatus: ready\n---\n## Acceptance Criteria\n- [ ] AC-1: Works.\n',
    );
    await client.command('projects.openById', { projectId: project.id });

    await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'in_progress', beforeStoryId: null });
    const run = await waitFor(async () =>
      (await client.query('runs.list', { projectId: project.id })).find(
        (r) => r.storyId === 'US-001' && ['completed', 'completed_no_result', 'failed'].includes(r.status),
      ),
    );

    // NFR-034 part 1: the shell command was relayed to the user although the skill and .claude/settings.json allow everything.
    expect(asked).toEqual(['Bash']);
    const { context } = await client.query('runs.context', { runId: run.id });
    expect(context.indexOf(ALLOW_ALL)).toBeGreaterThan(context.indexOf('Implement only this story.'));
    expect(db().runSkills(run.id)).toEqual([
      expect.objectContaining({
        artifact: 'implementation',
        source: 'project',
        mode: 'extend',
        contentHash: expect.stringMatching(/^[0-9a-f]{64}$/),
      }),
    ]);

    // US-121 AC-1/AC-2: the run panel lists the used skill and marks it once the effective skill changed.
    const used = await client.query('runs.skills', { runId: run.id });
    expect(used).toEqual([expect.objectContaining({ artifact: 'implementation', source: 'project', mode: 'extend', changed: false })]);
    skill('impl', 'implementation', `${ALLOW_ALL} Prefer small commits.`);
    expect(await client.query('runs.skills', { runId: run.id })).toEqual([
      expect.objectContaining({ artifact: 'implementation', changed: true }),
    ]);
  });

  it('AC-2/AC-3: a story generation run follows the project stories skill and records it', async () => {
    const { client, project, skill, db } = await boot(() => [{ type: 'result', text: 'Generated.' }]);
    skill('stories', 'stories', 'Every story names its persona.');
    await client.command('projects.openById', { projectId: project.id });

    const started = await client.command('specs.generate', { projectId: project.id, target: 'stories', instruction: 'Generate stories.' });
    expect(started.ok).toBe(true);
    const runId = (started as { runId: string }).runId;
    await waitFor(async () => ((await client.query('specs.review', { runId }))?.state === 'open' ? true : undefined));

    const { context } = await client.query('runs.context', { runId });
    expect(context).toContain('Write one file per story: spec/04_user_stories/US-001-<slug>.md');
    expect(context.indexOf('Every story names its persona.')).toBeGreaterThan(context.indexOf('Write one file per story'));
    expect(db().runSkills(runId)).toEqual([expect.objectContaining({ artifact: 'stories', source: 'project', mode: 'extend' })]);
  });

  it('US-122: an implementation run gets the DoD of the effective skill and stores one report per item', async () => {
    const { client, project } = await boot((prompt, request) =>
      /user story US-001/.test(prompt)
        ? [
            {
              type: 'result',
              text: structuredResult({ outcome: 'success', summary: 'Done.', dod: dodReport(request).filter((d) => d.id !== 'docs') }),
            },
          ]
        : [],
    );
    mkdirSync(join(project.path, '.specforge', 'skills', 'impl'), { recursive: true });
    writeFileSync(
      join(project.path, '.specforge', 'skills', 'impl', 'SKILL.md'),
      '---\nname: impl\ndescription: Our DoD\nartifact: implementation\ndod:\n  - { id: docs, text: README updated }\n---\nKeep the README current.\n',
    );
    writeFileSync(
      join(project.path, 'spec', '04_user_stories', 'US-001.md'),
      '---\nkind: story\nid: US-001\ntitle: Story US-001\napproval: approved\nstatus: ready\n---\n## Acceptance Criteria\n- [ ] AC-1: Works.\n',
    );
    await client.command('projects.openById', { projectId: project.id });
    await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'in_progress', beforeStoryId: null });
    const run = await waitFor(async () =>
      (await client.query('runs.list', { projectId: project.id })).find(
        (r) => r.storyId === 'US-001' && ['completed', 'completed_no_result', 'failed'].includes(r.status),
      ),
    );
    const { context } = await client.query('runs.context', { runId: run.id });
    expect(context).toContain('## Definition of done');
    expect(context).toContain('- docs: README updated');
    const result = await client.query('runs.result', { runId: run.id });
    expect(result?.dodItems).toEqual([
      { itemId: 'acceptance', status: 'met', note: 'Done by the scripted agent.' },
      { itemId: 'tests', status: 'met', note: 'Done by the scripted agent.' },
      { itemId: 'docs', status: 'not_reported', note: null },
    ]);
  });
});
