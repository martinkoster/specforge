// SPDX-License-Identifier: Apache-2.0
// Editing aids of the rendered Markdown editor (US-216 AC-1, ui_design_concept.md §8.9): clickable task checkboxes
// (click, Space at the start of the item) and a toolbar above the focused table.
import { Plugin, type EditorState, type Transaction } from '@milkdown/prose/state';
import { addColumnAfter, addRowAfter, deleteColumn, deleteRow, isInTable, selectedRect } from '@milkdown/prose/tables';
import type { EditorView } from '@milkdown/prose/view';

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

export type TableAction = 'addRow' | 'addColumn' | 'deleteRow' | 'deleteColumn' | 'left' | 'center' | 'right';

const ACTIONS: { action: TableAction; label: string }[] = [
  { action: 'addRow', label: 'Add row' },
  { action: 'addColumn', label: 'Add column' },
  { action: 'deleteRow', label: 'Delete row' },
  { action: 'deleteColumn', label: 'Delete column' },
  { action: 'left', label: 'Align left' },
  { action: 'center', label: 'Align center' },
  { action: 'right', label: 'Align right' },
];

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

export function runTableAction(view: EditorView, action: TableAction): boolean {
  const { state, dispatch } = view;
  if (!isInTable(state)) return false;
  switch (action) {
    case 'addRow':
      return addRowAfter(state, dispatch);
    case 'addColumn':
      return addColumnAfter(state, dispatch);
    case 'deleteRow':
      return deleteRow(state, dispatch);
    case 'deleteColumn':
      return deleteColumn(state, dispatch);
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
      for (const { action, label } of ACTIONS) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'btn btn-ghost btn-sm table-toolbar-button';
        button.textContent = label;
        // Keeps the editor's selection (the cell) while clicking.
        button.addEventListener('mousedown', (e) => e.preventDefault());
        button.addEventListener('click', () => {
          runTableAction(editorView, action);
          editorView.focus();
        });
        bar.append(button);
      }
      host.append(bar);
      const update = (view: EditorView) => {
        const table = view.editable && isInTable(view.state) ? tableDom(view) : null;
        bar.hidden = table === null;
        // CSSOM, not a style attribute: allowed by the renderer CSP.
        if (table) bar.style.top = `${Math.max(0, table.offsetTop - bar.offsetHeight)}px`;
      };
      update(editorView);
      return { update, destroy: () => bar.remove() };
    },
  });
}
