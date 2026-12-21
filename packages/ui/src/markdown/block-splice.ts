// SPDX-License-Identifier: Apache-2.0
// Block-level splice (US-215, FR-185, ADR-039 (3)): a rendered editor serialises the whole document in its own style;
// only the top-level blocks the user changed are written back into the original text — every unchanged block, the text
// between unchanged blocks and the front matter keep their original bytes.
import type { Root, RootContent } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkParse from 'remark-parse';
import { unified } from 'unified';

export interface TopLevelBlock {
  type: string;
  start: number;
  end: number;
  /** Normalised structure without positions: equal fingerprints mean the same content. */
  fingerprint: string;
  node: RootContent;
}

const parser = unified().use(remarkParse).use(remarkGfm);

/** Splits a leading YAML front matter block (`---` … `---`) off; both parts keep their bytes. */
export function splitFrontMatter(text: string): { frontMatter: string; body: string } {
  const match = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/.exec(text);
  return match ? { frontMatter: match[0], body: text.slice(match[0].length) } : { frontMatter: '', body: text };
}

/** The line ending the text predominantly uses. */
export function lineEndingOf(text: string): '\n' | '\r\n' {
  const crlf = text.split('\r\n').length - 1;
  const lf = text.split('\n').length - 1 - crlf;
  return crlf > lf ? '\r\n' : '\n';
}

/** Structure of a node without positions; line endings normalised and table rows padded to the header width. */
function normalised(node: unknown, width?: number): unknown {
  if (Array.isArray(node)) return node.map((n) => normalised(n, width));
  if (typeof node === 'string') return node.replace(/\r\n/g, '\n');
  if (!node || typeof node !== 'object') return node;
  const entries = Object.entries(node).filter(([k]) => k !== 'position');
  const record = Object.fromEntries(entries) as Record<string, unknown>;
  if (record.type === 'table' && Array.isArray(record.children)) {
    const header = (record.children[0] as { children?: unknown[] } | undefined)?.children?.length ?? 0;
    return { ...record, children: (record.children as unknown[]).map((row) => normalised(row, header)) };
  }
  if (record.type === 'tableRow' && Array.isArray(record.children) && width !== undefined) {
    const cells = record.children.map((c) => normalised(c));
    while (cells.length < width) cells.push({ type: 'tableCell', children: [] });
    return { ...record, children: cells };
  }
  return Object.fromEntries(entries.map(([k, v]) => [k, normalised(v)]));
}

/** Fingerprint of a node: its normalised structure without positions. */
export const fingerprintOf = (node: RootContent): string => JSON.stringify(normalised(node));

/** The last parsed texts: a splice parses the original (the previous edit) and the edit; only the edit is new. */
const parsed = new Map<string, TopLevelBlock[]>();
const PARSE_CACHE_SIZE = 4;

/** The top-level blocks of a Markdown text with their byte offsets (cached for the last few texts; do not mutate). */
export function topLevelBlocks(markdown: string): TopLevelBlock[] {
  const cached = parsed.get(markdown);
  if (cached) return cached;
  const blocks = parseBlocks(markdown);
  parsed.set(markdown, blocks);
  if (parsed.size > PARSE_CACHE_SIZE) parsed.delete(parsed.keys().next().value!);
  return blocks;
}

function parseBlocks(markdown: string): TopLevelBlock[] {
  const tree = parser.parse(markdown) as Root;
  return tree.children.flatMap((child: RootContent) => {
    const start = child.position?.start.offset;
    const end = child.position?.end.offset;
    if (start === undefined || end === undefined) return [];
    return [{ type: child.type, start, end, fingerprint: fingerprintOf(child), node: child }];
  });
}

/** Pairs of equal fingerprints (original index, edited index) in order: longest common subsequence. */
function matchFingerprints(a: readonly string[], b: readonly string[]): Array<[number, number]> {
  const n = a.length;
  const m = b.length;
  const lcs: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const pairs: Array<[number, number]> = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (lcs[i + 1]![j]! >= lcs[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

const withLineEnding = (text: string, eol: string) => (eol === '\n' ? text.replace(/\r\n/g, '\n') : text.replace(/\r?\n/g, '\r\n'));

interface Part {
  start: number;
  end: number;
  fingerprint: string;
}

/**
 * Splices parts (blocks, table rows, list items) of `edited` into `original`: matched parts keep their original bytes
 * and the original text between consecutive matched parts; changed and new parts come from `edited` in `eol`.
 * `replace(j)` may supply an original part index whose text is spliced further (`inner`).
 */
function spliceParts(
  original: string,
  before: readonly Part[],
  edited: string,
  after: readonly Part[],
  eol: string,
  separatorOf: (j: number) => string,
  inner?: (i: number, j: number) => string | null,
): string {
  const originalOf = new Map(
    matchFingerprints(
      before.map((p) => p.fingerprint),
      after.map((p) => p.fingerprint),
    ).map(([i, j]) => [j, i]),
  );
  // Changed parts between the same matched neighbours, as many as before: replaced in order, so each may be spliced
  // inside (`inner` decides whether their structure allows it).
  const replaced = new Map<number, number>();
  if (inner) {
    let lastI = -1;
    let lastJ = -1;
    for (let j = 0; j <= after.length; j++) {
      const i = j < after.length ? originalOf.get(j) : before.length;
      if (i === undefined) continue;
      if (j - lastJ === i - lastI) for (let k = 1; k < j - lastJ; k++) replaced.set(lastJ + k, lastI + k);
      lastI = i;
      lastJ = j;
    }
  }
  // Gap k lies between original parts k and k + 1. Each is copied at most once: the gap after a table's header row
  // holds its delimiter row, which a new row right after the header must not duplicate.
  const usedGaps = new Set<number>();
  const gap = (k: number) => {
    if (k < 0 || k + 1 >= before.length || usedGaps.has(k)) return null;
    usedGaps.add(k);
    return original.slice(before[k]!.end, before[k + 1]!.start);
  };
  const gapAfter = (i: number) => gap(i);
  const gapBefore = (i: number) => gap(i - 1);
  let out = '';
  let previous: number | undefined | null = null; // null: nothing written yet; undefined: a changed/new part
  after.forEach((part, j) => {
    let i = originalOf.get(j);
    let text: string | null = i !== undefined ? original.slice(before[i]!.start, before[i]!.end) : null;
    const candidate = replaced.get(j);
    if (text === null && candidate !== undefined) {
      text = inner!(candidate, j);
      if (text !== null) i = candidate;
    }
    if (previous !== null) {
      const between = previous !== undefined ? gapAfter(previous) : i !== undefined ? gapBefore(i) : null;
      out += between ?? separatorOf(j);
    }
    out += text ?? withLineEnding(edited.slice(part.start, part.end), eol);
    previous = i;
  });
  return out;
}

type Parent = { children: Array<{ position?: { start: { offset?: number }; end: { offset?: number } } }> };

/** The children of a table or list as parts, or null when they lack offsets. */
function childParts(node: RootContent): Part[] | null {
  const width = node.type === 'table' ? (node.children[0]?.children.length ?? 0) : undefined;
  const parts: Part[] = [];
  for (const child of (node as unknown as Parent).children) {
    const start = child.position?.start.offset;
    const end = child.position?.end.offset;
    if (start === undefined || end === undefined) return null;
    parts.push({ start, end, fingerprint: JSON.stringify(normalised(child, width)) });
  }
  return parts;
}

/**
 * A changed table or list replaced 1:1: only its changed rows / items are written (US-221 AC-1). Null when the
 * structure differs (another kind, column count or alignment), so the whole block is written.
 */
function spliceInside(original: string, a: TopLevelBlock, edited: string, b: TopLevelBlock, eol: string): string | null {
  if (a.type !== b.type || (a.type !== 'table' && a.type !== 'list')) return null;
  if (a.node.type === 'table' && b.node.type === 'table') {
    if (JSON.stringify(a.node.align ?? []) !== JSON.stringify(b.node.align ?? [])) return null;
    if ((a.node.children[0]?.children.length ?? 0) !== (b.node.children[0]?.children.length ?? 0)) return null;
  }
  if (a.node.type === 'list' && b.node.type === 'list' && (a.node.ordered !== b.node.ordered || a.node.spread !== b.node.spread))
    return null;
  const before = childParts(a.node);
  const after = childParts(b.node);
  if (!before || !after || before.length === 0 || after.length === 0) return null;
  const inner = spliceParts(original, before, edited, after, eol, (j) =>
    withLineEnding(edited.slice(after[j - 1]!.end, after[j]!.start), eol),
  );
  return original.slice(a.start, before[0]!.start) + inner + original.slice(before[before.length - 1]!.end, a.end);
}

/**
 * Writes `edited` (a whole document as a rendered editor serialised it) back into `original`: unchanged blocks are
 * copied from `original` with the text between them; changed and new blocks come from `edited` in the original's line
 * ending; deleted blocks disappear with their separating blank line. `spliceBlocks(x, x) === x`.
 */
export function spliceBlocks(original: string, edited: string): string {
  const before = topLevelBlocks(original);
  const after = topLevelBlocks(edited);
  const eol = lineEndingOf(original);
  if (after.length === 0) return before.length === 0 ? original : '';
  // Text before the first and after the last block (leading blank lines, the final line ending) stays as it was.
  const lead = before.length > 0 ? original.slice(0, before[0]!.start) : '';
  const tail = before.length > 0 ? original.slice(before[before.length - 1]!.end) : eol;
  const body = spliceParts(
    original,
    before,
    edited,
    after,
    eol,
    () => eol + eol,
    (i, j) => spliceInside(original, before[i]!, edited, after[j]!, eol),
  );
  return lead + body + tail;
}

/** {@link spliceBlocks} for a whole file: the front matter is kept verbatim, `editedBody` replaces the body. */
export function spliceDocument(originalFile: string, editedBody: string): string {
  const { frontMatter, body } = splitFrontMatter(originalFile);
  return frontMatter + spliceBlocks(body, editedBody);
}

export interface StringifyStyle {
  bullet: '-' | '*' | '+';
  emphasis: '*' | '_';
  strong: '*' | '_';
  fence: '`' | '~';
}

/** remark-stringify options following the file's predominant style, so changed blocks look like their neighbours. */
export function stringifyOptions(markdown: string): StringifyStyle {
  const count = (re: RegExp) => (markdown.match(re) ?? []).length;
  const bullets = { '-': count(/^[ \t]*- /gm), '*': count(/^[ \t]*\* /gm), '+': count(/^[ \t]*\+ /gm) };
  const bullet = (Object.entries(bullets) as Array<[StringifyStyle['bullet'], number]>).reduce(
    (best, e) => (e[1] > best[1] ? e : best),
    ['-', 0],
  )[0];
  const strongUnderscore = count(/__[^_\s][^_]*__/g);
  const strongStar = count(/\*\*[^*\s][^*]*\*\*/g);
  const emUnderscore = count(/(?<![_\w])_[^_\s][^_]*_(?![_\w])/g);
  const emStar = count(/(?<![*\w])\*[^*\s][^*]*\*(?![*\w])/g) - bullets['*'];
  return {
    bullet,
    emphasis: emUnderscore > Math.max(0, emStar) ? '_' : '*',
    strong: strongUnderscore > strongStar ? '_' : '*',
    fence: count(/^~~~/gm) > count(/^```/gm) ? '~' : '`',
  };
}
