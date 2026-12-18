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

describe('US-198 (FR-171, D46): a count row outside the project’s vocabulary goes when it drops to 0', () => {
  const vocabulary = (value: string) => ['ready for development', 'blocked', 'done'].includes(value);
  const withInserted = backlog
    .replace('| blocked | 14 |', '| blocked | 13 |')
    .replace('| done | 2 |', '| done | 2 |\r\n| in progress | 1 |')
    .replace('| L | blocked |', '| L | in progress |');

  it('AC-1: the row is removed in a two-column count table; the row of the new value is added or counted', () => {
    const out = updateIndexTables(withInserted, { storyId: 'US-003', from: 'in progress', to: 'review' }, { vocabulary })!;
    expect(out).toBe(
      withInserted
        .replace('| in progress | 1 |\r\n', '')
        .replace('| L | in progress |', '| L | review |')
        .replace('| done | 2 |', '| done | 2 |\r\n| review | 1 |'),
    );
  });

  it('AC-2: the project’s own values stay at 0; without a vocabulary every row stays (as before)', () => {
    const own = updateIndexTables(
      backlog.replace('| blocked | 14 |', '| blocked | 1 |'),
      { storyId: 'US-003', from: 'blocked', to: 'done' },
      { vocabulary },
    )!;
    expect(own).toContain('| blocked | 0 |');
    const plain = updateIndexTables(withInserted, { storyId: 'US-003', from: 'in progress', to: 'done' })!;
    expect(plain).toContain('| in progress | 0 |');
  });

  it('AC-3: count columns inside wider tables keep their 0 rows', () => {
    const readme = [
      '| ID | Status |',
      '|----|--------|',
      '| US-003 | review |',
      '',
      '| Size | Count | | Status | Count |',
      '|---|---|---|---|---|',
      '| S | 1 | | review | 1 |',
      '',
    ].join('\n');
    expect(updateIndexTables(readme, { storyId: 'US-003', from: 'review', to: 'done' }, { vocabulary })).toContain(
      '| S | 1 | | review | 0 |',
    );
  });
});

describe('US-202 (FR-175, D47): wide count tables get a row for a new value and lose it at 0', () => {
  const vocabulary = (value: string) => ['ready for development', 'blocked', 'done'].includes(value);
  const readme = [
    '| ID | Status |',
    '|----|--------|',
    '| [US-017](US-017-x.md) | ready for development |',
    '',
    '| Größe | Anzahl | | Status | Anzahl |',
    '|---|---|---|---|---|',
    '| XS | 2 | | ready for development | 3 |',
    '| S | 12 | | blocked | 21 |',
    '| M | 10 | | done | 2 |',
    '| L | 2 | | **Gesamt** | **26** |',
    '',
  ].join('\n');

  it('AC-1: a missing value gets a row with only Status and Count filled, before the row holding the total', () => {
    const out = updateIndexTables(readme, { storyId: 'US-017', from: 'ready for development', to: 'in progress' }, { vocabulary })!;
    expect(out.split('\n').slice(6, 11)).toEqual([
      '| XS | 2 | | ready for development | 2 |',
      '| S | 12 | | blocked | 21 |',
      '| M | 10 | | done | 2 |',
      '|  |  | | in progress | 1 |',
      '| L | 2 | | **Gesamt** | **26** |',
    ]);
  });

  it('AC-2: that row goes again at 0 (all other cells empty, value not the project’s); rows with other cells stay', () => {
    const inProgress = updateIndexTables(readme, { storyId: 'US-017', from: 'ready for development', to: 'in progress' }, { vocabulary })!;
    const review = updateIndexTables(inProgress, { storyId: 'US-017', from: 'in progress', to: 'review' }, { vocabulary })!;
    expect(review).not.toContain('in progress');
    expect(review).toContain('|  |  | | review | 1 |\n| L | 2 |');
    const done = updateIndexTables(review, { storyId: 'US-017', from: 'review', to: 'done' }, { vocabulary })!;
    expect(done.split('\n').slice(6, 10)).toEqual([
      '| XS | 2 | | ready for development | 2 |',
      '| S | 12 | | blocked | 21 |',
      '| M | 10 | | done | 3 |',
      '| L | 2 | | **Gesamt** | **26** |',
    ]);
  });
});
