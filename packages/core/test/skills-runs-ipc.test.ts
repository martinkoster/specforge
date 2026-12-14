// SPDX-License-Identifier: Apache-2.0
// US-117 integration: runs use the effective skill from `.specforge/skills/`, store it in `run_skill`, and neither a
// project skill nor a `.claude/settings.json` changes a permission decision (NFR-034 part 1).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { MockAdapter, decisionReport, dodReport, structuredResult, type MockStep } from '@specforge/agent-mock';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { checkFingerprint, type RunRequest } from '@specforge/application';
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
  const skill = (name: string, artifact: string, body: string, frontMatter = '') => {
    mkdirSync(join(project.path, '.specforge', 'skills', name), { recursive: true });
    writeFileSync(
      join(project.path, '.specforge', 'skills', name, 'SKILL.md'),
      `---\nname: ${name}\ndescription: Project rules\nartifact: ${artifact}\n${frontMatter ? `${frontMatter}\n` : ''}---\n${body}\n`,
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
    skill('impl', 'implementation', ALLOW_ALL, 'rules: [{id: IMP-9, text: No new runtime dependencies}]');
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
    skill('impl', 'implementation', `${ALLOW_ALL} Prefer small commits.`, 'rules: [{id: IMP-9, text: Changed later}]');
    expect(await client.query('runs.skills', { runId: run.id })).toEqual([
      expect.objectContaining({ artifact: 'implementation', changed: true }),
    ]);
    // US-149 AC-3/AC-4 (NFR-040): the prompt cites the rule by id; the run keeps the rule texts of the version it used.
    expect(context).toContain('- IMP-9: No new runtime dependencies');
    const rules = (await client.query('runs.skills', { runId: run.id }))[0]!.rules;
    expect(rules.find((r) => r.id === 'IMP-9')).toEqual({ id: 'IMP-9', text: 'No new runtime dependencies' });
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
      ...['acceptance', 'tests', 'coverage', 'regressions', 'placeholders'].map((itemId) => ({
        itemId,
        text: expect.any(String),
        status: 'met',
        note: 'Done by the scripted agent.',
      })),
      // US-125: the item text as the skill stated it at run start.
      { itemId: 'docs', text: 'README updated', status: 'not_reported', note: null },
    ]);
  });
});

describe('US-151 over IPC: decision log', () => {
  const STORY =
    '---\nkind: story\nid: US-001\ntitle: Story US-001\napproval: approved\nstatus: ready\n---\n## Acceptance Criteria\n- [ ] AC-1: Works.\n';

  it('AC-1/AC-2/AC-5: an implementation run stores its decisions; runs.decisions returns them with the rule snapshot', async () => {
    const { client, project, skill } = await boot((prompt, request) =>
      /user story US-001/.test(prompt)
        ? [
            {
              type: 'result',
              text: structuredResult({
                outcome: 'success',
                summary: 'Done.',
                decisions: decisionReport(request, { deviate: true, unknownRule: true }),
              }),
            },
          ]
        : [],
    );
    skill('impl', 'implementation', 'Keep it small.', 'rules: [{id: IMP-9, text: No new runtime dependencies}]');
    writeFileSync(join(project.path, 'spec', '04_user_stories', 'US-001.md'), STORY);
    await client.command('projects.openById', { projectId: project.id });
    await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'in_progress', beforeStoryId: null });
    const run = await waitFor(async () =>
      (await client.query('runs.list', { projectId: project.id })).find(
        (r) => r.storyId === 'US-001' && ['completed', 'completed_no_result', 'failed'].includes(r.status),
      ),
    );
    expect(run.status).toBe('completed');
    const log = await client.query('runs.decisions', { runId: run.id });
    expect(log.decisions).toEqual([
      expect.objectContaining({
        seq: 1,
        ruleIds: [expect.any(String)],
        unknownRuleIds: [],
        deviation: true,
        deviationReason: expect.any(String),
      }),
      expect.objectContaining({ seq: 2, ruleIds: ['ZZ-404'], unknownRuleIds: ['ZZ-404'], deviation: false }),
    ]);
    expect(log.rules).toContainEqual({ artifact: 'implementation', id: 'IMP-9', text: 'No new runtime dependencies' });
    const events = await client.query('runs.events', { runId: run.id });
    expect(JSON.stringify(events)).toContain('Decision 2 cites unknown rule ZZ-404.');
    // NFR-040: later skill edits do not change the rule texts of the log.
    skill('impl', 'implementation', 'Keep it small.', 'rules: [{id: IMP-9, text: Changed later}]');
    expect((await client.query('runs.decisions', { runId: run.id })).rules).toContainEqual(
      expect.objectContaining({ id: 'IMP-9', text: 'No new runtime dependencies' }),
    );
  });

  it('AC-3/AC-4: a specification run is asked for decisions; one without decisions stores none', async () => {
    const prompts: string[] = [];
    const { client, project } = await boot((prompt) => {
      prompts.push(prompt);
      return [{ type: 'result', text: 'Generated.' }];
    });
    await client.command('projects.openById', { projectId: project.id });
    const started = await client.command('specs.generate', { projectId: project.id, target: 'stories', instruction: 'Generate stories.' });
    const runId = (started as { runId: string }).runId;
    await waitFor(async () => ((await client.query('specs.review', { runId }))?.state === 'open' ? true : undefined));
    expect(prompts.join('\n')).toContain('"decisions"');
    expect((await client.query('runs.decisions', { runId })).decisions).toEqual([]);
  });
});

describe('US-123 over IPC: check commands after an implementation run', () => {
  it('AC-6 then AC-1–AC-5: unconfirmed checks only await confirmation; confirmed ones run in the worktree before Review', async () => {
    const { client, project, db } = await boot((prompt) => (/user story US-00\d/.test(prompt) ? [{ type: 'result', text: RESULT }] : []));
    const script = "console.log('All files | 91.5'); console.log('token ' + (process.env.ANTHROPIC_API_KEY ?? 'none'))";
    const checks = [
      {
        id: 'unit',
        argv: [process.execPath, '-e', script],
        timeoutSec: 60,
        passCondition: { pattern: 'All files \\| ([\\d.]+)', min: 75 },
      },
    ];
    mkdirSync(join(project.path, '.specforge', 'skills', 'impl'), { recursive: true });
    writeFileSync(
      join(project.path, '.specforge', 'skills', 'impl', 'SKILL.md'),
      `---\nname: impl\ndescription: Checks\nartifact: implementation\nchecks: ${JSON.stringify(checks)}\n---\nRun the tests.\n`,
    );
    for (const id of ['US-001', 'US-002'])
      writeFileSync(
        join(project.path, 'spec', '04_user_stories', `${id}.md`),
        `---\nkind: story\nid: ${id}\ntitle: Story ${id}\napproval: approved\nstatus: ready\n---\n## Acceptance Criteria\n- [ ] AC-1: Works.\n`,
      );
    await client.command('projects.openById', { projectId: project.id });
    const finished = (storyId: string) =>
      waitFor(async () =>
        (await client.query('runs.list', { projectId: project.id })).find(
          (r) => r.storyId === storyId && ['completed', 'completed_no_result', 'failed'].includes(r.status),
        ),
      );

    await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'in_progress', beforeStoryId: null });
    const first = await finished('US-001');
    expect(db().checkResults(first.id)).toEqual([
      expect.objectContaining({ checkId: 'unit', status: 'awaiting_confirmation', outputRef: null }),
    ]);

    // US-124 AC-1/AC-2: the exact argument lists are shown; confirming stores the fingerprint.
    const pending = await client.query('checks.pending', { projectId: project.id });
    expect(pending).toEqual({ checks, fingerprint: checkFingerprint(checks), state: 'unconfirmed', confirmedAt: null });
    expect(await client.command('checks.runNow', { runId: first.id })).toEqual({ ok: false, error: expect.stringMatching(/Confirm/) });
    expect(await client.command('checks.confirm', { projectId: project.id, fingerprint: pending.fingerprint })).toEqual({ ok: true });
    expect(db().checkConfirmation(project.id)?.fingerprint).toBe(pending.fingerprint);

    // US-124 AC-3: Confirm and run checks for the run in Review — attempt 2 in the same execution space.
    const rerun = await client.command('checks.runNow', { runId: first.id });
    expect(rerun).toEqual({
      ok: true,
      results: [expect.objectContaining({ attempt: 2, checkId: 'unit', status: 'passed', measuredValue: 91.5 })],
    });
    expect((await client.query('runs.checks', { runId: first.id })).map((r) => [r.attempt, r.status])).toEqual([
      [1, 'awaiting_confirmation'],
      [2, 'passed'],
    ]);

    await client.command('board.move', { projectId: project.id, storyId: 'US-002', to: 'in_progress', beforeStoryId: null });
    const second = await finished('US-002');
    const [result] = db().checkResults(second.id);
    expect(result).toMatchObject({
      checkId: 'unit',
      status: 'passed',
      exitCode: 0,
      measuredValue: 91.5,
      outputRef: expect.stringMatching(/^run_event:\d+$/),
    });
    const events = await client.query('runs.events', { runId: second.id });
    const output = events.map((e) => JSON.stringify(e.payload)).find((p) => p.includes('[check unit]'))!;
    expect(output).toContain('passed (exit code 0)');
    expect(output).toContain('token none');
    const board = await client.query('board.get', { projectId: project.id });
    expect(board.columns.find((c) => c.status === 'review')?.cards.map((c) => c.storyId)).toEqual(
      expect.arrayContaining(['US-001', 'US-002']),
    );
  });
});

describe('US-124 AC-4 over IPC', () => {
  it('changing one command makes the confirmed set unconfirmed again', async () => {
    const { client, project } = await boot(() => []);
    const write = (argv: string[]) => {
      mkdirSync(join(project.path, '.specforge', 'skills', 'impl'), { recursive: true });
      writeFileSync(
        join(project.path, '.specforge', 'skills', 'impl', 'SKILL.md'),
        `---\nname: impl\ndescription: Checks\nartifact: implementation\nchecks: ${JSON.stringify([{ id: 'unit', argv }])}\n---\nRules.\n`,
      );
    };
    write(['node', 'test.js']);
    const { fingerprint } = await client.query('checks.pending', { projectId: project.id });
    await client.command('checks.confirm', { projectId: project.id, fingerprint });
    expect((await client.query('checks.pending', { projectId: project.id })).state).toBe('confirmed');
    write(['node', 'test.js', '--all']);
    expect(await client.query('checks.pending', { projectId: project.id })).toMatchObject({
      state: 'changed',
      checks: [{ argv: ['node', 'test.js', '--all'] }],
    });
    expect(await client.command('checks.confirm', { projectId: project.id, fingerprint })).toMatchObject({ ok: false });
  });
});
