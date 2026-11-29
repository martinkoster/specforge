// SPDX-License-Identifier: Apache-2.0
// Usage widget (US-109, FR-090, UF-12 §6): project total and per-phase totals of token usage and cost, as reported by
// the agent runtime, with a time filter.
import { useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { formatCost } from '../executions/usage-format.js';

type Summary = QueryOutput<'usage.summary'>;
type Range = 'all' | '30d' | '7d' | 'today';

const RANGES: { id: Range; label: string }[] = [
  { id: 'all', label: 'All time' },
  { id: '30d', label: 'Last 30 days' },
  { id: '7d', label: 'Last 7 days' },
  { id: 'today', label: 'Today' },
];

const PHASE_LABELS: Record<Summary['phases'][number]['phase'], string> = {
  intent: 'Intent',
  requirements: 'Requirements',
  design: 'Design',
  stories: 'User stories',
  implementation: 'Implementation',
  chat: 'Chat',
  other: 'Other',
};

/** Start of the range (ISO), or null for all time. */
export function rangeStart(range: Range, now: Date): string | null {
  if (range === 'all') return null;
  if (range === 'today') return new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
  return new Date(now.getTime() - (range === '7d' ? 7 : 30) * 86_400_000).toISOString();
}

export interface UsageWidgetProps {
  session: CoreSession;
  projectId: string;
  refreshKey?: unknown;
  now?: () => Date;
}

export function UsageWidget({ session, projectId, refreshKey, now = () => new Date() }: UsageWidgetProps) {
  const [range, setRange] = useState<Range>('all');
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    session
      .client()
      .query('usage.summary', { projectId, since: rangeStart(range, now()) })
      .then(
        (s) => current && setSummary(s),
        (e: unknown) => current && setError(e instanceof Error ? e.message : String(e)),
      );
    return () => {
      current = false;
    };
    // `now` is a clock, not a dependency.
  }, [session, projectId, range, refreshKey]);

  const unreported = (n: number) => (n > 0 ? ` (${n} without usage)` : '');
  return (
    <section aria-label="Usage" className="dashboard-widget">
      <header className="widget-header">
        <h2>Usage</h2>
        <select className="select" aria-label="Usage period" value={range} onChange={(e) => setRange(e.target.value as Range)}>
          {RANGES.map((r) => (
            <option key={r.id} value={r.id}>
              {r.label}
            </option>
          ))}
        </select>
      </header>
      {error && <p role="alert">{error}</p>}
      {summary && (
        <>
          <p className="usage-total">
            <strong>{formatCost(summary.total.costUsd)}</strong> · {summary.total.runs} runs{unreported(summary.total.unreported)}
          </p>
          {summary.phases.length > 0 ? (
            <table className="usage-phases" aria-label="Usage per phase">
              <tbody>
                {summary.phases.map((p) => (
                  <tr key={p.phase}>
                    <th scope="row">{PHASE_LABELS[p.phase]}</th>
                    <td>{formatCost(p.costUsd)}</td>
                    <td className="hint">
                      {p.runs} runs{unreported(p.unreported)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="hint">No runs in this period.</p>
          )}
          <p className="hint">As reported by {summary.runtime}.</p>
        </>
      )}
    </section>
  );
}
