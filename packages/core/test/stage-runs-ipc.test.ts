// SPDX-License-Identifier: Apache-2.0
// US-166 over IPC with the real core, Git and the MockAdapter: stage runs share one worktree per pass, hand over to
// the next stage, commit per stage, and a read-only stage cannot change files.
import { MockAdapter, type MockStep } from '@specforge/agent-mock';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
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

/** Plan stage: tries a write (denied by the built-in rule), returns a plan; Build stage writes a file. */
function script(options: { sneakInPlan?: boolean }): (request: { prompt: string }) => MockStep[] {
  return (request) => {
    if (request.prompt.startsWith('Stage 1 of 2 (Plan)'))
      return [
        { type: 'tool', toolName: 'Write', input: { file_path: 'plan.md', content: 'no' } },
        ...(options.sneakInPlan ? [{ type: 'sneakWrite' as const, file_path: 'sneaky.txt', content: 'sneaky\n' }] : []),
        { type: 'result', text: result({ outcome: 'success', summary: 'Planned the login.', plan: '## Steps\n1. Add src/login.ts' }) },
      ];
    return [
      { type: 'sneakWrite', file_path: 'src/login.ts', content: 'export const login = true;\n' },
      { type: 'result', text: result({ outcome: 'success', summary: 'Added the login.' }) },
    ];
  };
}

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

async function boot(options: { sneakInPlan?: boolean } = {}) {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-stages-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: new MockAdapter({ script: script(options) }),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), core.handlers);
  const client = await connectClient(wrap(port1));
  const project = await client.command('projects.create', {
    name: 'Stages',
    path: join(mkdtempSync(join(tmpdir(), 'sf-stages-ws-')), 'stages'),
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
  const saved = await client.command('pipeline.save', {
    projectId: project.id,
    pipeline: {
      version: 1,
      stages: [
        { id: 'plan', name: 'Plan', skill: 'design-story', gate: 'human', writeScope: 'none' },
        { id: 'build', name: 'Build', skill: 'implementation', gate: 'human', writeScope: 'code' },
      ],
    },
    expectedHash: null,
  });
  expect(saved.ok).toBe(true);
  return { client, projectId: project.id, ws };
}

const card = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards.map((card) => ({ ...card, status: c.status })))[0]!;

describe('US-166 over IPC', () => {
  it('AC-1–AC-3/AC-5: two stages on one worktree, handover to the next stage, one commit for the stage with changes', async () => {
    const { client, projectId, ws } = await boot();
    expect(
      await client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null, stageId: 'plan' }),
    ).toEqual({ ok: true });
    await waitFor(async () => ((await card(client, projectId)).subState === 'stage_done' ? true : undefined));

    const [plan] = await client.query('runs.list', { projectId });
    expect(plan).toMatchObject({ kind: 'implement', status: 'completed', stageId: 'plan', stageSeq: 1, stageTransition: 'start' });
    expect((await client.query('runs.result', { runId: plan!.id }))?.result?.plan).toBe('## Steps\n1. Add src/login.ts');
    const planContext = (await client.query('runs.context', { runId: plan!.id })).context!;
    expect(planContext).toMatch(/^Stage 1 of 2 \(Plan\)/);
    expect(planContext).toContain('read-only stage');
    // AC-4: the plan stage's write was denied by the built-in rule, without a prompt.
    expect(await client.query('runs.permissions', { runId: plan!.id })).toEqual([
      expect.objectContaining({ toolName: 'Write', decision: 'deny', decidedBy: 'built_in' }),
    ]);

    expect(
      await client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null, stageId: 'build' }),
    ).toEqual({ ok: true });
    await waitFor(async () => ((await card(client, projectId)).status === 'review' ? true : undefined));

    const runs = await client.query('runs.list', { projectId });
    const build = runs.find((r) => r.stageId === 'build')!;
    expect(build).toMatchObject({ status: 'completed', stageSeq: 2, stageTransition: 'advance', passId: plan!.passId });
    const buildContext = (await client.query('runs.context', { runId: build.id })).context!;
    expect(buildContext).toMatch(/^Stage 2 of 2 \(Build\)/);
    expect(buildContext).toContain('## Handover from earlier stages');
    expect(buildContext).toContain('### Stage Plan (design-story): success');
    expect(buildContext).toContain('1. Add src/login.ts');
    // One worktree for the pass; the Build stage's change is one commit on the story branch.
    expect(git(ws, 'worktree', 'list').split('\n')).toHaveLength(2);
    expect(git(ws, 'log', '--format=%s', 'specforge/US-001', '-n', '2').split('\n')).toEqual(['US-001: Build', 'story']);
    expect((await client.query('runs.result', { runId: build.id }))?.computedFiles.map((f) => f.path)).toEqual(['src/login.ts']);
  });

  it('AC-4: a read-only stage that changed files fails and its changes are restored', async () => {
    const { client, projectId, ws } = await boot({ sneakInPlan: true });
    await client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null, stageId: 'plan' });
    await waitFor(async () => ((await card(client, projectId)).subState === 'failed' ? true : undefined));
    const [plan] = await client.query('runs.list', { projectId });
    expect(plan).toMatchObject({
      status: 'failed',
      failureReason: expect.stringMatching(/^Write scope violation: .*sneaky\.txt; the changes were restored\./),
    });
    const worktree = git(ws, 'worktree', 'list', '--porcelain')
      .split('\n')
      .filter((l) => l.startsWith('worktree '))
      .map((l) => l.slice('worktree '.length))[1]!;
    expect(existsSync(join(worktree, 'sneaky.txt'))).toBe(false);
    expect(git(ws, 'log', '--format=%s', 'specforge/US-001', '-n', '1')).toBe('story');
  });
});
