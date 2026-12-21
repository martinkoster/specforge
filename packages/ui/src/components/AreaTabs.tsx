// SPDX-License-Identifier: Apache-2.0
// Area tabs (US-240, D53, ui_design_concept.md §8.11): one WAI-ARIA tab pattern for areas that choose *what* to show
// (specification types, settings sections). Automatic activation; disabled-looking tabs stay focusable and explain why.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Tooltip } from './Tooltip.js';

export interface AreaTab {
  id: string;
  label: string;
  /** Number shown as a neutral pill (e.g. files of the type). */
  count?: number;
  /** Outlined dot: some of the tab's files are in Draft. */
  draft?: boolean;
  /** Why the tab has nothing to show; the tab stays focusable but does not activate. */
  disabledReason?: string | null;
  /** Why the tab is empty: shown greyed out with the reason, but it activates (its panel offers the creating action). */
  emptyReason?: string | null;
}

export interface AreaTabsProps {
  label: string;
  /** Prefix of the element ids (`<prefix>-tab-<id>`, `<prefix>-panel`). */
  idPrefix: string;
  tabs: readonly AreaTab[];
  selected: string;
  onSelect(id: string): void;
  className?: string;
  /** The active tab's panel (only the selected panel is mounted). */
  children?: ReactNode;
}

const describe = (tab: AreaTab): string | undefined => {
  const parts = [
    ...(tab.count !== undefined ? [`${tab.count} ${tab.count === 1 ? 'file' : 'files'}`] : []),
    ...(tab.draft ? ['drafts'] : []),
    ...(tab.disabledReason ? [tab.disabledReason] : []),
    ...(tab.emptyReason ? [tab.emptyReason] : []),
  ];
  return parts.length > 0 ? parts.join(', ') : undefined;
};

export function AreaTabs({ label, idPrefix, tabs, selected, onSelect, className, children }: AreaTabsProps) {
  const list = useRef<HTMLDivElement>(null);
  const tabId = (id: string) => `${idPrefix}-tab-${id}`;
  const panelId = `${idPrefix}-panel`;

  useEffect(() => {
    list.current?.querySelector<HTMLElement>(`[id="${tabId(selected)}"]`)?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
    // Scrolls when the selection changes.
  }, [selected]);

  const activate = (tab: AreaTab) => {
    if (!tab.disabledReason && tab.id !== selected) onSelect(tab.id);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const current = tabs.findIndex((t) => t.id === (e.target as HTMLElement).dataset.tabId);
    if (current < 0) return;
    const last = tabs.length - 1;
    const next =
      e.key === 'ArrowRight'
        ? (current + 1) % tabs.length
        : e.key === 'ArrowLeft'
          ? (current - 1 + tabs.length) % tabs.length
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? last
              : null;
    if (next === null) return;
    e.preventDefault();
    const target = tabs[next]!;
    document.getElementById(tabId(target.id))?.focus();
    activate(target);
  };

  return (
    <div className={['area-tabs-frame', className].filter(Boolean).join(' ')}>
      <div ref={list} role="tablist" aria-label={label} className="tabs area-tabs" onKeyDown={onKeyDown}>
        {tabs.map((tab) => {
          const button = (
            <button
              key={tab.id}
              id={tabId(tab.id)}
              data-tab-id={tab.id}
              type="button"
              role="tab"
              className={tab.emptyReason || tab.disabledReason ? 'tab area-tab area-tab-muted' : 'tab area-tab'}
              aria-description={describe(tab)}
              aria-selected={tab.id === selected}
              aria-controls={panelId}
              aria-disabled={tab.disabledReason ? true : undefined}
              tabIndex={tab.id === selected ? 0 : -1}
              onClick={() => activate(tab)}
            >
              {tab.label}
              {tab.count !== undefined && (
                <span className="tab-pill" aria-hidden="true">
                  {tab.count}
                </span>
              )}
              {tab.draft && <span className="tab-draft-dot" aria-hidden="true" />}
            </button>
          );
          const reason = tab.disabledReason ?? tab.emptyReason;
          return reason ? (
            <Tooltip key={tab.id} content={reason}>
              {button}
            </Tooltip>
          ) : (
            button
          );
        })}
      </div>
      <div role="tabpanel" id={panelId} aria-labelledby={tabId(selected)} className="area-tab-panel">
        {children}
      </div>
    </div>
  );
}

/** A tab choice remembered in `localStorage` under `key`; unknown stored values fall back to `fallback`. */
export function useRememberedTab(key: string, fallback: string, valid?: readonly string[]): [string, (id: string) => void] {
  const read = useCallback(() => {
    let stored: string | null;
    try {
      stored = localStorage.getItem(key);
    } catch {
      stored = null;
    }
    return stored !== null && (!valid || valid.includes(stored)) ? stored : fallback;
  }, [key, fallback, valid]);
  const [value, setValue] = useState(read);
  const [readKey, setReadKey] = useState(key);
  if (readKey !== key) {
    // A different key (e.g. another project): read its stored choice.
    setReadKey(key);
    setValue(read());
  }
  const set = useCallback(
    (id: string) => {
      setValue(id);
      try {
        localStorage.setItem(key, id);
      } catch {
        // Storage unavailable (private mode): the choice lasts for this session only.
      }
    },
    [key],
  );
  return [value, set];
}
