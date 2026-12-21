// SPDX-License-Identifier: Apache-2.0
// The formatting toolbar on the Source view (US-230, FR-189, FR-184): each action is a pure text transform
// (`sourceCommand`) applied as one CodeMirror transaction with its own undo step.
import { isolateHistory, redo, redoDepth, undo, undoDepth } from '@codemirror/commands';
import type { EditorView } from '@codemirror/view';
import { blockText } from './element-ids.js';
import { minimalChange, sourceCommand, sourceState, type FormatCommandId } from './format-commands.js';
import type { FormatTarget, FormatTargetArgs, ToolbarState } from './FormatToolbar.js';

const SECTION_TOOLS: readonly FormatCommandId[] = ['sectionInsert', 'sectionUp', 'sectionDown', 'sectionDelete'];

export function sourceToolbarState(view: EditorView): ToolbarState {
  const { state } = view;
  const text = state.doc.toString();
  const { from, to } = state.selection.main;
  const current = sourceState(text, from, to);
  const disabled = new Map<FormatCommandId, string>();
  if (!current.inList) {
    disabled.set('indent', 'Only inside a list');
    disabled.set('outdent', 'Only inside a list');
  }
  for (const id of SECTION_TOOLS) disabled.set(id, 'Switch to Rendered');
  if (undoDepth(state) === 0) disabled.set('undo', 'Nothing to undo');
  if (redoDepth(state) === 0) disabled.set('redo', 'Nothing to redo');
  const headings = new Set(
    text
      .split('\n')
      .map((l) => /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(l)?.[1])
      .filter((h): h is string => !!h)
      .map((h) => h.trim().toLowerCase()),
  );
  return { active: current.active, block: current.block, disabled, link: null, headings };
}

/** Runs a toolbar action on the Source text as one transaction (a history event of its own). */
export function runSourceCommand(view: EditorView, id: FormatCommandId, args: FormatTargetArgs = {}): boolean {
  if (id === 'undo') return undo(view);
  if (id === 'redo') return redo(view);
  const text = view.state.doc.toString();
  const { from, to } = view.state.selection.main;
  const edit = sourceCommand(id === 'nextId' || id === 'reference' ? 'insertText' : id, text, { from, to }, args);
  if (!edit) return false;
  const change = minimalChange(text, edit.text);
  view.dispatch({
    ...(change ? { changes: change } : {}),
    selection: { anchor: edit.from, head: edit.to },
    scrollIntoView: true,
    annotations: isolateHistory.of('full'),
    userEvent: 'input.format',
  });
  return true;
}

export function sourceTarget(view: EditorView, listeners: () => Set<() => void>): FormatTarget {
  return {
    view: 'source',
    state: () => sourceToolbarState(view),
    run: (id, args) => runSourceCommand(view, id, args),
    focus: () => view.focus(),
    textBefore: () => {
      const { state } = view;
      const line = state.doc.lineAt(state.selection.main.from).number;
      const lines: string[] = [];
      for (let n = 1; n <= line; n++) lines.push(blockText(state.doc.line(n).text));
      return lines;
    },
    text: () => view.state.doc.toString(),
    sectionHasContent: () => false,
    subscribe: (listener) => {
      const set = listeners();
      set.add(listener);
      return () => set.delete(listener);
    },
  };
}
