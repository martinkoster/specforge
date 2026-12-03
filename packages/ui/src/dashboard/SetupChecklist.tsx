// SPDX-License-Identifier: Apache-2.0
// Project setup checklist (US-132, FR-122, UC-054, UF-24): rule-based items — specification folder, intent, skills,
// definition of done, check commands, approval rules, AI provider — each done / recommended / missing with a link to
// the setting. On the dashboard a card while items are open (Dismiss hides it); the project overview keeps the entry.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { StatusBadge, type Tone } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

type Checklist = QueryOutput<'setupChecklist.get'>;
export type SetupTarget = Checklist['items'][number]['target'];

const STATUS: Readonly<Record<Checklist['items'][number]['status'], { label: string; tone: Tone }>> = {
  done: { label: 'Done', tone: 'success' },
  recommended: { label: 'Recommended', tone: 'info' },
  missing: { label: 'Missing', tone: 'warning' },
};

export interface SetupChecklistProps {
  session: CoreSession;
  projectId: string;
  onNavigate(target: SetupTarget): void;
  /** `card` (dashboard, default) or `overview` (Projects area: always shown, can be put back on the dashboard). */
  mode?: 'card' | 'overview';
  /** Changes whenever the shell state changes (project data re-read). */
  refreshKey?: unknown;
  /** US-141: the card loads but is not shown (the focus zone expands it from its chip). */
  hidden?: boolean;
  /** US-141: open items and the dismissed flag after each load. */
  onSummary?(summary: { open: number; dismissed: boolean }): void;
}

export function SetupChecklist({
  session,
  projectId,
  onNavigate,
  mode = 'card',
  refreshKey,
  hidden = false,
  onSummary,
}: SetupChecklistProps) {
  const [checklist, setChecklist] = useState<Checklist | null>(null);
  const [error, setError] = useState<string | null>(null);
  const summary = useRef(onSummary);
  summary.current = onSummary;
  useEffect(() => {
    if (checklist) summary.current?.({ open: checklist.items.filter((i) => i.status !== 'done').length, dismissed: checklist.dismissed });
  }, [checklist]);

  const load = useCallback(
    () =>
      session
        .client()
        .query('setupChecklist.get', { projectId })
        .then(setChecklist, (e: unknown) => setError(e instanceof Error ? e.message : String(e))),
    [session, projectId],
  );

  // AC-2: statuses follow changes (skills, check confirmation, project state, provider) without a reload.
  useEffect(() => {
    void load();
    const client = session.client();
    const offs = [
      client.subscribe('skills.changed', (e) => e.projectId === projectId && void load()),
      client.subscribe('project.changed', (e) => e.projectId === projectId && void load()),
      client.subscribe('capabilities.changed', () => void load()),
    ];
    return () => offs.forEach((off) => off());
  }, [session, projectId, load, refreshKey]);

  const dismiss = (dismissed: boolean) =>
    void session
      .client()
      .command('setupChecklist.dismiss', { projectId, dismissed })
      .then(load, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));

  if (!checklist) return error ? <p role="alert">{error}</p> : <div data-loading="" />;
  const open = checklist.items.filter((i) => i.status !== 'done').length;
  if (mode === 'card' && (checklist.dismissed || open === 0 || hidden)) return <div data-loaded="" />;

  const title = mode === 'card' ? 'Set up this project' : 'Setup checklist';
  return (
    <section aria-label={title} data-loaded="" className={mode === 'card' ? 'dashboard-widget setup-checklist' : 'setup-checklist'}>
      <header className="widget-header">
        <h2>{title}</h2>
        {mode === 'card' ? (
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => dismiss(true)}>
            Dismiss
          </button>
        ) : (
          checklist.dismissed && (
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => dismiss(false)}>
              Show on the dashboard
            </button>
          )
        )}
      </header>
      <p className="field-hint">{open === 0 ? 'Everything is set up.' : `${open} of ${checklist.items.length} items open`}</p>
      {error && <p role="alert">{error}</p>}
      <ul className="setup-items">
        {checklist.items.map((item) => (
          <li key={item.id} className="setup-item">
            <span className="setup-item-label">{item.label}</span>
            <StatusBadge status={item.status} label={STATUS[item.status].label} tone={STATUS[item.status].tone} />
            <span className="field-hint">{item.detail}</span>
            <button className="link setup-item-action" type="button" onClick={() => onNavigate(item.target)}>
              {item.action}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
