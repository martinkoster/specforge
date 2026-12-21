// SPDX-License-Identifier: Apache-2.0
// Thread switcher (US-245, D53, FR-198, ui_design_concept.md §8.11): the conversation header's title ▾ opens a searchable
// list of threads by last activity with *New thread*; ↑/↓ pick, Enter opens, Esc closes and returns the focus. It shares
// the popover styles of the file picker (US-242).
import { ChevronDown } from 'lucide-react';
import { useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../components/icons.js';

export interface SwitcherThread {
  id: string;
  title: string;
  updatedAt: string;
}

export interface ThreadSwitcherProps {
  threads: SwitcherThread[];
  currentId: string;
  onOpen(threadId: string): void;
  onNewThread(): void;
}

export function ThreadSwitcher({ threads, currentId, onOpen, onNewThread }: ThreadSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const current = threads.find((t) => t.id === currentId);
  const byActivity = useMemo(() => [...threads].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [threads]);
  const needle = query.trim().toLowerCase();
  const shown = needle ? byActivity.filter((t) => t.title.toLowerCase().includes(needle)) : byActivity;

  const close = () => {
    setOpen(false);
    setQuery('');
    setActive(0);
    button.current?.focus();
  };
  const choose = (id: string) => {
    close();
    onOpen(id);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (shown.length === 0) return;
      setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % shown.length : (a - 1 + shown.length) % shown.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = shown[active];
      if (target) choose(target.id);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };

  const title = current?.title ?? 'Thread';
  return (
    <div className="file-picker chat-switcher">
      <button
        ref={button}
        type="button"
        className="btn btn-ghost chat-switcher-button"
        aria-label={`Thread: ${title}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        <span className="file-picker-label">{title}</span>
        <Icon icon={ChevronDown} size={16} />
      </button>
      {open && (
        <div className="file-picker-popover" role="dialog" aria-label="Switch thread">
          <input
            className="input"
            type="search"
            role="combobox"
            aria-label="Search threads"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={shown[active] ? `${listId}-${shown[active].id}` : undefined}
            autoFocus
            value={query}
            placeholder="Type to filter by title"
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            onBlur={(e) => {
              if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) {
                setOpen(false);
                setQuery('');
                setActive(0);
              }
            }}
          />
          <ul id={listId} role="listbox" aria-label="Threads" className="file-picker-list">
            {shown.map((t, i) => (
              <li
                key={t.id}
                id={`${listId}-${t.id}`}
                role="option"
                aria-selected={i === active}
                aria-current={t.id === currentId ? 'true' : undefined}
                className={i === active ? 'file-picker-option file-picker-option-active' : 'file-picker-option'}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(t.id)}
              >
                <span className="file-picker-title">{t.title}</span>
              </li>
            ))}
          </ul>
          {shown.length === 0 && <p className="hint">No thread matches “{query}”.</p>}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              close();
              onNewThread();
            }}
          >
            New thread
          </button>
        </div>
      )}
    </div>
  );
}
