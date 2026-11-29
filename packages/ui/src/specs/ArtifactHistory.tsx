// SPDX-License-Identifier: Apache-2.0
// Artifact history (US-106, FR-015, UC-011): the revisions of an artifact — commits plus the uncommitted working state in
// git mode, local revisions in non-git mode — and the diff between two selected revisions in the themed diff view.
import { useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { DiffView } from '../review/DiffView.js';

export type Revision = QueryOutput<'artifact.history'>[number];

export interface ArtifactHistoryProps {
  path: string;
  /** Changes when the artifact was saved: the list is re-read. */
  refreshKey?: unknown;
  list(): Promise<Revision[]>;
  compare(before: string, after: string): Promise<{ before: string; after: string }>;
  onClose(): void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const when = (at: string | null) => (at ? new Date(at).toLocaleString() : 'now');

export function ArtifactHistory({ path, refreshKey, list, compare, onClose }: ArtifactHistoryProps) {
  const [revisions, setRevisions] = useState<Revision[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [diff, setDiff] = useState<{ before: string; after: string; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void list().then(setRevisions, (e: unknown) => setError(message(e)));
  }, [list, refreshKey]);

  const toggle = (id: string) => {
    setDiff(null);
    // Keep the two most recently selected revisions.
    setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id].slice(-2)));
  };

  const show = () => {
    if (!revisions) return;
    // Older revision on the left: the list is newest first.
    const [after, before] = [...selected].sort((a, b) => revisions.findIndex((r) => r.id === a) - revisions.findIndex((r) => r.id === b));
    const label = (id: string) => revisions.find((r) => r.id === id)?.label ?? id;
    void compare(before!, after!).then(
      (r) => setDiff({ ...r, label: `${label(before!)} → ${label(after!)}` }),
      (e: unknown) => setError(message(e)),
    );
  };

  return (
    <section aria-label={`History of ${path}`} className="artifact-history">
      <div className="artifact-toolbar">
        <strong>History</strong>
        <span className="hint">Select two revisions to compare them.</span>
        <button className="btn btn-primary btn-sm" type="button" disabled={selected.length !== 2} onClick={show}>
          Compare
        </button>
        <button className="btn btn-ghost btn-sm" type="button" onClick={onClose}>
          Close history
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!revisions && !error && <p role="status">Loading the history…</p>}
      {revisions?.length === 0 && <p className="hint">No revisions yet.</p>}
      {revisions && revisions.length > 0 && (
        <ul aria-label="Revisions" className="artifact-revisions">
          {revisions.map((r) => (
            <li key={r.id}>
              <label className="checkbox-label">
                <input className="checkbox" type="checkbox" checked={selected.includes(r.id)} onChange={() => toggle(r.id)} />
                <span>{r.label}</span>
                <span className="hint">
                  {r.source === 'commit' ? `${r.id.slice(0, 7)} · ` : ''}
                  {r.author ? `${r.author} · ` : ''}
                  {when(r.at)}
                </span>
              </label>
            </li>
          ))}
        </ul>
      )}
      {diff && <DiffView before={diff.before} after={diff.after} mode="side-by-side" label={`${path}: ${diff.label}`} />}
    </section>
  );
}
