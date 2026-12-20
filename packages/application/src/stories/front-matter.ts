// SPDX-License-Identifier: Apache-2.0
// Edits the YAML front-matter of a Markdown artifact in place, preserving comments, formatting and the body.
import { parseDocument, stringify, type Document } from 'yaml';

export class FrontMatterError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FrontMatterError';
  }
}

export function editFrontMatter(content: string, mutate: (doc: Document) => void): string {
  const text = content.replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) throw new FrontMatterError('The file has no front-matter.');
  const end = text.indexOf('\n---', 4);
  if (end < 0) throw new FrontMatterError('The front-matter is not closed with ---.');
  const doc = parseDocument(text.slice(4, end + 1));
  if (doc.errors.length > 0) throw new FrontMatterError(`Invalid front-matter: ${doc.errors[0]!.message}`);
  mutate(doc);
  const closingLineEnd = text.indexOf('\n', end + 1);
  const body = closingLineEnd < 0 ? '' : text.slice(closingLineEnd + 1);
  return `---\n${doc.toString()}---\n${body}`;
}

/** A key's new value: a text, flag or list of texts (a flow sequence); `null` removes the key; `undefined` leaves it alone. */
export type FrontMatterValue = string | boolean | readonly string[] | null | undefined;

const text = (value: string | boolean): string =>
  typeof value === 'boolean' ? String(value) : stringify(value, { lineWidth: 0 }).trimEnd();
const scalar = (value: string | boolean | readonly string[]): string =>
  typeof value === 'object' ? `[${value.map(text).join(', ')}]` : text(value);
const keyLine = (key: string) => new RegExp(`^${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*:(.*)$`);
/** Lines that belong to a block value: indented lines and sequence items. */
const CONTINUATION = /^(?:[ \t]+\S|-(?:\s|$))/;

/**
 * US-180 (FR-157, ADR-037 (4)): sets or removes front-matter keys by replacing, inserting or deleting only their lines.
 * Every other byte — line endings, comments, key order, quoting, the body — stays as it is. A file without front
 * matter gets a minimal one only when a key is written.
 */
export function setFrontMatterKeys(content: string, changes: Record<string, FrontMatterValue>): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const entries = Object.entries(changes).filter((e): e is [string, string | boolean | readonly string[] | null] => e[1] !== undefined);
  const lines = content.split(eol);
  if (lines[0] !== '---') {
    const written = entries.filter((e): e is [string, string | boolean | readonly string[]] => e[1] !== null);
    if (written.length === 0) return content;
    return ['---', ...written.map(([k, v]) => `${k}: ${scalar(v)}`), '---', content].join(eol);
  }
  const close = lines.indexOf('---', 1);
  if (close < 0) throw new FrontMatterError('The front-matter is not closed with ---.');
  const front = lines.slice(1, close);
  for (const [key, value] of entries) {
    const start = front.findIndex((l) => keyLine(key).test(l));
    if (start < 0) {
      if (value !== null) front.push(`${key}: ${scalar(value)}`);
      continue;
    }
    // An inline value is one line; an empty or block-indicator value owns the indented lines below it.
    const inline = keyLine(key)
      .exec(front[start]!)![1]!
      .replace(/\s+#.*$/, '')
      .trim();
    let end = start + 1;
    if (inline === '' || /^[|>][+-]?\d?$/.test(inline)) {
      while (end < front.length && CONTINUATION.test(front[end]!)) end += 1;
    }
    front.splice(start, end - start, ...(value === null ? [] : [`${key}: ${scalar(value)}`]));
  }
  return [lines[0], ...front, ...lines.slice(close)].join(eol);
}

/** SpecForge's own format: the front matter names the artifact `kind:` (imported files do not, D43). */
export function isOwnFormat(content: string): boolean {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  if (lines[0] !== '---') return false;
  const close = lines.indexOf('---', 1);
  return lines.slice(1, close < 0 ? undefined : close).some((l) => /^kind\s*:/.test(l));
}

const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;

/** The line range of the section under the heading `title` (any level, case-insensitive): heading … before the next heading of the same or a higher level. */
function sectionRange(lines: string[], title: string): { start: number; end: number } | null {
  const want = title.trim().toLowerCase();
  const start = lines.findIndex((l) => HEADING.exec(l)?.[2]?.toLowerCase() === want);
  if (start < 0) return null;
  const level = HEADING.exec(lines[start]!)![1]!.length;
  let end = start + 1;
  while (end < lines.length) {
    const m = HEADING.exec(lines[end]!);
    if (m && m[1]!.length <= level) break;
    end += 1;
  }
  return { start, end };
}

/** US-187 (FR-162): the text of a section (without its heading and surrounding blank lines); null when absent. */
export function sectionText(content: string, title: string): string | null {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(eol);
  const range = sectionRange(lines, title);
  if (!range) return null;
  const body = lines.slice(range.start + 1, range.end);
  while (body.length > 0 && body[0]!.trim() === '') body.shift();
  while (body.length > 0 && body.at(-1)!.trim() === '') body.pop();
  return body.join(eol);
}

/**
 * US-187 (FR-162, ADR-037 7c): removes a section — its heading and every line up to the next heading of the same or a
 * higher level (subsections included); every other byte stays. A section at the end leaves the file's last newline.
 */
export function removeSection(content: string, title: string): string {
  const eol = content.includes('\r\n') ? '\r\n' : '\n';
  const lines = content.split(eol);
  const range = sectionRange(lines, title);
  if (!range) return content;
  const kept = [...lines.slice(0, range.start), ...lines.slice(range.end)];
  // At the end of the file: keep exactly one trailing newline (the blank line before the heading becomes it).
  if (range.end === lines.length) {
    while (kept.length > 1 && kept.at(-1) === '' && kept.at(-2) === '') kept.pop();
    if (kept.at(-1) !== '') kept.push('');
  }
  return kept.join(eol);
}
