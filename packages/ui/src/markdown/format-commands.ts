// SPDX-License-Identifier: Apache-2.0
// Formatting command layer (D51, FR-189 – FR-193, ADR-040 (1), ui_design_concept.md §8.9): one definition per toolbar
// action (label, Lucide icon, shortcut, group) and the pure Source transforms (US-230) — plain text in, text and
// selection out, no DOM. The rendered (Milkdown) commands live in `rendered-commands.ts` inside the lazy editor chunk.
import {
  ArrowDown,
  ArrowUp,
  AtSign,
  Bold,
  Code,
  Hash,
  Image,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link,
  List,
  ListOrdered,
  ListPlus,
  ListTodo,
  Redo2,
  RemoveFormatting,
  SeparatorHorizontal,
  SquareCode,
  Strikethrough,
  Table,
  TextQuote,
  Trash2,
  Undo2,
  type LucideIcon,
} from 'lucide-react';

export type BlockType = 'paragraph' | 'h1' | 'h2' | 'h3' | 'h4';

export type FormatCommandId =
  | BlockType
  | 'bold'
  | 'italic'
  | 'strike'
  | 'code'
  | 'link'
  | 'clear'
  | 'bulletList'
  | 'orderedList'
  | 'taskList'
  | 'outdent'
  | 'indent'
  | 'quote'
  | 'codeBlock'
  | 'hr'
  | 'table'
  | 'image'
  | 'sectionInsert'
  | 'sectionUp'
  | 'sectionDown'
  | 'sectionDelete'
  | 'nextId'
  | 'reference'
  | 'insertText'
  | 'undo'
  | 'redo';

export type FormatGroup = 'text' | 'lists' | 'blocks' | 'insert' | 'sections' | 'elements' | 'history';

export interface FormatCommand {
  id: FormatCommandId;
  label: string;
  icon: LucideIcon;
  group: FormatGroup;
  /** ProseMirror-style key (`Mod-b`); shown in the tooltip. */
  shortcut?: string;
}

/** The toolbar buttons in their order (the block-type select is separate). */
export const FORMAT_COMMANDS: readonly FormatCommand[] = [
  { id: 'bold', label: 'Bold', icon: Bold, group: 'text', shortcut: 'Mod-b' },
  { id: 'italic', label: 'Italic', icon: Italic, group: 'text', shortcut: 'Mod-i' },
  { id: 'strike', label: 'Strikethrough', icon: Strikethrough, group: 'text', shortcut: 'Mod-Alt-x' },
  { id: 'code', label: 'Inline code', icon: Code, group: 'text', shortcut: 'Mod-e' },
  { id: 'link', label: 'Link', icon: Link, group: 'text', shortcut: 'Mod-k' },
  { id: 'clear', label: 'Clear formatting', icon: RemoveFormatting, group: 'text' },
  { id: 'bulletList', label: 'Bullet list', icon: List, group: 'lists', shortcut: 'Mod-Alt-8' },
  { id: 'orderedList', label: 'Numbered list', icon: ListOrdered, group: 'lists', shortcut: 'Mod-Alt-7' },
  { id: 'taskList', label: 'Task list', icon: ListTodo, group: 'lists' },
  { id: 'outdent', label: 'Outdent', icon: IndentDecrease, group: 'lists', shortcut: 'Shift-Tab' },
  { id: 'indent', label: 'Indent', icon: IndentIncrease, group: 'lists', shortcut: 'Tab' },
  { id: 'quote', label: 'Quote', icon: TextQuote, group: 'blocks', shortcut: 'Mod-Shift-b' },
  { id: 'codeBlock', label: 'Code block', icon: SquareCode, group: 'blocks', shortcut: 'Mod-Alt-c' },
  { id: 'hr', label: 'Horizontal rule', icon: SeparatorHorizontal, group: 'blocks' },
  { id: 'table', label: 'Table', icon: Table, group: 'insert' },
  { id: 'image', label: 'Image', icon: Image, group: 'insert' },
  { id: 'sectionInsert', label: 'Insert section', icon: ListPlus, group: 'sections' },
  { id: 'sectionUp', label: 'Move section up', icon: ArrowUp, group: 'sections' },
  { id: 'sectionDown', label: 'Move section down', icon: ArrowDown, group: 'sections' },
  { id: 'sectionDelete', label: 'Delete section', icon: Trash2, group: 'sections' },
  { id: 'nextId', label: 'Next ID', icon: Hash, group: 'elements' },
  { id: 'reference', label: 'Reference', icon: AtSign, group: 'elements' },
  { id: 'undo', label: 'Undo', icon: Undo2, group: 'history', shortcut: 'Mod-z' },
  { id: 'redo', label: 'Redo', icon: Redo2, group: 'history', shortcut: 'Mod-y' },
];

export const BLOCK_TYPES: readonly { id: BlockType; label: string }[] = [
  { id: 'paragraph', label: 'Normal' },
  { id: 'h1', label: 'Heading 1' },
  { id: 'h2', label: 'Heading 2' },
  { id: 'h3', label: 'Heading 3' },
  { id: 'h4', label: 'Heading 4' },
];

export function formatCommand(id: FormatCommandId): FormatCommand {
  const command = FORMAT_COMMANDS.find((c) => c.id === id);
  if (!command) throw new Error(`Unknown format command ${id}`);
  return command;
}

/** `Mod-Alt-x` → `Ctrl+Alt+X` (or `⌘⌥X` on macOS). */
export function shortcutLabel(shortcut: string, mac: boolean): string {
  const parts = shortcut.split('-');
  const key = parts.pop()!;
  const name = key.length === 1 ? key.toUpperCase() : key;
  if (mac) {
    const symbols: Record<string, string> = { Mod: '⌘', Alt: '⌥', Shift: '⇧', Ctrl: '⌃' };
    return parts.map((p) => symbols[p] ?? p).join('') + (name === 'Tab' ? '⇥' : name);
  }
  return [...parts.map((p) => (p === 'Mod' ? 'Ctrl' : p)), name].join('+');
}

/** Tooltip text *Label (Shortcut)* (US-228 AC-2). */
export function tooltipText(command: FormatCommand, mac: boolean): string {
  return command.shortcut ? `${command.label} (${shortcutLabel(command.shortcut, mac)})` : command.label;
}

export const isMac = (): boolean => typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform || navigator.userAgent);

// ---------------------------------------------------------------------------------------------------------------------
// Source transforms (US-230)

export interface SourceEdit {
  text: string;
  from: number;
  to: number;
}

export interface SourceArgs {
  language?: string;
  url?: string;
  rows?: number;
  cols?: number;
  alt?: string;
  path?: string;
  insert?: string;
}

const INLINE_MARKERS: Partial<Record<FormatCommandId, { marker: string; placeholder: string }>> = {
  bold: { marker: '**', placeholder: 'bold text' },
  italic: { marker: '*', placeholder: 'italic text' },
  strike: { marker: '~~', placeholder: 'struck text' },
  code: { marker: '`', placeholder: 'code' },
};

const HEADING = /^(#{1,6}) /;
const TASK = /^(\s*)[-*+] \[[ xX]\] /;
const BULLET = /^(\s*)[-*+] (?!\[[ xX]\] )/;
const ORDERED = /^(\s*)\d+[.)] /;
const QUOTE = /^> ?/;

type LineKind = 'bulletList' | 'orderedList' | 'taskList' | 'quote';

/** Start and end offsets of the lines covered by the selection (a selection ending at a line start excludes it). */
function lineRange(text: string, from: number, to: number): { start: number; end: number } {
  const start = text.lastIndexOf('\n', from - 1) + 1;
  const last = to > from && text[to - 1] === '\n' ? to - 1 : to;
  const next = text.indexOf('\n', last);
  return { start, end: next < 0 ? text.length : next };
}

function replaceLines(text: string, from: number, to: number, map: (line: string, index: number) => string): SourceEdit {
  const { start, end } = lineRange(text, from, to);
  const replaced = text
    .slice(start, end)
    .split('\n')
    .map((line, i) => map(line, i))
    .join('\n');
  return { text: text.slice(0, start) + replaced + text.slice(end), from: start, to: start + replaced.length };
}

const listPrefix = (line: string) => TASK.exec(line) ?? BULLET.exec(line) ?? ORDERED.exec(line);
const stripList = (line: string) => {
  const m = listPrefix(line);
  return m ? m[1] + line.slice(m[0].length) : line;
};

function lineKindOf(line: string): LineKind | null {
  if (TASK.test(line)) return 'taskList';
  if (BULLET.test(line)) return 'bulletList';
  if (ORDERED.test(line)) return 'orderedList';
  if (QUOTE.test(line)) return 'quote';
  return null;
}

function toggleLines(text: string, from: number, to: number, kind: LineKind): SourceEdit {
  const { start, end } = lineRange(text, from, to);
  const lines = text.slice(start, end).split('\n');
  const filled = lines.filter((l) => l.trim() !== '');
  const all = filled.length > 0 && filled.every((l) => lineKindOf(l) === kind);
  let n = 0;
  return replaceLines(text, from, to, (line) => {
    if (line.trim() === '' && lines.length > 1) return line;
    if (all) return kind === 'quote' ? line.replace(QUOTE, '') : stripList(line);
    if (kind === 'quote') return `> ${line}`;
    const bare = stripList(line);
    const indent = /^\s*/.exec(bare)![0];
    const prefix = kind === 'bulletList' ? '- ' : kind === 'taskList' ? '- [ ] ' : `${++n}. `;
    return indent + prefix + bare.slice(indent.length);
  });
}

function setBlockType(text: string, from: number, to: number, block: BlockType): SourceEdit {
  return replaceLines(text, from, to, (line) => {
    const bare = stripList(line.replace(HEADING, ''));
    return block === 'paragraph' ? bare : `${'#'.repeat(Number(block.slice(1)))} ${bare}`;
  });
}

const WORD = /[\p{L}\p{N}_-]/u;

/** Number of consecutive `marker` characters ending at `at` (backwards) or starting at `at` (forwards). */
function run(text: string, at: number, char: string, backwards: boolean): number {
  let n = 0;
  while (backwards ? text[at - 1 - n] === char : text[at + n] === char) n++;
  return n;
}

/** Whether `[from, to)` is wrapped exactly by `marker` (a single `*` must not be part of `**`, three are bold+italic). */
function wrappedBy(text: string, from: number, to: number, marker: string): boolean {
  if (text.slice(from - marker.length, from) !== marker || text.slice(to, to + marker.length) !== marker) return false;
  if (marker !== '*') return true;
  const odd = (n: number) => n % 2 === 1;
  return odd(run(text, from, '*', true)) && odd(run(text, to, '*', false));
}

function toggleInline(text: string, from: number, to: number, marker: string, placeholder: string): SourceEdit {
  if (from === to) {
    let start = from;
    let end = to;
    while (start > 0 && WORD.test(text[start - 1]!)) start--;
    while (end < text.length && WORD.test(text[end]!)) end++;
    if (start === end) {
      const inserted = marker + placeholder + marker;
      return {
        text: text.slice(0, from) + inserted + text.slice(to),
        from: from + marker.length,
        to: from + marker.length + placeholder.length,
      };
    }
    from = start;
    to = end;
  }
  const m = marker.length;
  if (wrappedBy(text, from, to, marker)) {
    return { text: text.slice(0, from - m) + text.slice(from, to) + text.slice(to + m), from: from - m, to: to - m };
  }
  const selected = text.slice(from, to);
  if (selected.length > 2 * m && selected.startsWith(marker) && selected.endsWith(marker)) {
    const inner = selected.slice(m, -m);
    return { text: text.slice(0, from) + inner + text.slice(to), from, to: from + inner.length };
  }
  return { text: text.slice(0, from) + marker + selected + marker + text.slice(to), from: from + m, to: to + m };
}

function insertAt(text: string, at: number, insert: string, select?: { from: number; to: number }): SourceEdit {
  return {
    text: text.slice(0, at) + insert + text.slice(at),
    from: at + (select?.from ?? insert.length),
    to: at + (select?.to ?? insert.length),
  };
}

/** A GFM table with a header row: `rows` counts the header, `cols` the columns. */
export function tableMarkdown(rows: number, cols: number): string {
  const cells = (make: (c: number) => string) => `| ${Array.from({ length: cols }, (_, c) => make(c)).join(' | ')} |\n`;
  return (
    cells((c) => `Column ${c + 1}`) + cells(() => '---') + Array.from({ length: Math.max(1, rows - 1) }, () => cells(() => '')).join('')
  );
}

/** Inserts a block on its own line(s) at the end of the cursor's line (blank lines around it). */
function insertBlock(text: string, at: number, block: string): SourceEdit {
  const lineEnd = text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at);
  const lineStart = text.lastIndexOf('\n', at - 1) + 1;
  const emptyLine = text.slice(lineStart, lineEnd).trim() === '';
  const position = emptyLine ? lineStart : lineEnd;
  const before = emptyLine ? '' : '\n\n';
  return insertAt(text, position, before + block, { from: before.length, to: before.length + block.length });
}

/** Applies a toolbar action to Source text; null = not applicable here (e.g. indent outside a list). */
export function sourceCommand(
  id: FormatCommandId,
  text: string,
  selection: { from: number; to: number },
  args: SourceArgs,
): SourceEdit | null {
  const { from, to } = selection;
  const inline = INLINE_MARKERS[id];
  if (inline) return toggleInline(text, from, to, inline.marker, inline.placeholder);
  switch (id) {
    case 'paragraph':
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
      return setBlockType(text, from, to, id);
    case 'bulletList':
    case 'orderedList':
    case 'taskList':
    case 'quote':
      return toggleLines(text, from, to, id);
    case 'indent':
    case 'outdent': {
      const { start, end } = lineRange(text, from, to);
      const lines = text.slice(start, end).split('\n');
      if (!lines.every((l) => l.trim() === '' || listPrefix(l))) return null;
      return replaceLines(text, from, to, (line) =>
        line.trim() === '' ? line : id === 'indent' ? `  ${line}` : line.replace(/^ {1,2}/, ''),
      );
    }
    case 'codeBlock': {
      const { start, end } = lineRange(text, from, to);
      const body = text.slice(start, end);
      const fenced = `\`\`\`${args.language ?? ''}\n${body}\n\`\`\``;
      return { text: text.slice(0, start) + fenced + text.slice(end), from: start, to: start + fenced.length };
    }
    case 'hr': {
      const lineEnd = text.indexOf('\n', to) < 0 ? text.length : text.indexOf('\n', to);
      return insertAt(text, lineEnd, '\n\n---\n');
    }
    case 'link': {
      if (!args.url) return null;
      const label = text.slice(from, to) || 'link text';
      const link = `[${label}](${args.url})`;
      return { text: text.slice(0, from) + link + text.slice(to), from, to: from + link.length };
    }
    case 'clear': {
      const cleaned = text.slice(from, to).replace(/\*\*|~~|`|\*/g, '');
      return { text: text.slice(0, from) + cleaned + text.slice(to), from, to: from + cleaned.length };
    }
    case 'table':
      return insertBlock(text, from, tableMarkdown(args.rows ?? 2, args.cols ?? 2));
    case 'image':
      return { ...insertAt(text, from, `![${args.alt ?? ''}](${args.path ?? ''})`) };
    case 'insertText':
      return insertAt(text, from, args.insert ?? '');
    default:
      return null;
  }
}

export interface SourceState {
  active: Set<FormatCommandId>;
  block: BlockType;
  inList: boolean;
}

/** Active formats at the cursor (US-230 AC-2): inline markers open on the cursor's line, the line's block kind. */
export function sourceState(text: string, from: number, to: number): SourceState {
  const lineStart = text.lastIndexOf('\n', from - 1) + 1;
  const lineEnd = text.indexOf('\n', from) < 0 ? text.length : text.indexOf('\n', from);
  const line = text.slice(lineStart, lineEnd);
  const before = text.slice(lineStart, from);
  const after = text.slice(to, lineEnd);
  const active = new Set<FormatCommandId>();
  const count = (s: string, marker: string) => s.split(marker).length - 1;
  const open = (marker: string, strip: (s: string) => string = (s) => s) =>
    count(strip(before), marker) % 2 === 1 && count(strip(after), marker) > 0;
  // Inline code first: markers inside code spans do not count.
  if (open('`')) active.add('code');
  else {
    if (open('**')) active.add('bold');
    if (open('*', (s) => s.replace(/\*\*/g, ''))) active.add('italic');
    if (open('~~')) active.add('strike');
  }
  const heading = HEADING.exec(line);
  const level = heading ? heading[1]!.length : 0;
  const block: BlockType = level >= 1 && level <= 4 ? (`h${level}` as BlockType) : 'paragraph';
  const kind = lineKindOf(line);
  if (kind) active.add(kind);
  return { active, block, inList: listPrefix(line) !== null };
}

/** The smallest single replacement that turns `before` into `after` (one CodeMirror change), or null if equal. */
export function minimalChange(before: string, after: string): { from: number; to: number; insert: string } | null {
  if (before === after) return null;
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < before.length - start && end < after.length - start && before[before.length - 1 - end] === after[after.length - 1 - end])
    end++;
  return { from: start, to: before.length - end, insert: after.slice(start, after.length - end) };
}
