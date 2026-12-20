// SPDX-License-Identifier: Apache-2.0
// US-183 over IPC with the real core: imported stories with epic names get name lanes; *Create epic files* drafts one
// epic per name, *Keep* writes them and records name → id in the mapping, no story file changes; the lanes then show
// the epic ids.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { MAPPING_PATH, parseMappingYaml, serializeMappingYaml } from '@specforge/application';
import { STANDARD_MAPPING } from '@specforge/domain';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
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

const story = (id: string, epic: string) => `---\nid: ${id}\ntitle: Story ${id}\nstatus: to do\nepic: ${epic}\n---\n\nBody.\n`;
const STORIES = { 'US-001': 'Plattform', 'US-002': 'Plattform', 'US-003': 'Audit' };
const sha = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');

async function boot() {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-epicnames-app-')),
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
    name: 'Names',
    path: join(mkdtempSync(join(tmpdir(), 'sf-epicnames-ws-')), 'names'),
    initGit: false,
  });
  const ws = project.path;
  mkdirSync(join(ws, 'spec', '04_user_stories'), { recursive: true });
  for (const [id, epic] of Object.entries(STORIES)) writeFileSync(join(ws, 'spec', '04_user_stories', `${id}.md`), story(id, epic));
  writeFileSync(
    join(ws, ...MAPPING_PATH.split('/')),
    serializeMappingYaml({ ...STANDARD_MAPPING, storyStatus: { 'to do': { status: 'backlog' } } }),
  );
  await client.command('projects.openById', { projectId: project.id });
  return { client, projectId: project.id, ws };
}

describe('US-183 over IPC', () => {
  it('AC-1–AC-3: name lanes, drafts, Keep writes epic files + epicFiles; story files unchanged; lanes show EP ids', async () => {
    const { client, projectId, ws } = await boot();
    const board = await client.query('board.get', { projectId });
    expect(board.lanes?.map((l) => [l.epicId, l.title, l.named ?? false])).toEqual([
      ['Audit', 'Audit', true],
      ['Plattform', 'Plattform', true],
      [null, 'No epic', false],
    ]);
    const { drafts } = await client.query('epics.draftFromNames', { projectId });
    expect(drafts.map((d) => [d.name, d.id, d.stories])).toEqual([
      ['Audit', 'EP-001', ['US-003']],
      ['Plattform', 'EP-002', ['US-001', 'US-002']],
    ]);
    // Nothing is written by drafting.
    expect(existsSync(join(ws, 'spec', '04_user_stories', 'epics'))).toBe(false);

    const storyFile = (id: string) => join(ws, 'spec', '04_user_stories', `${id}.md`);
    const before = Object.keys(STORIES).map((id) => sha(storyFile(id)));
    const kept = await client.command('epics.createFromNames', { projectId, names: ['Audit', 'Plattform'] });
    expect(kept).toEqual({
      ok: true,
      created: [
        { name: 'Audit', id: 'EP-001', path: 'spec/04_user_stories/epics/EP-001-audit.md' },
        { name: 'Plattform', id: 'EP-002', path: 'spec/04_user_stories/epics/EP-002-plattform.md' },
      ],
    });
    expect(Object.keys(STORIES).map((id) => sha(storyFile(id)))).toEqual(before);
    expect(parseMappingYaml(readFileSync(join(ws, ...MAPPING_PATH.split('/')), 'utf8')).mapping?.epicFiles).toEqual({
      Audit: 'EP-001',
      Plattform: 'EP-002',
    });
    const after = await client.query('board.get', { projectId });
    expect(after.lanes?.map((l) => [l.epicId, l.title, l.named ?? false])).toEqual([
      ['EP-001', 'Audit', false],
      ['EP-002', 'Plattform', false],
      [null, 'No epic', false],
    ]);
    expect((await client.query('epics.draftFromNames', { projectId })).drafts).toEqual([]);
  });

  it('AC-4: a refused Keep (a name without stories) writes nothing', async () => {
    const { client, projectId, ws } = await boot();
    expect(await client.command('epics.createFromNames', { projectId, names: ['Nobody'] })).toMatchObject({ ok: false });
    expect(existsSync(join(ws, 'spec', '04_user_stories', 'epics'))).toBe(false);
  });
});
