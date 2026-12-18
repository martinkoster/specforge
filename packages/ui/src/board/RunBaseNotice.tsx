// SPDX-License-Identifier: Apache-2.0
// US-199 (FR-172, D47): runs start from the last commit of the current branch — this notice names what they would not
// see (specification files never committed, new or changed Claude skills, changed code) and offers *Commit
// specification* for the first two. Shown on the board and in the import summary; *Dismiss* hides it for this session
// until what is uncommitted changes.
import { useCallback, useEffect, useState } from 'react';
import type { CoreSession } from '../core/core-session.js';
import { Callout } from '../components/index.js';

type RunBase = {
  branch: string;
  untrackedSpec: number;
  skills: number;
  codeChanges: number;
  commitPaths: string[];
};

/** Dismissed notices per project for this session, by what they showed. */
const dismissed = new Map<string, string>();
const signature = (b: RunBase) => `${b.untrackedSpec}:${b.skills}:${b.codeChanges}`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export interface RunBaseNoticeProps {
  session: CoreSession;
  projectId: string;
  /** After *Commit specification* succeeded. */
  onCommitted?(): void;
}

export function RunBaseNotice({ session, projectId, onCommitted }: RunBaseNoticeProps) {
  const [base, setBase] = useState<RunBase | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setBase(await session.client().query('specCommit.runBase', { projectId }));
    } catch {
      // An older core or no connection: no notice.
      setBase(null);
    }
  }, [session, projectId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!base) return null;
  const toCommit = base.untrackedSpec + base.skills;
  if (toCommit === 0 && base.codeChanges === 0) return null;
  if (dismissed.get(projectId) === signature(base)) return null;

  const commit = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await session.client().command('specCommit.commit', {
        projectId,
        paths: base.commitPaths,
        message: 'Commit the specification for SpecForge runs',
      });
      if (!result.ok) setError(result.output);
      else {
        await load();
        onCommitted?.();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Callout
      tone="warning"
      role="region"
      label="Run base"
      title={`Runs start from the last commit on ${base.branch || 'the current branch'}`}
      className="run-base"
    >
      <ul className="run-base-list">
        {base.untrackedSpec > 0 && (
          <li>{plural(base.untrackedSpec, 'specification file was', 'specification files were')} never committed</li>
        )}
        {base.skills > 0 && <li>{plural(base.skills, 'new or changed Claude skill', 'new or changed Claude skills')}</li>}
        {base.codeChanges > 0 && (
          <li>
            {plural(base.codeChanges, 'changed code file is', 'changed code files are')} not part of runs either — commit them yourself if a
            run needs them
          </li>
        )}
      </ul>
      {error && <p role="alert">{error}</p>}
      <div className="run-base-actions">
        {toCommit > 0 && (
          <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void commit()}>
            Commit specification
          </button>
        )}
        <button
          className="btn btn-secondary btn-sm"
          type="button"
          onClick={() => {
            dismissed.set(projectId, signature(base));
            setBase({ ...base });
          }}
        >
          Dismiss
        </button>
      </div>
    </Callout>
  );
}
