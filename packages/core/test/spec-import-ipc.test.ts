// SPDX-License-Identifier: Apache-2.0
// US-179 over IPC with the real core: a folder with an existing specification (Claude-skill format, no `kind:`) is
// previewed and imported; only .specforge/project.yaml and .specforge/mapping.yaml appear, every other file keeps its bytes.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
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

const story = (id: string, status: string, epic: string, extra = '') =>
  `---\r\nid: ${id}\r\ntitle: Story ${id}\r\nstatus: ${status}\r\nsize: S # estimate\r\nepic: ${epic}\r\n---\r\n\r\n## Business Value\r\nValue.\r\n${extra}`;

function write(root: string, rel: string, content: string) {
  const full = join(root, ...rel.split('/'));
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, content);
}

function hashes(root: string): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const name of readdirSync(dir)) {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) walk(full);
      else out[relative(root, full).split('\\').join('/')] = createHash('sha256').update(readFileSync(full)).digest('hex');
    }
  };
  walk(root);
  return out;
}

async function boot() {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-import-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), core.handlers);
  return connectClient(wrap(port1));
}

describe('US-179 over IPC', () => {
  it('AC-1/AC-2/AC-4: detects spec/, previews, imports with only .specforge files written and opens the summary data', async () => {
    const client = await boot();
    const ws = mkdtempSync(join(tmpdir(), 'sf-import-ws-'));
    write(ws, 'src/main.ts', 'export {};\n');
    write(ws, 'spec/01_intent/intent.md', '# Intent\n');
    write(ws, 'spec/04_user_stories/README.md', '# Index\n');
    write(ws, 'spec/04_user_stories/US-001-login.md', story('US-001', 'ready for development', 'Plattform'));
    write(ws, 'spec/04_user_stories/US-002-audit.md', story('US-002', 'blocked', 'Audit', '\r\n## Blockers\r\n- Waiting for legal\r\n'));
    write(ws, 'spec/04_user_stories/US-003-done.md', story('US-003', 'done', 'Plattform'));
    const before = hashes(ws);

    const folder = await client.query('projects.inspectFolder', { path: ws });
    expect(folder).toMatchObject({ kind: 'notEmpty', suggestedSpecRoot: 'spec', detectedSpecRoot: 'spec' });
    expect(await client.query('projects.checkSpecRoot', { path: ws, specRoot: 'spec' })).toEqual({ problem: null, importable: true });

    const { mapping, preview } = await client.query('mapping.preview', { path: ws, specRoot: 'spec' });
    expect(mapping.storyStatus).toMatchObject({
      'ready for development': { status: 'ready' },
      blocked: { status: 'backlog', blocked: true },
    });
    expect(mapping.approvalDefaults).toEqual({ intent: 'approved', story: 'approved' });
    expect(preview).toMatchObject({
      kinds: { intent: 1, story: 3 },
      supporting: ['spec/04_user_stories/README.md'],
      columns: { backlog: 1, ready: 1, in_progress: 0, review: 0, done: 1 },
      blocked: [{ storyId: 'US-002', reason: 'Waiting for legal' }],
      epicNames: ['Audit', 'Plattform'],
    });
    // Editing a target in the dialog previews again with the changed mapping.
    const edited = { ...mapping, storyStatus: { ...mapping.storyStatus, 'ready for development': { status: 'backlog' as const } } };
    expect((await client.query('mapping.preview', { path: ws, specRoot: 'spec', mapping: edited })).preview.columns).toMatchObject({
      backlog: 2,
      ready: 0,
    });

    const project = await client.command('projects.import', { name: 'PMD', path: ws, specRoot: 'spec', mapping, initGit: false });
    expect(project).toMatchObject({ name: 'PMD', specRoot: 'spec', summary: { kinds: { story: 3 } } });

    const after = hashes(ws);
    expect(
      Object.keys(after)
        .filter((p) => !(p in before))
        .sort(),
    ).toEqual(['.specforge/mapping.yaml', '.specforge/project.yaml']);
    for (const [path, hash] of Object.entries(before)) expect(after[path], path).toBe(hash);

    const board = await client.query('board.get', { projectId: project.id });
    const cards = board.columns.flatMap((c) => c.cards.map((k) => [k.storyId, c.status, k.approval, k.blocked ?? null]));
    expect(cards.sort()).toEqual([
      ['US-001', 'ready', 'approved', null],
      ['US-002', 'backlog', 'approved', 'Waiting for legal'],
      ['US-003', 'done', 'approved', null],
    ]);
  });

  it('refuses an invalid mapping and leaves the folder untouched', async () => {
    const client = await boot();
    const ws = mkdtempSync(join(tmpdir(), 'sf-import-ws-'));
    write(ws, 'spec/04_user_stories/US-001.md', story('US-001', 'todo', 'X'));
    const { mapping } = await client.query('mapping.preview', { path: ws, specRoot: 'spec' });
    const bad = { ...mapping, artifacts: [{ pattern: '../outside/*.md', kind: 'story' as const }] };
    await expect(
      client.command('projects.import', { name: 'P', path: ws, specRoot: 'spec', mapping: bad, initGit: false }),
    ).rejects.toThrow(/outside|inside the specification folder/);
    expect(Object.keys(hashes(ws))).toEqual(['spec/04_user_stories/US-001.md']);
  });
});
