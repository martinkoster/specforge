// SPDX-License-Identifier: Apache-2.0
// Decision review (US-112, UF-11, FR-083): one open item per screen ("Decision 2 of 5") with context and options as radio
// cards (recommended first), *Enter own answer*, *Defer* and a progress bar; *Propose options* asks the agent where an
// item has none (US-111 AC-3). The summary lists the decisions and the artifact updates as diffs; *Apply* writes them.
import { useCallback, useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { Dialog } from '../components/index.js';
import { DiffView } from '../review/DiffView.js';

type Item = QueryOutput<'decisions.list'>[number];
type Preview = QueryOutput<'decisions.preview'>;

export interface DecisionReviewProps {
  session: CoreSession;
  projectId: string;
  onClose(): void;
  /** Decisions were applied (artifacts changed). */
  onApplied?(): void;
  /** US-248: start at the item of this element (e.g. `ADR-012`) when it is open. */
  startAt?: string;
}

const TYPE_LABEL: Record<Item['type'], string> = {
  question: 'Open question',
  assumption: 'Assumption',
  adr: 'Proposed ADR',
  recommendation: 'Recommendation',
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function DecisionReview({ session, projectId, onClose, onApplied, startAt }: DecisionReviewProps) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [index, setIndex] = useState(0);
  const [outcomes, setOutcomes] = useState<Record<string, 'decided' | 'deferred'>>({});
  const [choice, setChoice] = useState<string>('');
  const [answer, setAnswer] = useState('');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [proposing, setProposing] = useState(false);

  const load = useCallback(async () => {
    const list = await session.client().query('decisions.list', { projectId });
    // Keep the walkthrough order; items found later are appended.
    setItems((current) =>
      current
        ? [...current.map((c) => list.find((i) => i.id === c.id) ?? c), ...list.filter((i) => !current.some((c) => c.id === i.id))]
        : list,
    );
    return list;
  }, [session, projectId]);

  useEffect(() => {
    void load()
      .then((list) => {
        // US-248: *Review in decision review* opens the walkthrough at the chosen ADR.
        const at = startAt ? list.findIndex((i) => i.sourceRef.endsWith(`#${startAt}`)) : -1;
        if (at > 0) setIndex(at);
      })
      .catch((e: unknown) => setError(message(e)));
    return session.client().subscribe('decisions.changed', (e) => {
      if (e.projectId === projectId)
        void load().then(
          () => setProposing(false),
          () => undefined,
        );
    });
  }, [load, session, projectId]);

  const item = items?.[index];
  useEffect(() => {
    setChoice(item?.options.find((o) => o.recommended)?.label ?? item?.options[0]?.label ?? '');
    setAnswer('');
  }, [item?.id, item?.options]);

  const showSummary = async () => setPreview(await session.client().query('decisions.preview', { projectId }));

  const decide = async (input: { option?: string; answer?: string; defer?: boolean }) => {
    if (!item) return;
    setBusy(true);
    setError(null);
    try {
      await session.client().command('decisions.decide', { itemId: item.id, ...input });
      setOutcomes((o) => ({ ...o, [item.id]: input.defer ? 'deferred' : 'decided' }));
      if (index + 1 < (items?.length ?? 0)) setIndex(index + 1);
      else await showSummary();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const propose = async () => {
    if (!item) return;
    setError(null);
    const started = await session.client().command('decisions.proposeOptions', { itemId: item.id });
    if (started.ok) setProposing(true);
    else setError(started.reason);
  };

  const apply = async () => {
    setBusy(true);
    try {
      const result = await session.client().command('decisions.apply', { projectId });
      setNotice(
        `${result.applied} ${result.applied === 1 ? 'decision' : 'decisions'} applied${result.files.length ? ` to ${result.files.join(', ')}` : ''}.`,
      );
      setPreview({ decisions: [], changes: [] });
      onApplied?.();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const total = items?.length ?? 0;
  const decided = Object.values(outcomes).filter((o) => o === 'decided').length;
  const deferred = Object.values(outcomes).filter((o) => o === 'deferred').length;

  return (
    <Dialog title="Review decisions" onClose={onClose} busy={busy} className="decision-review">
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!items && !error && <p role="status">Collecting open decisions…</p>}
      {items && total === 0 && !preview && <p>No open decisions.</p>}
      {items && total > 0 && (
        <div className="decision-progress">
          <progress aria-label="Decision progress" value={decided + deferred} max={total} />
          <span className="hint">
            {decided} decided · {deferred} deferred · {total - decided - deferred} remaining
          </span>
        </div>
      )}
      {item && !preview && (
        <section aria-label={`Decision ${index + 1} of ${total}`} className="decision-item">
          <p className="hint">
            Decision {index + 1} of {total} · {TYPE_LABEL[item.type]}
            {item.state === 'deferred' ? ' · deferred earlier' : ''}
          </p>
          <h3>{item.title}</h3>
          <p className="decision-context">{item.context}</p>
          {item.options.length > 0 ? (
            <fieldset className="decision-options">
              <legend>Options</legend>
              {item.options.map((o) => (
                <label key={o.label} className={`decision-option${choice === o.label ? ' decision-option-selected' : ''}`}>
                  <input
                    className="radio"
                    type="radio"
                    name={`decision-${item.id}`}
                    checked={choice === o.label}
                    onChange={() => setChoice(o.label)}
                  />
                  <span>
                    <strong>{o.label}</strong>
                    {o.recommended && <span className="badge badge-success">Recommended</span>}
                    {o.description && <span className="hint"> — {o.description}</span>}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : (
            <p>
              No options yet.{' '}
              <button className="btn btn-secondary btn-sm" type="button" disabled={proposing} onClick={() => void propose()}>
                {proposing ? 'Proposing options…' : 'Propose options'}
              </button>
            </p>
          )}
          <label>
            Enter own answer
            <textarea className="textarea" value={answer} onChange={(e) => setAnswer(e.target.value)} />
          </label>
          <div className="dialog-footer">
            <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void decide({ defer: true })}>
              Defer
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy || (!answer.trim() && !choice)}
              onClick={() => void decide(answer.trim() ? { answer: answer.trim() } : { option: choice })}
            >
              {index + 1 < total ? 'Next' : 'Finish'}
            </button>
          </div>
        </section>
      )}
      {preview && (
        <section aria-label="Summary" className="decision-summary">
          <h3>Summary</h3>
          {preview.decisions.length === 0 && !notice && <p>No decisions to apply — deferred items will be offered again next time.</p>}
          {preview.decisions.length > 0 && (
            <ul aria-label="Decisions">
              {preview.decisions.map((d) => (
                <li key={d.id}>
                  {d.title}: <strong>{d.decision}</strong>
                </li>
              ))}
            </ul>
          )}
          {preview.changes.map((c) => (
            <DiffView key={c.path} before={c.before} after={c.after} mode="unified" label={`Changes to ${c.path}`} />
          ))}
          <div className="dialog-footer">
            <button className="btn btn-secondary" type="button" onClick={onClose}>
              Close
            </button>
            {preview.decisions.length > 0 && (
              <button className="btn btn-primary" type="button" disabled={busy} onClick={() => void apply()}>
                Apply
              </button>
            )}
          </div>
        </section>
      )}
    </Dialog>
  );
}
