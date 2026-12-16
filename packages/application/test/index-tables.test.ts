// SPDX-License-Identifier: Apache-2.0
// US-194 (FR-167, D45): the story's status in the specification's index tables follows SpecForge's status writes.
import { describe, expect, it } from 'vitest';
import { updateIndexTables } from '../src/index.js';

const backlog = [
  '# Backlog',
  '',
  '| Status | Count |',
  '|--------|-------|',
  '| ready for development | 0 |',
  '| blocked | 14 |',
  '| done | 2 |',
  '| **Total** | **16** |',
  '',
  '| ID | Title | Epic | Size | Status |',
  '|----|-------|------|------|--------|',
  '| US-002 | Boot | plattform | L | done |',
  '| US-003 | Backend-Pakete | modularisierung | L | blocked |',
  '| US-030 | Other US-003 mention | x | S | blocked |',
  '',
].join('\r\n');

describe('US-194 AC-1/AC-2: status cell and Status / Count rows', () => {
  it('changes the story row and moves one count from the old to the new value; nothing else', () => {
    const out = updateIndexTables(backlog, { storyId: 'US-003', from: 'blocked', to: 'ready for development' })!;
    const changed = out.split('\r\n').filter((l, i) => l !== backlog.split('\r\n')[i]);
    expect(changed).toEqual([
      '| ready for development | 1 |',
      '| blocked | 13 |',
      '| US-003 | Backend-Pakete | modularisierung | L | ready for development |',
    ]);
    expect(out.split('\r\n')).toHaveLength(backlog.split('\r\n').length);
  });

  it('linked ids and a combined size/status count table (pmd README)', () => {
    const readme = [
      '| ID | Titel | Größe | Status |',
      '|----|-------|-------|--------|',
      '| [US-003](US-003-backend.md) | Backend | L | blocked |',
      '',
      '| Größe | Anzahl | | Status | Anzahl |',
      '|---|---|---|---|---|',
      '| XS | 1 | | ready for development | 0 |',
      '| S | 6 | | blocked | 14 |',
      '| L | 2 | | **Gesamt** | **16** |',
      '',
    ].join('\n');
    const out = updateIndexTables(readme, { storyId: 'US-003', from: 'blocked', to: 'ready for development' })!;
    expect(out).toContain('| [US-003](US-003-backend.md) | Backend | L | ready for development |');
    expect(out).toContain('| XS | 1 | | ready for development | 1 |');
    expect(out).toContain('| S | 6 | | blocked | 13 |');
    expect(out).toContain('| L | 2 | | **Gesamt** | **16** |');
  });

  it('adds a missing value row before the total of a two-column count table', () => {
    const out = updateIndexTables(backlog, { storyId: 'US-003', from: 'blocked', to: 'backlog' })!;
    expect(out).toContain('| done | 2 |\r\n| backlog | 1 |\r\n| **Total** | **16** |');
  });
});

describe('US-194 AC-3: only cells that held the old value; no rows → no write', () => {
  it('leaves a row whose cell holds another value and returns null without changes', () => {
    expect(updateIndexTables(backlog, { storyId: 'US-002', from: 'blocked', to: 'ready for development' })).toBeNull();
    expect(updateIndexTables('# Notes\n\nUS-003 is next.\n', { storyId: 'US-003', from: 'blocked', to: 'done' })).toBeNull();
    expect(updateIndexTables(backlog, { storyId: 'US-003', from: 'blocked', to: 'blocked' })).toBeNull();
  });
});
