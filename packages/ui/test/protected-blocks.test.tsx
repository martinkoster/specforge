// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-217 (FR-187, ADR-039 (4)): content the rendered editor cannot represent is a protected source block, written back
// exactly as typed.
import { act, render, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { MarkdownDocumentEditor } from '../src/markdown/MarkdownDocumentEditor.js';
import type { RenderedEditor } from '../src/markdown/milkdown.js';
import { needsRoundTripCheck, protectedBlockReason } from '../src/markdown/protected-blocks.js';
import { topLevelBlocks } from '../src/markdown/block-splice.js';

afterEach(cleanupChecked);
vi.setConfig({ testTimeout: 60_000 });

const skill =
  '---\nname: stories\n---\n# Stories skill\n\nWrite stories to {{folders.stories}}/US-xxx.md.\n\n<!-- maintainer note: keep -->\n\nPlain paragraph.\n\n[ref]: https://example.com\n';

function mount(initial: string, onChange = vi.fn()) {
  let editor: RenderedEditor | undefined;
  function Harness() {
    const [value, setValue] = useState(initial);
    return (
      <MarkdownDocumentEditor
        value={value}
        label="Skill text"
        onChange={(v) => {
          setValue(v);
          onChange(v);
        }}
        onRenderedReady={(e) => (editor = e)}
      />
    );
  }
  render(<Harness />);
  return { onChange, editor: async () => (await waitFor(() => expect(editor).toBeDefined(), { timeout: 15_000 }), editor!) };
}

function insertAfter(editor: RenderedEditor, after: string, text: string): void {
  const view = editor.view();
  let at = -1;
  view.state.doc.descendants((node, pos) => {
    if (at < 0 && node.isText && node.text?.includes(after)) at = pos + node.text.indexOf(after) + after.length;
  });
  act(() => view.dispatch(view.state.tr.insertText(text, at)));
}

describe('US-217 AC-1: unrepresentable blocks are protected', () => {
  it('classifies HTML, definitions, footnotes and placeholders', () => {
    const body = 'A {{x}} b.\n\n<div>raw</div>\n\n[a]: /x\n\n[^1]: note\n\nPlain *text*.\n';
    expect(topLevelBlocks(body).map((b) => protectedBlockReason(body, b))).toEqual(['placeholder', 'html', 'definition', 'footnote', null]);
  });

  it('a reference link would not read back the same (round trip); plain blocks skip that check (NFR-043)', () => {
    const body = 'See [a][b].\n\nPlain **bold** and `code`.\n\n[b]: /x\n';
    expect(topLevelBlocks(body).map((b) => protectedBlockReason(body, b))).toEqual(['round_trip', null, 'definition']);
    expect(['See [a][b].', 'a \\* b', 'a &amp; b', 'a <b>', '> quote', 'a\tb'].map(needsRoundTripCheck)).toEqual([
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(needsRoundTripCheck('Plain **bold**, *em*, `code` and - lists | tables |')).toBe(false);
  });

  it('shows them as monospace Source blocks with Edit in Source', async () => {
    const { editor } = mount(skill);
    await editor();
    const blocks = [...document.querySelectorAll('.protected-block')];
    expect(blocks.map((b) => b.querySelector('pre')?.textContent)).toEqual([
      'Write stories to {{folders.stories}}/US-xxx.md.',
      '<!-- maintainer note: keep -->',
      '[ref]: https://example.com',
    ]);
    expect(blocks[0]!.querySelector('.protected-label')).toHaveTextContent('Source');
    expect(blocks[0]!.querySelector('button')).toHaveTextContent('Edit in Source');
  });
});

describe('US-217 AC-2/AC-3: written back exactly', () => {
  it('editing another paragraph leaves placeholder, comment and definition byte-identical', async () => {
    const { editor, onChange } = mount(skill);
    insertAfter(await editor(), 'Plain paragraph', ' changed');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenLastCalledWith(skill.replace('Plain paragraph.', 'Plain paragraph changed.'));
  });

  it('text typed into a protected block is kept as typed, without escaping', async () => {
    const { editor, onChange } = mount(skill);
    insertAfter(await editor(), '{{folders.stories}}', '_{{id}}*');
    await waitFor(() => expect(onChange).toHaveBeenCalled());
    expect(onChange).toHaveBeenLastCalledWith(skill.replace('{{folders.stories}}/', '{{folders.stories}}_{{id}}*/'));
  });

  it('Edit in Source switches to the source view', async () => {
    const { editor } = mount(skill);
    await editor();
    await userEvent.click(document.querySelectorAll('.protected-block button')[1]!);
    await waitFor(() => expect(document.querySelector('.cm-content')).not.toBeNull());
  });
});
