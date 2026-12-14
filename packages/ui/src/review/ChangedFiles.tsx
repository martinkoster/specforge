// SPDX-License-Identifier: Apache-2.0
// Changed files of a run with their diffs (US-057 AC-2): select a file to see its before/after diff side by side or
// unified, or open it in the editor. US-171 AC-3: `scope: 'stage'` shows the diff of a stage's commit.
import { useId, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { DiffView } from './DiffView.js';

type Versions = QueryOutput<'review.fileVersions'>;
export type ChangedFile = { path: string; change: 'A' | 'M' | 'D'; additions: number; deletions: number };

const CHANGE_LABEL = { A: 'Added', M: 'Modified', D: 'Deleted' } as const;

export interface ChangedFilesProps {
  session: CoreSession;
  projectId: string;
  runId: string;
  files: readonly ChangedFile[];
  scope?: 'run' | 'stage';
  /** Section label and heading. */
  label?: string;
}

export function ChangedFiles({ session, projectId, runId, files, scope, label = 'Changed files' }: ChangedFilesProps) {
  const [selected, setSelected] = useState<string | null>(null);
  const [versions, setVersions] = useState<Versions | null>(null);
  const [mode, setMode] = useState<'side-by-side' | 'unified'>('side-by-side');
  const [error, setError] = useState<string | null>(null);
  const layout = useId();
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const show = (path: string) => {
    setSelected(path);
    setVersions(null);
    session
      .client()
      .query('review.fileVersions', { projectId, runId, path, ...(scope ? { scope } : {}) })
      .then(setVersions, fail);
  };

  const openInEditor = (path: string) => void session.client().command('review.openFile', { projectId, runId, path }).catch(fail);

  return (
    <>
      {error && <p role="alert">{error}</p>}
      <section aria-label={label}>
        <h3>{label}</h3>
        {files.length === 0 ? (
          <p>No file changes.</p>
        ) : (
          <ul className="review-files">
            {files.map((f) => (
              <li key={f.path} aria-current={selected === f.path ? 'true' : undefined}>
                <button type="button" className="link" onClick={() => show(f.path)}>
                  {CHANGE_LABEL[f.change]} {f.path}
                </button>{' '}
                <span>
                  +{f.additions} −{f.deletions}
                </span>{' '}
                {f.change !== 'D' && (
                  <button
                    className="btn btn-secondary"
                    type="button"
                    aria-label={`Open ${f.path} in editor`}
                    onClick={() => openInEditor(f.path)}
                  >
                    Open in editor
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      {selected && (
        <section aria-label={`Diff of ${selected}`}>
          <div role="radiogroup" aria-label="Diff layout" className="segmented">
            <label className="segmented-option">
              <input type="radio" name={layout} checked={mode === 'side-by-side'} onChange={() => setMode('side-by-side')} />
              Side by side
            </label>
            <label className="segmented-option">
              <input type="radio" name={layout} checked={mode === 'unified'} onChange={() => setMode('unified')} />
              Unified
            </label>
          </div>
          {!versions ? (
            <p>Loading diff…</p>
          ) : versions.binary ? (
            <p>Binary file — no text diff.</p>
          ) : (
            <DiffView before={versions.before ?? ''} after={versions.after ?? ''} mode={mode} label={selected} />
          )}
        </section>
      )}
    </>
  );
}
