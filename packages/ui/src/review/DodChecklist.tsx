// SPDX-License-Identifier: Apache-2.0
// Definition-of-done checklist in the review (US-125, FR-132, UF-22): the agent's item reports and SpecForge's check
// results in one list, each with its source. Failed, timed-out and unreported items are highlighted but never block —
// the human approves (the confirmation lists them) or requests corrections (pre-filled with them).
import { useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { StatusBadge, Tag, type Tone } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

export type DodItems = NonNullable<QueryOutput<'runs.result'>>['dodItems'];
export type CheckResults = QueryOutput<'runs.checks'>;
type AgentStatus = DodItems[number]['status'];
type CheckStatus = CheckResults[number]['status'];

const AGENT_STATUS: Readonly<Record<AgentStatus, { label: string; tone: Tone }>> = {
  met: { label: 'met', tone: 'success' },
  not_met: { label: 'not met', tone: 'danger' },
  not_applicable: { label: 'not applicable', tone: 'neutral' },
  not_reported: { label: 'not reported', tone: 'warning' },
};

export const CHECK_STATUS: Readonly<Record<CheckStatus, { label: string; tone: Tone }>> = {
  passed: { label: 'passed', tone: 'success' },
  failed: { label: 'failed', tone: 'danger' },
  timed_out: { label: 'timed out', tone: 'danger' },
  awaiting_confirmation: { label: 'awaiting confirmation', tone: 'warning' },
  error: { label: 'could not start', tone: 'danger' },
};

const AGENT_ATTENTION: ReadonlySet<AgentStatus> = new Set(['not_met', 'not_reported']);
const CHECK_ATTENTION: ReadonlySet<CheckStatus> = new Set(['failed', 'timed_out', 'error']);

/** An item that needs the reviewer's attention (US-125 AC-2). */
export interface DodIssue {
  label: string;
  source: 'Agent' | 'SpecForge';
  status: string;
  /** Evidence for the correction feedback: note, or argument list / exit code / measured value. */
  detail: string | null;
}

const agentLabel = (item: DodItems[number]) => item.text || item.itemId;
const capitalised = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** The checks of the latest attempt (*Run now* adds attempts, US-124). */
export function latestAttempt(results: CheckResults): CheckResults {
  const latest = Math.max(0, ...results.map((r) => r.attempt));
  return results.filter((r) => r.attempt === latest);
}

export function dodIssues(items: DodItems, checks: CheckResults): DodIssue[] {
  return [
    ...items
      .filter((i) => AGENT_ATTENTION.has(i.status))
      .map((i) => ({ label: agentLabel(i), source: 'Agent' as const, status: AGENT_STATUS[i.status].label, detail: i.note })),
    ...checks
      .filter((c) => CHECK_ATTENTION.has(c.status))
      .map((c) => ({
        label: c.checkId,
        source: 'SpecForge' as const,
        status: CHECK_STATUS[c.status].label,
        detail: [
          JSON.stringify(c.argv),
          ...(c.exitCode !== null ? [`exit code ${c.exitCode}`] : []),
          ...(c.measuredValue !== null ? [`measured value ${c.measuredValue}`] : []),
        ].join(', '),
      })),
  ];
}

/** US-125 AC-3: the failed items as correction feedback; empty when nothing failed. */
export function correctionFeedback(issues: readonly DodIssue[]): string {
  if (issues.length === 0) return '';
  return [
    'These definition-of-done items are not met:',
    ...issues.map((i) => `- ${i.label} (${i.source}): ${i.status}${i.detail ? ` — ${i.detail}` : ''}`),
  ].join('\n');
}

export interface DodChecklistProps {
  session: CoreSession;
  runId: string;
  items: DodItems;
  /** Check results of the latest attempt. */
  checks: CheckResults;
}

export function DodChecklist({ session, runId, items, checks }: DodChecklistProps) {
  if (items.length === 0 && checks.length === 0) return null;
  const attention = dodIssues(items, checks).length;
  return (
    <section aria-label="Definition of done" className="dod-checklist">
      <h3>Definition of done</h3>
      <p className="field-hint">
        {attention === 0 ? 'All items are met' : `${attention} ${attention === 1 ? 'item needs' : 'items need'} attention`}
      </p>
      <ul className="dod-rows">
        {items.map((i) => (
          <li key={`agent-${i.itemId}`} className={AGENT_ATTENTION.has(i.status) ? 'dod-row dod-row-attention' : 'dod-row'}>
            <Tag>Agent</Tag>
            <span className="dod-text">{agentLabel(i)}</span>
            <StatusBadge status={i.status} label={capitalised(AGENT_STATUS[i.status].label)} tone={AGENT_STATUS[i.status].tone} />
            {i.note && <span className="field-hint">{i.note}</span>}
          </li>
        ))}
        {checks.map((c) => (
          <CheckRow key={`check-${c.checkId}`} session={session} runId={runId} check={c} />
        ))}
      </ul>
    </section>
  );
}

function CheckRow({ session, runId, check }: { session: CoreSession; runId: string; check: CheckResults[number] }) {
  const [output, setOutput] = useState<string | null>(null);
  const seq = check.outputRef?.startsWith('run_event:') ? Number(check.outputRef.slice('run_event:'.length)) : NaN;
  const status = CHECK_STATUS[check.status];

  const toggle = () => {
    if (output !== null) return setOutput(null);
    void session
      .client()
      .query('runs.events', { runId, afterSeq: seq - 1, limit: 1 })
      .then(
        (events) => {
          const payload = events.find((e) => e.seq === seq)?.payload as { text?: unknown } | undefined;
          setOutput(typeof payload?.text === 'string' ? payload.text : 'The output is no longer available.');
        },
        (e: unknown) => setOutput(e instanceof Error ? e.message : String(e)),
      );
  };

  return (
    <li className={CHECK_ATTENTION.has(check.status) ? 'dod-row dod-row-attention' : 'dod-row'}>
      <Tag>SpecForge</Tag>
      <span className="dod-text">
        {check.checkId} <code>{JSON.stringify(check.argv)}</code>
      </span>
      <StatusBadge status={check.status} label={capitalised(status.label)} tone={status.tone} />
      {check.exitCode !== null && <span className="field-hint">exit code {check.exitCode}</span>}
      {check.measuredValue !== null && <span className="field-hint">value {check.measuredValue}</span>}
      {Number.isInteger(seq) && seq > 0 && (
        <button className="btn btn-secondary btn-sm" type="button" aria-expanded={output !== null} onClick={toggle}>
          {output === null ? 'Show output' : 'Hide output'}
        </button>
      )}
      {output !== null && <pre className="dod-output">{output}</pre>}
    </li>
  );
}
