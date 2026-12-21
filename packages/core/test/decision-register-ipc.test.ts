// SPDX-License-Identifier: Apache-2.0
// US-247 (D53, FR-200): the decision register and element lines over IPC, read from the index.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it } from 'vitest';
import { createCore } from '../src/index.js';

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

async function setup(extra: Record<string, string> = {}) {
  const ws = join(mkdtempSync(join(tmpdir(), 'sf-dec-ws-')), 'dec');
  mkdirSync(join(ws, '.specforge'), { recursive: true });
  writeFileSync(join(ws, '.specforge', 'project.yaml'), 'id: dec-1\nname: Decisions\n');
  mkdirSync(join(ws, 'spec', '01_intent'), { recursive: true });
  mkdirSync(join(ws, 'spec', '03_design'), { recursive: true });
  writeFileSync(
    join(ws, 'spec', '01_intent', 'intent.md'),
    '---\nkind: intent\n---\n# Intent\n\n| # | Decision | Rationale |\n|---|---|---|\n| D1 | Desktop app (2026-10-13) | Electron. |\n| D2 | Old | Superseded by D1. |\n',
  );
  writeFileSync(
    join(ws, 'spec', '03_design', 'architecture.md'),
    '---\nkind: design\n---\n# Architecture\n\n### ADR-002: Kysely\n**Status**: Proposed\n\n### ADR-001: Electron\n**Status**: Accepted (2026-10-13)\n\n### UC-004: Log in\n',
  );
  for (const [path, text] of Object.entries(extra)) {
    mkdirSync(join(ws, path, '..'), { recursive: true });
    writeFileSync(join(ws, path), text);
  }
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-dec-app-')),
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
  await client.command('projects.open', { path: ws });
  return { client, projectId: 'dec-1', ws };
}

describe('US-247 AC-4: decisions.register and element lines', () => {
  it('lists ADRs then intent decisions with status, date, file and line; files with ADRs; the next ADR id', async () => {
    const { client, projectId } = await setup();
    const register = await client.query('decisions.register', { projectId });
    expect(register.entries).toEqual([
      {
        id: 'ADR-001',
        kind: 'adr',
        title: 'Electron',
        status: 'accepted',
        date: '2026-10-13',
        path: 'spec/03_design/architecture.md',
        line: 9,
      },
      { id: 'ADR-002', kind: 'adr', title: 'Kysely', status: 'proposed', date: null, path: 'spec/03_design/architecture.md', line: 6 },
      { id: 'D1', kind: 'intent', title: 'Desktop app', status: 'accepted', date: '2026-10-13', path: 'spec/01_intent/intent.md', line: 8 },
      { id: 'D2', kind: 'intent', title: 'Old', status: 'superseded', date: null, path: 'spec/01_intent/intent.md', line: 9 },
    ]);
    expect(register.files).toEqual([{ path: 'spec/03_design/architecture.md', adrCount: 2 }]);
    expect(register.nextAdrId).toBe('ADR-003');

    const { results } = await client.query('elements.search', { projectId, query: 'log', kinds: ['uc'] });
    expect(results).toEqual([
      { id: 'UC-004', title: 'Log in', kind: 'architecture', type: 'uc', path: 'spec/03_design/architecture.md', line: 12 },
    ]);
    expect((await client.query('elements.search', { projectId, query: 'electron', kinds: ['decision'] })).results).toEqual([]);
  });
});

describe('US-249: decisions.newAdr', () => {
  it('AC-2/AC-4: returns the file text with the next ADR inserted and writes nothing', async () => {
    const { client, projectId, ws } = await setup();
    const path = 'spec/03_design/architecture.md';
    const before = readFileSync(join(ws, path), 'utf8');
    const result = await client.query('decisions.newAdr', { projectId, title: 'Use tabs' });
    if (!result.ok) throw new Error(result.reason);
    expect(result).toMatchObject({ id: 'ADR-003', path, hash: (await client.query('artifact.read', { projectId, path })).hash });
    const lines = result.text.split('\n');
    expect(lines[result.line - 1]).toBe('### ADR-003: Use tabs');
    expect(lines[result.line]).toMatch(/^\*\*Status\*\*: Proposed \(\d{4}-\d{2}-\d{2}\)$/);
    expect(lines[result.line + 7]).toBe('');
    expect(lines[result.line + 8]).toBe('### UC-004: Log in');
    expect(readFileSync(join(ws, path), 'utf8')).toBe(before);
  });

  it('AC-1: a chosen file; a file outside the specification is refused', async () => {
    const { client, projectId } = await setup();
    const chosen = await client.query('decisions.newAdr', { projectId, title: 'Intent ADR', path: 'spec/01_intent/intent.md' });
    expect(chosen).toMatchObject({ ok: true, id: 'ADR-003', path: 'spec/01_intent/intent.md' });
    expect(await client.query('decisions.newAdr', { projectId, title: 'X', path: 'src/x.md' })).toMatchObject({ ok: false });
  });
});

describe('US-250 AC-3: dashboard.get decisions', () => {
  it('returns ADR counts per status, the proposed ADRs and the latest ones from the index', async () => {
    const { client, projectId } = await setup();
    const { decisions } = await client.query('dashboard.get', { projectId });
    expect(decisions?.byStatus).toEqual({ proposed: 1, accepted: 1, deprecated: 0, superseded: 0, unknown: 0 });
    expect(decisions?.proposed.map((e) => e.id)).toEqual(['ADR-002']);
    expect(decisions?.latest.map((e) => e.id)).toEqual(['ADR-002', 'ADR-001']);
  });
});

describe('US-252 AC-1: decisions.forStory and stories.details.decisions', () => {
  it('lists decisions of the story, its epic and one hop with via', async () => {
    const { client, projectId } = await setup({
      'spec/02_requirements/functional_requirements.md':
        '---\nkind: requirements\n---\n# FR\n\n### FR-001: Desktop\nFollows D1 and ADR-001.\n',
      'spec/04_user_stories/EP-001-core.md': '---\nid: EP-001\ntitle: Core\nkind: epic\n---\n# EP-001: Core\n\nBuilt on ADR-002.\n',
      'spec/04_user_stories/US-001-shell.md':
        '---\nid: US-001\ntitle: Shell\nkind: story\nstatus: backlog\nepic: EP-001\n---\n## Description\nImplements FR-001.\n',
    });
    const { decisions } = await client.query('decisions.forStory', { projectId, storyId: 'US-001' });
    expect(decisions.map((d) => [d.id, d.status, d.via])).toEqual([
      ['ADR-002', 'proposed', 'EP-001'],
      ['ADR-001', 'accepted', 'FR-001'],
      ['D1', 'accepted', 'FR-001'],
    ]);
    const details = await client.query('stories.details', { projectId, storyId: 'US-001' });
    expect(details.decisions?.map((d) => d.id)).toEqual(['ADR-002', 'ADR-001', 'D1']);
  });
});
