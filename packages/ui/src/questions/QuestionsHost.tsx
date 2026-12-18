// SPDX-License-Identifier: Apache-2.0
// Questions host (US-158, FR-147, UF-27): keeps the open agent questions of the project (re-read on
// `questions.updated`) and opens one QuestionCard per batch — from the pending drawer, the board card, the run panel,
// the dashboard chip and the notification toast. Opening a card marks its batch opened; answers go only through
// `questions.answer` (NFR-037).
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Dialog, QuestionCard, type CardAnswer, type CardSubmitResult } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

export type PendingQuestion = QueryOutput<'questions.pending'>['questions'][number];

export interface QuestionsApi {
  pending: readonly PendingQuestion[];
  countForStory(storyId: string): number;
  countForRun(runId: string): number;
  openBatch(batchId: string): void;
  /** Opens the oldest batch of the story / run / project. */
  openStory(storyId: string): void;
  openRun(runId: string): void;
  openFirst(): void;
}

const QuestionsContext = createContext<QuestionsApi | null>(null);

/** The questions of the current project, or null outside a provider (components then show no question actions). */
export function useQuestions(): QuestionsApi | null {
  return useContext(QuestionsContext);
}

export interface QuestionsProviderProps {
  session: CoreSession;
  projectId: string | null;
  /** Opens a cited rule (Settings → Skills). */
  onOpenRule?(ruleId: string): void;
  /** A run opened a new batch (`questions.asked`, US-158 AC-4); `open` shows its card. */
  onAsked?(batch: { storyId: string | null; count: number; notify: boolean }, open: () => void): void;
  /** The API for components outside the provider's tree (the shell's pending drawer and toasts). */
  apiRef?: MutableRefObject<QuestionsApi | null>;
  children: ReactNode;
}

export function QuestionsProvider({ session, projectId, onOpenRule, onAsked, apiRef, children }: QuestionsProviderProps) {
  const [pending, setPending] = useState<PendingQuestion[]>([]);
  // The batch shown, snapshotted when opened: answered questions leave `pending` while the card confirms.
  const [card, setCard] = useState<{ batchId: string; questions: PendingQuestion[] } | null>(null);

  const load = useCallback(async () => {
    if (!projectId) return setPending([]);
    const result = await session.client().query('questions.pending', { projectId });
    setPending(result.questions);
  }, [session, projectId]);

  useEffect(() => {
    void load().catch(() => undefined);
    const client = projectId ? session.connectedClient() : undefined;
    if (!client) return;
    return client.subscribe('questions.updated', (e) => {
      if (e.projectId === projectId) void load().catch(() => undefined);
    });
  }, [session, projectId, load]);

  const openBatch = useCallback(
    (batchId: string) => {
      const questions = pending.filter((q) => q.batchId === batchId).sort((a, b) => a.seq - b.seq);
      if (questions.length === 0) return;
      setCard({ batchId, questions });
      void session
        .client()
        .command('questions.openBatch', { batchId })
        .catch(() => undefined);
    },
    [session, pending],
  );

  const api = useMemo((): QuestionsApi => {
    const firstOf = (match: (q: PendingQuestion) => boolean) => {
      const first = pending.find(match);
      if (first) openBatch(first.batchId);
    };
    return {
      pending,
      countForStory: (storyId) => pending.filter((q) => q.storyId === storyId).length,
      countForRun: (runId) => pending.filter((q) => q.runId === runId).length,
      openBatch,
      openStory: (storyId) => firstOf((q) => q.storyId === storyId),
      openRun: (runId) => firstOf((q) => q.runId === runId),
      openFirst: () => firstOf(() => true),
    };
  }, [pending, openBatch]);

  const latest = useRef(api);
  latest.current = api;
  if (apiRef) apiRef.current = api;
  const asked = useRef(onAsked);
  asked.current = onAsked;
  useEffect(() => {
    const client = projectId ? session.connectedClient() : undefined;
    if (!client) return;
    return client.subscribe('questions.asked', (e) => {
      if (e.projectId !== projectId) return;
      asked.current?.({ storyId: e.storyId, count: e.count, notify: e.notify }, () => latest.current.openBatch(e.batchId));
    });
  }, [session, projectId]);

  const submit = async (answers: Array<{ questionId: string; answer: CardAnswer }>): Promise<CardSubmitResult> => {
    for (const { questionId, answer } of answers) {
      const result = await session.client().command('questions.answer', { questionId, ...answer });
      if (!result.ok) return result;
    }
    return { ok: true };
  };

  const close = useCallback(() => setCard(null), []);
  const first = card?.questions[0];
  const title = first ? (first.storyId ?? 'Specification run') : '';

  return (
    <QuestionsContext.Provider value={api}>
      {children}
      {card && (
        <Dialog title={`Questions from the AI · ${title}`} onClose={close} className="question-dialog">
          <QuestionCard
            title={title}
            questions={card.questions}
            onSubmit={submit}
            onLater={close}
            onDone={close}
            {...(onOpenRule
              ? {
                  onOpenRule: (rule: string) => {
                    close();
                    onOpenRule(rule);
                  },
                }
              : {})}
          />
        </Dialog>
      )}
    </QuestionsContext.Provider>
  );
}
