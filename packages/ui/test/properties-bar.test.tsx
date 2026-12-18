// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-218 (FR-186): the front matter as a read-only properties bar in the rendered view.
import { EditorView } from '@codemirror/view';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { MarkdownDocumentEditor } from '../src/markdown/MarkdownDocumentEditor.js';
import { frontMatterProperties, PropertiesBar } from '../src/markdown/PropertiesBar.js';
import type { RenderedEditor } from '../src/markdown/milkdown.js';

afterEach(cleanupChecked);
vi.setConfig({ testTimeout: 60_000 });

const story =
  '---\r\nid: US-5 # keep this comment\r\nstatus: ready\r\napproval: approved\r\nsize: M\r\nepic: EP-002\r\nrequirements: [FR-003, FR-007]\r\ndepends_on:\r\n  - id: US-2\r\n    rationale: needs login\r\nowner: team-a\r\n---\r\n# Story\r\n\r\nText.\r\n';

describe('US-218 AC-1: properties instead of YAML', () => {
  it('reads status, approval, size, epic, links, dependencies and other keys', () => {
    expect(frontMatterProperties(story)).toEqual({
      status: 'ready',
      approval: 'approved',
      fields: [
        { key: 'size', values: ['M'] },
        { key: 'epic', values: ['EP-002'] },
        { key: 'requirements', values: ['FR-003', 'FR-007'] },
        { key: 'depends_on', values: ['US-2'] },
      ],
      more: [
        { key: 'id', values: ['US-5'] },
        { key: 'owner', values: ['team-a'] },
      ],
    });
    expect(frontMatterProperties('# no front matter')).toBeNull();
    expect(frontMatterProperties('---\n: [broken\n---\n')).toEqual({ status: null, approval: null, fields: [], more: [], invalid: true });
  });

  it('renders badges and chips; element chips open the element; Edit in Source is offered', async () => {
    const onOpen = vi.fn();
    const onEdit = vi.fn();
    render(<PropertiesBar properties={frontMatterProperties(story)!} onOpenElement={onOpen} onEditInSource={onEdit} />);
    const bar = screen.getByRole('group', { name: 'Properties' });
    expect(within(bar).getByText('Ready')).toBeInTheDocument();
    expect(within(bar).getByText('Approved')).toBeInTheDocument();
    await userEvent.click(within(bar).getByRole('button', { name: 'EP-002' }));
    expect(onOpen).toHaveBeenCalledWith('EP-002');
    expect(within(bar).getByText('M').tagName).not.toBe('BUTTON');
    await userEvent.click(within(bar).getByRole('button', { name: 'Edit in Source' }));
    expect(onEdit).toHaveBeenCalledOnce();
    expect(within(bar).getByText('More')).toBeInTheDocument();
  });
});

describe('US-218 AC-2/AC-3: in the editor; front matter never changed by the rendered view', () => {
  it('shows the bar instead of YAML, Edit in Source puts the cursor into the front matter, and edits keep its bytes', async () => {
    let editor: RenderedEditor | undefined;
    const onChange = vi.fn();
    function Harness() {
      const [value, setValue] = useState(story);
      return (
        <MarkdownDocumentEditor
          value={value}
          label="Story"
          onChange={(v) => {
            setValue(v);
            onChange(v);
          }}
          onRenderedReady={(e) => (editor = e)}
        />
      );
    }
    render(<Harness />);
    await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 });
    expect(screen.getByRole('group', { name: 'Properties' })).toBeInTheDocument();
    const view = editor!.view();
    let at = -1;
    view.state.doc.descendants((n, pos) => {
      if (at < 0 && n.isText && n.text === 'Text.') at = pos + 4;
    });
    act(() => view.dispatch(view.state.tr.insertText(' more', at)));
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenLastCalledWith(story.replace('Text.', 'Text more.'));

    await userEvent.click(screen.getByRole('button', { name: 'Edit in Source' }));
    await waitFor(() => expect(document.querySelector('.cm-content')).not.toBeNull());
    const cm = EditorView.findFromDOM(document.querySelector('.cm-content') as HTMLElement)!;
    expect(cm.state.doc.lineAt(cm.state.selection.main.head).number).toBe(2);
  });
});
