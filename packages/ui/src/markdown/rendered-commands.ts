// SPDX-License-Identifier: Apache-2.0
// Toolbar commands of the rendered editor (D51, US-228, US-229, US-231, US-233 – US-235, ADR-040 (1)): each toolbar
// action as one Milkdown / ProseMirror transaction, closed in the history so it is one undo step (US-228 AC-5), and
// the toolbar state at the cursor (active formats, block type, disabled actions with their reason).
import { commandsCtx, editorViewCtx, type Editor } from '@milkdown/core';
import {
  createCodeBlockCommand,
  insertHrCommand,
  insertImageCommand,
  liftListItemCommand,
  removeLinkCommand,
  sinkListItemCommand,
  toggleBlockquoteCommand,
  toggleBulletListCommand,
  toggleEmphasisCommand,
  toggleInlineCodeCommand,
  toggleLinkCommand,
  toggleOrderedListCommand,
  toggleStrongCommand,
  turnIntoTextCommand,
  updateLinkCommand,
  wrapInHeadingCommand,
} from '@milkdown/preset-commonmark';
import { toggleStrikethroughCommand, toggleTaskListCommand } from '@milkdown/preset-gfm';
import { closeHistory, redo, redoDepth, undo, undoDepth } from '@milkdown/prose/history';
import { Fragment, type Mark, type MarkType, type Node } from '@milkdown/prose/model';
import { Selection, TextSelection, type EditorState, type Transaction } from '@milkdown/prose/state';
import { isInTable } from '@milkdown/prose/tables';
import type { EditorView } from '@milkdown/prose/view';
import type { BlockType, FormatCommandId, SourceArgs } from './format-commands.js';
import { insertionIndex, movedOrder, presentHeadings, sectionAt, siblingSection } from './sections.js';

/** Milkdown's context, as `editor.action` passes it. */
type Ctx = Parameters<Parameters<Editor['action']>[0]>[0];

export interface FormatState {
  active: ReadonlySet<FormatCommandId>;
  /** The block type at the cursor; null where the select does not apply (e.g. a code block). */
  block: BlockType | null;
  /** Unavailable actions with the reason shown in the tooltip. */
  disabled: ReadonlyMap<FormatCommandId, string>;
  /** The link at the cursor (its URL), if any. */
  link: string | null;
  /** The document's headings, normalised (section insertion: present or missing). */
  headings: ReadonlySet<string>;
}

export interface RenderedArgs extends SourceArgs {
  /** Section insertion: the required sections in skill order and the level of the inserted heading. */
  order?: string[];
  heading?: string;
  level?: number;
  /** Placeholder paragraph of an inserted section. */
  placeholder?: string;
  /** Link: remove it instead of setting a URL. */
  remove?: boolean;
}

/** Whether a mark of `type` covers the selection (or is stored / present at an empty cursor). */
function markActive(state: EditorState, type: MarkType | undefined): boolean {
  if (!type) return false;
  const { from, to, empty, $from } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks ?? $from.marks());
  return state.doc.rangeHasMark(from, to, type);
}

/** The top-level blocks: heading level (null = no heading) and text. */
function topLevel(doc: Node): { levels: (number | null)[]; texts: string[] } {
  const levels: (number | null)[] = [];
  const texts: string[] = [];
  doc.forEach((node) => {
    levels.push(node.type.name === 'heading' ? Number(node.attrs.level) : null);
    texts.push(node.textContent);
  });
  return { levels, texts };
}

/** Index of the top-level block holding the cursor. */
const blockIndex = (state: EditorState) => state.selection.$from.index(0);

function listContext(state: EditorState): { inList: boolean; kind: 'bullet' | 'ordered' | null; task: boolean } {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) {
    const node = $from.node(depth);
    if (node.type.name === 'list_item') {
      const list = $from.node(depth - 1);
      return { inList: true, kind: list.type.name === 'ordered_list' ? 'ordered' : 'bullet', task: node.attrs.checked != null };
    }
  }
  return { inList: false, kind: null, task: false };
}

function inNode(state: EditorState, name: string): boolean {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth > 0; depth--) if ($from.node(depth).type.name === name) return true;
  return false;
}

function linkAt(state: EditorState): Mark | null {
  const type = state.schema.marks.link;
  if (!type) return null;
  const { $from, from, to } = state.selection;
  let found: Mark | null = (state.storedMarks ?? $from.marks()).find((m) => m.type === type) ?? null;
  if (!found && from !== to) state.doc.nodesBetween(from, to, (n) => void (found ??= type.isInSet(n.marks) ?? null));
  return found;
}

export function renderedFormatState(view: EditorView): FormatState {
  const { state } = view;
  const marks = state.schema.marks;
  const active = new Set<FormatCommandId>();
  const disabled = new Map<FormatCommandId, string>();
  const code = state.selection.$from.parent.type.name === 'code_block';
  if (markActive(state, marks.strong)) active.add('bold');
  if (markActive(state, marks.emphasis)) active.add('italic');
  if (markActive(state, marks.strike_through)) active.add('strike');
  if (markActive(state, marks.inlineCode)) active.add('code');
  const link = linkAt(state);
  if (link) active.add('link');
  const list = listContext(state);
  if (list.task) active.add('taskList');
  else if (list.kind === 'bullet') active.add('bulletList');
  else if (list.kind === 'ordered') active.add('orderedList');
  if (inNode(state, 'blockquote')) active.add('quote');
  if (code) active.add('codeBlock');

  const parent = state.selection.$from.parent;
  const level = parent.type.name === 'heading' ? Number(parent.attrs.level) : 0;
  const block: BlockType | null =
    parent.type.name === 'paragraph' ? 'paragraph' : level >= 1 && level <= 4 ? (`h${level}` as BlockType) : null;

  if (code)
    for (const id of ['bold', 'italic', 'strike', 'code', 'link', 'clear'] as const) disabled.set(id, 'Not available in a code block');
  if (!link && state.selection.empty && !code) disabled.set('link', 'Select the text to link');
  if (!list.inList) {
    disabled.set('indent', 'Only inside a list');
    disabled.set('outdent', 'Only inside a list');
  }
  if (isInTable(state)) disabled.set('table', 'The cursor is already in a table');
  if (undoDepth(state) === 0) disabled.set('undo', 'Nothing to undo');
  if (redoDepth(state) === 0) disabled.set('redo', 'Nothing to redo');

  const { levels, texts } = topLevel(state.doc);
  const section = sectionAt(levels, blockIndex(state));
  if (!section) {
    for (const id of ['sectionUp', 'sectionDown', 'sectionDelete'] as const) disabled.set(id, 'Place the cursor in a section');
  } else {
    if (!siblingSection(levels, section, 'up')) disabled.set('sectionUp', 'No section of the same level above');
    if (!siblingSection(levels, section, 'down')) disabled.set('sectionDown', 'No section of the same level below');
  }
  return { active, block, disabled, link: link ? String(link.attrs.href ?? '') : null, headings: presentHeadings(levels, texts) };
}

/** Runs a Milkdown command (one transaction). */
function call<T>(ctx: Ctx, command: { key: unknown }, payload?: T): boolean {
  return ctx.get(commandsCtx).call(command.key as never, payload as never);
}

function dispatchClosed(view: EditorView, tr: Transaction): true {
  view.dispatch(closeHistory(tr).scrollIntoView());
  return true;
}

function moveSection(view: EditorView, direction: 'up' | 'down'): boolean {
  const { state } = view;
  const { levels } = topLevel(state.doc);
  const section = sectionAt(levels, blockIndex(state));
  const neighbour = section && siblingSection(levels, section, direction);
  if (!section || !neighbour) return false;
  const blocks: Node[] = [];
  state.doc.forEach((node) => blocks.push(node));
  const order = movedOrder(blocks.length, section, neighbour);
  const from = Math.min(section.start, neighbour.start);
  const to = Math.max(section.end, neighbour.end);
  const offset = (index: number) => blocks.slice(0, index).reduce((sum, b) => sum + b.nodeSize, 0);
  // The cursor's offset inside the moved section is kept.
  const cursorInSection = state.selection.from - offset(section.start);
  const tr = state.tr.replaceWith(offset(from), offset(to), Fragment.fromArray(order.slice(from, to).map((i) => blocks[i]!)));
  const newStart = offset(from) + (direction === 'up' ? 0 : neighbourSize(blocks, neighbour));
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(newStart + cursorInSection, tr.doc.content.size))));
  return dispatchClosed(view, tr);
}

const neighbourSize = (blocks: Node[], range: { start: number; end: number }) =>
  blocks.slice(range.start, range.end).reduce((sum, b) => sum + b.nodeSize, 0);

function deleteSection(view: EditorView): boolean {
  const { state } = view;
  const { levels } = topLevel(state.doc);
  const section = sectionAt(levels, blockIndex(state));
  if (!section) return false;
  const blocks: Node[] = [];
  state.doc.forEach((node) => blocks.push(node));
  const start = neighbourSize(blocks, { start: 0, end: section.start });
  const end = start + neighbourSize(blocks, section);
  const tr = state.tr.delete(start, end);
  if (tr.doc.content.size === 0) tr.insert(0, state.schema.nodes.paragraph!.create());
  tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(start, tr.doc.content.size))));
  return dispatchClosed(view, tr);
}

/** Whether the section at the cursor has content besides its heading (deleting it asks first, US-234 AC-3). */
export function sectionHasContent(view: EditorView): boolean {
  const { levels, texts } = topLevel(view.state.doc);
  const section = sectionAt(levels, blockIndex(view.state));
  return !!section && texts.slice(section.start + 1, section.end).some((t) => t.trim() !== '');
}

function insertSection(view: EditorView, args: RenderedArgs): boolean {
  const { state } = view;
  const { heading: headingType, paragraph } = state.schema.nodes;
  if (!args.heading || !headingType || !paragraph) return false;
  const { levels, texts } = topLevel(state.doc);
  const index = insertionIndex(levels, texts, args.order ?? [args.heading], args.heading);
  const blocks: Node[] = [];
  state.doc.forEach((node) => blocks.push(node));
  const at = neighbourSize(blocks, { start: 0, end: index });
  const placeholder = args.placeholder ?? `Write the ${args.heading.toLowerCase()} here.`;
  const nodes = [
    headingType.create({ level: args.level ?? 2 }, state.schema.text(args.heading)),
    paragraph.create(null, state.schema.text(placeholder)),
  ];
  const tr = state.tr.insert(at, nodes);
  const textStart = at + nodes[0]!.nodeSize + 1;
  tr.setSelection(TextSelection.create(tr.doc, textStart, textStart + placeholder.length));
  return dispatchClosed(view, tr);
}

function setLink(ctx: Ctx, view: EditorView, args: RenderedArgs): boolean {
  if (args.remove) return call(ctx, removeLinkCommand);
  if (!args.url) return false;
  if (linkAt(view.state)) return call(ctx, updateLinkCommand, { href: args.url });
  return call(ctx, toggleLinkCommand, { href: args.url });
}

/**
 * Inserts a table (US-231 AC-1) as one transaction, the cursor in its first cell. Cells have no alignment — Milkdown's
 * own command uses `left`, which writes `:-` under every column (AC-3: alignment only where the user sets it).
 */
function insertTable(view: EditorView, args: RenderedArgs): boolean {
  const { state } = view;
  const nodes = state.schema.nodes;
  const { table, table_header_row: headerRow, table_row: row, table_header: header, table_cell: cell } = nodes;
  if (!table || !headerRow || !row || !header || !cell) return false;
  const cols = Math.max(1, args.cols ?? 2);
  const cells = (type: typeof cell) => Array.from({ length: cols }, () => type.createAndFill({ alignment: null })!);
  const rows = Array.from({ length: Math.max(2, args.rows ?? 2) }, (_, i) =>
    i === 0 ? headerRow.create(null, cells(header)) : row.create(null, cells(cell)),
  );
  const { from } = state.selection;
  const tr = state.tr.replaceSelectionWith(table.create(null, rows));
  const inside = Selection.findFrom(tr.doc.resolve(from), 1, true);
  if (inside) tr.setSelection(inside);
  return dispatchClosed(view, tr);
}

function clearFormatting(view: EditorView): boolean {
  const { from, to, empty } = view.state.selection;
  if (empty) return dispatchClosed(view, view.state.tr.setStoredMarks([]));
  return dispatchClosed(view, view.state.tr.removeMark(from, to));
}

function runCommand(ctx: Ctx, view: EditorView, id: FormatCommandId, args: RenderedArgs): boolean {
  switch (id) {
    case 'paragraph':
      return call(ctx, turnIntoTextCommand);
    case 'h1':
    case 'h2':
    case 'h3':
    case 'h4':
      return call(ctx, wrapInHeadingCommand, Number(id.slice(1)));
    case 'bold':
      return call(ctx, toggleStrongCommand);
    case 'italic':
      return call(ctx, toggleEmphasisCommand);
    case 'strike':
      return call(ctx, toggleStrikethroughCommand);
    case 'code':
      return call(ctx, toggleInlineCodeCommand);
    case 'link':
      return setLink(ctx, view, args);
    case 'clear':
      return clearFormatting(view);
    case 'bulletList':
      return call(ctx, toggleBulletListCommand);
    case 'orderedList':
      return call(ctx, toggleOrderedListCommand);
    case 'taskList':
      return call(ctx, toggleTaskListCommand);
    case 'indent':
      return call(ctx, sinkListItemCommand);
    case 'outdent':
      return call(ctx, liftListItemCommand);
    case 'quote':
      return call(ctx, toggleBlockquoteCommand);
    case 'codeBlock':
      return view.state.selection.$from.parent.type.name === 'code_block'
        ? call(ctx, turnIntoTextCommand)
        : call(ctx, createCodeBlockCommand, args.language ?? '');
    case 'hr':
      return call(ctx, insertHrCommand);
    case 'table':
      return insertTable(view, args);
    case 'image':
      return call(ctx, insertImageCommand, { src: args.path ?? '', alt: args.alt ?? '' });
    case 'insertText':
    case 'nextId':
    case 'reference':
      return dispatchClosed(view, view.state.tr.insertText(args.insert ?? ''));
    case 'sectionInsert':
      return insertSection(view, args);
    case 'sectionUp':
      return moveSection(view, 'up');
    case 'sectionDown':
      return moveSection(view, 'down');
    case 'sectionDelete':
      return deleteSection(view);
    case 'undo':
      return undo(view.state, view.dispatch);
    case 'redo':
      return redo(view.state, view.dispatch);
  }
}

/** Runs a toolbar action as its own undo step: the history group is closed before and after it. */
export function runRenderedCommand(ctx: Ctx, id: FormatCommandId, args: RenderedArgs = {}): boolean {
  const view = ctx.get(editorViewCtx);
  if (id !== 'undo' && id !== 'redo') view.dispatch(closeHistory(view.state.tr));
  const done = runCommand(ctx, view, id, args);
  if (done && id !== 'undo' && id !== 'redo') view.dispatch(closeHistory(view.state.tr));
  return done;
}
