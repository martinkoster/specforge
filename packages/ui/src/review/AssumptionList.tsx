// SPDX-License-Identifier: Apache-2.0
// Assumptions of a run in the review (US-162, FR-148, UF-28, ui_design_concept §8.6): what the agent decided without
// asking, with its rationale and rules. Each can be confirmed or overridden (another option of the question or an own
// answer); overrides mark the run "needs correction" and go into the *Request corrections* text. Approving the work
// confirms the rest in the core.
import { useCallback, useEffect, useId, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { StatusBadge, Tag, type Tone } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

type Listed = QueryOutput<'assumptions.list'>;
type Assumption = Listed['assumptions'][number];

const STATUS: Readonly<Record<Assumption['status'], { label: string; tone: Tone }>> = {
  assumed: { label: 'Assumed', tone: 'warning' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  overridden: { label: 'Overridden', tone: 'info' },
};

export interface AssumptionSummary {
  /** Assumptions still waiting for a confirmation. */
  unconfirmed: number;
  /** *Request corrections* text for the overridden assumptions; empty without overrides. */
  feedback: string;
}

export interface AssumptionListProps {
  session: CoreSession;
  runId: string;
  /** Called after every load with the open count and the correction text. */
  onChanged?(summary: AssumptionSummary): void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function AssumptionList({ session, runId, onChanged }: AssumptionListProps) {
  const [listed, setListed] = useState<Listed | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(
    () =>
      session
        .client()
        .query('assumptions.list', { runId })
        .then(
          (l) => {
            setListed(l);
            onChanged?.({ unconfirmed: l.assumptions.filter((a) => a.status === 'assumed').length, feedback: l.feedback });
          },
          (e: unknown) => setError(message(e)),
        ),
    [session, runId, onChanged],
  );

  useEffect(() => {
    void load();
    return session.connectedClient()?.subscribe('questions.updated', () => void load());
  }, [session, load]);

  const confirm = (questionIds?: string[]) => {
    setError(null);
    void session
      .client()
      .command('assumptions.confirm', questionIds ? { runId, questionIds } : { runId })
      .then(load, (e: unknown) => setError(message(e)));
  };

  if (!listed || listed.assumptions.length === 0) return null;
  const unconfirmed = listed.assumptions.filter((a) => a.status === 'assumed').length;
  const overridden = listed.assumptions.some((a) => a.status === 'overridden');
  const title =
    unconfirmed > 0
      ? `${unconfirmed} ${unconfirmed === 1 ? 'assumption' : 'assumptions'} made by the AI — please confirm`
      : overridden
        ? 'All assumptions are decided — the overridden ones go into the corrections.'
        : 'All assumptions are confirmed.';

  return (
    <section aria-label="Assumptions" className={unconfirmed > 0 ? 'assumption-list assumption-list-open' : 'assumption-list'}>
      <div className="assumption-head">
        <h3>{title}</h3>
        {listed.needsCorrection && <StatusBadge status="needs_correction" label="Needs correction" tone="danger" />}
        {unconfirmed > 0 && (
          <button type="button" className="btn btn-primary btn-sm" onClick={() => confirm()}>
            Confirm all
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <ul className="assumption-rows">
        {listed.assumptions.map((a) => (
          <AssumptionRow key={a.id} session={session} assumption={a} onConfirm={() => confirm([a.id])} onSaved={load} />
        ))}
      </ul>
    </section>
  );
}

interface RowProps {
  session: CoreSession;
  assumption: Assumption;
  onConfirm(): void;
  onSaved(): Promise<void>;
}

function AssumptionRow({ session, assumption: a, onConfirm, onSaved }: RowProps) {
  const [editing, setEditing] = useState(false);
  const status = STATUS[a.status];
  return (
    <li className={a.status === 'assumed' ? 'assumption-row assumption-row-open' : 'assumption-row'}>
      <div className="assumption-line">
        <span className="assumption-text">{a.text}</span>
        <StatusBadge status={a.status} label={status.label} tone={status.tone} />
      </div>
      <p className="assumption-choice">
        Assumed: <strong>{a.chosen}</strong>
      </p>
      {a.override !== null && (
        <p className="assumption-choice">
          Override: <strong>{a.options.find((o) => o.id === a.override)?.label ?? a.override}</strong>
        </p>
      )}
      {a.rationale && <p className="field-hint">{a.rationale}</p>}
      {a.ruleIds.length > 0 && (
        <p className="assumption-rules">
          {a.ruleIds.map((r) => (
            <Tag key={r}>{r}</Tag>
          ))}
        </p>
      )}
      {a.status === 'assumed' && !editing && (
        <div className="assumption-actions">
          <button type="button" className="btn btn-secondary btn-sm" aria-label={`Confirm ${a.text}`} onClick={onConfirm}>
            Confirm
          </button>
          <button type="button" className="btn btn-ghost btn-sm" aria-label={`Override ${a.text}`} onClick={() => setEditing(true)}>
            Override…
          </button>
        </div>
      )}
      {editing && (
        <OverrideForm
          session={session}
          assumption={a}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            return onSaved();
          }}
        />
      )}
    </li>
  );
}

interface FormProps {
  session: CoreSession;
  assumption: Assumption;
  onCancel(): void;
  onSaved(): Promise<void>;
}

function OverrideForm({ session, assumption: a, onCancel, onSaved }: FormProps) {
  const [optionId, setOptionId] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const textId = useId();
  // The agent's own choice is not offered again.
  const options = a.options.filter((o) => o.label !== a.chosen && o.id !== a.chosen);
  const own = text.trim();

  const save = () => {
    setError(null);
    const input = own ? { questionId: a.id, text: own } : { questionId: a.id, optionId: optionId! };
    void session
      .client()
      .command('assumptions.override', input)
      .then(
        (r) => (r.ok ? onSaved() : setError(r.reason)),
        (e: unknown) => setError(message(e)),
      );
  };

  return (
    <div role="group" aria-label={`Override ${a.text}`} className="assumption-override">
      {options.map((o) => (
        <label key={o.id} className="radio">
          <input
            type="radio"
            className="radio"
            name={`override-${a.id}`}
            checked={optionId === o.id}
            onChange={() => {
              setOptionId(o.id);
              setText('');
            }}
          />
          <span>
            {o.label}
            {o.tradeoffs && <span className="field-hint"> — {o.tradeoffs}</span>}
          </span>
        </label>
      ))}
      <label htmlFor={textId} className="field-label">
        Own answer
      </label>
      <textarea
        id={textId}
        className="textarea"
        rows={2}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (e.target.value.trim()) setOptionId(null);
        }}
      />
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <div className="assumption-actions">
        <button type="button" className="btn btn-primary btn-sm" disabled={!own && optionId === null} onClick={save}>
          Save override
        </button>
        <button type="button" className="btn btn-secondary btn-sm" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
