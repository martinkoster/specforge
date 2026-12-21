// SPDX-License-Identifier: Apache-2.0
// File choice within a specification tab (US-242, D53, FR-195): up to CHIP_LIMIT files as chips (a second tablist with
// a Draft/Approved dot), more files (stories) in a searchable picker operated with ↑/↓/Enter/Esc.
import { ChevronDown } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon, StatusBadge } from '../components/index.js';
import { useSpecLayout } from './spec-layout-context.js';
import { CHIP_LIMIT, filterFiles, type SpecFile } from './spec-tabs.js';

export interface FileChoiceProps {
  files: readonly SpecFile[];
  selected: string | null;
  onSelect(path: string): void;
  /** Supporting files have no approval (US-190). */
  approvals?: boolean;
}

/** Picker rows rendered at most; more matches ask for a narrower search. */
export const PICKER_ROWS = 200;

const fileName = (path: string): string => path.split('/').pop() ?? path;
const titleOf = (path: string): string => fileName(path).replace(/\.md$/i, '');
const statusText = (f: SpecFile) => (f.approval === 'approved' ? 'Approved' : 'Draft');

export function FileChoice({ files, selected, onSelect, approvals = true }: FileChoiceProps) {
  if (files.length === 0) return null;
  return files.length <= CHIP_LIMIT ? (
    <FileChips files={files} selected={selected} onSelect={onSelect} approvals={approvals} />
  ) : (
    <FilePicker files={files} selected={selected} onSelect={onSelect} approvals={approvals} />
  );
}

function FileChips({ files, selected, onSelect, approvals }: Required<FileChoiceProps>) {
  const layout = useSpecLayout();
  const onKeyDown = (e: KeyboardEvent) => {
    const index = files.findIndex((f) => f.path === (e.target as HTMLElement).dataset.path);
    if (index < 0) return;
    const next =
      e.key === 'ArrowRight'
        ? (index + 1) % files.length
        : e.key === 'ArrowLeft'
          ? (index - 1 + files.length) % files.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? files.length - 1
              : null;
    if (next === null) return;
    e.preventDefault();
    const target = files[next]!;
    [...e.currentTarget.querySelectorAll<HTMLElement>('[data-path]')].find((el) => el.dataset.path === target.path)?.focus();
    onSelect(target.path);
  };
  return (
    <div role="tablist" aria-label="Files" className="file-chips" onKeyDown={onKeyDown}>
      {files.map((f) => {
        const current = f.path === selected;
        return (
          <button
            key={f.path}
            type="button"
            role="tab"
            data-path={f.path}
            className="file-chip"
            aria-label={fileName(f.path)}
            aria-description={approvals ? statusText(f) : undefined}
            aria-selected={current}
            tabIndex={current || (selected === null && f === files[0]) ? 0 : -1}
            title={layout.display(f.path)}
            onClick={() => onSelect(f.path)}
          >
            {approvals && (
              <span className={f.approval === 'approved' ? 'file-dot file-dot-approved' : 'file-dot file-dot-draft'} aria-hidden="true" />
            )}
            {fileName(f.path)}
            {f.invalid && <StatusBadge status="failed" label={`Invalid: ${f.invalid}`} />}
            {f.impacted && <StatusBadge status="impacted" label="Potentially impacted" />}
          </button>
        );
      })}
    </div>
  );
}

function FilePicker({ files, selected, onSelect, approvals }: Required<FileChoiceProps>) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const entries = useMemo(() => files.map((f) => ({ ...f, title: titleOf(f.path) })), [files]);
  const matches = useMemo(() => filterFiles(entries, query), [entries, query]);
  const shown = matches.slice(0, PICKER_ROWS);
  const current = entries.find((f) => f.path === selected);

  useEffect(() => setActive(0), [query]);

  const close = () => {
    setOpen(false);
    setQuery('');
    button.current?.focus();
  };
  const choose = (path: string) => {
    close();
    onSelect(path);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (shown.length === 0) return;
      setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % shown.length : (a - 1 + shown.length) % shown.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = shown[active];
      if (target) choose(target.path);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  return (
    <div className="file-picker">
      <button
        ref={button}
        type="button"
        className="btn btn-secondary file-picker-button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="file-picker-label">{current ? current.title : `Choose a file (${files.length})`}</span>
        <Icon icon={ChevronDown} size={16} />
      </button>
      {open && (
        <div className="file-picker-popover" role="dialog" aria-label="Choose a file">
          <input
            className="input"
            type="search"
            role="combobox"
            aria-label="Search files"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
            autoFocus
            value={query}
            placeholder="Type to filter by ID or title"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKeyDown}
            onBlur={(e) => {
              if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) {
                setOpen(false);
                setQuery('');
              }
            }}
          />
          <ul id={listId} role="listbox" aria-label="Files" className="file-picker-list">
            {shown.map((f, i) => (
              <li
                key={f.path}
                id={`${listId}-${i}`}
                role="option"
                aria-selected={i === active}
                className={i === active ? 'file-picker-option file-picker-option-active' : 'file-picker-option'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(f.path)}
              >
                <span className="file-picker-title">{f.title}</span>
                {approvals && <StatusBadge status={f.approval} label={statusText(f)} />}
              </li>
            ))}
          </ul>
          {matches.length === 0 && <p className="hint">No file matches “{query}”.</p>}
          {matches.length > shown.length && <p className="hint">{matches.length - shown.length} more — type to narrow the list.</p>}
        </div>
      )}
    </div>
  );
}
