// SPDX-License-Identifier: Apache-2.0
// Formatting toolbar (D51, FR-189 – FR-193, ADR-040, ui_design_concept.md §8.9): small icon buttons with tooltips at
// the top of a Markdown editor, for the rendered and the Source view alike (US-228 – US-236). The editor supplies a
// `FormatTarget`; project services (images, sections, IDs) come from `useEditorTools()`.
import { MoreHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import * as RadixMenu from '@radix-ui/react-dropdown-menu';
import { Dialog, Icon, Tooltip } from '../components/index.js';
import { useEditorTools, type ElementHit } from './editor-tools.js';
import { idPrefixAt, LOCAL_PREFIXES, nextLocalId } from './element-ids.js';
import {
  BLOCK_TYPES,
  FORMAT_COMMANDS,
  isMac,
  tooltipText,
  type BlockType,
  type FormatCommand,
  type FormatCommandId,
  type FormatGroup,
} from './format-commands.js';

export interface ToolbarState {
  active: ReadonlySet<FormatCommandId>;
  block: BlockType | null;
  disabled: ReadonlyMap<FormatCommandId, string>;
  link: string | null;
  headings: ReadonlySet<string>;
}

export interface FormatTargetArgs {
  language?: string;
  url?: string;
  remove?: boolean;
  rows?: number;
  cols?: number;
  alt?: string;
  path?: string;
  insert?: string;
  heading?: string;
  level?: number;
  order?: string[];
}

/** What the toolbar works on: the rendered editor or the Source view. */
export interface FormatTarget {
  view: 'rendered' | 'source';
  state(): ToolbarState;
  run(id: FormatCommandId, args?: FormatTargetArgs): boolean;
  focus(): void;
  /** Texts of the blocks (rendered) or lines (Source, without Markdown prefixes) before the cursor. */
  textBefore(): string[];
  /** The whole document text (local ID numbering). */
  text(): string;
  sectionHasContent(): boolean;
  subscribe(listener: () => void): () => void;
}

export interface FormatToolbarProps {
  target: FormatTarget | null;
  /** `section`: the story drawer's section editor — no section tools (US-236 AC-3). */
  variant?: 'full' | 'section';
  /** Narrow editors move the groups after *Lists* into *More* (US-236 AC-2). */
  compact?: boolean;
  /** Front-matter kind of the document (section tools, ID prefixes); null = unknown. */
  kind: string | null;
  /** Workspace-relative path of the document (images, ID prefixes); null = unknown. */
  documentPath: string | null;
  /** A popover or dialog of the toolbar is open: the editor keeps the toolbar visible. */
  onHold?(held: boolean): void;
  /**
   * The editor does not have the focus: the toolbar keeps its place but is invisible and inert, so focusing or leaving
   * the editor never shifts the layout (a click that blurs the editor would otherwise land elsewhere).
   */
  idle?: boolean;
  /** An action requested from outside (shortcuts such as Ctrl+K, a pasted or dropped image); `seq` repeats it. */
  request?: { id: FormatCommandId; seq: number; file?: File } | null;
}

const TOGGLES: ReadonlySet<FormatCommandId> = new Set([
  'bold',
  'italic',
  'strike',
  'code',
  'link',
  'bulletList',
  'orderedList',
  'taskList',
  'quote',
  'codeBlock',
]);
const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/svg+xml', 'image/webp'];
const GRID = 6;

type Popover = 'link' | 'codeBlock' | 'table' | 'sectionInsert' | 'reference' | null;

const EMPTY_STATE: ToolbarState = { active: new Set(), block: null, disabled: new Map(), link: null, headings: new Set() };

/** Groups shown inline; in the compact layout the rest goes into *More*. */
const INLINE_GROUPS: ReadonlySet<FormatGroup> = new Set(['text', 'lists']);

export function FormatToolbar({
  target,
  variant = 'full',
  compact = false,
  kind,
  documentPath,
  onHold,
  request = null,
  idle = false,
}: FormatToolbarProps) {
  const tools = useEditorTools();
  const mac = isMac();
  const [state, setState] = useState<ToolbarState>(EMPTY_STATE);
  const [popover, setPopover] = useState<Popover>(null);
  const [image, setImage] = useState<File | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [sections, setSections] = useState<{ heading: string; level: number }[] | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [focusIndex, setFocusIndex] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const bar = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!target) return;
    setState(target.state());
    return target.subscribe(() => setState(target.state()));
  }, [target]);

  useEffect(() => {
    onHold?.(popover !== null || image !== null || confirmDelete || menuOpen);
  }, [popover, image, confirmDelete, menuOpen, onHold]);

  // US-234 AC-1: the required sections of the document's kind.
  useEffect(() => {
    let current = true;
    setSections(null);
    if (tools && kind && variant === 'full')
      void tools.sections(kind).then(
        (s) => current && setSections(s),
        () => current && setSections([]),
      );
    return () => {
      current = false;
    };
  }, [tools, kind, variant]);

  const done = () => {
    setPopover(null);
    target?.focus();
  };

  const run = (id: FormatCommandId, args?: FormatTargetArgs) => {
    if (!target) return;
    target.run(id, args);
    setNotice(null);
    done();
  };

  /** Why an action is unavailable (tooltip and `aria-disabled`), or null. */
  const disabledReason = (id: FormatCommandId): string | null => {
    if (!target) return 'Click into the document first';
    const sectionTool = id === 'sectionInsert' || id === 'sectionUp' || id === 'sectionDown' || id === 'sectionDelete';
    if (sectionTool && target.view === 'source') return 'Switch to Rendered';
    if (id === 'sectionInsert') {
      if (!kind) return 'Section tools need a document kind';
      if (!tools) return 'Open a project to use the skill sections';
      if (sections !== null && sections.length === 0) return 'The skill of this document requires no sections';
    }
    if ((id === 'sectionUp' || id === 'sectionDown' || id === 'sectionDelete') && !kind) return 'Section tools need a document kind';
    if (id === 'image' && (!tools || !documentPath)) return 'Images need an open project and a saved document';
    if (id === 'nextId' || id === 'reference') {
      if (!tools) return 'The project has no index yet';
      if (id === 'nextId' && !idPrefixAt(target.textBefore(), kind, documentPath)) return 'No ID prefix at the cursor';
    }
    return state.disabled.get(id) ?? null;
  };

  const activate = async (command: FormatCommand) => {
    const id = command.id;
    if (disabledReason(id) !== null || !target) return;
    switch (id) {
      case 'link':
      case 'codeBlock':
      case 'table':
      case 'sectionInsert':
      case 'reference':
        if (id === 'codeBlock' && state.active.has('codeBlock')) return run('codeBlock');
        setPopover(popover === id ? null : id);
        return;
      case 'image':
        fileInput.current?.click();
        return;
      case 'sectionDelete':
        if (target.sectionHasContent()) setConfirmDelete(true);
        else run('sectionDelete');
        return;
      case 'nextId': {
        const prefix = idPrefixAt(target.textBefore(), kind, documentPath);
        if (!prefix) return;
        const id = LOCAL_PREFIXES.has(prefix) ? nextLocalId(target.text(), prefix) : await tools!.nextId(prefix);
        run('insertText', { insert: id });
        return;
      }
      default:
        run(id);
    }
  };

  const activateRef = useRef(activate);
  activateRef.current = activate;
  useEffect(() => {
    if (!request) return;
    if (request.file) {
      if (disabledReason('image') === null) setImage(request.file);
      return;
    }
    void activateRef.current(FORMAT_COMMANDS.find((c) => c.id === request.id)!);
    // Only a new request runs an action.
  }, [request]);

  const visible = FORMAT_COMMANDS.filter((c) => variant === 'full' || c.group !== 'sections');
  const inline = compact ? visible.filter((c) => INLINE_GROUPS.has(c.group) || c.group === 'history') : visible;
  const more = compact ? visible.filter((c) => !INLINE_GROUPS.has(c.group) && c.group !== 'history') : [];

  // Roving tabindex (US-228 AC-4): ←/→ move between the toolbar's items, Esc returns to the editor.
  const items = () => [...(bar.current?.querySelectorAll<HTMLElement>('[data-toolbar-item]') ?? [])];
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('.format-popover')) return;
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      e.preventDefault();
      const next = (to + list.length) % list.length;
      setFocusIndex(next);
      list[next]?.focus();
    };
    if (e.key === 'ArrowRight') move(index + 1);
    else if (e.key === 'ArrowLeft') move(index - 1);
    else if (e.key === 'Home') move(0);
    else if (e.key === 'End') move(list.length - 1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      done();
    }
  };

  // Item 0 is the block-type select; buttons follow.
  let itemIndex = 1;
  const button = (command: FormatCommand) => {
    const index = itemIndex++;
    const reason = disabledReason(command.id);
    const pressed = TOGGLES.has(command.id) ? state.active.has(command.id) : undefined;
    return (
      <Tooltip key={command.id} content={reason ? `${command.label} — ${reason}` : tooltipText(command, mac)}>
        <button
          type="button"
          className="btn btn-ghost btn-sm btn-icon format-button"
          aria-label={command.label}
          {...(pressed !== undefined ? { 'aria-pressed': pressed } : {})}
          aria-disabled={reason ? true : undefined}
          aria-haspopup={['link', 'codeBlock', 'table', 'sectionInsert', 'reference'].includes(command.id) ? 'dialog' : undefined}
          aria-expanded={popover === command.id ? true : undefined}
          data-toolbar-item=""
          data-command={command.id}
          tabIndex={index === focusIndex ? 0 : -1}
          // Keeps the editor's selection while clicking.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => void activate(command)}
        >
          <Icon icon={command.icon} />
        </button>
      </Tooltip>
    );
  };

  const groups: ReactNode[] = [];
  let lastGroup: FormatGroup | null = null;
  for (const command of inline) {
    if (command.group === 'history' && lastGroup !== 'history') groups.push(<span key="spacer" className="format-spacer" />);
    else if (lastGroup !== null && command.group !== lastGroup)
      groups.push(<span key={`sep-${command.id}`} className="format-separator" role="separator" />);
    if (command.group === 'history' && more.length > 0 && lastGroup !== 'history') groups.push(moreMenu(itemIndex++));
    groups.push(button(command));
    lastGroup = command.group;
  }

  function moreMenu(index: number) {
    return (
      <RadixMenu.Root key="more" modal={false} onOpenChange={setMenuOpen}>
        <Tooltip content="More formatting">
          <RadixMenu.Trigger
            className="btn btn-ghost btn-sm btn-icon format-button"
            aria-label="More formatting"
            data-toolbar-item=""
            tabIndex={index === focusIndex ? 0 : -1}
            onMouseDown={(e) => e.preventDefault()}
          >
            <Icon icon={MoreHorizontal} />
          </RadixMenu.Trigger>
        </Tooltip>
        <RadixMenu.Portal>
          <RadixMenu.Content className="menu" align="end" sideOffset={4} onCloseAutoFocus={(e) => e.preventDefault()}>
            {more.map((command) => {
              const reason = disabledReason(command.id);
              return (
                <RadixMenu.Item
                  key={command.id}
                  className={`menu-item format-menu-item${reason ? ' menu-item-hinted' : ''}`}
                  disabled={reason !== null}
                  onSelect={() => void activate(command)}
                >
                  <Icon icon={command.icon} />
                  {reason ? (
                    <span className="menu-item-text">
                      <span>{command.label}</span>
                      <span className="menu-item-hint">{reason}</span>
                    </span>
                  ) : (
                    command.label
                  )}
                </RadixMenu.Item>
              );
            })}
          </RadixMenu.Content>
        </RadixMenu.Portal>
      </RadixMenu.Root>
    );
  }

  return (
    <div className={`format-toolbar-wrap${idle ? ' format-toolbar-idle' : ''}`} inert={idle} aria-hidden={idle || undefined}>
      <div ref={bar} role="toolbar" aria-label="Formatting" className="format-toolbar" onKeyDown={onKeyDown}>
        <select
          className="select format-block"
          aria-label="Block type"
          data-toolbar-item=""
          tabIndex={focusIndex === 0 ? 0 : -1}
          value={state.block ?? ''}
          disabled={!target || state.block === null}
          onChange={(e) => run(e.target.value as BlockType)}
        >
          {state.block === null && <option value="">—</option>}
          {BLOCK_TYPES.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
        {groups}
      </div>
      {notice && (
        <p className="format-notice" role="status">
          {notice}
        </p>
      )}
      <input
        ref={fileInput}
        type="file"
        className="visually-hidden format-file"
        accept={IMAGE_TYPES.join(',')}
        aria-label="Choose an image"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) setImage(file);
        }}
      />
      {popover === 'link' && (
        <LinkPopover
          initial={state.link ?? ''}
          canRemove={state.link !== null}
          onApply={(url) => run('link', { url })}
          onRemove={() => run('link', { remove: true })}
          onCancel={done}
        />
      )}
      {popover === 'codeBlock' && <LanguagePopover onApply={(language) => run('codeBlock', { language })} onCancel={done} />}
      {popover === 'table' && <TableGrid onPick={(rows, cols) => run('table', { rows, cols })} onCancel={done} />}
      {popover === 'sectionInsert' && (
        <SectionPopover
          sections={sections ?? []}
          present={state.headings}
          onPick={(s) => run('sectionInsert', { heading: s.heading, level: s.level, order: (sections ?? []).map((x) => x.heading) })}
          onCancel={done}
        />
      )}
      {popover === 'reference' && tools && (
        <ReferencePopover search={tools.search} onPick={(hit) => run('insertText', { insert: hit.id })} onCancel={done} />
      )}
      {image && tools && documentPath && (
        <ImageDialog
          file={image}
          documentPath={documentPath}
          onStore={tools.addAsset}
          onInserted={(path, alt) => {
            setImage(null);
            run('image', { path, alt });
          }}
          onCancel={() => {
            setImage(null);
            target?.focus();
          }}
        />
      )}
      {confirmDelete && (
        <Dialog
          role="alertdialog"
          tone="danger"
          title="Delete this section?"
          description="The heading and everything up to the next heading of the same level are removed. Undo restores it."
          onClose={() => {
            setConfirmDelete(false);
            target?.focus();
          }}
          footer={
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setConfirmDelete(false);
                  target?.focus();
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setConfirmDelete(false);
                  run('sectionDelete');
                }}
              >
                Delete section
              </button>
            </>
          }
        />
      )}
    </div>
  );
}

/** A small panel under the toolbar (link URL, code language, table size, sections, references). */
function ToolbarPopover({ label, onCancel, children }: { label: string; onCancel(): void; children: ReactNode }) {
  return (
    <div
      role="dialog"
      aria-label={label}
      className="format-popover"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          onCancel();
        }
      }}
    >
      {children}
    </div>
  );
}

function LinkPopover(props: { initial: string; canRemove: boolean; onApply(url: string): void; onRemove(): void; onCancel(): void }) {
  const [url, setUrl] = useState(props.initial);
  return (
    <ToolbarPopover label="Link" onCancel={props.onCancel}>
      <form
        className="format-popover-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (url.trim()) props.onApply(url.trim());
        }}
      >
        <label className="field">
          <span className="field-label">URL</span>
          <input className="input" autoFocus value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" />
        </label>
        <div className="format-popover-actions">
          <button type="submit" className="btn btn-primary btn-sm" disabled={!url.trim()}>
            Apply
          </button>
          {props.canRemove && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={props.onRemove}>
              Remove link
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-sm" onClick={props.onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </ToolbarPopover>
  );
}

function LanguagePopover({ onApply, onCancel }: { onApply(language: string): void; onCancel(): void }) {
  const [language, setLanguage] = useState('');
  return (
    <ToolbarPopover label="Code block" onCancel={onCancel}>
      <form
        className="format-popover-form"
        onSubmit={(e) => {
          e.preventDefault();
          onApply(language.trim());
        }}
      >
        <label className="field">
          <span className="field-label">Language (optional)</span>
          <input className="input" autoFocus value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="ts, yaml, …" />
        </label>
        <div className="format-popover-actions">
          <button type="submit" className="btn btn-primary btn-sm">
            Insert code block
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onCancel}>
            Cancel
          </button>
        </div>
      </form>
    </ToolbarPopover>
  );
}

/** US-231 AC-1: a 6 × 6 size grid — hover or arrow keys, Enter inserts. `cols × rows`, the header row included. */
function TableGrid({ onPick, onCancel }: { onPick(rows: number, cols: number): void; onCancel(): void }) {
  const [size, setSize] = useState({ rows: 2, cols: 2 });
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => grid.current?.focus(), []);
  const onKeyDown = (e: KeyboardEvent) => {
    const clamp = (n: number) => Math.min(GRID, Math.max(1, n));
    const moves: Record<string, [number, number]> = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] };
    const move = moves[e.key];
    if (move) {
      e.preventDefault();
      setSize((s) => ({ rows: Math.max(2, clamp(s.rows + move[0])), cols: clamp(s.cols + move[1]) }));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      onPick(size.rows, size.cols);
    }
  };
  const label = `${size.cols} × ${size.rows}`;
  return (
    <ToolbarPopover label="Insert table" onCancel={onCancel}>
      <div
        ref={grid}
        className="table-grid"
        role="grid"
        tabIndex={0}
        aria-label={`Table size ${size.cols} columns by ${size.rows} rows; arrow keys change it, Enter inserts`}
        onKeyDown={onKeyDown}
      >
        {Array.from({ length: GRID }, (_, r) => (
          <div key={r} role="row" className="table-grid-row">
            {Array.from({ length: GRID }, (_, c) => {
              const selected = r < size.rows && c < size.cols;
              return (
                <button
                  key={c}
                  type="button"
                  role="gridcell"
                  tabIndex={-1}
                  className={`table-grid-cell${selected ? ' table-grid-cell-selected' : ''}`}
                  aria-label={`${c + 1} × ${r + 1}`}
                  aria-selected={selected}
                  onMouseEnter={() => setSize({ rows: Math.max(2, r + 1), cols: c + 1 })}
                  onClick={() => onPick(Math.max(2, r + 1), c + 1)}
                />
              );
            })}
          </div>
        ))}
      </div>
      <p className="table-grid-label" aria-live="polite">
        {label}
      </p>
    </ToolbarPopover>
  );
}

/** US-234 AC-1: the skill's required sections — missing ones first; present ones cannot be inserted again. */
function SectionPopover(props: {
  sections: { heading: string; level: number }[];
  present: ReadonlySet<string>;
  onPick(section: { heading: string; level: number }): void;
  onCancel(): void;
}) {
  const isPresent = (s: { heading: string }) => props.present.has(s.heading.trim().toLowerCase());
  const ordered = [...props.sections.filter((s) => !isPresent(s)), ...props.sections.filter(isPresent)];
  const first = useRef<HTMLButtonElement>(null);
  useEffect(() => first.current?.focus(), []);
  return (
    <ToolbarPopover label="Insert section" onCancel={props.onCancel}>
      <ul className="format-popover-list">
        {ordered.map((s, i) => {
          const present = isPresent(s);
          return (
            <li key={s.heading}>
              <button
                ref={i === 0 ? first : undefined}
                type="button"
                className="btn btn-ghost btn-sm format-popover-item"
                disabled={present}
                onClick={() => props.onPick(s)}
              >
                <span>{s.heading}</span>
                <span className={present ? 'badge badge-success' : 'badge badge-warning'}>{present ? 'present' : 'missing'}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </ToolbarPopover>
  );
}

/** US-235 AC-3: search elements by id or title; ↑/↓ choose, Enter inserts the ID. */
function ReferencePopover(props: {
  search(query: string, limit?: number): Promise<ElementHit[]>;
  onPick(hit: ElementHit): void;
  onCancel(): void;
}) {
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<ElementHit[]>([]);
  const [active, setActive] = useState(0);
  useEffect(() => {
    let current = true;
    if (!query.trim()) {
      setHits([]);
      return;
    }
    void props.search(query, 10).then((r) => {
      if (!current) return;
      setHits(r);
      setActive(0);
    });
    return () => {
      current = false;
    };
  }, [query, props.search]);
  return (
    <ToolbarPopover label="Insert reference" onCancel={props.onCancel}>
      <label className="field">
        <span className="field-label">Find an element</span>
        <input
          className="input"
          autoFocus
          role="combobox"
          aria-expanded={hits.length > 0}
          aria-controls="format-reference-results"
          aria-activedescendant={hits[active] ? `format-reference-${hits[active]!.id}` : undefined}
          value={query}
          placeholder="ID or title"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(hits.length - 1, a + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(0, a - 1));
            } else if (e.key === 'Enter' && hits[active]) {
              e.preventDefault();
              props.onPick(hits[active]!);
            }
          }}
        />
      </label>
      <ul id="format-reference-results" role="listbox" aria-label="Elements" className="format-popover-list">
        {hits.map((hit, i) => (
          <li
            key={hit.id}
            id={`format-reference-${hit.id}`}
            role="option"
            aria-selected={i === active}
            className={`format-reference${i === active ? ' format-reference-active' : ''}`}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => props.onPick(hit)}
          >
            <span className="mono">{hit.id}</span> · {hit.title} · <span className="format-reference-kind">{hit.kind}</span>
          </li>
        ))}
        {query.trim() && hits.length === 0 && <li className="format-reference-empty">No matching element</li>}
      </ul>
    </ToolbarPopover>
  );
}

/** US-233 AC-2/AC-3: alt text (required) and target path; *Insert* stores the file, a refusal shows the reason. */
export function ImageDialog(props: {
  file: File;
  documentPath: string;
  onStore(input: {
    documentPath: string;
    name: string;
    bytes: Uint8Array;
    mimeType: string;
  }): Promise<{ ok: true; path: string } | { ok: false; reason: string }>;
  onInserted(path: string, alt: string): void;
  onCancel(): void;
}) {
  const [alt, setAlt] = useState(props.file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const insert = async () => {
    setBusy(true);
    setError(null);
    try {
      const bytes = new Uint8Array(await props.file.arrayBuffer());
      const result = await props.onStore({ documentPath: props.documentPath, name: props.file.name, bytes, mimeType: props.file.type });
      if (result.ok) props.onInserted(result.path, alt.trim());
      else setError(result.reason);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog
      title="Insert image"
      description={`Stored in the project as assets/${props.file.name}; a clash gets a number.`}
      busy={busy}
      onClose={props.onCancel}
      className="image-dialog"
      footer={
        <>
          <button type="button" className="btn btn-secondary" onClick={props.onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void insert()}
            disabled={busy || !alt.trim()}
            aria-busy={busy || undefined}
          >
            Insert
          </button>
        </>
      }
    >
      <label className="field">
        <span className="field-label">Alternative text (required)</span>
        <input className="input" autoFocus value={alt} onChange={(e) => setAlt(e.target.value)} />
        <span className="field-hint">Describes the image for screen readers and when it cannot be shown.</span>
      </label>
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
    </Dialog>
  );
}
