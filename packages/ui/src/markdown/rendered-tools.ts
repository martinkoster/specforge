// SPDX-License-Identifier: Apache-2.0
// Editing aids of the rendered Markdown editor (US-216 AC-1, ui_design_concept.md §8.9): clickable task checkboxes
// (click, Space at the start of the item) and a toolbar above the focused table.
import { Plugin, type EditorState, type Transaction } from '@milkdown/prose/state';
import {
  addColumnAfter,
  addColumnBefore,
  deleteColumn,
  deleteRow,
  deleteTable,
  isInTable,
  selectedRect,
  TableMap,
} from '@milkdown/prose/tables';
import type { EditorView } from '@milkdown/prose/view';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { TableToolbar, type TableAction } from './TableToolbar.js';

export type { TableAction };

type Dispatch = (tr: Transaction) => void;

/** Position of the innermost task list item around `pos` (a list item with a `checked` attribute), or null. */
function taskItemAt(state: EditorState, pos: number): number | null {
  const $pos = state.doc.resolve(pos);
  for (let depth = $pos.depth; depth > 0; depth--) {
    const node = $pos.node(depth);
    if (node.type.name === 'list_item') return node.attrs.checked == null ? null : $pos.before(depth);
  }
  return null;
}

function toggleTask(state: EditorState, dispatch: Dispatch, at: number): boolean {
  const node = state.doc.nodeAt(at);
  if (!node || node.attrs.checked == null) return false;
  dispatch(state.tr.setNodeAttribute(at, 'checked', !node.attrs.checked));
  return true;
}

/** Task checkboxes: the checkbox is the item's `::before` box, so a click lands on the `li` itself. */
export const taskCheckboxPlugin = new Plugin({
  props: {
    handleDOMEvents: {
      mousedown(view, event) {
        const li = event.target as HTMLElement | null;
        if (!view.editable || li?.dataset?.itemType !== 'task') return false;
        const at = taskItemAt(view.state, view.posAtDOM(li, 0));
        if (at === null) return false;
        event.preventDefault();
        return toggleTask(view.state, view.dispatch, at);
      },
    },
    handleKeyDown(view, event) {
      const { selection } = view.state;
      if (!view.editable || !selection.empty) return false;
      const at = taskItemAt(view.state, selection.from);
      if (at === null) return false;
      const $from = selection.$from;
      // Space where the checkbox is: at the very start of the item's first paragraph.
      const atCheckbox = $from.parentOffset === 0 && $from.before($from.depth) === at + 1;
      if (event.key === ' ' && atCheckbox) {
        event.preventDefault();
        return toggleTask(view.state, view.dispatch, at);
      }
      return false;
    },
  },
});

/** Sets the alignment of the whole column holding the cursor (Markdown aligns columns, not cells). */
function alignColumn(state: EditorState, dispatch: Dispatch, alignment: 'left' | 'center' | 'right'): boolean {
  const rect = selectedRect(state);
  const tr = state.tr;
  for (let row = 0; row < rect.map.height; row++) {
    tr.setNodeAttribute(rect.tableStart + rect.map.map[row * rect.map.width + rect.left]!, 'alignment', alignment);
  }
  dispatch(tr);
  return true;
}

/** The alignment of the column holding the cursor (US-231 AC-2: pressed state). */
export function columnAlignment(state: EditorState): string | null {
  if (!isInTable(state)) return null;
  const rect = selectedRect(state);
  const cell = state.doc.nodeAt(rect.tableStart + rect.map.map[rect.left]!);
  return (cell?.attrs.alignment as string | undefined) ?? null;
}

/**
 * Inserts an empty body row above or below the cursor's row. prosemirror-tables' own row commands copy header cells
 * into the row below the header, which Milkdown then writes as a second separator line; the header row stays first.
 */
function insertRow(state: EditorState, dispatch: Dispatch, below: boolean): boolean {
  const rect = selectedRect(state);
  const index = Math.max(1, below ? rect.bottom : rect.top);
  const { table_row: row, table_cell: cell } = state.schema.nodes;
  if (!row || !cell) return false;
  const cells = [];
  for (let col = 0; col < rect.map.width; col++) {
    const source = rect.table.nodeAt(rect.map.map[col]!);
    cells.push(cell.createAndFill({ alignment: source?.attrs.alignment ?? 'left' })!);
  }
  let pos = rect.tableStart;
  for (let i = 0; i < index; i++) pos += rect.table.child(i).nodeSize;
  dispatch(state.tr.insert(pos, row.create(null, cells)));
  return true;
}

/**
 * prosemirror-tables gives new cells the schema default alignment (`left`, written as `:-`): the new column at `col`
 * gets none, in the same transaction (US-231 AC-3: alignment only where the user sets it).
 */
function unaligned(dispatch: Dispatch, tableStart: number, col: number): Dispatch {
  return (tr) => {
    const table = tr.doc.nodeAt(tableStart - 1);
    if (table) {
      const map = TableMap.get(table);
      for (let row = 0; row < map.height; row++) tr.setNodeAttribute(tableStart + map.map[row * map.width + col]!, 'alignment', null);
    }
    dispatch(tr);
  };
}

export function runTableAction(view: EditorView, action: TableAction): boolean {
  const { state, dispatch } = view;
  if (!isInTable(state)) return false;
  switch (action) {
    case 'rowAbove':
      return insertRow(state, dispatch, false);
    case 'rowBelow':
      return insertRow(state, dispatch, true);
    case 'columnLeft':
      return addColumnBefore(state, unaligned(dispatch, selectedRect(state).tableStart, selectedRect(state).left));
    case 'columnRight':
      return addColumnAfter(state, unaligned(dispatch, selectedRect(state).tableStart, selectedRect(state).right));
    case 'deleteRow':
      return deleteRow(state, dispatch);
    case 'deleteColumn':
      return deleteColumn(state, dispatch);
    case 'deleteTable':
      return deleteTable(state, dispatch);
    default:
      return alignColumn(state, dispatch, action);
  }
}

/** The DOM of the table around the selection. */
function tableDom(view: EditorView): HTMLElement | null {
  const $from = view.state.selection.$from;
  for (let depth = $from.depth; depth > 0; depth--) {
    if ($from.node(depth).type.name === 'table') return view.nodeDOM($from.before(depth)) as HTMLElement | null;
  }
  return null;
}

/** A toolbar shown above the focused table, appended to `host` after the editor (reachable with Tab). */
export function tableToolbarPlugin(host: HTMLElement): Plugin {
  return new Plugin({
    view(editorView) {
      const bar = document.createElement('div');
      bar.className = 'table-toolbar';
      bar.setAttribute('role', 'toolbar');
      bar.setAttribute('aria-label', 'Table');
      bar.hidden = true;
      host.append(bar);
      const root = createRoot(bar);
      const render = (view: EditorView) =>
        root.render(
          createElement(TableToolbar, {
            alignment: columnAlignment(view.state),
            onAction: (action: TableAction) => {
              runTableAction(view, action);
              view.focus();
            },
          }),
        );
      const update = (view: EditorView) => {
        const table = view.editable && isInTable(view.state) ? tableDom(view) : null;
        bar.hidden = table === null;
        if (!table) return;
        render(view);
        // CSSOM, not a style attribute: allowed by the renderer CSP.
        bar.style.top = `${Math.max(0, table.offsetTop - bar.offsetHeight)}px`;
      };
      update(editorView);
      return {
        update,
        destroy: () => {
          // Unmounting during a React render warns; the bar is gone with the editor anyway.
          queueMicrotask(() => root.unmount());
          bar.remove();
        },
      };
    },
  });
}
