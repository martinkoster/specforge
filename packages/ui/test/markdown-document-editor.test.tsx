// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-216 (FR-183, FR-184): rendered editing by default with Rendered / Source tabs at the bottom.
import { EditorView } from '@codemirror/view';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { MarkdownDocumentEditor, type MarkdownDocumentController } from '../src/markdown/MarkdownDocumentEditor.js';
import type { RenderedEditor } from '../src/markdown/milkdown.js';

afterEach(cleanupChecked);
// Milkdown is imported on first use (lazy chunk); the first transform under Vitest takes seconds.
vi.setConfig({ testTimeout: 60_000 });

const file =
  '---\nid: US-1\nstatus: ready\n---\n# Story\n\n* [ ] AC-1: first\n* [x] AC-2: second\n\nOld text.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';

function Harness(props: { initial?: string; onChange?(v: string): void; onReady?(e: RenderedEditor): void; focusLine?: number }) {
  const [value, setValue] = useState(props.initial ?? file);
  return (
    <MarkdownDocumentEditor
      value={value}
      label="Edit story"
      onChange={(v) => {
        setValue(v);
        props.onChange?.(v);
      }}
      onRenderedReady={props.onReady}
      focusLine={props.focusLine ? { line: props.focusLine, seq: 1 } : null}
      status={<span>state</span>}
    />
  );
}

async function ready(): Promise<RenderedEditor> {
  let editor: RenderedEditor | undefined;
  render(<Harness onReady={(e) => (editor = e)} />);
  await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
  return editor!;
}

/** Types through ProseMirror's own transaction path (what typing does). */
function typeAfter(editor: RenderedEditor, after: string, text: string): void {
  const view = editor.view();
  let at = -1;
  view.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text?.includes(after)) at = pos + node.text.indexOf(after) + after.length;
  });
  act(() => view.dispatch(view.state.tr.insertText(text, at)));
}

describe('US-216 AC-1: the body is rendered and editable', () => {
  it('opens rendered: headings, task list, table; no front matter text', async () => {
    await ready();
    const content = document.querySelector('.rendered-editor-content') as HTMLElement;
    expect(content.getAttribute('contenteditable')).toBe('true');
    expect(content).toHaveAccessibleName('Edit story');
    expect(within(content).getByRole('heading', { name: 'Story' }).tagName).toBe('H1');
    expect(content.querySelector('table')).not.toBeNull();
    expect(content.querySelectorAll('li[data-item-type="task"]').length).toBe(2);
    expect(content).not.toHaveTextContent('status: ready');
  });
});

describe('US-216 AC-2/AC-3: tabs at the bottom; changes carry over; onChange only on edits', () => {
  it('starts on Rendered; an edit is spliced into the file and shown in Source; Ctrl+/ toggles back', async () => {
    const onChange = vi.fn();
    let editor: RenderedEditor | undefined;
    render(<Harness onChange={onChange} onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    const tabs = screen.getByRole('tablist', { name: 'Editor view' });
    expect(within(tabs).getByRole('tab', { name: 'Rendered' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('state')).toBeInTheDocument();
    expect(onChange).not.toHaveBeenCalled();

    typeAfter(editor!, 'Old text', ' and more');
    await waitFor(() => expect(onChange).toHaveBeenCalledOnce());
    expect(onChange).toHaveBeenCalledWith(file.replace('Old text.', 'Old text and more.'));

    await userEvent.click(within(tabs).getByRole('tab', { name: 'Source' }));
    const cm = document.querySelector('.cm-content') as HTMLElement;
    expect(EditorView.findFromDOM(cm)!.state.doc.toString()).toBe(file.replace('Old text.', 'Old text and more.'));
    expect(document.querySelector('.rendered-editor-content')).toBeNull();

    const view = EditorView.findFromDOM(cm)!;
    act(() => view.dispatch({ changes: { from: view.state.doc.length, insert: '\nNew paragraph.\n' } }));
    fireEvent.keyDown(cm, { key: '/', ctrlKey: true });
    await waitFor(() => expect(document.querySelector('.rendered-editor-content')).toHaveTextContent('New paragraph.'));
    expect(within(tabs).getByRole('tab', { name: 'Rendered' })).toHaveAttribute('aria-selected', 'true');
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  it('switching views without edits never reports a change', async () => {
    const onChange = vi.fn();
    let editor: RenderedEditor | undefined;
    render(<Harness onChange={onChange} onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    await userEvent.keyboard('{Control>}/{/Control}');
    await userEvent.keyboard('{Control>}/{/Control}');
    await new Promise((r) => setTimeout(r, 250));
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('US-216 AC-4: focusLine works in the rendered view', () => {
  it('highlights the block that contains the line', async () => {
    let editor: RenderedEditor | undefined;
    render(<Harness focusLine={10} onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    await waitFor(() => expect(document.querySelector('.rendered-focus')).toHaveTextContent('Old text.'));
  });
});

describe('US-216 AC-1: clickable task checkboxes', () => {
  it('a click on the checkbox and Space at the start of the item toggle it; Mod+Enter is left to the host (Save)', async () => {
    const onChange = vi.fn();
    let editor: RenderedEditor | undefined;
    render(<Harness onChange={onChange} onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    const content = document.querySelector('.rendered-editor-content') as HTMLElement;
    const [first] = content.querySelectorAll('li[data-item-type="task"]');
    fireEvent.mouseDown(first!);
    await waitFor(() => expect(onChange).toHaveBeenLastCalledWith(file.replace('* [ ] AC-1', '* [x] AC-1')));

    const view = editor!.view();
    let start = -1;
    view.state.doc.descendants((n, pos) => {
      if (start < 0 && n.isText && n.text === 'AC-2: second') start = pos;
    });
    const { TextSelection } = await import('@milkdown/prose/state');
    act(() => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, start))));
    fireEvent.keyDown(content, { key: ' ' });
    await waitFor(() =>
      expect(onChange).toHaveBeenLastCalledWith(file.replace('* [ ] AC-1', '* [x] AC-1').replace('* [x] AC-2', '* [ ] AC-2')),
    );

    const calls = onChange.mock.calls.length;
    act(() => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, start + 3))));
    fireEvent.keyDown(content, { key: 'Enter', ctrlKey: true });
    await new Promise((r) => setTimeout(r, 250));
    expect(onChange.mock.calls.length).toBe(calls);
  });
});

describe('US-216 AC-1: a toolbar for the focused table', () => {
  it('appears inside a table and adds and deletes rows and columns, sets the alignment', async () => {
    const onChange = vi.fn();
    let editor: RenderedEditor | undefined;
    render(<Harness onChange={onChange} onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    expect(screen.queryByRole('toolbar', { name: 'Table' })).toBeNull();
    const view = editor!.view();
    let cell = -1;
    view.state.doc.descendants((n, pos) => {
      if (cell < 0 && n.isText && n.text === '1') cell = pos;
    });
    const { TextSelection } = await import('@milkdown/prose/state');
    act(() => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, cell))));
    const toolbar = await screen.findByRole('toolbar', { name: 'Table' });

    const table = () => (onChange.mock.lastCall![0] as string).split('\n').filter((l) => l.startsWith('|'));
    // US-231 AC-2: icon buttons with names, the current column alignment pressed.
    expect(within(toolbar).getByRole('button', { name: 'Align column left' }).getAttribute('aria-pressed')).toBe('true');
    expect(toolbar.querySelectorAll('svg').length).toBeGreaterThanOrEqual(10);
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Insert row below' }));
    await waitFor(() => expect(table()).toHaveLength(4));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Insert column right' }));
    await waitFor(() => expect(table()[0]!.split('|')).toHaveLength(5));
    // US-231 AC-3: the new column has no alignment.
    expect(table()[1]).not.toContain(':');
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Align column centre' }));
    await waitFor(() => expect(table()[1]).toMatch(/:-+:/));
    await waitFor(() =>
      expect(within(toolbar).getByRole('button', { name: 'Align column centre' }).getAttribute('aria-pressed')).toBe('true'),
    );
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Delete column' }));
    await waitFor(() => expect(table()[0]!.split('|')).toHaveLength(4));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Delete row' }));
    await waitFor(() => expect(table()).toHaveLength(3));
    // The cursor's column ("a") and row ("1") are the ones deleted; the text before the table is untouched.
    expect(table()[0]).toMatch(/^\|\s+\| b \|$/);
    expect(onChange.mock.lastCall![0]).toContain('Old text.\n\n|');
  });

  it('US-231 AC-2: inserts rows above and columns left, deletes the table', async () => {
    const onChange = vi.fn();
    let editor: RenderedEditor | undefined;
    render(<Harness onChange={onChange} onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    const view = editor!.view();
    let cell = -1;
    view.state.doc.descendants((n, pos) => {
      if (cell < 0 && n.isText && n.text === '1') cell = pos;
    });
    const { TextSelection } = await import('@milkdown/prose/state');
    act(() => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, cell))));
    const toolbar = await screen.findByRole('toolbar', { name: 'Table' });
    const table = () => (onChange.mock.lastCall![0] as string).split('\n').filter((l) => l.startsWith('|'));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Insert row above' }));
    await waitFor(() => expect(table()).toHaveLength(4));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Insert column left' }));
    await waitFor(() => expect(table()[0]!.split('|')).toHaveLength(5));
    await userEvent.click(within(toolbar).getByRole('button', { name: 'Delete table' }));
    await waitFor(() => expect(table()).toHaveLength(0));
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Table' })).toBeNull());
  });
});

describe('US-216 AC-2: the block at the top of the view stays in view when switching', () => {
  it('opens Source at the line of the first visible rendered block', async () => {
    let editor: RenderedEditor | undefined;
    render(<Harness onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    const blocks = [...(document.querySelector('.rendered-editor-content') as HTMLElement).children];
    // Heading and task list scrolled out above the viewport; "Old text." is the first visible block.
    blocks.forEach((b, i) => {
      const top = (i - 2) * 40;
      b.getBoundingClientRect = () => ({ top, bottom: top + 30, left: 0, right: 0, width: 0, height: 30, x: 0, y: top }) as DOMRect;
    });
    await userEvent.click(screen.getByRole('tab', { name: 'Source' }));
    await waitFor(() => {
      const cm = EditorView.findFromDOM(document.querySelector('.cm-content') as HTMLElement)!;
      expect(cm.state.doc.lineAt(cm.state.selection.main.head).text).toBe('Old text.');
    });
  });
});

describe('US-216 AC-2 / §8.9: switching with Ctrl+/ keeps the keyboard focus in the editor', () => {
  it('focuses CodeMirror after switching to Source and the rendered editor after switching back', async () => {
    let editor: RenderedEditor | undefined;
    render(<Harness onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    const content = document.querySelector('.rendered-editor-content') as HTMLElement;
    act(() => content.focus());
    fireEvent.keyDown(content, { key: '/', ctrlKey: true });
    await waitFor(() => expect(document.activeElement?.closest('.cm-editor')).not.toBeNull());
    editor = undefined;
    fireEvent.keyDown(document.activeElement!, { key: '/', ctrlKey: true });
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    await waitFor(() => expect(document.activeElement).toBe(document.querySelector('.rendered-editor-content')));
  });
});

describe('NFR-043: no serialisation without pending edits', () => {
  it('switching to Source without edits does not serialise the rendered document; a pending edit is flushed', async () => {
    const onChange = vi.fn();
    let editor: RenderedEditor | undefined;
    render(<Harness onChange={onChange} onReady={(e) => (editor = e)} />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    expect(editor!.hasPendingChanges()).toBe(false);
    const serialise = vi.spyOn(editor!, 'markdown');
    await userEvent.click(screen.getByRole('tab', { name: 'Source' }));
    expect(serialise).not.toHaveBeenCalled();

    editor = undefined;
    await userEvent.click(screen.getByRole('tab', { name: 'Rendered' }));
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    typeAfter(editor!, 'Old text', ' now');
    expect(editor!.hasPendingChanges()).toBe(true);
    // Switched before the debounced report: the edit is flushed on the way.
    fireEvent.keyDown(document.querySelector('.rendered-editor-content')!, { key: '/', ctrlKey: true });
    expect(onChange).toHaveBeenLastCalledWith(file.replace('Old text.', 'Old text now.'));
    await new Promise((r) => setTimeout(r, 250));
    expect(onChange).toHaveBeenCalledOnce();
  });
});

describe('US-205 AC-2: a save right after typing takes the latest text', () => {
  it('flush() reports the edits the debounce still holds and returns the whole file', async () => {
    const controller: { current: MarkdownDocumentController | null } = { current: null };
    const onChange = vi.fn();
    let editor: RenderedEditor | undefined;
    render(
      <MarkdownDocumentEditor
        value={file}
        label="Edit story"
        onChange={onChange}
        controller={controller}
        onRenderedReady={(e) => (editor = e)}
      />,
    );
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    typeAfter(editor!, 'Old text', ' now');
    expect(onChange).not.toHaveBeenCalled();
    const flushed = controller.current!.flush();
    expect(flushed).toBe(file.replace('Old text.', 'Old text now.'));
    expect(onChange).toHaveBeenCalledWith(flushed);
    expect(controller.current!.flush()).toBe(flushed);
  });
});
