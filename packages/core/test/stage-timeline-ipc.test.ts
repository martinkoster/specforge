// SPDX-License-Identifier: Apache-2.0
// US-171 over IPC with the real core, Git and the MockAdapter: `stories.timeline` lists the stages of the story's pass
// (skill and version, outcome, duration, commit, counters), the overall diff of the story branch stays the default, and
// `review.fileVersions` with `scope: 'stage'` shows only the changes of that stage's commit.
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
const decision = (text: string, deviation = false) => ({
  text,
  rules: [],
  rationale: 'Because.',
  deviation,
  ...(deviation ? { deviationReason: 'Faster.' } : {}),
});

/** Plan (no writes, a plan and a decision) → Build (writes the login) → Test (adds a test and touches the login). */
function script(request: { prompt: string }): MockStep[] {
  const stage = /^Stage \d of 3 \((\w+)\)/.exec(request.prompt)?.[1] ?? 'other';
  if (stage === 'Plan') {
    return [
      {
        type: 'result',
        text: result({ outcome: 'success', summary: 'Planned.', plan: '1. Add the login', decisions: [decision('Split it')] }),
      },
    ];
  }
  if (stage === 'Build') {
    return [
      { type: 'sneakWrite', file_path: 'src/login.ts', content: 'export const login = true;\n' },
      {
        type: 'result',
        text: result({
          outcome: 'success',
          summary: 'Added the login.',
          decisions: [decision('Use a flag'), decision('Skip hashing', true)],
        }),
      },
    ];
  }
  return [
    { type: 'sneakWrite', file_path: 'test/login.test.ts', content: 'test("login", () => {});\n' },
    { type: 'sneakWrite', file_path: 'src/login.ts', content: 'export const login = true; // tested\n' },
    { type: 'result', text: result({ outcome: 'success', summary: 'Tested.' }) },
  ];
}

const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();

async function boot(): Promise<{ client: ContractClient; projectId: string }> {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-timeline-app-')),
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
    name: 'Timeline',
    path: join(mkdtempSync(join(tmpdir(), 'sf-timeline-ws-')), 'timeline'),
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
  return { client, projectId: project.id };
}

const status = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.find((c) => c.cards.some((card) => card.storyId === 'US-001'))!.status;

describe('US-171 over IPC', () => {
  it('AC-1/AC-3/AC-4: timeline entries per stage, the overall diff by default and the diff of one stage commit', async () => {
    const { client, projectId } = await boot();
    // AC-4: a story without a pass has no timeline.
    expect(await client.query('stories.timeline', { projectId, storyId: 'US-001' })).toEqual({
      passId: null,
      entries: [],
      overall: { runId: null, files: [] },
    });
    await client.command('board.move', { projectId, storyId: 'US-001', to: 'in_progress', beforeStoryId: null, stageId: 'plan' });
    await waitFor(async () => ((await status(client, projectId)) === 'review' ? true : undefined));

    const timeline = await client.query('stories.timeline', { projectId, storyId: 'US-001' });
    expect(timeline.passId).toEqual(expect.any(String));
    expect(timeline.entries.map((e) => [e.stageId, e.name, e.seq, e.status, e.writeScope])).toEqual([
      ['plan', 'Plan', 1, 'done', 'none'],
      ['build', 'Build', 2, 'done', 'code'],
      ['test', 'Test', 3, 'done', 'code'],
    ]);
    const [plan, build, test] = timeline.entries;
    expect(plan).toMatchObject({
      skill: { name: 'design-story', source: 'base', changed: false },
      outcome: 'success',
      commit: null,
      hasPlan: true,
      files: 0,
      counts: { decisions: 1, deviations: 0 },
    });
    expect(plan!.skill!.version).toMatch(/^[0-9a-f]{7}$/);
    expect(plan!.durationMs).toBeGreaterThanOrEqual(0);
    expect(build).toMatchObject({ skill: { name: 'implementation' }, hasPlan: false, files: 1, counts: { decisions: 2, deviations: 1 } });

    // The stage commits are on the story branch.
    const space = await client.query('runs.result', { runId: build!.runId! });
    expect(space?.computedFiles.map((f) => f.path)).toEqual(['src/login.ts']);
    expect(build!.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(test!.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(test!.commit).not.toBe(build!.commit);

    // AC-3: the overall diff (base … story branch) is the default …
    expect(timeline.overall.runId).toEqual(expect.any(String));
    expect(timeline.overall.files.map((f) => [f.path, f.change]).sort()).toEqual([
      ['src/login.ts', 'A'],
      ['test/login.test.ts', 'A'],
    ]);
    expect(await client.query('review.fileVersions', { projectId, runId: timeline.overall.runId!, path: 'src/login.ts' })).toEqual({
      before: null,
      after: 'export const login = true; // tested\n',
      binary: false,
    });
    // … and a stage shows only the changes of its commit.
    expect(await client.query('review.fileVersions', { projectId, runId: build!.runId!, path: 'src/login.ts', scope: 'stage' })).toEqual({
      before: null,
      after: 'export const login = true;\n',
      binary: false,
    });
    expect(await client.query('review.fileVersions', { projectId, runId: test!.runId!, path: 'src/login.ts', scope: 'stage' })).toEqual({
      before: 'export const login = true;\n',
      after: 'export const login = true; // tested\n',
      binary: false,
    });
  });
});
