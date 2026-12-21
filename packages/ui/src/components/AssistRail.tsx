// SPDX-License-Identifier: Apache-2.0
// Assistance rail (US-243, D53, FR-196, ui_design_concept.md §8.11): the panel beside a document (quality check, refine
// with AI, trace, clarification) collapses to a 48 px rail of icon buttons with counts. The state is per user. The panel
// stays mounted while collapsed, so its subscriptions and counts keep working.
import { PanelRightClose, PanelRightOpen, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from './icons.js';
import { Tooltip } from './Tooltip.js';

const KEY = 'specforge.assistPanel';

export interface AssistItem {
  /** Section id: the panel element with `data-assist="<id>"` is scrolled into view. */
  id: string;
  label: string;
  icon: LucideIcon;
  count?: number;
}

export interface AssistState {
  open: boolean;
  /** Section to show after opening. */
  section: string | null;
  openAt(section?: string | null): void;
  toggle(): void;
}

/** The panel state, remembered per user (`localStorage`, not per project); collapsed by default. */
export function useAssistPanel(): AssistState {
  const [open, setOpenState] = useState(() => {
    try {
      return localStorage.getItem(KEY) === 'open';
    } catch {
      return false;
    }
  });
  const [section, setSection] = useState<string | null>(null);
  const setOpen = useCallback((next: boolean) => {
    setOpenState(next);
    try {
      localStorage.setItem(KEY, next ? 'open' : 'closed');
    } catch {
      // Storage unavailable: the state lasts for this session only.
    }
  }, []);
  const openAt = useCallback(
    (at: string | null = null) => {
      setOpen(true);
      // A new object each time, so the same section scrolls again.
      setSection(at === null ? null : `${at}#${Date.now()}`);
    },
    [setOpen],
  );
  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);
  return { open, section, openAt, toggle };
}

/** *Show / Hide assistance* for the editor header. */
export function AssistToggle({ state }: { state: AssistState }) {
  const label = state.open ? 'Hide assistance' : 'Show assistance';
  return (
    <Tooltip content={label}>
      <button className="btn btn-ghost btn-icon" type="button" aria-label={label} aria-expanded={state.open} onClick={state.toggle}>
        <Icon icon={state.open ? PanelRightClose : PanelRightOpen} />
      </button>
    </Tooltip>
  );
}

export interface AssistColumnProps {
  state: AssistState;
  items: readonly AssistItem[];
  children: ReactNode;
}

/** The side column: the rail while collapsed, the panel (always mounted) while open. */
export function AssistColumn({ state, items, children }: AssistColumnProps) {
  const panel = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!state.open || !state.section) return;
    const id = state.section.split('#')[0];
    panel.current?.querySelector(`[data-assist="${id}"]`)?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, [state.open, state.section]);
  return (
    <div className="assist-column">
      {!state.open && (
        <nav aria-label="Assistance" className="assist-rail">
          {items.map((item) => {
            const label = item.count ? `${item.label} (${item.count})` : item.label;
            return (
              <Tooltip key={item.id} content={label}>
                <button
                  className="btn btn-ghost btn-icon assist-rail-button"
                  type="button"
                  aria-label={label}
                  onClick={() => state.openAt(item.id)}
                >
                  <Icon icon={item.icon} />
                  {/* The count is drawn by CSS (attr()): as text it would not match the button's name (axe label-content-name-mismatch). */}
                  {item.count ? <span className="assist-count" aria-hidden="true" data-count={item.count} /> : null}
                </button>
              </Tooltip>
            );
          })}
        </nav>
      )}
      <aside ref={panel} aria-label="Assistance" className="assist-panel artifact-side" hidden={!state.open}>
        {children}
      </aside>
    </div>
  );
}
