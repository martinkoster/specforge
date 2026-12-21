// SPDX-License-Identifier: Apache-2.0
// Entry points to the question card (US-158 AC-4, UF-27): the board card chip *Awaiting answer · n* and the dashboard
// focus chip *n questions waiting*, and the run chip of spec, analysis, quality, impact and feature-review panels (US-160).
// They render nothing without waiting questions or outside a QuestionsProvider.
import { MessageCircleQuestion } from 'lucide-react';
import { Icon } from '../components/index.js';
import { useQuestions } from './QuestionsHost.js';

export function AwaitingAnswerChip({ storyId }: { storyId: string }) {
  const questions = useQuestions();
  const count = questions?.countForStory(storyId) ?? 0;
  if (!questions || count === 0) return null;
  return (
    <button className="btn btn-attention btn-sm card-questions" type="button" onClick={() => questions.openStory(storyId)}>
      <Icon icon={MessageCircleQuestion} />
      Awaiting answer · {count}
    </button>
  );
}

/** US-160 AC-1: a run without a story (spec, analysis, quality check, impact, feature review) awaits an answer. */
export function RunQuestionsChip({ runId }: { runId: string | null | undefined }) {
  const questions = useQuestions();
  const count = runId ? (questions?.countForRun(runId) ?? 0) : 0;
  if (!questions || !runId || count === 0) return null;
  return (
    <button className="btn btn-attention btn-sm card-questions" type="button" onClick={() => questions.openRun(runId)}>
      <Icon icon={MessageCircleQuestion} />
      Awaiting answer · {count}
    </button>
  );
}

export function QuestionsWaitingChip({ className }: { className: string }) {
  const questions = useQuestions();
  const count = questions?.pending.length ?? 0;
  if (!questions || count === 0) return null;
  return (
    <button className={className} type="button" onClick={() => questions.openFirst()}>
      {count === 1 ? '1 question waiting' : `${count} questions waiting`}
    </button>
  );
}
