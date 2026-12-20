// SPDX-License-Identifier: Apache-2.0
// US-172 over IPC with the real core, Git and the MockAdapter (FR-145): while a story waits after Plan for Build, the
// pipeline may not drop or move its pinned stages and the template may not switch; a renamed Build with another skill
// is saved and used by the story's Build run.
import { MockAdapter, type MockStep } from '@specforge/agent-mock';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type ContractClient, type PortLike } from '@specforge/ipc-contract';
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

async function waitFor<T>(fn: () => T | undefined | Promise<T | undefined>, timeoutMs = 90_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 100));
  }
}

const result = (json: object) => ['Done.', '```specforge-result', JSON.stringify(json), '```'].join('\n');
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

const plan = { id: 'plan', name: 'Plan', skill: 'design-story', gate: 'human', writeScope: 'none' } as const;
const build = { id: 'build', name: 'Build', skill: 'implementation', gate: 'human', writeScope: 'code' } as const;
const test = { id: 'test', name: 'Test', skill: 'test', gate: 'auto', writeScope: 'code' } as const;

async function boot(prompts: string[]): Promise<{ client: ContractClient; projectId: string }> {
  const script = (request: { prompt: string }): MockStep[] => {
    prompts.push(request.prompt);
    return [{ type: 'result', text: result({ outcome: 'success', summary: 'Done.' }) }];
  };
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-inflight-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: new MockAdapter({ script }),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), core.handlers);
  const client = await connectClient(wrap(port1));
  const project = await client.command('projects.create', {
    name: 'In flight',
    path: join(mkdtempSync(join(tmpdir(), 'sf-inflight-ws-')), 'inflight'),
    initGit: true,
  });
  const ws = project.path;
  mkdirSync(join(ws, 'spec', '04_user_stories'), { recursive: true });
  writeFileSync(
    join(ws, 'spec', '04_user_stories', 'US-001.md'),
    '---\nkind: story\nid: US-001\ntitle: Login\napproval: approved\nstatus: ready\nsize: S\n---\nAs a user I want to log in.\n',
  );
  git(ws, 'add', '-A');
  git(ws, '-c', 'user.name=T', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'story');
  await client.command('projects.openById', { projectId: project.id });
  expect(
    (
      await client.command('pipeline.save', {
        projectId: project.id,
        pipeline: { version: 1, stages: [plan, build, test] },
        expectedHash: null,
      })
    ).ok,
  ).toBe(true);
  return { client, projectId: project.id };
}

const card = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards)[0]!;

describe('US-172 over IPC', () => {
  it('AC-1–AC-4: refuses removing, moving and switching while the story is in flight; a rename applies to its next run', async () => {
    const prompts: string[] = [];
    const { client, projectId } = await boot(prompts);
    await client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null, stageId: 'plan' });
    await waitFor(async () => ((await card(client, projectId)).subState === 'stage_done' ? true : undefined));
    const hash = (await client.query('pipeline.get', { projectId })).hash;

    // AC-1: removing Test (later in the story's pass) or moving Build is refused, naming the story.
    const removed = await client.command('pipeline.save', {
      projectId,
      pipeline: { version: 1, stages: [plan, build] },
      expectedHash: hash,
    });
    expect(removed).toMatchObject({ ok: false, kind: 'in_flight', stories: [{ storyId: 'US-001', removed: ['Test'], reordered: [] }] });
    const moved = await client.command('pipeline.save', {
      projectId,
      pipeline: { version: 1, stages: [plan, { ...test, gate: 'human' }, { ...build, gate: 'auto' }] },
      expectedHash: hash,
    });
    expect(moved).toMatchObject({ ok: false, kind: 'in_flight', stories: [{ storyId: 'US-001', reordered: ['Build', 'Test'] }] });

    // AC-3: no template switch while the story is between Ready and Review.
    expect(await client.command('pipeline.applyTemplate', { projectId, template: 'classic', expectedHash: hash })).toMatchObject({
      ok: false,
      kind: 'in_flight',
      message: expect.stringContaining('US-001'),
    });

    // AC-2: renaming Build and changing its skill is saved and used by the story's Build run.
    const renamed = await client.command('pipeline.save', {
      projectId,
      pipeline: { version: 1, stages: [plan, { ...build, name: 'Construct', skill: 'test' }, test] },
      expectedHash: hash,
    });
    expect(renamed.ok).toBe(true);
    // AC-4: the story keeps its pinned stage list, now with the current name.
    expect((await card(client, projectId)).stage).toMatchObject({
      id: 'plan',
      seq: 1,
      total: 3,
      moveTo: { id: 'build', name: 'Construct' },
    });
    await client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null, stageId: 'build' });
    await waitFor(async () => (prompts.length >= 2 ? true : undefined));
    expect(prompts[1]).toMatch(/^Stage 2 of 3 \(Construct\)/);
  });
});
