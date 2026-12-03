// SPDX-License-Identifier: Apache-2.0
// Intent workshop view (US-128, UC-050, UF-20, FR-118/FR-119): coverage chips for the key points of the intent skill
// (a click asks the AI to focus on one), the dialogue with the current question card (why, suggestion chips, free text,
// Skip) and collapsed earlier turns, and the live draft of the intent file — sections changed in the last update
// highlighted, Edit, Undo last update. Finish leads to a summary with quality check, approval and the dashboard.
import { useCallback, useEffect, useRef, useState } from 'react';
import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Callout, PageHeader, Skeleton } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';
import { stripFrontMatter } from '../specs/MarkdownPreview.js';

type View = NonNullable<QueryOutput<'workshop.get'>>;
type Turn = View['turns'][number];
type Coverage = View['session']['keyPoints'][number]['coverage'];

const COVERAGE: Readonly<Record<Coverage, { symbol: string; label: string }>> = {
  open: { symbol: '○', label: 'open' },
  partial: { symbol: '◐', label: 'partly covered' },
  covered: { symbol: '●', label: 'covered' },
};

export interface IntentWorkshopProps {
  session: CoreSession;
  projectId: string;
  sessionId: string;
  /** Back to the intent area (the session stays open). */
  onClose(): void;
  onDashboard?(): void;
}

/** Splits Markdown into the part before the first `##` heading and one part per `##` section. */
export function draftSections(markdown: string): { heading: string | null; text: string }[] {
  const parts: { heading: string | null; text: string }[] = [];
  let current: { heading: string | null; lines: string[] } = { heading: null, lines: [] };
  for (const line of stripFrontMatter(markdown).split('\n')) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) {
      parts.push({ heading: current.heading, text: current.lines.join('\n') });
      current = { heading: heading[1]!, lines: [line] };
    } else current.lines.push(line);
  }
  parts.push({ heading: current.heading, text: current.lines.join('\n') });
  return parts.filter((p) => p.text.trim() !== '');
}

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function IntentWorkshop({ session, projectId, sessionId, onClose, onDashboard }: IntentWorkshopProps) {
  const [view, setView] = useState<View | null | undefined>(undefined);
  const [draft, setDraft] = useState<{ content: string; hash: string } | null>(null);
  const [answer, setAnswer] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [keepRefining, setKeepRefining] = useState(false);
  const finished = useRef(false);
  finished.current = view?.session.state === 'finished';

  const load = useCallback(async () => {
    const client = session.client();
    const loaded = await client.query('workshop.get', { sessionId });
    setView(loaded);
    if (loaded) setDraft(await client.query('artifact.read', { projectId, path: loaded.session.intentPath }).catch(() => null));
  }, [session, projectId, sessionId]);

  useEffect(() => {
    void load().catch((e: unknown) => setError(errorText(e)));
    return session.client().subscribe('workshop.updated', (e) => {
      if (e.sessionId === sessionId) void load().catch(() => undefined);
    });
  }, [session, sessionId, load]);

  // US-129 AC-1: leaving the view (or closing the app) keeps the session as paused.
  useEffect(
    () => () => {
      if (!finished.current)
        void session
          .client()
          .command('workshop.pause', { sessionId })
          .catch(() => undefined);
    },
    [session, sessionId],
  );

  if (view === undefined) return <Skeleton label="Loading the workshop" lines={6} />;
  if (view === null) return <p role="alert">This workshop no longer exists.</p>;

  const { session: workshop, turns } = view;
  const path = workshop.intentPath;
  const running = view.running || turns.some((t) => t.status === 'running');
  const current = turns.at(-1);
  const earlier = turns.slice(0, -1).filter((t) => t.question);
  const lastUpdate = [...turns].reverse().find((t) => t.status === 'completed' && t.revertedAt === null && t.baselineRef !== t.afterRef);
  const changed = new Set(current && current.revertedAt === null ? current.changedSections : []);
  const allCovered = workshop.keyPoints.every((k) => k.coverage === 'covered');
  const adopted = workshop.keyPoints[0]?.id === 'desired_change';
  const open = workshop.keyPoints.filter((k) => k.coverage !== 'covered');

  const call = async (run: () => Promise<{ ok: boolean; reason?: string }>) => {
    setError(null);
    try {
      const result = await run();
      if (!result.ok) setError(result.reason ?? 'The workshop could not continue.');
      return result.ok;
    } catch (e) {
      setError(errorText(e));
      return false;
    } finally {
      await load().catch(() => undefined);
    }
  };
  const send = (input: QueryOutputAnswer) => call(() => session.client().command('workshop.answer', { sessionId, answer: input }));

  if (workshop.state === 'finished') {
    return (
      <section className="workshop-summary" aria-label="Workshop finished">
        <PageHeader title="Workshop finished" description={`${path} is a Draft — check and approve it.`} />
        {open.length > 0 ? <p>Added to Open questions: {open.map((k) => k.label).join(', ')}</p> : <p>Every key point is covered.</p>}
        {notice && <p role="status">{notice}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="workshop-actions">
          <button
            className="btn btn-primary"
            type="button"
            onClick={() =>
              void session
                .client()
                .command('quality.check', { projectId, path })
                .then((r) => (r.ok ? onClose() : setError(r.reason)))
                .catch((e: unknown) => setError(errorText(e)))
            }
          >
            Run quality check
          </button>
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() =>
              void session
                .client()
                .command('artifact.approve', { projectId, path })
                .then(() => setNotice('The intent is approved.'))
                .catch((e: unknown) => setError(errorText(e)))
            }
          >
            Approve intent
          </button>
          <button className="btn btn-secondary" type="button" onClick={() => (onDashboard ?? onClose)()}>
            Back to dashboard
          </button>
        </div>
      </section>
    );
  }

  return (
    <div className="intent-workshop">
      <PageHeader
        title="Intent workshop"
        description="Brainstorm the key points with the AI — you keep the final say."
        actions={
          <>
            <button
              className="btn btn-secondary"
              type="button"
              disabled={running}
              onClick={() => void call(() => session.client().command('workshop.finish', { sessionId }))}
            >
              Finish workshop
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              title="Keep the dialogue and coverage; resume later"
              onClick={() =>
                void session
                  .client()
                  .command('workshop.pause', { sessionId })
                  .then(onClose, (e: unknown) => setError(errorText(e)))
              }
            >
              Pause
            </button>
          </>
        }
      />
      <nav aria-label="Key point coverage" className="workshop-coverage">
        {workshop.keyPoints.map((k) => (
          <button
            key={k.id}
            type="button"
            className={`workshop-chip workshop-chip-${k.coverage}`}
            aria-label={`${k.label}: ${COVERAGE[k.coverage].label}`}
            title="Ask the AI to focus on this key point"
            disabled={running}
            onClick={() => void send({ focusKeyPointId: k.id })}
          >
            <span aria-hidden="true">{COVERAGE[k.coverage].symbol}</span> {k.label}
          </button>
        ))}
      </nav>
      {error && <p role="alert">{error}</p>}
      {allCovered && !keepRefining && !running && (
        <Callout tone="success" role="region" label="All key points are covered" title="All key points are covered — finish the workshop?">
          <div className="workshop-actions">
            <button
              className="btn btn-primary btn-sm"
              type="button"
              onClick={() => void call(() => session.client().command('workshop.finish', { sessionId }))}
            >
              Finish
            </button>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setKeepRefining(true)}>
              Keep refining
            </button>
          </div>
        </Callout>
      )}
      <div className="workshop-panes">
        <section aria-label="Dialogue" className="workshop-dialogue">
          {earlier.length > 0 && (
            <details className="workshop-earlier">
              <summary>Earlier questions ({earlier.length})</summary>
              <ol>
                {earlier.map((t) => (
                  <li key={t.seq}>
                    <strong>{t.question!.text}</strong>
                    <p>{t.skipped ? 'Skipped' : (t.answer ?? '—')}</p>
                  </li>
                ))}
              </ol>
            </details>
          )}
          <QuestionCard turn={current} asked={[...turns].reverse().find((t) => t.question)} />
          {running && (
            <p role="status" className="field-hint">
              Updating the draft…
            </p>
          )}
          <form
            className="workshop-answer"
            onSubmit={(e) => {
              e.preventDefault();
              const text = answer.trim();
              if (text === '') return;
              void send({ answer: text }).then((ok) => ok && setAnswer(''));
            }}
          >
            {current?.question && current.question.suggestions.length > 0 && (
              <div className="workshop-suggestions" role="group" aria-label="Suggested answers">
                {current.question.suggestions.map((s) => (
                  <button key={s} type="button" className="btn btn-secondary btn-sm" disabled={running} onClick={() => setAnswer(s)}>
                    {s}
                  </button>
                ))}
              </div>
            )}
            <label>
              Your answer
              <textarea
                className="textarea"
                aria-label="Your answer"
                rows={4}
                value={answer}
                disabled={running}
                onChange={(e) => setAnswer(e.target.value)}
              />
            </label>
            <div className="workshop-actions">
              <button className="btn btn-primary" type="submit" disabled={running || answer.trim() === ''}>
                Send
              </button>
              <button className="btn btn-secondary" type="button" disabled={running} onClick={() => void send({ skip: true })}>
                Skip
              </button>
            </div>
          </form>
        </section>
        <section aria-label="Draft" className="workshop-draft">
          <div className="workshop-actions">
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              aria-pressed={editing !== null}
              disabled={running || draft === null}
              onClick={() => setEditing(editing === null ? (draft?.content ?? '') : null)}
            >
              Edit
            </button>
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              disabled={running || !lastUpdate}
              onClick={() => void call(() => session.client().command('workshop.undo', { sessionId }))}
            >
              Undo last update
            </button>
          </div>
          {editing !== null && draft ? (
            <div className="workshop-editor">
              <textarea
                className="textarea"
                aria-label="Intent draft"
                rows={18}
                value={editing}
                onChange={(e) => setEditing(e.target.value)}
              />
              <button
                className="btn btn-primary btn-sm"
                type="button"
                onClick={() =>
                  void call(async () => {
                    const saved = await session
                      .client()
                      .command('artifact.save', { projectId, path, content: editing, expectedHash: draft.hash });
                    if (saved.ok) setEditing(null);
                    return saved.ok ? { ok: true } : { ok: false, reason: 'The draft changed meanwhile; reload it and edit again.' };
                  })
                }
              >
                Save draft
              </button>
            </div>
          ) : draft ? (
            <div className="markdown-preview">
              {(() => {
                const sections = draftSections(draft.content);
                // US-130 AC-1: the as-is part of an adopted codebase's intent (sections before "Desired change").
                const desired = adopted ? sections.findIndex((x) => x.heading?.toLowerCase() === 'desired change') : -1;
                return sections.map((s, i) => {
                  const highlighted = s.heading !== null && changed.has(s.heading);
                  const asIs = i < desired && s.heading !== null;
                  const label = highlighted
                    ? `${s.heading} (changed in the last update)`
                    : asIs
                      ? `${s.heading} (from codebase analysis)`
                      : undefined;
                  return (
                    <section
                      key={`${i}-${s.heading ?? ''}`}
                      className={['workshop-section', highlighted ? 'workshop-section-changed' : '', asIs ? 'workshop-section-asis' : '']
                        .filter(Boolean)
                        .join(' ')}
                      {...(label ? { 'aria-label': label } : {})}
                    >
                      {asIs && <span className="workshop-origin">from codebase analysis</span>}
                      <Markdown remarkPlugins={[remarkGfm]}>{s.text}</Markdown>
                    </section>
                  );
                });
              })()}
            </div>
          ) : (
            <p className="field-hint">The AI creates {path} with the first update.</p>
          )}
        </section>
      </div>
    </div>
  );
}

type QueryOutputAnswer = { answer: string } | { skip: true } | { focusKeyPointId: string };

function Question({ question }: { question: NonNullable<Turn['question']> }) {
  return (
    <article className="workshop-question" aria-label="Current question">
      <h3>{question.text}</h3>
      {question.why && <p className="field-hint">{question.why}</p>}
    </article>
  );
}

/** The current question; after a failed or interrupted turn the reason and the last question (answer again). */
function QuestionCard({ turn, asked }: { turn: Turn | undefined; asked: Turn | undefined }) {
  if (!turn) return null;
  if (turn.status === 'failed') {
    return (
      <>
        <Callout tone="danger" role="alert" title="The AI could not continue">
          {turn.error} Answer again to continue.
        </Callout>
        {asked?.question && <Question question={asked.question} />}
      </>
    );
  }
  if (turn.question) return <Question question={turn.question} />;
  if (turn.rawAnswer) {
    return (
      <article className="workshop-question" aria-label="Answer of the AI">
        <p>{turn.rawAnswer}</p>
      </article>
    );
  }
  return null;
}
