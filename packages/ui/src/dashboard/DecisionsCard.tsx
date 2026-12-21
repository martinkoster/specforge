// SPDX-License-Identifier: Apache-2.0
// Architecture decisions on the dashboard (US-250, D53, FR-202, ui_design_concept.md §8.12): ADR counts per status,
// the proposed ADRs as waiting with *Review* (decision review) and the three latest with *Open* (register entry).
import type { QueryOutput } from '@specforge/ipc-contract';

export type DecisionsSummary = NonNullable<QueryOutput<'dashboard.get'>['decisions']>;

/** `id: null` opens the register itself; `review` opens the decision review at the ADR. */
export interface DecisionsRequest {
  id: string | null;
  review: boolean;
}

const STATUS_ORDER = ['proposed', 'accepted', 'superseded', 'deprecated', 'unknown'] as const;

export function DecisionsCard({ summary, onOpen }: { summary: DecisionsSummary; onOpen(request: DecisionsRequest): void }) {
  const counts = STATUS_ORDER.filter((s) => summary.byStatus[s] > 0);
  return (
    <section aria-label="Architecture decisions" className="dashboard-widget decisions-card">
      <header className="widget-header">
        <h2>Architecture decisions</h2>
        <button className="btn btn-ghost btn-sm" type="button" onClick={() => onOpen({ id: null, review: false })}>
          Open register
        </button>
      </header>
      {counts.length === 0 ? (
        <p className="hint">No ADRs recorded yet</p>
      ) : (
        <ul aria-label="ADRs per status" className="decisions-counts">
          {counts.map((s) => (
            <li key={s} className={`decisions-count decisions-count-${s}`}>
              {summary.byStatus[s]} {s}
            </li>
          ))}
        </ul>
      )}
      {summary.proposed.length > 0 && (
        <ul aria-label="Proposed ADRs" className="decisions-waiting">
          {summary.proposed.map((e) => (
            <li key={e.id}>
              <span className="decisions-entry">
                {e.id}: {e.title}
              </span>
              <button
                className="btn btn-secondary btn-sm btn-attention"
                type="button"
                aria-label={`Review ${e.id}: ${e.title}`}
                onClick={() => onOpen({ id: e.id, review: true })}
              >
                Review
              </button>
            </li>
          ))}
        </ul>
      )}
      {summary.latest.length > 0 && (
        <>
          <h3>Latest</h3>
          <ul aria-label="Latest ADRs" className="decisions-latest">
            {summary.latest.map((e) => (
              <li key={e.id}>
                <button
                  className="link"
                  type="button"
                  aria-label={`Open ${e.id}: ${e.title}`}
                  onClick={() => onOpen({ id: e.id, review: false })}
                >
                  {e.id}: {e.title}
                </button>
                <span className="hint"> · {e.status}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
