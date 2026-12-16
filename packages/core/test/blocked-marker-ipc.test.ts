// SPDX-License-Identifier: Apache-2.0
// US-181 over IPC with the real core: an imported story whose status maps to Blocked shows the marker on its card,
// cannot go to Ready, and *Clear blocked* writes the mapped Backlog value back (one line) before the move is allowed.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { MAPPING_PATH, serializeMappingYaml } from '@specforge/application';
import { STANDARD_MAPPING } from '@specforge/domain';
import { connectClient, serveContract, type ContractClient, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';

vi.setConfig({ testTimeout: 60_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

const STORY = '---\nid: US-001\ntitle: Login\nstatus: blocked\n---\n\n## Blockers\n- Waiting for the API contract\n';

async function boot() {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-blocked-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), core.handlers);
  const client = await connectClient(wrap(port1));
  const project = await client.command('projects.create', {
    name: 'Blocked',
    path: join(mkdtempSync(join(tmpdir(), 'sf-blocked-ws-')), 'blocked'),
    initGit: false,
  });
  const ws = project.path;
  mkdirSync(join(ws, 'spec', '04_user_stories'), { recursive: true });
  writeFileSync(join(ws, 'spec', '04_user_stories', 'US-001.md'), STORY);
  writeFileSync(
    join(ws, ...MAPPING_PATH.split('/')),
    serializeMappingYaml({
      ...STANDARD_MAPPING,
      storyStatus: { 'to do': { status: 'backlog' }, blocked: { status: 'backlog', blocked: true }, ready: { status: 'ready' } },
      approvalDefaults: { story: 'approved' },
    }),
  );
  await client.command('projects.openById', { projectId: project.id });
  return { client, projectId: project.id, ws };
}

const card = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.flatMap((c) => c.cards.map((card) => ({ ...card, status: c.status })))[0]!;

describe('US-181 over IPC', () => {
  it('AC-1/AC-2/AC-3: the marker shows, Ready is refused, Clear blocked writes `status: to do` and allows Ready', async () => {
    const { client, projectId, ws } = await boot();
    const before = await card(client, projectId);
    expect(before).toMatchObject({ storyId: 'US-001', status: 'backlog', blocked: 'Waiting for the API contract' });
    expect(before.targets?.['ready']).toBe('Blocked: Waiting for the API contract. Clear the Blocked marker before moving it to Ready.');
    expect(await client.command('board.move', { projectId, storyId: 'US-001', to: 'ready', beforeStoryId: null })).toMatchObject({
      ok: false,
      reason: expect.stringContaining('Clear the Blocked marker'),
    });

    expect(await client.command('stories.clearBlocked', { projectId, storyId: 'US-001' })).toEqual({ ok: true });
    const file = join(ws, 'spec', '04_user_stories', 'US-001.md');
    expect(readFileSync(file, 'utf8')).toBe(STORY.replace('status: blocked', 'status: to do'));
    expect(await card(client, projectId)).toMatchObject({ blocked: null, targets: { ready: null } });
    expect(await client.command('board.move', { projectId, storyId: 'US-001', to: 'ready', beforeStoryId: null })).toEqual({ ok: true });
    expect(readFileSync(file, 'utf8')).toBe(STORY.replace('status: blocked', 'status: ready'));
  });

  it('AC-5: Mark as blocked… on an imported Backlog story writes the mapped Blocked value', async () => {
    const { client, projectId, ws } = await boot();
    await client.command('stories.clearBlocked', { projectId, storyId: 'US-001' });
    expect(await client.command('stories.markBlocked', { projectId, storyId: 'US-001', reason: 'Legal review' })).toEqual({ ok: true });
    expect(readFileSync(join(ws, 'spec', '04_user_stories', 'US-001.md'), 'utf8')).toBe(STORY);
    expect(await card(client, projectId)).toMatchObject({ blocked: 'Waiting for the API contract' });
  });
});

describe('US-187 over IPC', () => {
  it('AC-1/AC-2: blockerSection returns the section; Clear blocked with removeSection removes it with the status change', async () => {
    const { client, projectId, ws } = await boot();
    expect(await client.query('stories.blockerSection', { projectId, storyId: 'US-001' })).toEqual({
      section: { heading: 'Blockers', text: '- Waiting for the API contract' },
      askThen: null,
    });
    expect(await client.command('stories.clearBlocked', { projectId, storyId: 'US-001', removeSection: true })).toEqual({ ok: true });
    expect(readFileSync(join(ws, 'spec', '04_user_stories', 'US-001.md'), 'utf8')).toBe(
      '---\nid: US-001\ntitle: Login\nstatus: to do\n---\n',
    );
    expect(await client.query('stories.blockerSection', { projectId, storyId: 'US-001' })).toEqual({ section: null, askThen: null });
  });
});
