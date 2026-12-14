// SPDX-License-Identifier: Apache-2.0
// US-167 over IPC with the real core, Git and the MockAdapter: an automatic gate starts the next stage after a clean
// stage, findings stop the story in its stage (Continue anyway / Back to Ready), a human gate offers Move to <next>.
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

/** Plan stage: a plan (or no structured result); Build stage writes a file. */
function script(options: { planWithoutResult?: boolean }): (request: { prompt: string }) => MockStep[] {
  return (request) => {
    if (request.prompt.startsWith('Stage 1 of 2 (Plan)'))
      return [
        {
          type: 'result',
          text: options.planWithoutResult ? 'I planned it.' : result({ outcome: 'success', summary: 'Planned.', plan: '1. Add it' }),
        },
      ];
    return [
      { type: 'sneakWrite', file_path: 'src/login.ts', content: 'export const login = true;\n' },
      { type: 'result', text: result({ outcome: 'success', summary: 'Added the login.' }) },
    ];
  };
}

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

async function boot(options: { planWithoutResult?: boolean; buildGate?: 'auto' | 'human' } = {}) {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-gates-app-')),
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
    name: 'Gates',
    path: join(mkdtempSync(join(tmpdir(), 'sf-gates-ws-')), 'gates'),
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
        { id: 'build', name: 'Build', skill: 'implementation', gate: options.buildGate ?? 'auto', writeScope: 'code' },
      ],
    },
    expectedHash: null,
  });
  expect(saved.ok).toBe(true);
  return { client, projectId: project.id, ws };
}

/** Runs of the pass in stage order (`runs.list` is newest first). */
const stageRuns = async (client: ContractClient, projectId: string) =>
  [...(await client.query('runs.list', { projectId }))].sort((a, b) => a.createdAt.localeCompare(b.createdAt));

const card = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards.map((card) => ({ ...card, status: c.status })))[0]!;

const startPlan = (client: ContractClient, projectId: string) =>
  client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null, stageId: 'plan' });

describe('US-167 over IPC', () => {
  it('AC-1/AC-3: after a clean Plan stage the automatic gate starts Build, and the last stage goes to Review', async () => {
    const { client, projectId, ws } = await boot();
    expect(await startPlan(client, projectId)).toEqual({ ok: true });
    await waitFor(async () => ((await card(client, projectId)).status === 'review' ? true : undefined));
    const runs = await stageRuns(client, projectId);
    expect(runs.map((r) => [r.stageId, r.status, r.stageTransition, r.startTrigger])).toEqual([
      ['plan', 'completed', 'start', expect.any(String)],
      ['build', 'completed', 'advance', 'auto_gate'],
    ]);
    expect(git(ws, 'log', '--format=%s', 'specforge/US-001', '-n', '1')).toBe('US-001: Build');
  });

  it('AC-2: findings stop the automatic gate with the reason; Continue anyway is a recorded override', async () => {
    const { client, projectId } = await boot({ planWithoutResult: true });
    await startPlan(client, projectId);
    const stopped = await waitFor(async () => {
      const c = await card(client, projectId);
      return c.subState === 'failed' ? c : undefined;
    });
    expect(stopped).toMatchObject({
      status: 'in_progress',
      statusNotice: 'Build did not start automatically: the stage reported no valid result.',
      stage: {
        id: 'plan',
        name: 'Plan',
        seq: 1,
        total: 2,
        moveTo: null,
        continueAnyway: true,
        backToReady: true,
      },
    });
    expect(await client.command('stories.continueAnyway', { projectId, storyId: 'US-001' })).toEqual({ ok: true });
    await waitFor(async () => ((await card(client, projectId)).status === 'review' ? true : undefined));
    const [plan, build] = await stageRuns(client, projectId);
    expect(build).toMatchObject({ stageId: 'build', status: 'completed', startTrigger: 'continue_anyway' });
    const log = await client.query('runs.events', { runId: plan!.id, afterSeq: 0 });
    expect(JSON.stringify(log)).toContain('Continue anyway: a person started Build despite the stopped gate.');
  });

  it('AC-2: Back to Ready ends the stopped stage and the pass', async () => {
    const { client, projectId } = await boot({ planWithoutResult: true });
    await startPlan(client, projectId);
    await waitFor(async () => ((await card(client, projectId)).subState === 'failed' ? true : undefined));
    expect(await client.command('stories.backToReady', { projectId, storyId: 'US-001' })).toEqual({ ok: true });
    const ready = await card(client, projectId);
    expect(ready).toMatchObject({ status: 'ready', subState: 'none', statusNotice: null });
    expect(ready.stage ?? null).toBeNull();
    // A new start opens a new pass.
    expect(await startPlan(client, projectId)).toEqual({ ok: true });
    await waitFor(async () => ((await card(client, projectId)).subState === 'failed' ? true : undefined));
    const runs = await client.query('runs.list', { projectId });
    expect(new Set(runs.map((r) => r.passId)).size).toBe(2);
  });

  it('AC-3: a human gate leaves the story in its stage with Move to <next stage>', async () => {
    const { client, projectId } = await boot({ buildGate: 'human' });
    await startPlan(client, projectId);
    const waiting = await waitFor(async () => {
      const c = await card(client, projectId);
      return c.subState === 'stage_done' ? c : undefined;
    });
    expect(waiting.stage).toEqual({
      id: 'plan',
      name: 'Plan',
      seq: 1,
      total: 2,
      moveTo: { id: 'build', name: 'Build' },
      continueAnyway: false,
      backToReady: true,
    });
    expect(await client.query('runs.list', { projectId })).toHaveLength(1);
  });
});
