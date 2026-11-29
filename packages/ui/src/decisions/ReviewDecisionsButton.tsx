// SPDX-License-Identifier: Apache-2.0
// *Review decisions (n open)* (US-111 AC-2): shown on the dashboard, the phase screens and with the pending decisions
// whenever open or deferred decision items exist; opens the decision review (US-112).
import { useCallback, useEffect, useState } from 'react';
import type { CoreSession } from '../core/core-session.js';
import { DecisionReview } from './DecisionReview.js';

export interface ReviewDecisionsButtonProps {
  session: CoreSession;
  projectId: string;
  refreshKey?: unknown;
  /** Decisions were applied (artifacts changed). */
  onApplied?(): void;
}

export function ReviewDecisionsButton({ session, projectId, refreshKey, onApplied }: ReviewDecisionsButtonProps) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);

  const load = useCallback(
    async () => setCount((await session.client().query('decisions.list', { projectId })).length),
    [session, projectId],
  );
  useEffect(() => {
    void load().catch(() => setCount(0));
    return session.client().subscribe('decisions.changed', (e) => {
      if (e.projectId === projectId) void load().catch(() => undefined);
    });
  }, [load, session, projectId, refreshKey]);

  return (
    <>
      {count > 0 && (
        <button className="btn btn-secondary" type="button" onClick={() => setOpen(true)}>
          Review decisions ({count} open)
        </button>
      )}
      {open && (
        <DecisionReview
          session={session}
          projectId={projectId}
          onClose={() => {
            setOpen(false);
            void load().catch(() => undefined);
          }}
          {...(onApplied ? { onApplied } : {})}
        />
      )}
    </>
  );
}
