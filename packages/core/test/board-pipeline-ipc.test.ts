// SPDX-License-Identifier: Apache-2.0
// US-168 over IPC: board.get carries the pipeline stages and, per card, the allowed targets with the reasons for the
// others; a stage card dropped on Ready goes Back to Ready (the pass ends).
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
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-board-app-')),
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
    name: 'Board',
    path: join(mkdtempSync(join(tmpdir(), 'sf-board-ws-')), 'board'),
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

const card = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards.map((card) => ({ ...card, status: c.status })))[0]!;

const startPlan = (client: ContractClient, projectId: string) =>
  client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null, stageId: 'plan' });

describe('US-168 over IPC', () => {
  it('AC-1/AC-3/AC-4: stages and per-card targets; a stage card dropped on Ready goes back to Ready', async () => {
    const { client, projectId } = await boot({ buildGate: 'human' });
    const before = await client.query('board.get', { projectId });
    expect(before.stages).toEqual([
      { id: 'plan', name: 'Plan', gate: 'human' },
      { id: 'build', name: 'Build', gate: 'human' },
    ]);
    expect((await card(client, projectId)).targets).toEqual({
      backlog: null,
      ready: null,
      plan: null,
      build: 'Stories start in Plan, the first stage.',
      review: expect.stringMatching(/not allowed/),
      done: expect.stringMatching(/not allowed/),
    });
    await startPlan(client, projectId);
    const waiting = await waitFor(async () => {
      const c = await card(client, projectId);
      return c.subState === 'stage_done' ? c : undefined;
    });
    expect(waiting.targets).toMatchObject({ plan: null, build: null, ready: null, review: expect.any(String) });
    expect(await client.command('board.move', { projectId, storyId: 'US-001', to: 'ready', beforeStoryId: null })).toEqual({ ok: true });
    expect(await card(client, projectId)).toMatchObject({ status: 'ready', subState: 'none' });
    // The pass ended: a new start opens a new one.
    await startPlan(client, projectId);
    await waitFor(async () => ((await card(client, projectId)).subState === 'stage_done' ? true : undefined));
    expect(new Set((await client.query('runs.list', { projectId })).map((r) => r.passId)).size).toBe(2);
  });
});
