// SPDX-License-Identifier: Apache-2.0
// Run panel *Questions* tab (US-158 AC-5, UF-27 step 6): the questions of a run with their answers and times; open
// questions can be answered from here. Assumptions (US-161) show the agent's choice and rationale, live.
import { useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { EmptyState, Skeleton, StatusBadge } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

type History = QueryOutput<'questions.history'>['questions'];

const STATUS: Record<History[number]['status'], { label: string; tone: 'warning' | 'success' | 'neutral' | 'danger' }> = {
  open: { label: 'Waiting for your answer', tone: 'warning' },
  answered: { label: 'Answered', tone: 'success' },
  assumed: { label: 'Assumed', tone: 'warning' },
  confirmed: { label: 'Confirmed', tone: 'success' },
  overridden: { label: 'Overridden', tone: 'danger' },
  cancelled: { label: 'Cancelled', tone: 'neutral' },
};

const time = (iso: string) => new Date(iso).toLocaleTimeString();

export interface RunQuestionsProps {
  session: CoreSession;
  runId: string;
  /** Opens the card of an open batch. */
  onAnswer?(batchId: string): void;
  refreshKey?: unknown;
}

export function RunQuestions({ session, runId, onAnswer, refreshKey }: RunQuestionsProps) {
  const [questions, setQuestions] = useState<History | null>(null);

  useEffect(() => {
    let current = true;
    void session
      .client()
      .query('questions.history', { runId })
      .then((r) => current && setQuestions(r.questions))
      .catch(() => current && setQuestions([]));
    const off = session.connectedClient()?.subscribe('questions.updated', (e) => {
      if (e.runId !== runId) return;
      void session
        .client()
        .query('questions.history', { runId })
        .then((r) => current && setQuestions(r.questions))
        .catch(() => undefined);
    });
    return () => {
      current = false;
      off?.();
    };
  }, [session, runId, refreshKey]);

  if (questions === null) return <Skeleton label="Loading questions" lines={2} />;
  if (questions.length === 0)
    return <EmptyState compact title="No questions in this run" description="Questions the agent asks appear here." />;
  const open = questions.find((q) => q.status === 'open');
  return (
    <div>
      {open && onAnswer && (
        <button className="btn btn-primary" type="button" onClick={() => onAnswer(open.batchId)}>
          Answer questions
        </button>
      )}
      <ul aria-label="Questions of this run" className="question-history">
        {questions.map((q) => (
          <li key={q.id} className="question-history-item">
            <strong>{q.text}</strong>
            <span>
              <StatusBadge status={q.status} tone={STATUS[q.status].tone} label={STATUS[q.status].label} />{' '}
              {q.answer !== null && <span>{q.answer}</span>} {q.ownAnswer && <span className="question-history-meta">own answer</span>}
              {q.assumption && <span className="question-history-meta">Decided by the agent</span>}
            </span>
            {q.rationale && <span className="question-history-rationale">{q.rationale}</span>}
            <span className="question-history-meta">
              Asked {time(q.askedAt)}
              {q.answeredAt ? ` · answered ${time(q.answeredAt)}` : ''}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
