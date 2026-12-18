// SPDX-License-Identifier: Apache-2.0
// Protected source blocks (US-217, FR-187, ADR-039 (4)): top-level blocks the rendered editor cannot represent without
// loss are kept as raw text — a Milkdown node that renders the source in a monospace box and serialises it unchanged.
import type { Root, RootContent } from 'mdast';
import remarkGfm from 'remark-gfm';
import remarkStringify from 'remark-stringify';
import { unified } from 'unified';
import { $nodeSchema, $remark } from '@milkdown/utils';
import { fingerprintOf, topLevelBlocks, type TopLevelBlock } from './block-splice.js';

export type ProtectedReason = 'html' | 'definition' | 'footnote' | 'placeholder' | 'round_trip';

const stringifier = unified().use(remarkGfm).use(remarkStringify);
const PLACEHOLDER = /\{\{[^}\n]*\}\}/;

/**
 * Whether a block's source has what may not read back the same after serialisation: escapes, entities, HTML or
 * autolinks, (reference) links, tabs, block quotes. Other blocks skip the round-trip check, which costs a stringify
 * and a parse per block (NFR-043: none of the 5,500 blocks of this repository's specification needs it otherwise).
 */
export const needsRoundTripCheck = (source: string): boolean => /[\\&<[\t]|^[ \t]*>/m.test(source);

/** Why a top-level block (`node` at `start`…`end` of `source`) must stay raw, or null when the editor can own it. */
function reasonOf(source: string, node: RootContent, start: number, end: number, fingerprint: () => string): ProtectedReason | null {
  const type = node.type;
  if (type === 'html') return 'html';
  if (type === 'definition') return 'definition';
  if (type === 'footnoteDefinition') return 'footnote';
  const text = source.slice(start, end);
  if (PLACEHOLDER.test(text)) return 'placeholder';
  if (!needsRoundTripCheck(text)) return null;
  // A block whose Markdown would not read back to the same structure (reference links, escapes, unusual nesting).
  const again = topLevelBlocks(String(stringifier.stringify({ type: 'root', children: [node] } as Root)));
  return again.length === 1 && again[0]!.fingerprint === fingerprint() ? null : 'round_trip';
}

/** Why a top-level block of `source` must stay raw, or null when the rendered editor can own it. */
export function protectedBlockReason(source: string, block: TopLevelBlock): ProtectedReason | null {
  return reasonOf(source, block.node, block.start, block.end, () => block.fingerprint);
}

/** mdast node carrying the raw text of a protected block. */
interface ProtectedNode {
  type: 'protectedBlock';
  value: string;
}

/** remark step: replaces protected top-level blocks by their raw source text. */
export const protectedRemark = $remark('specforgeProtectedBlocks', () => () => (tree: Root, file: { value?: unknown }) => {
  const source = String(file.value ?? '');
  // The tree is the one remark just parsed (before any preset changed it): no second parse of the document.
  tree.children = tree.children.map((child) => {
    const start = child.position?.start.offset;
    const end = child.position?.end.offset;
    if (start === undefined || end === undefined) return child;
    return reasonOf(source, child, start, end, () => fingerprintOf(child))
      ? ({ type: 'protectedBlock', value: source.slice(start, end), position: child.position } as unknown as RootContent)
      : child;
  });
});

/** The ProseMirror node: plain text in a monospace box, labelled *Source*, with *Edit in Source*. */
export const protectedSchema = $nodeSchema('protected_block', () => ({
  content: 'text*',
  group: 'block',
  marks: '',
  code: true,
  defining: true,
  parseDOM: [{ tag: 'div[data-type="protected"]', contentElement: 'pre', preserveWhitespace: 'full' as const }],
  toDOM: () =>
    [
      'div',
      { 'data-type': 'protected', class: 'protected-block' },
      [
        'div',
        { class: 'protected-head', contenteditable: 'false' },
        ['span', { class: 'protected-label' }, 'Source'],
        ['button', { type: 'button', class: 'btn btn-ghost btn-sm protected-edit', 'data-action': 'edit-source' }, 'Edit in Source'],
      ],
      ['pre', { class: 'protected-text' }, 0],
    ] as const,
  parseMarkdown: {
    match: (node: { type: string }) => node.type === 'protectedBlock',
    runner: (state, node, type) => {
      state.openNode(type);
      const value = (node as unknown as ProtectedNode).value;
      if (value) state.addText(value.replace(/\r\n/g, '\n'));
      state.closeNode();
    },
  },
  toMarkdown: {
    match: (node) => node.type.name === 'protected_block',
    runner: (state, node) => {
      state.addNode('html', undefined, node.textContent);
    },
  },
}));
