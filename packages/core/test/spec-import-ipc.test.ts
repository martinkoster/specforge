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
    ).toEqual(['.specforge/mapping.yaml', '.specforge/pipeline.yaml', '.specforge/project.yaml']);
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

describe('US-185 over IPC', () => {
  it('AC-1/AC-2: mapping.preview reads the status values declared in the Claude skills; an import writes them back', async () => {
    const client = await boot();
    const ws = mkdtempSync(join(tmpdir(), 'sf-import-ws-'));
    write(ws, 'spec/04_user_stories/US-001-login.md', story('US-001', 'blocked', 'Plattform', '\r\n## Blockers\r\n- ADR-001 offen\r\n'));
    write(ws, 'spec/04_user_stories/US-002-done.md', story('US-002', 'done', 'Plattform'));
    write(
      ws,
      '.claude/skills/generate-userstories/SKILL.md',
      '---\nname: x\n---\nThe status must be `ready for development`, `blocked`, or `done`.\n',
    );

    const { mapping, preview } = await client.query('mapping.preview', { path: ws, specRoot: 'spec' });
    expect(preview.declaredStatusValues).toEqual(['ready for development', 'blocked', 'done']);
    expect(mapping.storyStatus).toMatchObject({ 'ready for development': { status: 'ready' } });

    const project = await client.command('projects.import', { name: 'Declared', path: ws, specRoot: 'spec', mapping, initGit: false });
    expect(await client.command('stories.clearBlocked', { projectId: project.id, storyId: 'US-001' })).toMatchObject({ ok: true });
    expect(
      await client.command('board.move', { projectId: project.id, storyId: 'US-001', to: 'ready', beforeStoryId: null }),
    ).toMatchObject({ ok: true });
    expect(readFileSync(join(ws, 'spec', '04_user_stories', 'US-001-login.md'), 'utf8')).toContain('status: ready for development\r\n');
  });
});

describe('US-188 over IPC', () => {
  const setupFolder = () => {
    const ws = mkdtempSync(join(tmpdir(), 'sf-import-ws-'));
    write(ws, 'spec/04_user_stories/US-001-login.md', story('US-001', 'ready for development', 'Plattform'));
    return ws;
  };

  it('AC-2: Classic (the default) pins .specforge/pipeline.yaml; the board has In Progress', async () => {
    const client = await boot();
    const ws = setupFolder();
    const { mapping } = await client.query('mapping.preview', { path: ws, specRoot: 'spec' });
    const project = await client.command('projects.import', { name: 'C', path: ws, specRoot: 'spec', mapping, initGit: false });
    expect(readFileSync(join(ws, '.specforge', 'pipeline.yaml'), 'utf8')).toContain('in_progress');
    expect((await client.query('board.get', { projectId: project.id })).stages?.map((s) => s.id)).toEqual(['in_progress']);
  });

  it('AC-3: Default writes no pipeline file; the board has Design, Build and Test', async () => {
    const client = await boot();
    const ws = setupFolder();
    const { mapping } = await client.query('mapping.preview', { path: ws, specRoot: 'spec' });
    const project = await client.command('projects.import', {
      name: 'D',
      path: ws,
      specRoot: 'spec',
      mapping,
      initGit: false,
      pipeline: 'default',
    });
    expect(readdirSync(join(ws, '.specforge')).sort()).toEqual(['mapping.yaml', 'project.yaml']);
    expect((await client.query('board.get', { projectId: project.id })).stages?.map((s) => s.name)).toEqual(['Design', 'Build', 'Test']);
  });
});

describe('US-192 / US-193 / US-194 over IPC (D45)', () => {
  it('Clear blocked → Move to Ready in a pmd-like project: one write per file, index files follow, no impact flags', async () => {
    const client = await boot();
    const ws = mkdtempSync(join(tmpdir(), 'sf-import-ws-'));
    write(ws, 'spec/04_user_stories/US-002-boot.md', story('US-002', 'done', 'Plattform'));
    write(
      ws,
      'spec/04_user_stories/US-003-modules.md',
      story('US-003', 'blocked', 'Plattform', '\r\n## Dependencies\r\n- US-002\r\n\r\n## Blockers\r\n- ADR-001 offen\r\n'),
    );
    write(
      ws,
      'spec/04_user_stories/US-004-modulith.md',
      story('US-004', 'blocked', 'Plattform', '\r\n## Dependencies\r\n- US-003\r\n\r\n## Blockers\r\n- ADR-001 offen\r\n'),
    );
    // US-196 (D46): a story that only waits for its dependencies (no Blocked marker) is no own Backlog value.
    write(
      ws,
      'spec/04_user_stories/US-005-later.md',
      story('US-005', 'blocked', 'Plattform', '\r\n## Dependencies\r\n- US-004\r\n\r\n## Blockers\r\n- Wartet auf US-004\r\n'),
    );
    const backlog =
      '| Status | Count |\r\n|---|---|\r\n| ready for development | 0 |\r\n| blocked | 3 |\r\n| done | 1 |\r\n| **Total** | **4** |\r\n\r\n' +
      '| ID | Title | Status |\r\n|---|---|---|\r\n| US-002 | Boot | done |\r\n| US-003 | Modules | blocked |\r\n| US-004 | Modulith | blocked |\r\n| US-005 | Later | blocked |\r\n';
    write(ws, 'spec/04_user_stories/backlog.md', backlog);
    write(ws, '.claude/skills/generate-userstories/SKILL.md', '---\nname: x\n---\nStatus: `ready for development`, `blocked` or `done`.\n');

    const { mapping } = await client.query('mapping.preview', { path: ws, specRoot: 'spec' });
    const project = await client.command('projects.import', { name: 'P', path: ws, specRoot: 'spec', mapping, initGit: false });
    // US-192 AC-1: no own Backlog value → the dialog asks *Then*.
    const card = (await client.query('board.get', { projectId: project.id })).columns
      .flatMap((c) => c.cards)
      .find((c) => c.storyId === 'US-005');
    expect(card).toMatchObject({ blocked: null });
    expect(await client.query('stories.blockerSection', { projectId: project.id, storyId: 'US-003' })).toEqual({
      section: { heading: 'Blockers', text: '- ADR-001 offen' },
      askThen: { backlog: 'backlog', ready: 'ready for development' },
    });
    expect(
      await client.command('stories.clearBlocked', { projectId: project.id, storyId: 'US-003', removeSection: true, then: 'ready' }),
    ).toEqual({ ok: true });

    const file = readFileSync(join(ws, 'spec', '04_user_stories', 'US-003-modules.md'), 'utf8');
    expect(file).toContain('status: ready for development\r\n');
    expect(file).not.toContain('## Blockers');
    const board = await client.query('board.get', { projectId: project.id });
    expect(board.columns.find((c) => c.status === 'ready')!.cards.map((c) => c.storyId)).toEqual(['US-003']);
    // US-194: the index file follows; US-193: US-004 (depends on US-003) is not potentially impacted.
    const index = readFileSync(join(ws, 'spec', '04_user_stories', 'backlog.md'), 'utf8');
    expect(index).toBe(
      backlog
        .replace('| ready for development | 0 |', '| ready for development | 1 |')
        .replace('| blocked | 3 |', '| blocked | 2 |')
        .replace('| US-003 | Modules | blocked |', '| US-003 | Modules | ready for development |'),
    );
    expect(await client.query('impact.flags', { projectId: project.id })).toEqual([]);
  });
});

describe('US-201 over IPC (D47)', () => {
  it('Move to Ready offers to remove a Blockers section whose stories are Done and removes it in the same write', async () => {
    const client = await boot();
    const ws = mkdtempSync(join(tmpdir(), 'sf-import-ws-'));
    write(ws, 'spec/04_user_stories/US-017-title.md', story('US-017', 'done', 'Generalisierung'));
    write(
      ws,
      'spec/04_user_stories/US-018-login.md',
      story(
        'US-018',
        'blocked',
        'Generalisierung',
        '\r\n## Dependencies\r\n- US-017\r\n\r\n## Blockers\r\n- US-017 ist noch nicht `done`.\r\n',
      ),
    );
    write(ws, 'spec/04_user_stories/US-019-other.md', story('US-019', 'ready for development', 'Generalisierung'));
    const { mapping } = await client.query('mapping.preview', { path: ws, specRoot: 'spec' });
    const project = await client.command('projects.import', { name: 'P', path: ws, specRoot: 'spec', mapping, initGit: false });

    expect(await client.query('stories.moveOptions', { projectId: project.id, storyId: 'US-018' })).toEqual({
      staleBlockers: { heading: 'Blockers', text: '- US-017 ist noch nicht `done`.', waitsFor: ['US-017'] },
    });
    expect(
      await client.command('board.move', {
        projectId: project.id,
        storyId: 'US-018',
        to: 'ready',
        beforeStoryId: null,
        removeBlockerSection: true,
      }),
    ).toEqual({ ok: true });
    const file = readFileSync(join(ws, 'spec', '04_user_stories', 'US-018-login.md'), 'utf8');
    expect(file).toContain('status: ready for development\r\n');
    expect(file).not.toContain('## Blockers');
    expect(file).toContain('## Dependencies\r\n- US-017\r\n');
  });
});
