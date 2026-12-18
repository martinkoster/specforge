// SPDX-License-Identifier: Apache-2.0
// US-182 over IPC with the real core: get / live preview / save (re-index, `mapping.changed`, conflict) / reset.
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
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

async function boot() {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-mapset-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client = await connectClient(wrap(port1));
  const project = await client.command('projects.create', {
    name: 'Mapping',
    path: join(mkdtempSync(join(tmpdir(), 'sf-mapset-ws-')), 'mapping'),
    initGit: false,
  });
  mkdirSync(join(project.path, 'spec', '04_user_stories'), { recursive: true });
  writeFileSync(join(project.path, 'spec', '04_user_stories', 'US-001.md'), '---\nid: US-001\ntitle: Login\nstatus: in review\n---\n');
  await client.command('projects.openById', { projectId: project.id });
  return { client, projectId: project.id, ws: project.path };
}

const statusOf = async (client: ContractClient, projectId: string) =>
  (await client.query('board.get', { projectId })).columns.find((c) => c.cards.some((k) => k.storyId === 'US-001'))?.status;

describe('US-182 over IPC', () => {
  it('AC-2/AC-3/AC-4: previews a draft, saves it (re-index + event), refuses a stale save, resets', async () => {
    const { client, projectId, ws } = await boot();
    const view = await client.query('mapping.get', { projectId });
    expect(view).toMatchObject({ mapping: null, source: 'none', hash: null, valid: true });
    // Without a mapping the file has no kind: it is no story.
    expect(await statusOf(client, projectId)).toBeUndefined();

    const draft = { ...view.standard, storyStatus: { 'in review': { status: 'review' as const } } };
    const preview = await client.query('mapping.previewProject', { projectId, mapping: draft });
    expect(preview).toMatchObject({ ok: true, preview: { kinds: { story: 1 }, columns: { review: 1 } } });
    expect(await client.query('mapping.previewProject', { projectId, mapping: { ...draft, version: 3 } })).toMatchObject({
      ok: false,
      issues: [{ path: 'version' }],
    });

    const events: string[] = [];
    client.subscribe('mapping.changed', (e) => events.push(e.projectId));
    const saved = await client.command('mapping.save', { projectId, mapping: draft, expectedHash: null });
    expect(saved).toEqual({ ok: true, hash: expect.any(String) });
    expect(await statusOf(client, projectId)).toBe('review');
    await vi.waitFor(() => expect(events).toEqual([projectId]));
    expect(await client.command('mapping.save', { projectId, mapping: draft, expectedHash: null })).toMatchObject({
      ok: false,
      kind: 'conflict',
    });

    const hash = saved.ok ? saved.hash : null;
    expect(await client.command('mapping.reset', { projectId, expectedHash: hash })).toEqual({ ok: true, hash: null });
    expect(existsSync(join(ws, '.specforge', 'mapping.yaml'))).toBe(false);
    expect(await statusOf(client, projectId)).toBeUndefined();
  });
});
