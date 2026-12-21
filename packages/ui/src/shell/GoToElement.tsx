// SPDX-License-Identifier: Apache-2.0
// Go to element (US-251, D53, FR-203, ui_design_concept.md §8.12): Ctrl/Cmd+P or the top bar's search button opens a
// search over the element index (`elements.search`, up to 20 hits: ID, title, kind, file); an empty query lists the
// last 8 elements opened in the project. ↑/↓ move, Enter opens, Esc closes (the dialog returns the focus).
import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Dialog } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

export type ElementHit = QueryOutput<'elements.search'>['results'][number];

const LIMIT = 20;
const RECENT = 8;
const recentKey = (projectId: string) => `specforge.recentElements.${projectId}`;

function recentElements(projectId: string): ElementHit[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(recentKey(projectId)) ?? '[]') as unknown;
    return Array.isArray(parsed) ? (parsed as ElementHit[]).slice(0, RECENT) : [];
  } catch {
    return [];
  }
}

function remember(projectId: string, hit: ElementHit): void {
  try {
    const next = [hit, ...recentElements(projectId).filter((h) => h.id !== hit.id)].slice(0, RECENT);
    localStorage.setItem(recentKey(projectId), JSON.stringify(next));
  } catch {
    // Storage unavailable: no recent list.
  }
}

const KIND_LABEL: Record<string, string> = { adr: 'ADR', decision: 'Decision', story: 'Story', epic: 'Epic' };
const kindLabel = (type: string) => KIND_LABEL[type] ?? type.toUpperCase();
const fileName = (path: string) => path.slice(path.lastIndexOf('/') + 1);

export interface GoToElementProps {
  session: CoreSession;
  projectId: string;
  onOpen(hit: ElementHit): void;
  onClose(): void;
}

export function GoToElement({ session, projectId, onOpen, onClose }: GoToElementProps) {
  const listId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<ElementHit[]>([]);
  const [active, setActive] = useState(0);
  const [recent] = useState(() => recentElements(projectId));
  const trimmed = query.trim();

  useEffect(() => {
    if (!trimmed) return;
    let current = true;
    session
      .client()
      .query('elements.search', { projectId, query: trimmed, limit: LIMIT })
      .then(
        ({ results: hits }) => {
          if (!current) return;
          setResults(hits);
          setActive(0);
        },
        () => current && setResults([]),
      );
    return () => {
      current = false;
    };
  }, [session, projectId, trimmed]);

  const shown = trimmed ? results : recent;
  const open = (hit: ElementHit) => {
    remember(projectId, hit);
    onOpen(hit);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (shown.length === 0) return;
      setActive((a) => (e.key === 'ArrowDown' ? (a + 1) % shown.length : (a - 1 + shown.length) % shown.length));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const hit = shown[active];
      if (hit) open(hit);
    }
  };

  return (
    <Dialog title="Go to element" className="go-to-element" onClose={onClose}>
      <input
        className="input"
        type="search"
        role="combobox"
        aria-label="Search elements"
        aria-expanded="true"
        aria-controls={listId}
        aria-activedescendant={shown[active] ? `${listId}-${active}` : undefined}
        autoFocus
        value={query}
        placeholder="Type an ID or words of a title"
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKeyDown}
      />
      <ul id={listId} role="listbox" aria-label={trimmed ? 'Elements' : 'Recently opened'} className="go-to-list">
        {shown.map((hit, i) => (
          <li
            key={`${hit.path}#${hit.id}`}
            id={`${listId}-${i}`}
            role="option"
            aria-selected={i === active}
            className={i === active ? 'go-to-option go-to-option-active' : 'go-to-option'}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => open(hit)}
          >
            <span className="go-to-id">{hit.id}</span>
            <span className="go-to-title">{hit.title}</span>
            <span className="go-to-kind">{kindLabel(hit.type)}</span>
            <span className="go-to-file" title={hit.path}>
              {fileName(hit.path)}
            </span>
          </li>
        ))}
      </ul>
      {trimmed && shown.length === 0 && <p className="hint">No element matches “{trimmed}”.</p>}
      {!trimmed && shown.length === 0 && <p className="hint">Type an ID such as FR-012 or ADR-041, or words of a title.</p>}
    </Dialog>
  );
}
