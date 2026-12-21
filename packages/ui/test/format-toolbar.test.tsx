// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// D51 formatting toolbar (US-228 – US-236, FR-189 – FR-193): the toolbar on the rendered and the Source view of
// `MarkdownDocumentEditor`, with the project services mocked through `EditorToolsValue`.
import { EditorView } from '@codemirror/view';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { EditorToolsValue, type EditorTools } from '../src/markdown/editor-tools.js';
import { MarkdownDocumentEditor } from '../src/markdown/MarkdownDocumentEditor.js';
import type { RenderedEditor } from '../src/markdown/milkdown.js';
import type { TextSelection as ProseTextSelection } from '@milkdown/prose/state';

afterEach(cleanupChecked);
vi.setConfig({ testTimeout: 60_000 });
beforeAll(async () => {
  await import('../src/markdown/milkdown.js');
});

const story =
  '---\nid: US-1\nkind: story\n---\n# Story\n\nOld text here.\n\n* one\n* two\n\n## Description\n\nAs a user.\n\n## Notes\n\nMore.\n';

interface HarnessProps {
  initial?: string;
  tools?: EditorTools | null;
  readOnly?: boolean;
  toolbar?: 'full' | 'section' | 'none';
  path?: string | null;
  kind?: string | null;
  onChange?(v: string): void;
  onReady?(e: RenderedEditor): void;
}

function Harness(props: HarnessProps) {
  const [value, setValue] = useState(props.initial ?? story);
  const editor = (
    <MarkdownDocumentEditor
      value={value}
      label="Edit document"
      readOnly={props.readOnly ?? false}
      toolbar={props.toolbar ?? 'full'}
      path={props.path === undefined ? 'spec/04_user_stories/US-1.md' : props.path}
      kind={props.kind ?? null}
      onChange={(v) => {
        setValue(v);
        props.onChange?.(v);
      }}
      onRenderedReady={props.onReady}
    />
  );
  return props.tools === null ? editor : <EditorToolsValue value={props.tools ?? null}>{editor}</EditorToolsValue>;
}

function tools(overrides: Partial<EditorTools> = {}): EditorTools {
  return {
    sections: vi.fn(async () => [
      { heading: 'Business Value', level: 2 },
      { heading: 'Description', level: 2 },
      { heading: 'Acceptance Criteria', level: 2 },
    ]),
    nextId: vi.fn(async (prefix: string) => `${prefix}-002`),
    search: vi.fn(async () => [
      { id: 'FR-001', title: 'Login', kind: 'requirement', path: 'spec/r.md' },
      { id: 'FR-002', title: 'Logout', kind: 'requirement', path: 'spec/r.md' },
    ]),
    addAsset: vi.fn(async () => ({ ok: true as const, path: '../assets/shot.png', assetPath: 'spec/assets/shot.png' })),
    asset: vi.fn(async () => null),
    ...overrides,
  };
}

interface Mounted {
  editor: RenderedEditor;
  onChange: ReturnType<typeof vi.fn>;
  content: HTMLElement;
  user: ReturnType<typeof userEvent.setup>;
}

async function mount(props: HarnessProps = {}): Promise<Mounted> {
  const onChange = vi.fn();
  let editor: RenderedEditor | undefined;
  render(<Harness {...props} onChange={onChange} onReady={(e) => (editor = e)} />);
  await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
  const content = document.querySelector('.rendered-editor-content') as HTMLElement;
  return { editor: editor!, onChange, content, user: userEvent.setup() };
}

/** Selects `text` (or puts the cursor at its start when `collapse`) and gives the editor the focus. */
function select(m: Mounted, text: string, collapse = false): void {
  const view = m.editor.view();
  let from = -1;
  view.state.doc.descendants((node, pos) => {
    if (from < 0 && node.isText && node.text?.includes(text)) from = pos + node.text.indexOf(text);
  });
  if (from < 0) throw new Error(`no text ${text}`);
  act(() => {
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, collapse ? from : from + text.length)));
    fireEvent.focusIn(m.content);
  });
}

let TextSelection: typeof ProseTextSelection;
beforeAll(async () => {
  ({ TextSelection } = await import('@milkdown/prose/state'));
});

const toolbar = () => screen.findByRole('toolbar', { name: 'Formatting' });
const button = (name: string) => screen.getByRole('button', { name });
const last = (m: Mounted) => m.onChange.mock.lastCall![0] as string;

describe('US-228 AC-1: the toolbar appears with the focus, not for read-only documents', () => {
  it('appears on focus at the top of the editor', async () => {
    const m = await mount();
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull();
    // It keeps its place while idle (no layout shift when the focus comes or goes): invisible and inert.
    const idle = document.querySelector('.format-toolbar-wrap')!;
    expect(idle.classList.contains('format-toolbar-idle')).toBe(true);
    expect(idle.hasAttribute('inert')).toBe(true);
    select(m, 'Old', true);
    const bar = await toolbar();
    expect(bar.closest('.format-toolbar-wrap')!.classList.contains('format-toolbar-idle')).toBe(false);
    expect(document.querySelector('.markdown-document')!.firstElementChild).toBe(bar.closest('.format-toolbar-wrap'));
  });

  it('is hidden for read-only documents and with toolbar="none"', async () => {
    const m = await mount({ readOnly: true });
    fireEvent.focusIn(m.content);
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull();
    cleanupChecked();
    const n = await mount({ toolbar: 'none' });
    fireEvent.focusIn(n.content);
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull();
  });

  it('stays while the focus moves into the toolbar and goes when it leaves the editor', async () => {
    const m = await mount();
    select(m, 'Old', true);
    const bar = await toolbar();
    const bold = within(bar).getByRole('button', { name: 'Bold' });
    fireEvent.focusOut(m.content, { relatedTarget: bold });
    expect(screen.queryByRole('toolbar', { name: 'Formatting' })).not.toBeNull();
    fireEvent.focusOut(bold, { relatedTarget: document.body });
    await waitFor(() => expect(screen.queryByRole('toolbar', { name: 'Formatting' })).toBeNull());
  });
});

describe('US-228 AC-2/AC-3: icon buttons with names, tooltips and the state at the cursor', () => {
  it('offers the text group, the block select and Undo / Redo; Bold shows its shortcut', async () => {
    const m = await mount();
    select(m, 'Old', true);
    const bar = await toolbar();
    for (const name of ['Bold', 'Italic', 'Strikethrough', 'Inline code', 'Clear formatting', 'Undo', 'Redo'])
      expect(within(bar).getByRole('button', { name })).toBeDefined();
    expect(within(bar).getByRole('combobox', { name: 'Block type' })).toBeDefined();
    expect(bar.querySelectorAll('.format-button svg').length).toBeGreaterThan(10);
    act(() => button('Bold').focus());
    expect((await screen.findByRole('tooltip')).textContent).toMatch(/^Bold \((Ctrl\+B|⌘B)\)/);
  });

  it('marks the active format pressed and shows the block type; unavailable actions carry the reason', async () => {
    const m = await mount();
    select(m, 'Old');
    await toolbar();
    expect(button('Bold').getAttribute('aria-pressed')).toBe('false');
    expect((screen.getByRole('combobox', { name: 'Block type' }) as HTMLSelectElement).value).toBe('paragraph');
    await m.user.click(button('Bold'));
    await waitFor(() => expect(button('Bold').getAttribute('aria-pressed')).toBe('true'));
    // The bold change is reported debounced: wait for it before counting reports below.
    await waitFor(() => expect(last(m)).toContain('**Old**'));
    select(m, 'Story', true);
    await waitFor(() => expect((screen.getByRole('combobox', { name: 'Block type' }) as HTMLSelectElement).value).toBe('h1'));
    expect(button('Indent').getAttribute('aria-disabled')).toBe('true');
    act(() => button('Indent').focus());
    expect((await screen.findByRole('tooltip')).textContent).toContain('Indent — Only inside a list');
    const calls = m.onChange.mock.calls.length;
    await m.user.click(button('Indent'));
    expect(m.onChange.mock.calls.length).toBe(calls);
  });

  it('the block select turns a paragraph into a heading', async () => {
    const m = await mount();
    select(m, 'Old', true);
    await toolbar();
    fireEvent.change(screen.getByRole('combobox', { name: 'Block type' }), { target: { value: 'h3' } });
    await waitFor(() => expect(last(m)).toContain('\n### Old text here.\n'));
  });
});

describe('US-228 AC-4: keyboard', () => {
  it('Alt+F10 focuses the toolbar, arrows move, Enter runs and returns, Esc returns without action', async () => {
    const m = await mount();
    select(m, 'Old');
    const bar = await toolbar();
    fireEvent.keyDown(m.content, { key: 'F10', altKey: true });
    const select_ = within(bar).getByRole('combobox', { name: 'Block type' });
    expect(document.activeElement).toBe(select_);
    fireEvent.keyDown(select_, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(button('Bold'));
    expect(button('Bold').tabIndex).toBe(0);
    expect(select_.tabIndex).toBe(-1);
    fireEvent.keyDown(button('Bold'), { key: 'End' });
    expect(document.activeElement).toBe(button('Redo'));
    fireEvent.keyDown(button('Redo'), { key: 'Home' });
    fireEvent.keyDown(select_, { key: 'ArrowLeft' });
    expect(document.activeElement).toBe(button('Redo'));
    fireEvent.keyDown(button('Redo'), { key: 'ArrowRight' });
    fireEvent.keyDown(select_, { key: 'ArrowRight' });
    await m.user.keyboard('{Enter}');
    await waitFor(() => expect(last(m)).toContain('**Old**'));
    expect(m.content.contains(document.activeElement)).toBe(true);
    const calls = m.onChange.mock.calls.length;
    fireEvent.keyDown(m.content, { key: 'F10', altKey: true });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(m.content.contains(document.activeElement)).toBe(true);
    expect(m.onChange.mock.calls.length).toBe(calls);
  });
});

describe('US-228 AC-5: one undo step each, only changed blocks written', () => {
  it('bold then Undo restores the file byte for byte; the other blocks keep their bytes', async () => {
    const m = await mount();
    select(m, 'Old');
    await toolbar();
    await m.user.click(button('Bold'));
    await waitFor(() => expect(last(m)).toBe(story.replace('Old text', '**Old** text')));
    await m.user.click(button('Italic'));
    await waitFor(() => expect(last(m)).toContain('***Old***'));
    await m.user.click(button('Undo'));
    await waitFor(() => expect(last(m)).toBe(story.replace('Old text', '**Old** text')));
    await m.user.click(button('Undo'));
    await waitFor(() => expect(last(m)).toBe(story));
    await waitFor(() => expect(button('Redo').getAttribute('aria-disabled')).toBeNull());
    await m.user.click(button('Redo'));
    await waitFor(() => expect(last(m)).toContain('**Old**'));
  });

  it('Strikethrough, Inline code and Clear formatting', async () => {
    const m = await mount();
    select(m, 'Old');
    await toolbar();
    await m.user.click(button('Strikethrough'));
    await waitFor(() => expect(last(m)).toContain('~~Old~~'));
    await m.user.click(button('Clear formatting'));
    await waitFor(() => expect(last(m)).toBe(story));
    await m.user.click(button('Inline code'));
    await waitFor(() => expect(last(m)).toContain('`Old`'));
  });
});

describe('US-229: lists, blocks and links', () => {
  it('AC-1/AC-4: list kinds switch and keep the file’s * bullets; indent / outdent inside a list', async () => {
    const m = await mount();
    select(m, 'Old', true);
    await toolbar();
    await m.user.click(button('Bullet list'));
    await waitFor(() => expect(last(m)).toContain('\n* Old text here.\n'));
    await waitFor(() => expect(button('Bullet list').getAttribute('aria-pressed')).toBe('true'));
    await m.user.click(button('Numbered list'));
    await waitFor(() => expect(last(m)).toContain('\n1. Old text here.\n'));
    await m.user.click(button('Task list'));
    await waitFor(() => expect(last(m)).toMatch(/\n1\. \[ \] Old text here\.\n|\n\* \[ \] Old text here\.\n/));
    select(m, 'two', true);
    await waitFor(() => expect(button('Indent').getAttribute('aria-disabled')).toBeNull());
    await m.user.click(button('Indent'));
    await waitFor(() => expect(last(m)).toMatch(/\* one\n {2,4}\* two/));
    await m.user.click(button('Outdent'));
    await waitFor(() => expect(last(m)).toContain('* one\n* two'));
  });

  it('AC-2: quote, code block with language, horizontal rule', async () => {
    const m = await mount();
    select(m, 'Old', true);
    await toolbar();
    await m.user.click(button('Quote'));
    await waitFor(() => expect(last(m)).toContain('> Old text here.'));
    await m.user.click(button('Quote'));
    select(m, 'More', true);
    await m.user.click(button('Code block'));
    const dialog = await screen.findByRole('dialog', { name: 'Code block' });
    await m.user.type(within(dialog).getByRole('textbox', { name: 'Language (optional)' }), 'ts');
    await m.user.click(within(dialog).getByRole('button', { name: 'Insert code block' }));
    await waitFor(() => expect(last(m)).toContain('```ts\nMore.\n```'));
    await waitFor(() => expect(button('Bold').getAttribute('aria-disabled')).toBe('true'));
    select(m, 'As a user', true);
    await m.user.click(button('Horizontal rule'));
    await waitFor(() => expect(last(m)).toMatch(/\n(---|\*\*\*)\n/));
  });

  it('AC-3: Link wraps the selection; inside a link it edits or removes it; Ctrl+K opens it', async () => {
    const m = await mount();
    select(m, 'Old', true);
    await toolbar();
    expect(button('Link').getAttribute('aria-disabled')).toBe('true');
    select(m, 'Old');
    await waitFor(() => expect(button('Link').getAttribute('aria-disabled')).toBeNull());
    fireEvent.keyDown(m.content, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Link' });
    await m.user.type(within(dialog).getByRole('textbox', { name: 'URL' }), 'https://a.example');
    await m.user.click(within(dialog).getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(last(m)).toContain('[Old](https://a.example) text'));
    select(m, 'ld', true);
    await waitFor(() => expect(button('Link').getAttribute('aria-pressed')).toBe('true'));
    await m.user.click(button('Link'));
    const edit = await screen.findByRole('dialog', { name: 'Link' });
    const url = within(edit).getByRole('textbox', { name: 'URL' });
    expect((url as HTMLInputElement).value).toBe('https://a.example');
    await m.user.click(within(edit).getByRole('button', { name: 'Remove link' }));
    await waitFor(() => expect(last(m)).toContain('\nOld text here.'));
    select(m, 'Old');
    await m.user.click(button('Link'));
    const again = await screen.findByRole('dialog', { name: 'Link' });
    fireEvent.keyDown(within(again).getByRole('textbox', { name: 'URL' }), { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Link' })).toBeNull();
  });
});

describe('US-231 AC-1/AC-3: Table inserts a table of the chosen size', () => {
  it('the size grid by keys: 3 columns × 2 rows (header counted)', async () => {
    const m = await mount();
    select(m, 'More', true);
    await toolbar();
    await m.user.click(button('Table'));
    const grid = await screen.findByRole('grid');
    expect(document.activeElement).toBe(grid);
    expect(screen.getByText('2 × 2')).toBeDefined();
    fireEvent.keyDown(grid, { key: 'ArrowRight' });
    fireEvent.keyDown(grid, { key: 'ArrowDown' });
    fireEvent.keyDown(grid, { key: 'ArrowUp' });
    expect(screen.getByText('3 × 2')).toBeDefined();
    fireEvent.keyDown(grid, { key: 'Enter' });
    await waitFor(() => {
      const rows = last(m)
        .split('\n')
        .filter((l) => l.startsWith('|'));
      expect(rows).toHaveLength(3);
      expect(rows[0]!.split('|')).toHaveLength(5);
      // AC-3: no alignment until the user sets one.
      expect(rows[1]).not.toContain(':');
    });
    // The cursor is in the new table: its toolbar is there, Table says why it is unavailable.
    expect(await screen.findByRole('toolbar', { name: 'Table' })).toBeDefined();
    await waitFor(() => expect(button('Table').getAttribute('aria-disabled')).toBe('true'));
    fireEvent.click(within(screen.getByRole('toolbar', { name: 'Table' })).getByRole('button', { name: 'Align column right' }));
    await waitFor(() =>
      expect(
        last(m)
          .split('\n')
          .filter((l) => l.startsWith('|'))[1],
      ).toMatch(/^\| -+: \| -+ \| -+ \|$/),
    );
    // One undo step removes the table.
    await m.user.click(button('Undo'));
    await m.user.click(button('Undo'));
    await waitFor(() => expect(last(m)).toBe(story));
  });

  it('the size grid by mouse', async () => {
    const m = await mount();
    select(m, 'More', true);
    await toolbar();
    await m.user.click(button('Table'));
    const cell = await screen.findByRole('gridcell', { name: '2 × 4' });
    fireEvent.mouseEnter(cell);
    expect(screen.getByText('2 × 4')).toBeDefined();
    await m.user.click(cell);
    await waitFor(() =>
      expect(
        last(m)
          .split('\n')
          .filter((l) => l.startsWith('|')),
      ).toHaveLength(5),
    );
  });
});

describe('US-233: images', () => {
  const png = () => new File([new Uint8Array([137, 80, 78, 71])], 'shot.png', { type: 'image/png' });

  it('AC-1/AC-2: Image → file chooser → alt text → stored and inserted', async () => {
    const t = tools();
    const m = await mount({ tools: t });
    select(m, 'More', true);
    await toolbar();
    const input = screen.getByLabelText('Choose an image') as HTMLInputElement;
    const click = vi.spyOn(input, 'click').mockImplementation(() => undefined);
    await m.user.click(button('Image'));
    expect(click).toHaveBeenCalled();
    fireEvent.change(input, { target: { files: [png()] } });
    const dialog = await screen.findByRole('dialog', { name: 'Insert image' });
    expect(dialog.textContent).toContain('assets/shot.png');
    const alt = within(dialog).getByRole('textbox', { name: /Alternative text/ });
    await m.user.clear(alt);
    expect((within(dialog).getByRole('button', { name: 'Insert' }) as HTMLButtonElement).disabled).toBe(true);
    await m.user.type(alt, 'Login screen');
    await m.user.click(within(dialog).getByRole('button', { name: 'Insert' }));
    await waitFor(() => expect(last(m)).toContain('![Login screen](../assets/shot.png)'));
    expect(t.addAsset).toHaveBeenCalledWith(
      expect.objectContaining({ documentPath: 'spec/04_user_stories/US-1.md', name: 'shot.png', mimeType: 'image/png' }),
    );
    // US-232 AC-4: the rendered view resolves the path through the core; a missing file is a placeholder.
    await waitFor(() => expect(t.asset).toHaveBeenCalledWith('spec/04_user_stories/US-1.md', '../assets/shot.png'));
    await waitFor(() => expect(m.content.querySelector('.image-placeholder')?.textContent).toBe('Image not available: ../assets/shot.png'));
  });

  it('AC-3: a refused file shows the reason; nothing is inserted', async () => {
    const t = tools({ addAsset: vi.fn(async () => ({ ok: false as const, reason: 'Images may be at most 5 MB.' })) });
    const m = await mount({ tools: t });
    select(m, 'More', true);
    await toolbar();
    fireEvent.change(screen.getByLabelText('Choose an image'), { target: { files: [png()] } });
    const dialog = await screen.findByRole('dialog', { name: 'Insert image' });
    await m.user.click(within(dialog).getByRole('button', { name: 'Insert' }));
    expect((await within(dialog).findByRole('alert')).textContent).toBe('Images may be at most 5 MB.');
    await m.user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(m.onChange).not.toHaveBeenCalled();
  });

  it('AC-1: a pasted image file opens the same dialog; without a project the button says why', async () => {
    const m = await mount({ tools: tools() });
    select(m, 'More', true);
    await toolbar();
    fireEvent.paste(m.content, { clipboardData: { files: [png()], getData: () => '' } });
    expect(await screen.findByRole('dialog', { name: 'Insert image' })).toBeDefined();
    cleanupChecked();
    const n = await mount({ tools: null });
    select(n, 'More', true);
    await toolbar();
    act(() => button('Image').focus());
    expect((await screen.findByRole('tooltip')).textContent).toContain('Images need an open project and a saved document');
  });
});

describe('US-234: section tools', () => {
  it('AC-1/AC-2: Insert section lists missing sections first and inserts at the skill position', async () => {
    const t = tools();
    const m = await mount({ tools: t });
    select(m, 'As a user', true);
    await toolbar();
    await waitFor(() => expect(t.sections).toHaveBeenCalledWith('story'));
    await m.user.click(button('Insert section'));
    const dialog = await screen.findByRole('dialog', { name: 'Insert section' });
    const items = within(dialog).getAllByRole('button');
    expect(items.map((b) => b.textContent)).toEqual(['Business Valuemissing', 'Acceptance Criteriamissing', 'Descriptionpresent']);
    expect((items[2] as HTMLButtonElement).disabled).toBe(true);
    await m.user.click(items[1]!);
    await waitFor(() =>
      expect(last(m)).toContain(
        '## Description\n\nAs a user.\n\n## Acceptance Criteria\n\nWrite the acceptance criteria here.\n\n## Notes',
      ),
    );
  });

  it('AC-3: move up / down and delete with a confirmation, each one undo step', async () => {
    const m = await mount({ tools: tools() });
    select(m, 'More', true);
    await toolbar();
    await m.user.click(button('Move section up'));
    await waitFor(() => expect(last(m)).toContain('## Notes\n\nMore.\n\n## Description\n\nAs a user.\n'));
    await m.user.click(button('Move section down'));
    await waitFor(() => expect(last(m)).toBe(story));
    await m.user.click(button('Delete section'));
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this section?' });
    await m.user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(last(m)).toBe(story);
    await m.user.click(button('Delete section'));
    await m.user.click(within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Delete section' }));
    await waitFor(() => expect(last(m)).not.toContain('## Notes'));
    await m.user.click(button('Undo'));
    await waitFor(() => expect(last(m)).toBe(story));
  });

  it('AC-4: disabled with the reason without a kind or before the first heading', async () => {
    const m = await mount({ tools: tools(), initial: 'Intro.\n\n## A\n\nText.\n' });
    select(m, 'Intro', true);
    await toolbar();
    expect(button('Insert section').getAttribute('aria-disabled')).toBe('true');
    act(() => button('Move section up').focus());
    expect((await screen.findByRole('tooltip')).textContent).toContain('Section tools need a document kind');
    cleanupChecked();
    const n = await mount({ tools: tools(), initial: 'Intro.\n\n## A\n\nText.\n', kind: 'story' });
    select(n, 'Intro', true);
    await toolbar();
    act(() => button('Delete section').focus());
    expect((await screen.findByRole('tooltip')).textContent).toContain('Place the cursor in a section');
  });
});

describe('US-235: element IDs and references', () => {
  const requirements = '---\nkind: requirements\n---\n# Requirements\n\n### FR-001: Login\n\nText.\n';

  it('AC-2: Next ID continues the prefix at the cursor; in a story it numbers the acceptance criteria', async () => {
    const t = tools();
    const m = await mount({ tools: t, initial: requirements, path: 'spec/02_requirements/functional_requirements.md' });
    select(m, 'Text', true);
    await toolbar();
    await m.user.click(button('Next ID'));
    await waitFor(() => expect(last(m)).toContain('FR-002Text.'));
    expect(t.nextId).toHaveBeenCalledWith('FR');
    cleanupChecked();
    const s = await mount({ tools: t, initial: '# Story\n\n* AC-1: a\n* AC-3: b\n\nEnd.\n', kind: 'story' });
    select(s, 'End', true);
    await toolbar();
    await s.user.click(button('Next ID'));
    await waitFor(() => expect(last(s)).toContain('AC-4End.'));
  });

  it('AC-3: Reference searches, ↑/↓ choose, Enter inserts the ID', async () => {
    const t = tools();
    const m = await mount({ tools: t, initial: requirements });
    select(m, 'Text', true);
    await toolbar();
    await m.user.click(button('Reference'));
    const dialog = await screen.findByRole('dialog', { name: 'Insert reference' });
    const box = within(dialog).getByRole('combobox');
    await m.user.type(box, 'log');
    await within(dialog).findByRole('option', { name: /FR-002/ });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    fireEvent.keyDown(box, { key: 'ArrowUp' });
    fireEvent.keyDown(box, { key: 'ArrowDown' });
    expect(box.getAttribute('aria-activedescendant')).toBe('format-reference-FR-002');
    fireEvent.keyDown(box, { key: 'Enter' });
    await waitFor(() => expect(last(m)).toContain('FR-002Text.'));
    expect(t.search).toHaveBeenCalledWith('log', 10);
  });

  it('AC-4: both disabled with the reason without an index or a prefix', async () => {
    const m = await mount({ tools: null, initial: requirements });
    select(m, 'Text', true);
    await toolbar();
    act(() => button('Reference').focus());
    expect((await screen.findByRole('tooltip')).textContent).toContain('The project has no index yet');
    cleanupChecked();
    const n = await mount({ tools: tools(), initial: '# Notes\n\nText.\n', path: 'notes.md' });
    select(n, 'Text', true);
    await toolbar();
    act(() => button('Next ID').focus());
    expect((await screen.findByRole('tooltip')).textContent).toContain('No ID prefix at the cursor');
  });
});

describe('US-230: the toolbar in Source', () => {
  // happy-dom fires `selectionchange` synchronously while a focused CodeMirror writes the DOM selection (browsers
  // queue it), so CodeMirror would re-enter its own update: the Source view does not take the real focus here, and
  // fireEvent avoids user-event's pointer selection changes for the same reason.
  async function source(): Promise<EditorView> {
    fireEvent.click(screen.getByRole('tab', { name: 'Source' }));
    const cm = await waitFor(() => {
      const el = document.querySelector('.cm-content');
      expect(el).not.toBeNull();
      return el as HTMLElement;
    });
    const view = EditorView.findFromDOM(cm)!;
    vi.spyOn(view, 'focus').mockImplementation(() => undefined);
    act(() => fireEvent.focusIn(cm));
    await toolbar();
    return view;
  }

  function cmSelect(view: EditorView, text: string, collapse = false): void {
    const at = view.state.doc.toString().indexOf(text);
    act(() => view.dispatch({ selection: { anchor: at, head: collapse ? at : at + text.length } }));
  }

  it('AC-1/AC-2: wraps the selection in one transaction and shows the active state', async () => {
    const m = await mount();
    const view = await source();
    cmSelect(view, 'Old');
    fireEvent.click(button('Bold'));
    await waitFor(() => expect(last(m)).toBe(story.replace('Old text', '**Old** text')));
    await waitFor(() => expect(button('Bold').getAttribute('aria-pressed')).toBe('true'));
    fireEvent.click(button('Undo'));
    await waitFor(() => expect(last(m)).toBe(story));
    cmSelect(view, 'Description', true);
    await waitFor(() => expect((screen.getByRole('combobox', { name: 'Block type' }) as HTMLSelectElement).value).toBe('h2'));
    cmSelect(view, 'More', true);
    fireEvent.keyDown(view.contentDOM, { key: 'i', ctrlKey: true });
    await waitFor(() => expect(last(m)).toMatch(/\*More\*\.|_More_\./));
  });

  it('AC-3: Table inserts a skeleton; section tools and image say Switch to Rendered', async () => {
    const m = await mount();
    const view = await source();
    cmSelect(view, 'More.', true);
    act(() => button('Move section up').focus());
    expect((await screen.findByRole('tooltip')).textContent).toContain('Switch to Rendered');
    fireEvent.click(button('Table'));
    fireEvent.keyDown(await screen.findByRole('grid'), { key: 'Enter' });
    await waitFor(() => expect(last(m)).toContain('More.\n\n| Column 1 | Column 2 |\n| --- | --- |\n|  |  |\n'));
  });
});

describe('US-236: every editor, compact layout, section variant', () => {
  it('AC-2: below 560 px the later groups move into More with the same labels', async () => {
    const original = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(private readonly cb: ResizeObserverCallback) {}
      observe() {
        this.cb([{ contentRect: { width: 400 } } as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      unobserve() {}
      disconnect() {}
    } as unknown as typeof ResizeObserver;
    try {
      const m = await mount({ tools: tools() });
      select(m, 'More', true);
      const bar = await toolbar();
      expect(within(bar).queryByRole('button', { name: 'Quote' })).toBeNull();
      expect(within(bar).getByRole('button', { name: 'Bullet list' })).toBeDefined();
      const more = within(bar).getByRole('button', { name: 'More formatting' });
      fireEvent.keyDown(more, { key: 'Enter' });
      const menu = await screen.findByRole('menu');
      const labels = within(menu)
        .getAllByRole('menuitem')
        .map((i) => i.textContent);
      expect(labels).toEqual(expect.arrayContaining(['Quote', 'Table', 'Insert section', 'Reference']));
      await m.user.click(within(menu).getByRole('menuitem', { name: 'Quote' }));
      await waitFor(() => expect(last(m)).toContain('> More.'));
      // A popover action from the menu: Insert section → pick a missing section.
      fireEvent.keyDown(within(bar).getByRole('button', { name: 'More formatting' }), { key: 'Enter' });
      await m.user.click(within(await screen.findByRole('menu')).getByRole('menuitem', { name: 'Insert section' }));
      const dialog = await screen.findByRole('dialog', { name: 'Insert section' });
      await m.user.click(within(dialog).getByRole('button', { name: /Acceptance Criteria/ }));
      await waitFor(() => expect(last(m)).toContain('## Acceptance Criteria'));
    } finally {
      globalThis.ResizeObserver = original;
    }
  });

  it('AC-3: the section variant has no section tools', async () => {
    const m = await mount({ toolbar: 'section', tools: tools() });
    select(m, 'Old', true);
    const bar = await toolbar();
    expect(within(bar).queryByRole('button', { name: 'Insert section' })).toBeNull();
    expect(within(bar).queryByRole('button', { name: 'Move section up' })).toBeNull();
    expect(within(bar).getByRole('button', { name: 'Bold' })).toBeDefined();
  });
});
