// SPDX-License-Identifier: Apache-2.0
// US-170 over IPC with the real core, Git and the MockAdapter: Request corrections returns a story in Review to the
// chosen stage of its pass (resuming that stage's agent session), the later stages run again according to their gates;
// failed stage runs are retried or resumed in their stage; Back to Ready keeps the branch.
import { MockAdapter, type MockStep } from '@specforge/agent-mock';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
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
const FEEDBACK = 'Hash the passwords with bcrypt.';

interface Call {
  stage: string;
  resumed: boolean;
}

/** Plan (no writes) → Build (writes the login) → Test (reports only). `failBuild`: the first Build run fails. */
function script(calls: Call[], options: { failBuild?: boolean }): (request: { prompt: string; resumeSessionId?: string }) => MockStep[] {
  return (request) => {
    const resumed = request.resumeSessionId !== undefined;
    if (request.prompt.includes(FEEDBACK)) {
      calls.push({ stage: 'correction', resumed });
      return [
        { type: 'sneakWrite', file_path: 'src/login.ts', content: 'export const login = "bcrypt";\n' },
        { type: 'result', text: result({ outcome: 'success', summary: 'Hashed the passwords.' }) },
      ];
    }
    const stage = /^Stage \d of 3 \((\w+)\)/.exec(request.prompt)?.[1] ?? (resumed ? 'resumed' : 'other');
    calls.push({ stage, resumed });
    if (stage === 'Plan') return [{ type: 'result', text: result({ outcome: 'success', summary: 'Planned.', plan: '1. Add it' }) }];
    if (stage === 'Test') return [{ type: 'result', text: result({ outcome: 'success', summary: 'Tested.' }) }];
    if (options.failBuild && calls.filter((c) => c.stage === 'Build').length === 1) return [{ type: 'fail', reason: 'The build broke.' }];
    return [
      { type: 'sneakWrite', file_path: 'src/login.ts', content: 'export const login = true;\n' },
      { type: 'result', text: result({ outcome: 'success', summary: 'Added the login.' }) },
    ];
  };
}

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

async function boot(options: { failBuild?: boolean } = {}) {
  const calls: Call[] = [];
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-corr-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: new MockAdapter({ script: script(calls, options) }),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), core.handlers);
  const client = await connectClient(wrap(port1));
  const project = await client.command('projects.create', {
    name: 'Corrections',
    path: join(mkdtempSync(join(tmpdir(), 'sf-corr-ws-')), 'corrections'),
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
        { id: 'build', name: 'Build', skill: 'implementation', gate: 'auto', writeScope: 'code' },
        { id: 'test', name: 'Test', skill: 'test', gate: 'auto', writeScope: 'code' },
      ],
    },
    expectedHash: null,
  });
  expect(saved.ok).toBe(true);
  expect(
    await client.command('board.move', {
      projectId: project.id,
      storyId: 'US-001',
      to: 'in_progress',
      beforeStoryId: null,
      stageId: 'plan',
    }),
  ).toEqual({ ok: true });
  return { client, projectId: project.id, ws, calls };
}

/** Runs in start order (`runs.list` is newest first). */
const runsInOrder = async (client: ContractClient, projectId: string) =>
  [...(await client.query('runs.list', { projectId }))].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

const card = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards.map((card) => ({ ...card, status: c.status })))[0]!;

const inReview = (client: ContractClient, projectId: string) =>
  waitFor(async () => ((await card(client, projectId)).status === 'review' ? true : undefined));

describe('US-170 over IPC', () => {
  it('AC-1/AC-2/AC-4: a correction returns to the chosen stage, resumes its session and the later stages run again', async () => {
    const { client, projectId, ws, calls } = await boot();
    await inReview(client, projectId);

    const options = await client.query('review.correctionOptions', { projectId, storyId: 'US-001' });
    expect(options.stages).toEqual([
      { id: 'plan', name: 'Plan', writeScope: 'none', resumable: true, reason: null },
      { id: 'build', name: 'Build', writeScope: 'code', resumable: true, reason: null },
      { id: 'test', name: 'Test', writeScope: 'code', resumable: true, reason: null },
    ]);
    expect(options.defaultStageId).toBe('build');

    expect(await client.command('stories.returnToStage', { projectId, storyId: 'US-001', stageId: 'build', feedback: FEEDBACK })).toEqual({
      ok: true,
    });
    await waitFor(async () => ((await runsInOrder(client, projectId)).length === 5 ? true : undefined));
    await inReview(client, projectId);

    const runs = await runsInOrder(client, projectId);
    expect(runs.map((r) => [r.stageId, r.kind, r.stageTransition, r.status])).toEqual([
      ['plan', 'implement', 'start', 'completed'],
      ['build', 'implement', 'advance', 'completed'],
      ['test', 'implement', 'advance', 'completed'],
      ['build', 'correct', 'return', 'completed'],
      ['test', 'implement', 'advance', 'completed'],
    ]);
    // One pass: the correction keeps the pinned stage list and the worktree.
    expect(new Set(runs.map((r) => r.passId)).size).toBe(1);
    expect(calls.map((c) => [c.stage, c.resumed])).toEqual([
      ['Plan', false],
      ['Build', false],
      ['Test', false],
      ['correction', true],
      ['Test', false],
    ]);
    // The correction's diff is only its own change, committed as a Build stage commit.
    const correction = await client.query('runs.result', { runId: runs[3]!.id });
    expect(correction?.computedFiles.map((f) => f.path)).toEqual(['src/login.ts']);
    expect(git(ws, 'log', '--format=%s', 'specforge/US-001')).toContain('US-001: Build');
    expect(git(ws, 'show', 'specforge/US-001:src/login.ts')).toContain('bcrypt');
    expect(readFileSync(join(ws, 'spec', '04_user_stories', 'US-001.md'), 'utf8')).toContain('status: review');
  });

  it('AC-1: Request corrections on a pipeline story without a stage picks the default stage', async () => {
    const { client, projectId } = await boot();
    await inReview(client, projectId);
    expect(await client.command('review.requestCorrections', { projectId, storyId: 'US-001', feedback: FEEDBACK })).toEqual({ ok: true });
    await waitFor(async () => ((await runsInOrder(client, projectId)).length === 5 ? true : undefined));
    const runs = await runsInOrder(client, projectId);
    expect(runs[3]).toMatchObject({ stageId: 'build', kind: 'correct' });
  });

  it('AC-3: a failed stage run is retried in its stage; Back to Ready keeps the branch', async () => {
    const { client, projectId } = await boot({ failBuild: true });
    const failed = await waitFor(async () => {
      const c = await card(client, projectId);
      return c.subState === 'failed' ? c : undefined;
    });
    expect(failed.stage).toMatchObject({ id: 'build', backToReady: true });
    expect(await client.command('board.runAction', { projectId, storyId: 'US-001', action: 'retry' })).toEqual({ ok: true });
    await inReview(client, projectId);
    const runs = await runsInOrder(client, projectId);
    expect(runs.map((r) => [r.stageId, r.status, r.startTrigger?.split(' ')[0] ?? null])).toEqual([
      ['plan', 'completed', expect.any(String)],
      ['build', 'failed', 'auto_gate'],
      ['build', 'completed', 'RetryRequested'],
      ['test', 'completed', 'auto_gate'],
    ]);
    expect(new Set(runs.map((r) => r.passId)).size).toBe(1);
  });

  it('AC-3: a failed stage run is resumed in its stage; Back to Ready ends the pass and keeps the branch', async () => {
    const { client, projectId, calls } = await boot({ failBuild: true });
    await waitFor(async () => ((await card(client, projectId)).subState === 'failed' ? true : undefined));
    expect(await client.command('board.runAction', { projectId, storyId: 'US-001', action: 'resume' })).toEqual({ ok: true });
    await inReview(client, projectId);
    const runs = await runsInOrder(client, projectId);
    expect(runs[2]).toMatchObject({ stageId: 'build', kind: 'implement', startTrigger: 'ResumeRequested US-001' });
    expect(calls[2]).toMatchObject({ resumed: true });

    const second = await boot({ failBuild: true });
    await waitFor(async () => ((await card(second.client, second.projectId)).subState === 'failed' ? true : undefined));
    expect(await second.client.command('board.runAction', { projectId: second.projectId, storyId: 'US-001', action: 'discard' })).toEqual({
      ok: true,
    });
    expect(await card(second.client, second.projectId)).toMatchObject({ status: 'ready', subState: 'none' });
    expect(await second.client.query('review.rejectedBranches', { projectId: second.projectId, storyId: 'US-001' })).toEqual([
      'specforge/US-001',
    ]);
  });
});
