// SPDX-License-Identifier: Apache-2.0
// Markdown document editor (US-216, FR-183, FR-184, ui_design_concept.md §8.9): the body rendered and editable
// (Milkdown, lazy) by default, the CodeMirror source one tab away. Tabs sit at the bottom; Ctrl/Cmd+/ toggles. Every
// rendered edit is spliced into the file so only changed blocks differ (FR-185); the front matter is never touched by
// the rendered view. D51 (US-228 – US-236): a formatting toolbar at the top while the editor has the focus.
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { EditorView as SourceView } from '@codemirror/view';
import { MarkdownEditor } from '../specs/MarkdownEditor.js';
import { spliceDocument, splitFrontMatter, stringifyOptions, topLevelBlocks } from './block-splice.js';
import { useEditorTools } from './editor-tools.js';
import { FormatToolbar, type FormatTarget } from './FormatToolbar.js';
import type { FormatCommandId } from './format-commands.js';
import type { RenderedEditor } from './milkdown.js';
import { sourceTarget } from './source-target.js';
import { frontMatterProperties, PropertiesBar } from './PropertiesBar.js';

export type EditorViewMode = 'rendered' | 'source';

/** Performance measure from mounting the rendered view to an editable editor (NFR-043, US-221 AC-3). */
export const RENDERED_READY_MEASURE = 'specforge:rendered-editor:ready';

export interface MarkdownDocumentEditorProps {
  /** The whole file, front matter included. */
  value: string;
  onChange(value: string): void;
  /** Accessible name of the editable area. */
  label: string;
  /** Moves to this 1-based line of the file (finding jumps); `seq` repeats a jump. */
  focusLine?: { line: number; seq: number } | null;
  readOnly?: boolean;
  /** Right side of the tab bar: save state and actions. */
  status?: ReactNode;
  /** Shown above the rendered body, below the front matter's properties bar. */
  header?: ReactNode;
  /** Switches the view from outside (e.g. *Edit in Source*); `seq` repeats a request. */
  viewRequest?: { view: EditorViewMode; line?: number; seq: number } | null;
  /** The rendered editor once it is mounted (tests, focus management). */
  onRenderedReady?(editor: RenderedEditor): void;
  /** Opens an element named by a properties-bar chip (US-218). */
  onOpenElement?(id: string): void;
  /** Imperative access: `flush()` reports pending rendered edits now and returns the current file (save shortcuts). */
  controller?: Ref<MarkdownDocumentController>;
  /** Workspace-relative path of the document: images and ID prefixes (D51). */
  path?: string | null;
  /** Document kind when the front matter has none (e.g. a story section); section tools and ID prefixes. */
  kind?: string | null;
  /** The formatting toolbar: `section` omits the section tools (story drawer, US-236 AC-3), `none` hides it. */
  toolbar?: 'full' | 'section' | 'none';
}

/** Below this editor width the toolbar's later groups move into *More* (US-236 AC-2). */
export const COMPACT_TOOLBAR_WIDTH = 560;

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/svg+xml', 'image/webp']);

/** The front matter's `kind:` value, if any. */
function frontMatterKind(text: string): string | null {
  const { frontMatter } = splitFrontMatter(text);
  return /^kind:\s*['"]?([\w-]+)/m.exec(frontMatter)?.[1] ?? null;
}

/** An image file of a paste or drop (US-233 AC-1). */
function imageFile(data: DataTransfer | null): File | null {
  for (const file of data?.files ?? []) if (IMAGE_TYPES.has(file.type)) return file;
  return null;
}

export interface MarkdownDocumentController {
  /** Applies edits the rendered editor has not reported yet (debounce) and returns the whole file. */
  flush(): string;
}

/** Index of the top-level block of `body` that holds the 1-based body line (or the next block after it). */
function blockIndexAt(body: string, line: number): number {
  let offset = 0;
  for (let l = 1; l < line; l++) {
    const next = body.indexOf('\n', offset);
    if (next < 0) break;
    offset = next + 1;
  }
  const blocks = topLevelBlocks(body);
  const index = blocks.findIndex((b) => b.end >= offset);
  return index < 0 ? blocks.length - 1 : index;
}

const lineCount = (text: string) => (text === '' ? 0 : text.split('\n').length - 1);

export function MarkdownDocumentEditor({
  value,
  onChange,
  label,
  focusLine = null,
  readOnly = false,
  status,
  header,
  viewRequest = null,
  onRenderedReady,
  onOpenElement,
  controller,
  path = null,
  kind = null,
  toolbar = 'full',
}: MarkdownDocumentEditorProps) {
  const [view, setView] = useState<EditorViewMode>('rendered');
  const tools = useEditorTools();
  const [target, setTarget] = useState<FormatTarget | null>(null);
  const [focused, setFocused] = useState(false);
  const [held, setHeld] = useState(false);
  const [compact, setCompact] = useState(false);
  const [request, setRequest] = useState<{ id: FormatCommandId; seq: number; file?: File } | null>(null);
  const listeners = useRef(new Set<() => void>());
  const showToolbar = toolbar !== 'none' && !readOnly;
  const [sourceFocus, setSourceFocus] = useState<{ line: number; seq: number } | null>(null);
  // Bumped when the rendered editor must be rebuilt from `value` (view switch, external change).
  const [renderKey, setRenderKey] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<RenderedEditor | undefined>(undefined);
  const current = useRef(value);
  const emitted = useRef(value);
  const changed = useRef(onChange);
  changed.current = onChange;
  const ready = useRef(onRenderedReady);
  ready.current = onRenderedReady;
  // A jump requested while the rendered editor is still loading; applied once it is mounted.
  const pendingFocus = useRef<number | null>(null);
  // Set when the keyboard focus was in the editor at a view switch: the new view takes it over (§8.9).
  const keepFocus = useRef(false);

  /** Applies the rendered editor's serialised body to the file; reports only real changes. */
  const applyRendered = useCallback((body: string) => {
    const next = spliceDocument(current.current, body);
    if (next === current.current) return;
    current.current = next;
    emitted.current = next;
    changed.current(next);
  }, []);

  useImperativeHandle(
    controller,
    () => ({
      flush: () => {
        if (editor.current?.hasPendingChanges()) applyRendered(editor.current.markdown());
        return current.current;
      },
    }),
    [applyRendered],
  );

  // A value from outside (reload, "take theirs") rebuilds the rendered editor; our own changes do not.
  useEffect(() => {
    current.current = value;
    if (value !== emitted.current) {
      emitted.current = value;
      setRenderKey((k) => k + 1);
    }
  }, [value]);

  /** Moves to, scrolls to and highlights the rendered block holding the 1-based file line. */
  const focusRendered = useCallback((line: number) => {
    if (!editor.current) return false;
    const { frontMatter, body } = splitFrontMatter(current.current);
    return editor.current.focusBlock(blockIndexAt(body, Math.max(1, line - lineCount(frontMatter))));
  }, []);

  useEffect(() => {
    if (view !== 'rendered' || !host.current) return;
    let cancelled = false;
    let mounted: RenderedEditor | undefined;
    const root = host.current;
    const { body } = splitFrontMatter(current.current);
    const started = performance.now();
    void import('./milkdown.js').then(async ({ createRenderedEditor }) => {
      if (cancelled) return;
      mounted = await createRenderedEditor(root, {
        markdown: body,
        label,
        readOnly,
        style: stringifyOptions(body),
        onChange: (md) => {
          if (!cancelled) applyRendered(md);
        },
        onUpdate: () => listeners.current.forEach((l) => l()),
        ...(tools && path ? { resolveImage: (src: string) => tools.asset(path, src) } : {}),
      });
      if (cancelled) {
        void mounted.destroy();
        return;
      }
      editor.current = mounted;
      const rendered = mounted;
      setTarget({
        view: 'rendered',
        state: () => rendered.formatState(),
        run: (id, args) => rendered.run(id, args),
        focus: () => rendered.view().focus(),
        textBefore: () => rendered.textBefore(),
        text: () => rendered.text(),
        sectionHasContent: () => rendered.sectionHasContent(),
        subscribe: (listener) => {
          listeners.current.add(listener);
          return () => listeners.current.delete(listener);
        },
      });
      performance.measure(RENDERED_READY_MEASURE, { start: started, detail: { bytes: body.length } });
      if (keepFocus.current) mounted.view().focus();
      keepFocus.current = false;
      if (pendingFocus.current !== null) focusRendered(pendingFocus.current);
      pendingFocus.current = null;
      ready.current?.(mounted);
    });
    return () => {
      cancelled = true;
      editor.current = undefined;
      setTarget(null);
      root.replaceChildren();
      if (mounted) void mounted.destroy();
    };
  }, [view, renderKey, label, readOnly, applyRendered, focusRendered, tools, path]);

  // US-236 AC-2: a narrow editor gets the compact toolbar.
  useEffect(() => {
    const element = root.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => setCompact((entry?.contentRect.width ?? Infinity) < COMPACT_TOOLBAR_WIDTH));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The source view takes over the keyboard focus after a switch from the rendered view.
  useEffect(() => {
    if (view !== 'source' || !keepFocus.current) return;
    keepFocus.current = false;
    const cm = root.current?.querySelector('.cm-content');
    if (cm) SourceView.findFromDOM(cm as HTMLElement)?.focus();
  }, [view]);

  useEffect(() => {
    if (!focusLine) return;
    if (view === 'source') {
      setSourceFocus(focusLine);
      return;
    }
    if (!editor.current || !focusRendered(focusLine.line)) pendingFocus.current = focusLine.line;
  }, [focusLine, view, focusRendered]);

  /** 1-based file line where the top-level block with this index starts. */
  const blockLine = (index: number): number => {
    const { frontMatter, body } = splitFrontMatter(current.current);
    const start = topLevelBlocks(body)[index]?.start ?? 0;
    return lineCount(frontMatter) + lineCount(body.slice(0, start)) + 1;
  };

  /** The file line at the top of the visible part of the current view (null = the start of the file). */
  const topVisibleLine = (): number | null => {
    const container = root.current;
    if (!container) return null;
    const top = Math.max(0, container.getBoundingClientRect().top);
    if (view === 'rendered') {
      const blocks = [...(container.querySelector('.rendered-editor-content')?.children ?? [])];
      const index = blocks.findIndex((b) => b.getBoundingClientRect().bottom > top);
      return index > 0 ? blockLine(index) : null;
    }
    const cm = container.querySelector('.cm-content');
    const source = cm ? SourceView.findFromDOM(cm as HTMLElement) : null;
    if (!source || top - source.documentTop <= 0) return null;
    const line = source.state.doc.lineAt(source.lineBlockAtHeight(top - source.documentTop).from).number;
    return line > 1 ? line : null;
  };

  const switchTo = useCallback(
    (next: EditorViewMode, line?: number) => {
      if (next === view) return;
      // Only an edit not yet reported is serialised (a 200 KB document costs a serialisation and two parses, NFR-043).
      if (view === 'rendered' && editor.current?.hasPendingChanges()) applyRendered(editor.current.markdown());
      // Keeps the block at the top of the view in view (US-216 AC-2) unless a line was asked for.
      const target = line ?? topVisibleLine();
      const active = document.activeElement;
      keepFocus.current = !!active && !!root.current?.contains(active) && !active.closest('.editor-tabbar');
      setView(next);
      if (target === null) return;
      if (next === 'source') setSourceFocus({ line: target, seq: Date.now() });
      else pendingFocus.current = target;
    },
    [view, applyRendered],
  );

  /** *Edit in Source* of a protected block (US-217): the source view at the block's first line. */
  const onRenderedClick = (e: MouseEvent<HTMLDivElement>) => {
    const button = (e.target as HTMLElement).closest('[data-action="edit-source"]');
    const block = button?.closest('.protected-block');
    const content = block?.parentElement;
    if (!block || !content) return;
    e.preventDefault();
    switchTo('source', blockLine([...content.children].indexOf(block)));
  };

  useEffect(() => {
    if (viewRequest) switchTo(viewRequest.view, viewRequest.line);
    // Only a new request switches; `switchTo` changes with the view.
  }, [viewRequest]);

  const ask = (id: FormatCommandId, file?: File) => setRequest({ id, seq: Date.now(), ...(file ? { file } : {}) });

  const onKeyDownCapture = (e: KeyboardEvent) => {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === '/' && mod) {
      e.preventDefault();
      e.stopPropagation();
      switchTo(view === 'rendered' ? 'source' : 'rendered');
      return;
    }
    if (!showToolbar || (e.target as HTMLElement).closest('.format-toolbar-wrap')) return;
    // US-228 AC-4: Alt+F10 moves the focus to the toolbar.
    if (e.altKey && e.key === 'F10') {
      e.preventDefault();
      const toolbarEl = root.current?.querySelector('.format-toolbar');
      (
        toolbarEl?.querySelector<HTMLElement>('[data-toolbar-item][tabindex="0"]') ??
        toolbarEl?.querySelector<HTMLElement>('[data-toolbar-item]')
      )?.focus();
      return;
    }
    // US-229 AC-3: Ctrl/Cmd+K opens the link field; in Source the inline shortcuts work as in the rendered view.
    const key = e.key.toLowerCase();
    const shortcut = mod && !e.altKey && !e.shiftKey ? ({ k: 'link', b: 'bold', i: 'italic', e: 'code' } as const)[key as 'k'] : undefined;
    if (shortcut && (shortcut === 'link' || view === 'source')) {
      e.preventDefault();
      e.stopPropagation();
      ask(shortcut);
    }
  };

  // US-233 AC-1: a pasted or dropped image file starts the image flow.
  const onImageTransfer = (e: ClipboardEvent | DragEvent, data: DataTransfer | null) => {
    const file = showToolbar ? imageFile(data) : null;
    if (!file || !tools || !path) return;
    e.preventDefault();
    e.stopPropagation();
    ask('image', file);
  };

  const sourceView = useRef<SourceView | undefined>(undefined);
  const onSourceView = useCallback((v: SourceView | undefined) => {
    sourceView.current = v;
    setTarget(v ? sourceTarget(v, () => listeners.current) : null);
  }, []);

  const properties = view === 'rendered' ? frontMatterProperties(value) : null;

  const documentKind = kind ?? frontMatterKind(value);

  return (
    <div
      ref={root}
      className="markdown-document"
      onKeyDownCapture={onKeyDownCapture}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
      onPasteCapture={(e) => onImageTransfer(e, e.clipboardData)}
      onDropCapture={(e) => onImageTransfer(e, e.dataTransfer)}
    >
      {showToolbar && (
        <FormatToolbar
          idle={!focused && !held}
          target={target}
          variant={toolbar === 'section' ? 'section' : 'full'}
          compact={compact}
          kind={documentKind}
          documentPath={path}
          onHold={setHeld}
          request={request}
        />
      )}
      {view === 'rendered' ? (
        <div className="markdown-document-rendered">
          {properties && (
            <PropertiesBar
              properties={properties}
              {...(onOpenElement ? { onOpenElement } : {})}
              onEditInSource={() => switchTo('source', 2)}
            />
          )}
          {header}
          <div ref={host} className="rendered-editor" onClick={onRenderedClick} />
        </div>
      ) : (
        <MarkdownEditor
          value={value}
          label={label}
          focusLine={sourceFocus}
          onChange={(v) => {
            current.current = v;
            emitted.current = v;
            changed.current(v);
          }}
          onView={onSourceView}
          onUpdate={() => listeners.current.forEach((l) => l())}
        />
      )}
      <div className="editor-tabbar">
        <div role="tablist" aria-label="Editor view" className="editor-tabs">
          {(['rendered', 'source'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              role="tab"
              className="editor-tab"
              aria-selected={view === mode}
              title={`${mode === 'rendered' ? 'Rendered' : 'Source'} (Ctrl+/)`}
              onClick={() => switchTo(mode)}
            >
              {mode === 'rendered' ? 'Rendered' : 'Source'}
            </button>
          ))}
        </div>
        {status !== undefined && <div className="editor-tabbar-status">{status}</div>}
      </div>
    </div>
  );
}
