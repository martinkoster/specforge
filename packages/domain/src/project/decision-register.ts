// SPDX-License-Identifier: Apache-2.0
// Decision register (US-247, D53, FR-200, ADR-041): status of architecture decisions (`ADR-n` headings) and the rows of
// the intent's decisions table (`| Dn | Title (date) | … |`). Pure parsing; the indexer stores the results per element.

export type DecisionStatus = 'proposed' | 'accepted' | 'deprecated' | 'superseded' | 'unknown';
export type DecisionKind = 'adr' | 'intent';

export const DECISION_STATUSES: readonly DecisionStatus[] = ['proposed', 'accepted', 'deprecated', 'superseded', 'unknown'];

const STATUS_LINE = /^\s*(?:\*\*)?Status(?:\*\*)?\s*:\s*(?:\*\*)?\s*(.*)$/i;
const DATE = /\b(\d{4}-\d{2}-\d{2})\b/;
const STATUS_WORD = /^\**\s*(proposed|accepted|deprecated|superseded)\b/i;

/** The status and date of an ADR from the lines of its section (first `Status:` line wins). */
export function adrStatus(lines: readonly string[]): { status: DecisionStatus; date: string | null } {
  for (const line of lines) {
    const m = STATUS_LINE.exec(line);
    if (!m) continue;
    const value = m[1]!.trim();
    const word = STATUS_WORD.exec(value)?.[1]?.toLowerCase() as DecisionStatus | undefined;
    return { status: word ?? 'unknown', date: DATE.exec(value)?.[1] ?? null };
  }
  return { status: 'unknown', date: null };
}

const ROW = /^\s*\|\s*(D\d{1,3})\s*\|\s*([^|]*?)\s*\|(.*)$/;
const TITLE_DATE = /^(.*?)\s*\((\d{4}-\d{2}-\d{2})\)\s*$/;

/** A row of the intent's decisions table, or null for any other line. */
export function intentDecisionRow(
  line: string,
): { id: string; title: string; date: string | null; status: Exclude<DecisionStatus, 'proposed' | 'unknown'> } | null {
  const m = ROW.exec(line);
  if (!m || m[2] === '') return null;
  const dated = TITLE_DATE.exec(m[2]!);
  const rest = `${m[2]} ${m[3]}`;
  const status = /\[DEPRECATED\]/i.test(rest) ? 'deprecated' : /\b(?:superseded|replaced) by\b/i.test(rest) ? 'superseded' : 'accepted';
  return { id: m[1]!, title: (dated ? dated[1]! : m[2]!).trim(), date: dated?.[2] ?? null, status };
}

export interface DecisionElementRow {
  id: string;
  /** Element type: `adr` or `decision` (intent decision). */
  type: string;
  title: string;
  path: string;
  line: number | null;
  status: string | null;
  date: string | null;
}

export interface DecisionEntry {
  id: string;
  kind: DecisionKind;
  title: string;
  status: DecisionStatus;
  date: string | null;
  path: string;
  line: number | null;
}

const number = (id: string) => Number(/\d+$/.exec(id)?.[0] ?? 0);
const asStatus = (value: string | null): DecisionStatus =>
  DECISION_STATUSES.includes(value as DecisionStatus) ? (value as DecisionStatus) : 'unknown';

/** Register entries: ADRs first, then intent decisions, each in number order. */
export function decisionRegister(rows: readonly DecisionElementRow[]): DecisionEntry[] {
  return rows
    .filter((r) => r.type === 'adr' || r.type === 'decision')
    .map((r): DecisionEntry => ({
      id: r.id,
      kind: r.type === 'adr' ? 'adr' : 'intent',
      title: r.title,
      status: asStatus(r.status),
      date: r.date,
      path: r.path,
      line: r.line,
    }))
    .sort((a, b) => (a.kind === b.kind ? number(a.id) - number(b.id) : a.kind === 'adr' ? -1 : 1));
}

/** The next free ADR id across `ids` (deprecated ADRs count), padded to the width in use (at least 3). */
export function nextAdrId(ids: readonly string[]): string {
  let highest = 0;
  let width = 3;
  for (const id of ids) {
    const digits = /^ADR-(\d+)$/.exec(id)?.[1];
    if (!digits) continue;
    highest = Math.max(highest, Number(digits));
    width = Math.max(width, digits.length);
  }
  return `ADR-${String(highest + 1).padStart(width, '0')}`;
}

const ADR_HEADING = /^(#{1,6})\s+ADR-\d+\s*:/;
const HEADING = /^(#{1,6})\s/;
const FENCE = /^\s*(```|~~~)/;
const LOG_HEADER = /^\s*\|\s*ADR\s*\|/i;
const LOG_ROW = /^\s*\|\s*ADR-\d+\s*\|/;

export interface NewAdr {
  id: string;
  title: string;
  /** `YYYY-MM-DD`, shown as *Proposed (date)*. */
  date: string;
}

/**
 * US-249 (FR-201): the file text with a new ADR from the template after the file's last ADR section (at its heading
 * level; at the end with `###` when the file has none) and a row in the file's ADR decision log table, if it has one.
 * Line endings are kept; `line` is the 1-based line of the new heading.
 */
export function insertAdr(text: string, adr: NewAdr): { text: string; line: number } {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  const eof = lines.length > 1 && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length;

  let last = -1;
  let level = 3;
  let log = -1;
  let inFence = false;
  for (let i = 0; i < eof; i++) {
    const line = lines[i]!;
    if (FENCE.test(line)) inFence = !inFence;
    if (inFence) continue;
    const heading = ADR_HEADING.exec(line);
    if (heading) {
      last = i;
      level = heading[1]!.length;
    }
    if (log < 0 && LOG_HEADER.test(line)) log = i;
  }

  // The last ADR section ends before the next heading of its level or higher.
  let end = eof;
  if (last >= 0) {
    for (let j = last + 1; j < eof; j++) {
      const heading = HEADING.exec(lines[j]!);
      if (heading && heading[1]!.length <= level) {
        end = j;
        break;
      }
    }
  }
  const template = [
    `${'#'.repeat(level)} ${adr.id}: ${adr.title}`,
    `**Status**: Proposed (${adr.date})`,
    '**Context**:',
    '**Decision**:',
    '**Alternatives**:',
    '-',
    '**Consequences**:',
    '-',
  ];
  const before = end > 0 && lines[end - 1] !== '' ? [''] : [];
  const after = end < eof ? [''] : [];
  lines.splice(end, 0, ...before, ...template, ...after);
  let line = end + before.length + 1;

  if (log >= 0 && log < end) {
    const columns = lines[log]!.split('|').length - 2;
    let row = log + 1;
    for (let k = log + 2; k < lines.length && lines[k]!.trim().startsWith('|'); k++) if (LOG_ROW.test(lines[k]!)) row = k;
    const cells = [adr.id, adr.title, 'Proposed', ...Array<string>(Math.max(0, columns - 3)).fill('')].slice(0, Math.max(columns, 1));
    lines.splice(row + 1, 0, `| ${cells.join(' | ')} |`);
    line += 1;
  }
  return { text: lines.join(eol), line };
}

export interface DecisionSummary {
  byStatus: Record<DecisionStatus, number>;
  proposed: DecisionEntry[];
  /** The three ADRs with the highest numbers, newest first. */
  latest: DecisionEntry[];
}

/** US-250 (FR-202): the dashboard's *Architecture decisions* — ADRs only; null before the design phase. */
export function decisionSummary(entries: readonly DecisionEntry[], designPhase: boolean): DecisionSummary | null {
  if (!designPhase) return null;
  const adrs = entries.filter((e) => e.kind === 'adr');
  const byStatus = Object.fromEntries(DECISION_STATUSES.map((s) => [s, 0])) as Record<DecisionStatus, number>;
  for (const e of adrs) byStatus[e.status] += 1;
  return {
    byStatus,
    proposed: adrs.filter((e) => e.status === 'proposed'),
    latest: [...adrs].sort((a, b) => number(b.id) - number(a.id)).slice(0, 3),
  };
}
