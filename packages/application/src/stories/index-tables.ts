// SPDX-License-Identifier: Apache-2.0
// US-194 (FR-167, D45): when SpecForge writes an imported story's status, the specification's index files (README,
// backlog) follow — the story's row in a table with a *Status* column and the matching *Status / Count* rows. Only cells
// that held the old value change; padding of untouched cells and the line endings stay as they were.

export interface StatusChange {
  storyId: string;
  /** The status value the story file held before the write. */
  from: string;
  /** The status value written. */
  to: string;
}

const COUNT_HEADER = /^(count|anzahl|number|anz\.?)$/;
const TOTAL = /^(total|gesamt|summe|sum)$/;
const ID_HEADER = /^(id|story|stories)$/;
const SEPARATOR = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

/** Cell text without emphasis or a Markdown link around it, lower-cased. */
const normalise = (cell: string) =>
  cell
    .trim()
    .replace(/^\[([^\]]*)\]\([^)]*\)$/, '$1')
    .replace(/^\*\*(.*)\*\*$/, '$1')
    .replace(/^`(.*)`$/, '$1')
    .trim()
    .toLowerCase();

interface Row {
  index: number;
  /** The segments between the pipes, with their padding. */
  cells: string[];
  lead: string;
  tail: string;
}

function parseRow(line: string, index: number): Row {
  const match = /^(\s*\|)(.*?)(\|\s*)$/.exec(line);
  if (!match) return { index, cells: line.split('|'), lead: '', tail: '' };
  return { index, lead: match[1]!, cells: match[2]!.split('|'), tail: match[3]! };
}

const render = (row: Row) => `${row.lead}${row.cells.join('|')}${row.tail}`;

/** Replaces the trimmed text of a cell, keeping its padding. */
function setCell(row: Row, column: number, text: string): void {
  const cell = row.cells[column]!;
  const lead = /^\s*/.exec(cell)![0];
  const tail = /\s*$/.exec(cell.slice(lead.length))![0];
  row.cells[column] = `${lead}${text}${tail || (lead ? ' ' : '')}`;
}

interface Table {
  header: Row;
  rows: Row[];
}

function tables(lines: readonly string[]): Table[] {
  const found: Table[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i]!.trimStart().startsWith('|') || !SEPARATOR.test(lines[i + 1] ?? '')) continue;
    const header = parseRow(lines[i]!, i);
    const rows: Row[] = [];
    let j = i + 2;
    for (; j < lines.length && lines[j]!.trimStart().startsWith('|'); j++) rows.push(parseRow(lines[j]!, j));
    found.push({ header, rows });
    i = j - 1;
  }
  return found;
}

export interface IndexTableOptions {
  /**
   * US-198 (FR-171, D46): values of the project's own vocabulary. A *Status / Count* row holding only its value and count
   * (two-column table, or the other cells empty — US-202) whose value is not one of them is removed when its count drops
   * to 0 (SpecForge added it for a word of its own). Without it every row stays.
   */
  vocabulary?: (value: string) => boolean;
}

/** The changed file text, or null when no row of the story held the old value. */
export function updateIndexTables(content: string, change: StatusChange, options: IndexTableOptions = {}): string | null {
  const from = change.from.trim().toLowerCase();
  if (from === change.to.trim().toLowerCase()) return null;
  const crlf = content.includes('\r\n');
  const lines = content.split(/\r?\n/);
  const id = change.storyId.toLowerCase();
  const changed = new Map<number, string>();
  const inserted: { after: number; line: string }[] = [];
  const removed = new Set<number>();
  const found = tables(lines);

  for (const { header, rows } of found) {
    const heads = header.cells.map(normalise);
    const status = heads.indexOf('status');
    if (status < 0) continue;
    const idColumn = Math.max(
      heads.findIndex((h) => ID_HEADER.test(h)),
      0,
    );
    for (const row of rows) {
      if (normalise(row.cells[idColumn] ?? '') !== id || normalise(row.cells[status] ?? '') !== from) continue;
      setCell(row, status, change.to);
      changed.set(row.index, render(row));
    }
  }
  if (changed.size === 0) return null;

  for (const { header, rows } of found) {
    const heads = header.cells.map(normalise);
    heads.forEach((head, status) => {
      if (head !== 'status' || !COUNT_HEADER.test(heads[status + 1] ?? '')) return;
      const count = status + 1;
      const value = (row: Row) => normalise(row.cells[status] ?? '');
      /** A row holding only this value and its count (a two-column table, or the other cells empty — US-202). */
      const onlyCount = (row: Row) => row.cells.every((cell, i) => i === status || i === count || cell.trim() === '');
      const bump = (row: Row, delta: number) => {
        const n = Number.parseInt((row.cells[count] ?? '').trim(), 10);
        if (Number.isNaN(n)) return;
        const next = Math.max(0, n + delta);
        if (next === 0 && onlyCount(row) && options.vocabulary && !options.vocabulary(value(row))) {
          removed.add(row.index);
          return;
        }
        setCell(row, count, String(next));
        changed.set(row.index, render(row));
      };
      const old = rows.find((r) => value(r) === from);
      const target = rows.find((r) => value(r) === change.to.trim().toLowerCase());
      if (old) bump(old, -1);
      if (target) bump(target, 1);
      else if (rows.length > 0) {
        const total = rows.findIndex((r) => TOTAL.test(value(r)));
        const before = total >= 0 ? rows[total]! : undefined;
        // US-202 (FR-175): in a wider table only Status and Count are filled; the other cells stay empty.
        const template = parseRow(render(rows[0]!), -1);
        template.cells.forEach((cell, i) => {
          if (i !== status && i !== count && cell.trim() !== '') setCell(template, i, '');
        });
        setCell(template, status, change.to);
        setCell(template, count, '1');
        inserted.push({ after: before ? before.index - 1 : rows.at(-1)!.index, line: render(template) });
      }
    });
  }

  const out: string[] = [];
  lines.forEach((line, i) => {
    if (!removed.has(i)) out.push(changed.get(i) ?? line);
    for (const extra of inserted.filter((x) => x.after === i)) out.push(extra.line);
  });
  return out.join(crlf ? '\r\n' : '\n');
}
