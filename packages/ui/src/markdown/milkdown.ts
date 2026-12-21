// SPDX-License-Identifier: Apache-2.0
// Rendered Markdown editor (US-216, FR-183, ADR-039 (1)): Milkdown with CommonMark + GFM, history, clipboard and a
// change listener, mounted on a DOM element. Loaded on demand (lazy chunk, NFR-043); no React binding is needed (S5).
import {
  Editor,
  defaultValueCtx,
  editorViewCtx,
  editorViewOptionsCtx,
  prosePluginsCtx,
  remarkStringifyOptionsCtx,
  rootCtx,
} from '@milkdown/core';
import { clipboard } from '@milkdown/plugin-clipboard';
import { history } from '@milkdown/plugin-history';
import { listener, listenerConfigCtx, listenerCtx } from '@milkdown/plugin-listener';
import { commonmark } from '@milkdown/preset-commonmark';
import { gfm } from '@milkdown/preset-gfm';
import { getMarkdown } from '@milkdown/utils';
import { Plugin, PluginKey, TextSelection } from '@milkdown/prose/state';
import { Decoration, DecorationSet, type EditorView } from '@milkdown/prose/view';
import type { StringifyStyle } from './block-splice.js';
import type { FormatCommandId } from './format-commands.js';
import { imagePlugin } from './images.js';
import { renderedFormatState, runRenderedCommand, sectionHasContent, type FormatState, type RenderedArgs } from './rendered-commands.js';
import { protectedRemark, protectedSchema } from './protected-blocks.js';
import { tableToolbarPlugin, taskCheckboxPlugin } from './rendered-tools.js';

export interface RenderedEditorOptions {
  /** The Markdown body (no front matter). */
  markdown: string;
  /** Accessible name of the editable area. */
  label: string;
  readOnly?: boolean;
  /** Serialisation style of changed blocks (`stringifyOptions` of the file). */
  style: StringifyStyle;
  /** Called with the whole serialised body after an edit — never on load. */
  onChange(markdown: string): void;
  /** Called after every state change (selection or document): the toolbar re-reads `formatState()` (D51). */
  onUpdate?(): void;
  /** Image `src` → displayable URL (`specs.asset`, US-232 AC-4); null shows the muted placeholder with the path. */
  resolveImage?(src: string): Promise<string | null>;
}

export interface RenderedEditor {
  /** The whole body as Milkdown serialises it (counts as reported: no pending changes afterwards). */
  markdown(): string;
  /** Whether the document changed since the last `onChange` or `markdown()` (a view switch must flush it). */
  hasPendingChanges(): boolean;
  /** Moves the cursor to the top-level block with this index, scrolls to it and highlights it for a while. */
  focusBlock(index: number): boolean;
  view(): EditorView;
  /** Toolbar state at the cursor (D51, US-228 AC-3). */
  formatState(): FormatState;
  /** Runs a toolbar action as one undo step (US-228 AC-5). */
  run(id: FormatCommandId, args?: RenderedArgs): boolean;
  /** Whether the section at the cursor has content besides its heading (US-234 AC-3). */
  sectionHasContent(): boolean;
  /** Texts of the text blocks before the cursor, the cursor's block included (ID prefixes, US-235 AC-2). */
  textBefore(): string[];
  /** The document's text, blocks separated by line breaks. */
  text(): string;
  destroy(): Promise<void>;
}

/** Milkdown reports changes after this many milliseconds without further edits. */
export const CHANGE_DEBOUNCE_MS = 100;
const HIGHLIGHT_MS = 2000;

/** The highlighted block (`rendered-focus`) as a node decoration: ProseMirror owns its DOM and drops foreign classes. */
const highlightKey = new PluginKey<DecorationSet>('specforge-highlight');
const highlightPlugin = new Plugin<DecorationSet>({
  key: highlightKey,
  state: {
    init: () => DecorationSet.empty,
    apply(tr, set) {
      const meta = tr.getMeta(highlightKey) as { from: number; to: number } | null | undefined;
      if (meta === null) return DecorationSet.empty;
      if (meta) return DecorationSet.create(tr.doc, [Decoration.node(meta.from, meta.to, { class: 'rendered-focus' })]);
      return set.map(tr.mapping, tr.doc);
    },
  },
  props: { decorations: (state) => highlightKey.getState(state) },
});

/** Notifies after every view update (the formatting toolbar follows the cursor). */
function updatePlugin(notify: () => void): Plugin {
  return new Plugin({ view: () => ({ update: notify }) });
}

/** Mounted editors by their root element (tests, like CodeMirror's `EditorView.findFromDOM`). */
const mounted = new WeakMap<Element, RenderedEditor>();

/** The rendered editor mounted at `dom` or one of its ancestors. */
export function findRenderedEditor(dom: Element): RenderedEditor | undefined {
  for (let el: Element | null = dom; el; el = el.parentElement) {
    const found = mounted.get(el);
    if (found) return found;
  }
  return undefined;
}

export async function createRenderedEditor(root: HTMLElement, options: RenderedEditorOptions): Promise<RenderedEditor> {
  // The document as last reported; ProseMirror documents are immutable, so identity tells whether it changed.
  let reported: unknown = null;
  const editor = await Editor.make()
    .config((ctx) => {
      ctx.set(rootCtx, root);
      ctx.set(defaultValueCtx, options.markdown);
      ctx.set(listenerConfigCtx, { debounce: CHANGE_DEBOUNCE_MS });
      ctx.update(remarkStringifyOptionsCtx, (prev) => ({
        ...prev,
        bullet: options.style.bullet,
        emphasis: options.style.emphasis,
        strong: options.style.strong,
        fence: options.style.fence,
      }));
      ctx.update(editorViewOptionsCtx, (prev) => ({
        ...prev,
        editable: () => !options.readOnly,
        attributes: { class: 'rendered-editor-content', role: 'textbox', 'aria-multiline': 'true', 'aria-label': options.label },
      }));
      ctx.update(prosePluginsCtx, (plugins) => [
        ...plugins,
        highlightPlugin,
        taskCheckboxPlugin,
        tableToolbarPlugin(root),
        imagePlugin(options.resolveImage),
        updatePlugin(() => options.onUpdate?.()),
      ]);
      ctx.get(listenerCtx).markdownUpdated((current, markdown, previous) => {
        reported = current.get(editorViewCtx).state.doc;
        if (markdown !== previous) options.onChange(markdown);
      });
    })
    // Before the presets: their remark steps (e.g. inline links) drop definitions the protected blocks must keep.
    .use(protectedRemark)
    .use(protectedSchema)
    .use(commonmark)
    .use(gfm)
    .use(history)
    .use(clipboard)
    .use(listener)
    .create();
  const view = () => editor.action((ctx) => ctx.get(editorViewCtx));
  reported = view().state.doc;
  const rendered: RenderedEditor = {
    markdown: () => {
      reported = view().state.doc;
      return editor.action(getMarkdown());
    },
    hasPendingChanges: () => view().state.doc !== reported,
    view,
    formatState: () => renderedFormatState(view()),
    run: (id, args) => editor.action((ctx) => runRenderedCommand(ctx, id, args)),
    sectionHasContent: () => sectionHasContent(view()),
    textBefore: () => {
      const { state } = view();
      const texts: string[] = [];
      state.doc.descendants((node, pos) => {
        if (pos > state.selection.from) return false;
        if (node.isTextblock) texts.push(node.textContent);
        return true;
      });
      return texts;
    },
    text: () => {
      const { doc } = view().state;
      return doc.textBetween(0, doc.content.size, '\n', '\n');
    },
    focusBlock(index) {
      const v = view();
      let target: { from: number; to: number } | undefined;
      v.state.doc.forEach((node, offset, i) => {
        if (i === index) target = { from: offset, to: offset + node.nodeSize };
      });
      if (!target) return false;
      const tr = v.state.tr
        .setSelection(TextSelection.near(v.state.doc.resolve(target.from + 1)))
        .setMeta(highlightKey, target)
        .scrollIntoView();
      v.dispatch(tr);
      setTimeout(() => {
        if (!v.isDestroyed) v.dispatch(v.state.tr.setMeta(highlightKey, null));
      }, HIGHLIGHT_MS);
      return true;
    },
    destroy: async () => {
      mounted.delete(root);
      await editor.destroy();
    },
  };
  mounted.set(root, rendered);
  return rendered;
}
