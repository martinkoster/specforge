// SPDX-License-Identifier: Apache-2.0
// US-247 (D53, FR-200): parsing decision status and intent decisions; the register order.
import { describe, expect, it } from 'vitest';
import { adrStatus, decisionRegister, decisionSummary, insertAdr, intentDecisionRow, nextAdrId, type DecisionEntry } from '../src/index.js';

describe('US-247 decision register parsing', () => {
  it('AC-2: reads the ADR status and date from the **Status** line', () => {
    expect(adrStatus(['**Status**: Accepted (2026-12-21, implements intent D53)', '**Context**: …'])).toEqual({
      status: 'accepted',
      date: '2026-12-21',
    });
    expect(adrStatus(['', 'Status: Proposed'])).toEqual({ status: 'proposed', date: null });
    expect(adrStatus(['**Status:** **Deprecated** — replaced'])).toEqual({ status: 'deprecated', date: null });
    expect(adrStatus(['**Status**: Superseded by ADR-012 (2026-11-01)'])).toEqual({ status: 'superseded', date: '2026-11-01' });
    expect(adrStatus(['**Status**: Draft'])).toEqual({ status: 'unknown', date: null });
    expect(adrStatus(['No status here'])).toEqual({ status: 'unknown', date: null });
  });

  it('AC-3: rows of the intent decisions table become decisions with title, date and status', () => {
    expect(intentDecisionRow('| D52 | Square corners (2026-12-20) | Boxes are **not rounded**. | Replaces D25. |')).toEqual({
      id: 'D52',
      title: 'Square corners',
      date: '2026-12-20',
      status: 'accepted',
    });
    expect(intentDecisionRow('| D7 | Old idea | Superseded by D9. | |')).toMatchObject({ id: 'D7', status: 'superseded', date: null });
    expect(intentDecisionRow('| D8 | [DEPRECATED] Something | x |')).toMatchObject({ id: 'D8', status: 'deprecated' });
    expect(intentDecisionRow('| D9 | Replaced choice | Replaced by D12 on 2026-11-02 |')).toMatchObject({ status: 'superseded' });
    expect(intentDecisionRow('| # | Decision | Rationale |')).toBeNull();
    expect(intentDecisionRow('Text with D52 in it')).toBeNull();
    expect(intentDecisionRow('| D53 |  |')).toBeNull();
  });

  it('AC-4: the register lists ADRs then intent decisions, each by number', () => {
    const entries = decisionRegister([
      { id: 'D10', type: 'decision', title: 'Ten', path: 'i.md', line: 9, status: 'accepted', date: null },
      { id: 'ADR-010', type: 'adr', title: 'Ten', path: 'c4.md', line: 90, status: 'accepted', date: null },
      { id: 'D2', type: 'decision', title: 'Two', path: 'i.md', line: 3, status: null, date: '2026-01-02' },
      { id: 'ADR-002', type: 'adr', title: 'Two', path: 'c4.md', line: 20, status: 'proposed', date: null },
    ]);
    expect(entries.map((e) => [e.id, e.kind, e.status])).toEqual([
      ['ADR-002', 'adr', 'proposed'],
      ['ADR-010', 'adr', 'accepted'],
      ['D2', 'intent', 'unknown'],
      ['D10', 'intent', 'accepted'],
    ]);
    expect(entries[2]).toMatchObject({ path: 'i.md', line: 3, date: '2026-01-02' });
  });

  it('the next ADR number counts every ADR and keeps the width', () => {
    expect(nextAdrId(['ADR-001', 'ADR-040', 'ADR-007'])).toBe('ADR-041');
    expect(nextAdrId([])).toBe('ADR-001');
    expect(nextAdrId(['ADR-9'])).toBe('ADR-010');
  });
});

describe('US-249 AC-2: insertAdr', () => {
  const file = [
    '# Architecture',
    '',
    '## Decisions',
    '',
    '| ADR | Decision | Status |',
    '|---|---|---|',
    '| ADR-001 | One | Accepted |',
    '| ADR-002 | Two | Deprecated |',
    '',
    '### ADR-001: One',
    '**Status**: Accepted',
    '**Context**: c',
    '',
    '### ADR-002: Two',
    '**Status**: Deprecated',
    '',
    '## Glossary',
    'Words.',
    '',
  ].join('\n');

  it('inserts the template after the last ADR section and a row into the decision log', () => {
    const result = insertAdr(file, { id: 'ADR-003', title: 'Three', date: '2026-12-21' });
    const lines = result.text.split('\n');
    expect(lines[result.line - 1]).toBe('### ADR-003: Three');
    expect(lines.slice(result.line - 1, result.line + 9)).toEqual([
      '### ADR-003: Three',
      '**Status**: Proposed (2026-12-21)',
      '**Context**:',
      '**Decision**:',
      '**Alternatives**:',
      '-',
      '**Consequences**:',
      '-',
      '',
      '## Glossary',
    ]);
    expect(lines[8]).toBe('| ADR-003 | Three | Proposed |');
    expect(lines[7]).toBe('| ADR-002 | Two | Deprecated |');
    expect(adrStatus(lines.slice(result.line))).toEqual({ status: 'proposed', date: '2026-12-21' });
    // Everything else is unchanged.
    expect(result.text.replace(/\| ADR-003[^\n]*\n/, '').replace(/### ADR-003[\s\S]*?\n\n(?=## Glossary)/, '')).toBe(file);
  });

  it('appends at the end without ADRs or a log table, keeps CRLF line endings and uses the heading level in use', () => {
    const plain = insertAdr('# Design\r\nText.\r\n', { id: 'ADR-001', title: 'First', date: '2026-12-21' });
    expect(plain.text).toBe(
      '# Design\r\nText.\r\n\r\n### ADR-001: First\r\n**Status**: Proposed (2026-12-21)\r\n**Context**:\r\n**Decision**:\r\n**Alternatives**:\r\n-\r\n**Consequences**:\r\n-\r\n',
    );
    expect(plain.line).toBe(4);

    const level2 = insertAdr('## ADR-7: Seven\nBody\n', { id: 'ADR-008', title: 'Eight', date: '2026-12-21' });
    expect(level2.text.split('\n')[level2.line - 1]).toBe('## ADR-008: Eight');
    expect(level2.text.startsWith('## ADR-7: Seven\nBody\n\n## ADR-008: Eight\n')).toBe(true);
  });
});

describe('US-250 AC-3: decisionSummary', () => {
  const adr = (n: number, status: DecisionEntry['status']): DecisionEntry => ({
    id: `ADR-00${n}`,
    kind: 'adr',
    title: `T${n}`,
    status,
    date: null,
    path: 'c4.md',
    line: n,
  });
  it('counts ADRs per status, lists the proposed ones and the three latest; null before the design phase', () => {
    const entries: DecisionEntry[] = [
      adr(1, 'accepted'),
      adr(2, 'proposed'),
      adr(3, 'deprecated'),
      adr(4, 'accepted'),
      adr(5, 'proposed'),
      { id: 'D1', kind: 'intent', title: 'x', status: 'accepted', date: null, path: 'i.md', line: 1 },
    ];
    const summary = decisionSummary(entries, true);
    expect(summary).toEqual({
      byStatus: { proposed: 2, accepted: 2, deprecated: 1, superseded: 0, unknown: 0 },
      proposed: [entries[1], entries[4]],
      latest: [entries[4], entries[3], entries[2]],
    });
    expect(decisionSummary(entries, false)).toBeNull();
  });
});
