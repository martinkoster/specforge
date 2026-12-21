// SPDX-License-Identifier: Apache-2.0
// US-247 (D53, migration 53): decision status, date and heading line per element; the reopen fast path re-reads every
// file once after the upgrade.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ParsedArtifact } from '@specforge/application';
import { afterEach, describe, expect, it } from 'vitest';
import { IndexRepository, MIGRATIONS, ProjectRepository, openDatabase, rebuildIndex, type OpenDatabase } from '../src/index.js';

const opened: OpenDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

async function setup() {
  const db = openDatabase({ dir: mkdtempSync(join(tmpdir(), 'sf-dec-')) });
  opened.push(db);
  await new ProjectRepository(db.db).create({ id: 'p1', name: 'P', workspacePath: '/ws', vcsMode: 'git', baseBranch: 'main' });
  return { db, index: new IndexRepository(db.sqlite) };
}

const design: ParsedArtifact = {
  kind: 'design',
  approval: 'approved',
  elements: [
    { id: 'ADR-002', type: 'adr', title: 'Kysely', anchor: 'adr-002', line: 20, decisionStatus: 'proposed', decisionDate: null },
    { id: 'ADR-001', type: 'adr', title: 'Electron', anchor: 'adr-001', line: 6, decisionStatus: 'accepted', decisionDate: '2026-10-13' },
    { id: 'UC-001', type: 'uc', title: 'Log in', anchor: 'uc-001', line: 40 },
  ],
  links: [],
  dependencies: [],
};

const intent: ParsedArtifact = {
  kind: 'intent',
  approval: 'approved',
  elements: [
    { id: 'D1', type: 'decision', title: 'Electron', anchor: null, line: 5, decisionStatus: 'accepted', decisionDate: '2026-10-13' },
  ],
  links: [],
  dependencies: [],
};

describe('US-247: decisions in the index', () => {
  it('AC-1: migration 53 adds the columns, and the rebuild DDL has them too', async () => {
    const { db } = await setup();
    expect(MIGRATIONS.at(-1)).toMatchObject({ version: 53, name: 'decision_register' });
    const columns = () => (db.sqlite.prepare('pragma table_info(element)').all() as { name: string }[]).map((c) => c.name);
    expect(columns()).toEqual(expect.arrayContaining(['line', 'decision_status', 'decision_date']));
    rebuildIndex(db.sqlite);
    expect(columns()).toEqual(expect.arrayContaining(['line', 'decision_status', 'decision_date']));
  });

  it('AC-1: the upgrade forgets the file stamps so the next open re-reads every file once', async () => {
    const { db, index } = await setup();
    index.save('p1', 'spec/03_design/c4.md', 'h', design);
    index.setStamp('p1', 'spec/03_design/c4.md', { size: 10, mtimeMs: 20 });
    expect(index.stamps('p1').size).toBe(1);
    db.sqlite.exec(
      MIGRATIONS.find((m) => m.version === 53)!
        .sql.split(';')
        .filter((s) => /update artifact/.test(s))[0]!,
    );
    expect(index.stamps('p1').size).toBe(0);
  });

  it('AC-2/AC-4: decision elements come back with status, date, line and path; search results carry the line', async () => {
    const { index } = await setup();
    index.save('p1', 'spec/03_design/c4.md', 'h', design);
    index.save('p1', 'spec/01_intent/intent.md', 'h2', intent);
    expect(index.decisionElements('p1')).toEqual([
      { id: 'ADR-001', type: 'adr', title: 'Electron', path: 'spec/03_design/c4.md', line: 6, status: 'accepted', date: '2026-10-13' },
      { id: 'ADR-002', type: 'adr', title: 'Kysely', path: 'spec/03_design/c4.md', line: 20, status: 'proposed', date: null },
      { id: 'D1', type: 'decision', title: 'Electron', path: 'spec/01_intent/intent.md', line: 5, status: 'accepted', date: '2026-10-13' },
    ]);
    expect(index.elementPaths('p1').find((e) => e.id === 'UC-001')).toEqual({
      id: 'UC-001',
      path: 'spec/03_design/c4.md',
      title: 'Log in',
      type: 'uc',
      line: 40,
    });
  });
});
