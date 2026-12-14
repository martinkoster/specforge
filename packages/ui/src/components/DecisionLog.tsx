// SPDX-License-Identifier: Apache-2.0
// Decision log (US-152, FR-150, NFR-040, ui_design_concept.md §8.5): a run's decisions grouped by the skill rule they
// cite — rule texts from the skill version the run used —, unknown rules after the skill's rules, then *No rule cited*.
// Deviations, unknown rules and decisions without a rule are marked with icon and text and sorted first in their group.
import { CircleHelp, CircleX, ListChecks, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { EmptyState } from './EmptyState.js';
import { Icon } from './icons.js';
import { CountPill } from './Pill.js';

export type DecisionLogData = QueryOutput<'runs.decisions'>;
type Decision = DecisionLogData['decisions'][number];

export interface DecisionGroup {
  /** Cited rule id; null for *No rule cited*. */
  ruleId: string | null;
  /** Rule text of the skill version used; null for unknown rules and *No rule cited*. */
  ruleText: string | null;
  kind: 'rule' | 'unknown' | 'none';
  /** Attention first, otherwise in report order. */
  decisions: Decision[];
}

type Flag = { label: string; icon: LucideIcon; tone: 'warning' | 'danger' };

/** Why a decision needs attention, in the order shown. */
function flags(d: Decision): Flag[] {
  return [
    ...(d.deviation ? [{ label: 'Deviation', icon: TriangleAlert, tone: 'warning' as const }] : []),
    ...d.unknownRuleIds.map((id) => ({ label: `Unknown rule ${id}`, icon: CircleX, tone: 'danger' as const })),
    ...(d.ruleIds.length === 0 ? [{ label: 'No rule cited', icon: CircleHelp, tone: 'warning' as const }] : []),
  ];
}

const needsAttention = (d: Decision) => flags(d).length > 0;
const attentionFirst = (list: Decision[]) =>
  [...list].sort((a, b) => Number(needsAttention(b)) - Number(needsAttention(a)) || a.seq - b.seq);

/** US-152 AC-1/AC-2: groups per cited rule in skill order, then unknown rules, then *No rule cited*. */
export function groupDecisions(log: DecisionLogData): DecisionGroup[] {
  const texts = new Map(log.rules.map((r) => [r.id, r.text]));
  const order = [...new Set(log.rules.map((r) => r.id))];
  const cited = new Map<string, Decision[]>();
  for (const d of log.decisions) for (const id of d.ruleIds) cited.set(id, [...(cited.get(id) ?? []), d]);
  const known = order.filter((id) => cited.has(id));
  const unknown = [...cited.keys()].filter((id) => !texts.has(id));
  const none = log.decisions.filter((d) => d.ruleIds.length === 0);
  return [
    ...known.map((id) => ({
      ruleId: id,
      ruleText: texts.get(id) ?? null,
      kind: 'rule' as const,
      decisions: attentionFirst(cited.get(id)!),
    })),
    ...unknown.map((id) => ({ ruleId: id, ruleText: null, kind: 'unknown' as const, decisions: attentionFirst(cited.get(id)!) })),
    ...(none.length ? [{ ruleId: null, ruleText: null, kind: 'none' as const, decisions: attentionFirst(none) }] : []),
  ];
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function DecisionLog({ log }: { log: DecisionLogData }) {
  const attention = log.decisions.filter(needsAttention).length;
  // US-152 AC-4: collapsed when every decision cites known rules without deviation.
  const [open, setOpen] = useState(attention > 0);
  const listId = useId();
  if (log.decisions.length === 0) {
    return (
      <section aria-label="Decision log" className="decision-log">
        <EmptyState
          compact
          icon={ListChecks}
          title="No decisions reported"
          description="The skill asks the agent to report its decisions with the rules they follow."
        />
      </section>
    );
  }
  return (
    <section aria-label="Decision log" className="decision-log">
      <button type="button" className="decision-log-toggle" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>
        <span className="decision-log-title">Decision log</span>
        <span className="field-hint">
          {plural(log.decisions.length, 'decision')}
          {attention > 0 ? ` · ${attention} need attention` : ' · all cite known rules'}
        </span>
      </button>
      {open && (
        <div id={listId} className="decision-groups">
          {groupDecisions(log).map((g) => (
            <GroupView key={`${g.kind}-${g.ruleId ?? ''}`} group={g} />
          ))}
        </div>
      )}
    </section>
  );
}

function GroupView({ group }: { group: DecisionGroup }) {
  const headingId = useId();
  return (
    <div role="group" aria-labelledby={headingId} className={`decision-group decision-group-${group.kind}`}>
      <h4 id={headingId} className="decision-group-heading">
        {group.ruleId !== null && <code className="decision-rule-id">{group.ruleId}</code>}
        {group.ruleId !== null && ' '}
        <span>{group.kind === 'rule' ? group.ruleText : group.kind === 'unknown' ? 'Unknown rule' : 'No rule cited'}</span>
      </h4>
      <CountPill count={group.decisions.length} label={group.decisions.length === 1 ? 'decision' : 'decisions'} />
      <ul className="decision-rows">
        {group.decisions.map((d) => (
          <DecisionRow key={d.seq} decision={d} />
        ))}
      </ul>
    </div>
  );
}

function DecisionRow({ decision: d }: { decision: Decision }) {
  const marks = flags(d);
  return (
    <li className={marks.length ? 'decision-row decision-attention' : 'decision-row'}>
      {marks.length > 0 && (
        <span className="decision-flags">
          {marks.map((f) => (
            <span key={f.label} className={`decision-flag decision-flag-${f.tone}`}>
              <Icon icon={f.icon} />
              {f.label}
            </span>
          ))}
        </span>
      )}
      <span className="decision-text">{d.text}</span>
      {d.rationale && <span className="decision-rationale">{d.rationale}</span>}
      {d.deviation && d.deviationReason && <span className="decision-deviation">Deviation: {d.deviationReason}</span>}
    </li>
  );
}

/** The decision log of a run, loaded from `runs.decisions` (review and run panel). */
export function RunDecisionLog({ session, runId }: { session: CoreSession; runId: string }) {
  const [log, setLog] = useState<DecisionLogData | null>(null);
  useEffect(() => {
    let live = true;
    void session
      .client()
      .query('runs.decisions', { runId })
      .then((l) => live && setLog(l))
      .catch(() => live && setLog(null));
    return () => {
      live = false;
    };
  }, [session, runId]);
  if (!log) return null;
  return <DecisionLog log={log} />;
}
