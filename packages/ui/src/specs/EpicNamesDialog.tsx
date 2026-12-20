// SPDX-License-Identifier: Apache-2.0
// US-183 (FR-159, UC-060 5a): epic files drafted from the epic names of imported stories. The drafts are shown first;
// *Keep* writes them and records name → id in the mapping, *Discard* writes nothing. Story files never change.
import { useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { Dialog } from '../components/index.js';

type Draft = QueryOutput<'epics.draftFromNames'>['drafts'][number];

export interface EpicNamesDialogProps {
  session: CoreSession;
  projectId: string;
  /** `true` after the epic files were written. */
  onClose(created: boolean): void;
}

export const epicNamesLabel = (n: number) => `Create epic files for ${n} epic ${n === 1 ? 'name' : 'names'}`;

export function EpicNamesDialog({ session, projectId, onClose }: EpicNamesDialogProps) {
  const [drafts, setDrafts] = useState<Draft[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void session
      .client()
      .query('epics.draftFromNames', { projectId })
      .then((r) => setDrafts(r.drafts))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [session, projectId]);

  const keep = async () => {
    if (!drafts) return;
    setBusy(true);
    try {
      const result = await session.client().command('epics.createFromNames', { projectId, names: drafts.map((d) => d.name) });
      if (result.ok) onClose(true);
      else setError(result.reason);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={drafts ? epicNamesLabel(drafts.length) : 'Create epic files'} onClose={() => onClose(false)} busy={busy}>
      {!drafts && !error && <p className="field-hint">Drafting…</p>}
      {drafts && drafts.length === 0 && <p>Every epic name already has an epic file.</p>}
      {drafts && drafts.length > 0 && (
        <>
          <p className="field-hint">
            One Draft epic per epic name. Keeping them records the epic ids in the specification mapping; no story file is changed.
          </p>
          <ul className="epic-drafts">
            {drafts.map((d) => (
              <li key={d.id}>
                <strong>{`${d.id} ${d.name}`}</strong> <span className="path">{d.path}</span>
                <div>{d.stories.join(', ')}</div>
                <details>
                  <summary>Show the file</summary>
                  <pre className="epic-draft-content">{d.content}</pre>
                </details>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <div className="dialog-footer">
        <button className="btn btn-secondary" type="button" onClick={() => onClose(false)} disabled={busy}>
          Discard
        </button>
        <button className="btn btn-primary" type="button" onClick={() => void keep()} disabled={busy || !drafts || drafts.length === 0}>
          Keep
        </button>
      </div>
    </Dialog>
  );
}
