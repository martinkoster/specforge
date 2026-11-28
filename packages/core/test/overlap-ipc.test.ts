// SPDX-License-Identifier: Apache-2.0
// US-107 over IPC with the scripted agent (FR-070 acceptance): two stories editing the same file show overlap warnings on
// both cards and in both reviews; a correction round gets the overlap in its context.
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
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-overlap-app-')),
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
    name: 'Overlap',
    path: join(mkdtempSync(join(tmpdir(), 'sf-overlap-ws-')), 'p'),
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
const cards = async (client: ContractClient, projectId: string) =>
  Object.fromEntries((await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards).map((c) => [c.storyId, c]));

describe('US-107 over IPC', () => {
  it('FR-070: US-003 and US-004 both edit src/auth/session.ts → both cards and reviews warn; corrections know it', async () => {
    const { client, projectId } = await boot({
      [`${S}/US-003.md`]: story('US-003', 'Session login', 'ready'),
      [`${S}/US-004.md`]: story('US-004', 'Session timeout', 'ready'),
    });
    for (const storyId of ['US-003', 'US-004'])
      await client.command('board.move', { projectId, storyId, to: 'in_progress', beforeStoryId: null });
    await until(async () => {
      const c = await cards(client, projectId);
      return c['US-003']?.status === 'review' && c['US-004']?.status === 'review' ? true : undefined;
    });
    const c = await cards(client, projectId);
    expect(c['US-003']?.overlaps).toEqual([{ storyId: 'US-004', files: ['src/auth/session.ts'] }]);
    expect(c['US-004']?.overlaps).toEqual([{ storyId: 'US-003', files: ['src/auth/session.ts'] }]);
    expect((await client.query('review.get', { projectId, storyId: 'US-004' })).overlaps).toEqual([
      { storyId: 'US-003', files: ['src/auth/session.ts'] },
    ]);

    await client.command('review.requestCorrections', { projectId, storyId: 'US-003', feedback: 'Handle expiry.', fresh: true });
    const runs = await until(async () => {
      const list = (await client.query('runs.list', { projectId })).filter((r) => r.storyId === 'US-003');
      return list.length === 2 && list.every((r) => r.status === 'completed') ? list : undefined;
    });
    const correction = runs.find((r) => r.kind === 'correct') ?? runs[runs.length - 1]!;
    const { context } = await client.query('runs.context', { runId: correction.id });
    expect(context).toContain('## Overlapping changes');
    expect(context).toContain('- US-004 Session timeout: src/auth/session.ts');
  });
});
