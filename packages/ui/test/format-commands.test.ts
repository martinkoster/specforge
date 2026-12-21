// SPDX-License-Identifier: Apache-2.0
// US-228 AC-2 (FR-189, ADR-040 (1)): one command layer with label, icon and shortcut per action.
// US-230 (FR-189, FR-184): pure Source transforms, active-state detection and property tests.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  FORMAT_COMMANDS,
  formatCommand,
  minimalChange,
  sourceCommand,
  sourceState,
  tableMarkdown,
  tooltipText,
  type FormatCommandId,
} from '../src/markdown/format-commands.js';

const run = (text: string, from: number, to: number, id: FormatCommandId, args = {}) => sourceCommand(id, text, { from, to }, args);

describe('US-228 AC-2: the command layer', () => {
  it('every action has a label and an icon; tooltips read "Label (Shortcut)" with Ctrl or ⌘', () => {
    for (const command of FORMAT_COMMANDS) {
      expect(command.label, command.id).toMatch(/^[A-Z]/);
      expect(command.icon, command.id).toBeDefined();
    }
    expect(tooltipText(formatCommand('bold'), false)).toBe('Bold (Ctrl+B)');
    expect(tooltipText(formatCommand('bold'), true)).toBe('Bold (⌘B)');
    expect(tooltipText(formatCommand('strike'), false)).toBe('Strikethrough (Ctrl+Alt+X)');
    expect(tooltipText(formatCommand('link'), false)).toBe('Link (Ctrl+K)');
    expect(tooltipText(formatCommand('redo'), true)).toBe('Redo (⌘Y)');
    expect(tooltipText(formatCommand('table'), false)).toBe('Table');
  });
});

describe('US-230 AC-1: Source transforms', () => {
  it('wraps the selection, the word at the cursor or a selected placeholder', () => {
    expect(run('make it bold', 8, 12, 'bold')).toEqual({ text: 'make it **bold**', from: 10, to: 14 });
    expect(run('make it bold', 2, 2, 'italic')).toEqual({ text: '*make* it bold', from: 1, to: 5 });
    expect(run('a  b', 2, 2, 'code')).toEqual({ text: 'a `code` b', from: 3, to: 7 });
    expect(run('x', 0, 1, 'strike')).toEqual({ text: '~~x~~', from: 2, to: 3 });
  });

  it('unwraps an already wrapped selection (toggle)', () => {
    expect(run('make it **bold**', 10, 14, 'bold')).toEqual({ text: 'make it bold', from: 8, to: 12 });
    expect(run('make it **bold**', 8, 16, 'bold')).toEqual({ text: 'make it bold', from: 8, to: 12 });
    expect(run('a **b** c', 4, 4, 'bold')).toEqual({ text: 'a b c', from: 2, to: 3 });
  });

  it('prefixes, switches and toggles line starts', () => {
    expect(run('Title\nbody', 2, 2, 'h2')).toEqual({ text: '## Title\nbody', from: 0, to: 8 });
    expect(run('## Title', 4, 4, 'paragraph')).toEqual({ text: 'Title', from: 0, to: 5 });
    expect(run('# Title', 3, 3, 'h3')?.text).toBe('### Title');
    expect(run('one\ntwo', 0, 7, 'bulletList')?.text).toBe('- one\n- two');
    expect(run('- one\n- two', 0, 11, 'bulletList')?.text).toBe('one\ntwo');
    expect(run('- one\n- two', 0, 11, 'orderedList')?.text).toBe('1. one\n2. two');
    expect(run('one', 0, 0, 'taskList')?.text).toBe('- [ ] one');
    expect(run('- [x] one', 0, 0, 'taskList')?.text).toBe('one');
    expect(run('quote me', 0, 0, 'quote')?.text).toBe('> quote me');
  });

  it('indents and outdents list lines only', () => {
    expect(run('- a\n- b', 4, 4, 'indent')?.text).toBe('- a\n  - b');
    expect(run('- a\n  - b', 6, 6, 'outdent')?.text).toBe('- a\n- b');
    expect(run('plain', 0, 0, 'indent')).toBeNull();
  });

  it('inserts fences, rules, links, tables, images and plain text', () => {
    expect(run('a\nb', 0, 3, 'codeBlock', { language: 'ts' })?.text).toBe('```ts\na\nb\n```');
    expect(run('a', 1, 1, 'hr')?.text).toBe('a\n\n---\n');
    expect(run('see docs', 4, 8, 'link', { url: 'https://x.test' })).toEqual({ text: 'see [docs](https://x.test)', from: 4, to: 26 });
    expect(run('', 0, 0, 'table', { rows: 2, cols: 3 })?.text).toBe(tableMarkdown(2, 3));
    expect(tableMarkdown(2, 3)).toBe('| Column 1 | Column 2 | Column 3 |\n| --- | --- | --- |\n|  |  |  |\n');
    expect(run('x', 1, 1, 'image', { alt: 'Flow', path: '../assets/flow.png' })?.text).toBe('x![Flow](../assets/flow.png)');
    expect(run('ab', 1, 1, 'insertText', { insert: 'FR-002' })).toEqual({ text: 'aFR-002b', from: 7, to: 7 });
  });

  it('clear formatting removes inline markers inside the selection', () => {
    expect(run('a **b** *c* ~~d~~ `e`', 0, 21, 'clear')?.text).toBe('a b c d e');
  });

  it('a minimal change touches only the differing range', () => {
    expect(minimalChange('abc def', 'abc xdef')).toEqual({ from: 4, to: 4, insert: 'x' });
    expect(minimalChange('same', 'same')).toBeNull();
  });
});

describe('US-230 AC-2: active state in Source', () => {
  it('detects inline formats around the cursor and the block type of the line', () => {
    expect(sourceState('a **bold** b', 5, 5)).toMatchObject({ block: 'paragraph' });
    expect([...sourceState('a **bold** b', 5, 5).active]).toContain('bold');
    expect([...sourceState('a *it* b', 4, 4).active]).toEqual(['italic']);
    expect([...sourceState('a ~~x~~ `y`', 9, 9).active]).toEqual(['code']);
    expect(sourceState('## Title', 4, 4).block).toBe('h2');
    expect([...sourceState('- [ ] task', 7, 7).active]).toContain('taskList');
    expect([...sourceState('1. item', 4, 4).active]).toContain('orderedList');
    expect([...sourceState('> q', 2, 2).active]).toContain('quote');
  });
});

describe('US-230 AC-4: properties of the transforms', () => {
  const line = fc.stringMatching(/^[a-z][a-z ]{0,12}[a-z]$/);
  const doc = fc.array(line, { minLength: 1, maxLength: 6 }).map((lines) => lines.join('\n'));

  it('applying a toggle twice restores the original text', () => {
    const toggles: FormatCommandId[] = ['bold', 'italic', 'strike', 'code', 'bulletList', 'orderedList', 'taskList', 'quote'];
    fc.assert(
      fc.property(doc, fc.nat(), fc.nat(), fc.constantFrom(...toggles), (text, a, b, id) => {
        let [from, to] = [a % (text.length + 1), b % (text.length + 1)].sort((x, y) => x - y) as [number, number];
        // Inline toggles need a selection inside one line without the line break.
        if (['bold', 'italic', 'strike', 'code'].includes(id)) {
          const lineStart = text.lastIndexOf('\n', from - 1) + 1;
          const lineEnd = text.indexOf('\n', from) < 0 ? text.length : text.indexOf('\n', from);
          to = Math.min(Math.max(to, from), lineEnd);
          from = Math.max(from, lineStart);
          // Spaces at the edges cannot be wrapped (Markdown would not read them as emphasis); trim like the editor does.
          while (from < to && text[from] === ' ') from++;
          while (to > from && text[to - 1] === ' ') to--;
          if (from === to) return;
        }
        const once = sourceCommand(id, text, { from, to }, {})!;
        const twice = sourceCommand(id, once.text, { from: once.from, to: once.to }, {})!;
        expect(twice.text).toBe(text);
      }),
    );
  });

  it('line transforms never change text outside the selected lines', () => {
    fc.assert(
      fc.property(doc, fc.nat(), fc.constantFrom<FormatCommandId>('h2', 'bulletList', 'quote', 'taskList'), (text, a, id) => {
        const at = a % (text.length + 1);
        const lineStart = text.lastIndexOf('\n', at - 1) + 1;
        const lineEnd = text.indexOf('\n', at) < 0 ? text.length : text.indexOf('\n', at);
        const result = sourceCommand(id, text, { from: at, to: at }, {})!;
        const grown = result.text.length - text.length;
        expect(result.text.slice(0, lineStart)).toBe(text.slice(0, lineStart));
        expect(result.text.slice(lineEnd + grown)).toBe(text.slice(lineEnd));
      }),
    );
  });
});
