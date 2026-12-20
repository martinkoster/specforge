// SPDX-License-Identifier: Apache-2.0
// *Review decisions (n open)* (US-111 AC-2): shown on the dashboard, the phase screens and with the pending decisions
// whenever open or deferred decision items exist; opens the decision review (US-112).
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import { LoadBoundary } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

// Opened on demand: not part of the start chunk (US-147).
const DecisionReview = lazy(() => import('./DecisionReview.js').then((m) => ({ default: m.DecisionReview })));

export interface ReviewDecisionsButtonProps {
  session: CoreSession;
  projectId: string;
  refreshKey?: unknown;
  /** Decisions were applied (artifacts changed). */
  onApplied?(): void;
  /** Button classes (default: secondary button); the dashboard shows it as a focus chip (US-141). */
  className?: string;
  /** The number of open decisions after each load (US-141: the focus zone knows when nothing is waiting). */
  onCount?(count: number): void;
}

export function ReviewDecisionsButton({
  session,
  projectId,
  refreshKey,
  onApplied,
  className = 'btn btn-secondary',
  onCount,
}: ReviewDecisionsButtonProps) {
  const [count, setCountState] = useState(0);
  const [open, setOpen] = useState(false);
  const counted = useRef(onCount);
  counted.current = onCount;
  const setCount = useCallback((n: number) => {
    setCountState(n);
    counted.current?.(n);
  }, []);

  const load = useCallback(
    async () => setCount((await session.client().query('decisions.list', { projectId })).length),
    [session, projectId, setCount],
  );
  useEffect(() => {
    void load().catch(() => setCount(0));
    return session.client().subscribe('decisions.changed', (e) => {
      if (e.projectId === projectId) void load().catch(() => undefined);
    });
  }, [load, session, projectId, refreshKey, setCount]);

  return (
    <>
      {count > 0 && (
        <button className={className} type="button" onClick={() => setOpen(true)}>
          Review decisions ({count} open)
        </button>
      )}
      {open && (
        <LoadBoundary onDismiss={() => setOpen(false)}>
          <Suspense fallback={null}>
            <DecisionReview
              session={session}
              projectId={projectId}
              onClose={() => {
                setOpen(false);
                void load().catch(() => undefined);
              }}
              {...(onApplied ? { onApplied } : {})}
            />
          </Suspense>
        </LoadBoundary>
      )}
    </>
  );
}
