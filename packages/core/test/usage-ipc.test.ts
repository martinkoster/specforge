// SPDX-License-Identifier: Apache-2.0
// US-108/US-109 over IPC with the scripted agent: provider and model per run (FR-057) and usage per phase (FR-090:
// $0.42 + $0.31 → Implementation $0.73).
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type ContractClient, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';
import { createTestAgent } from '../src/test-agent.js';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

const story = (id: string, title: string, status: string) =>
  `---\nkind: story\nid: ${id}\ntitle: ${title}\napproval: approved\nstatus: ${status}\nsize: S\nrequirements: [FR-001]\n---\n## Acceptance criteria\n- [ ] Works.\n`;

async function boot(files: Record<string, string>): Promise<{ client: ContractClient; projectId: string; workspace: string }> {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-usage-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    agentAdapter: createTestAgent(),
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client = await connectClient(wrap(port1));
  client.subscribe(
    'permission.requested',
    (e) => void client.command('permission.decide', { id: e.id, decision: 'allow' }).catch(() => undefined),
  );
  const project = await client.command('projects.create', {
    name: 'Usage',
    path: join(mkdtempSync(join(tmpdir(), 'sf-usage-ws-')), 'p'),
    initGit: true,
  });
  for (const [rel, content] of Object.entries(files)) {
    const full = join(project.path, ...rel.split('/'));
    mkdirSync(join(full, '..'), { recursive: true });
    writeFileSync(full, content);
  }
  await client.command('projects.openById', { projectId: project.id });
  return { client, projectId: project.id, workspace: project.path };
}

async function until<T>(fn: () => Promise<T | undefined>): Promise<T> {
  for (let i = 0; i < 1200; i++) {
    const v = await fn();
    if (v !== undefined) return v;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error('timeout');
}

const S = 'spec/04_user_stories';

describe('US-108/US-109 over IPC', () => {
  it('FR-057 and FR-090: every run shows provider and model; usage per run, phase and project with a time filter', async () => {
    const { client, projectId } = await boot({
      [`${S}/US-001.md`]: story('US-001', 'Login costs $0.42', 'ready'),
      [`${S}/US-002.md`]: story('US-002', 'Signup costs $0.31', 'ready'),
    });
    for (const storyId of ['US-001', 'US-002'])
      await client.command('board.move', { projectId, storyId, to: 'in_progress', beforeStoryId: null });
    const thread = await client.command('chat.createThread', { projectId, title: 'Questions' });
    await client.command('chat.send', { threadId: thread.id, text: 'What is next?' });
    await until(async () => {
      const runs = await client.query('runs.list', { projectId });
      return runs.length === 3 && runs.every((r) => r.status === 'completed') ? true : undefined;
    });

    const runs = await client.query('runs.list', { projectId });
    expect(runs.map((r) => [r.kind, r.provider, r.model])).toEqual(
      expect.arrayContaining([
        ['implement', 'Scripted test agent', 'test-model'],
        ['chat', 'Scripted test agent', 'test-model'],
      ]),
    );
    const overview = await client.query('runs.overview', { projectId });
    expect(
      overview
        .filter((r) => r.kind === 'implement')
        .map((r) => r.usage?.costUsd)
        .sort(),
    ).toEqual([0.31, 0.42]);
    expect(overview.find((r) => r.kind === 'chat')).toMatchObject({ model: 'test-model', usage: null });

    const usage = await client.query('usage.summary', { projectId, since: null });
    expect(usage.runtime).toBe('the test agent');
    expect(usage.phases).toEqual([
      { phase: 'implementation', costUsd: 0.73, inputTokens: 2000, outputTokens: 200, runs: 2, unreported: 0 },
      { phase: 'chat', costUsd: 0, inputTokens: 0, outputTokens: 0, runs: 1, unreported: 1 },
    ]);
    expect(usage.total).toMatchObject({ costUsd: 0.73, runs: 3 });
    expect((await client.query('usage.summary', { projectId, since: '2999-01-01T00:00:00Z' })).total.runs).toBe(0);
  });
});
