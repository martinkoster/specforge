// SPDX-License-Identifier: Apache-2.0
// Decision register (US-248, D53, FR-200, ui_design_concept.md §8.12): ADRs and intent decisions from the index with
// filter chips (type, status), search and the table; choosing a row opens the file at the heading. Proposed ADRs link
// to the decision review — the register never changes a status itself.
import { Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { EmptyState, Icon, StatusBadge } from '../components/index.js';
import { useSpecLayout } from './spec-layout-context.js';

export type DecisionEntry = QueryOutput<'decisions.register'>['entries'][number];
type Status = DecisionEntry['status'];

export interface DecisionRegisterProps {
  entries: readonly DecisionEntry[];
  selectedId: string | null;
  onOpen(entry: DecisionEntry): void;
  /** *Review in decision review* for a proposed ADR. */
  onReview(entry: DecisionEntry): void;
  /** US-249: *New ADR*. */
  onNewAdr?(): void;
}

const STATUS_FILTERS: readonly { id: Status; label: string }[] = [
  { id: 'proposed', label: 'Proposed' },
  { id: 'accepted', label: 'Accepted' },
  { id: 'deprecated', label: 'Deprecated' },
  { id: 'superseded', label: 'Superseded' },
];
const TYPE_FILTERS = [
  { id: 'adr', label: 'ADR' },
  { id: 'intent', label: 'Intent' },
] as const;
const STATUS_TONE: Record<Status, 'warning' | 'success' | 'neutral'> = {
  proposed: 'warning',
  accepted: 'success',
  deprecated: 'neutral',
  superseded: 'neutral',
  unknown: 'neutral',
};
const STATUS_LABEL: Record<Status, string> = {
  proposed: 'Proposed',
  accepted: 'Accepted',
  deprecated: 'Deprecated',
  superseded: 'Superseded',
  unknown: 'No status',
};

/** Entries matching the chosen types, statuses (none chosen = all) and every word of the search. */
export function filterDecisions(
  entries: readonly DecisionEntry[],
  filter: { kinds: readonly string[]; statuses: readonly string[]; query: string },
): DecisionEntry[] {
  const words = filter.query.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(
    (e) =>
      (filter.kinds.length === 0 || filter.kinds.includes(e.kind)) &&
      (filter.statuses.length === 0 || filter.statuses.includes(e.status)) &&
      words.every((w) => `${e.id} ${e.title}`.toLowerCase().includes(w)),
  );
}

const toggle = (list: readonly string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

export function DecisionRegister({ entries, selectedId, onOpen, onReview, onNewAdr }: DecisionRegisterProps) {
  const layout = useSpecLayout();
  const [kinds, setKinds] = useState<string[]>([]);
  const [statuses, setStatuses] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const shown = useMemo(() => filterDecisions(entries, { kinds, statuses, query }), [entries, kinds, statuses, query]);
  const count = (pick: (e: DecisionEntry) => boolean) => entries.filter(pick).length;

  if (entries.length === 0)
    return (
      <EmptyState
        compact
        title="No decisions recorded yet"
        description="Architecture decisions (ADR-n headings in design files) and the intent's decisions appear here."
        {...(onNewAdr ? { action: { label: 'New ADR', onClick: onNewAdr } } : {})}
      />
    );

  return (
    <section className="decision-register" aria-label="Decision register">
      <div className="decision-register-toolbar">
        <div role="group" aria-label="Decision type" className="decision-filters">
          {TYPE_FILTERS.map((f) => {
            const n = count((e) => e.kind === f.id);
            return (
              <button
                key={f.id}
                type="button"
                className="decision-filter-chip"
                aria-pressed={kinds.includes(f.id)}
                onClick={() => setKinds((k) => toggle(k, f.id))}
              >
                {f.label} <span className="count">({n})</span>
              </button>
            );
          })}
        </div>
        <div role="group" aria-label="Decision status" className="decision-filters">
          {STATUS_FILTERS.map((f) => {
            const n = count((e) => e.status === f.id);
            return (
              <button
                key={f.id}
                type="button"
                className="decision-filter-chip"
                aria-pressed={statuses.includes(f.id)}
                onClick={() => setStatuses((s) => toggle(s, f.id))}
              >
                {f.label} <span className="count">({n})</span>
              </button>
            );
          })}
        </div>
        <input
          className="input decision-search"
          type="search"
          aria-label="Search decisions"
          placeholder="Search by ID or title"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {onNewAdr && (
          <button className="btn btn-secondary btn-sm" type="button" onClick={onNewAdr}>
            <Icon icon={Plus} /> New ADR
          </button>
        )}
      </div>
      <div className="decision-table-scroll">
        <table className="decision-table">
          <thead>
            <tr>
              <th scope="col">ID</th>
              <th scope="col">Title</th>
              <th scope="col">Status</th>
              <th scope="col">Date</th>
              <th scope="col">File</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <tr
                key={e.id}
                aria-current={e.id === selectedId ? 'true' : undefined}
                className={e.id === selectedId ? 'decision-row-selected' : undefined}
              >
                <td>
                  <button className="decision-open mono" type="button" aria-label={`Open ${e.id}: ${e.title}`} onClick={() => onOpen(e)}>
                    {e.id}
                  </button>
                </td>
                <td>
                  {e.title}
                  {e.kind === 'adr' && e.status === 'proposed' && (
                    <>
                      {' '}
                      <button className="btn btn-ghost btn-sm" type="button" onClick={() => onReview(e)}>
                        Review in decision review
                      </button>
                    </>
                  )}
                </td>
                <td>
                  <StatusBadge status={e.status} tone={STATUS_TONE[e.status]} label={STATUS_LABEL[e.status]} />
                </td>
                <td>{e.date ?? ''}</td>
                <td className="path" title={layout.display(e.path)}>
                  {e.path.split('/').pop()}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="hint">No decision matches the filters.</p>}
      </div>
    </section>
  );
}
