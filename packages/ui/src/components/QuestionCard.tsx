// SPDX-License-Identifier: Apache-2.0
// QuestionCard (US-158, FR-147, NFR-038, ui_design_concept.md §8.3, UF-27): the blocking questions of one batch, one at
// a time — progress, why with the cited rules, options as radio cards with the recommendation pre-selected, own answer.
// Keyboard first: 1–4 select, Enter answers, Ctrl/Cmd+Enter answers all remaining with the recommended options, L
// defers. Earlier answers stay editable until the last question is answered; then all answers are sent together.
import { CircleCheck, MessageCircleQuestion } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from './icons.js';

export interface CardQuestion {
  id: string;
  text: string;
  why: string | null;
  ruleIds: string[];
  options: { id: string; label: string; tradeoffs?: string | undefined }[];
  recommendedOptionId: string | null;
  allowOwn: boolean;
}

export type CardAnswer = { optionId: string } | { text: string };
export type CardSubmitResult = { ok: true } | { ok: false; reason: string };

export interface QuestionCardProps {
  /** Story or run the questions come from. */
  title: string;
  questions: readonly CardQuestion[];
  onSubmit(answers: Array<{ questionId: string; answer: CardAnswer }>): Promise<CardSubmitResult>;
  onLater(): void;
  /** The answers were sent and the confirmation was shown (2 s). */
  onDone(): void;
  /** Opens a cited rule in its skill. */
  onOpenRule?(ruleId: string): void;
}

type Choice = { kind: 'option'; id: string } | { kind: 'own' };

/** How long "Answers sent — the run continues" stays before the card closes (UF-27). */
export const ANSWERED_NOTICE_MS = 2000;

const initialChoice = (q: CardQuestion): Choice =>
  q.recommendedOptionId
    ? { kind: 'option', id: q.recommendedOptionId }
    : q.options[0]
      ? { kind: 'option', id: q.options[0].id }
      : { kind: 'own' };

const recommended = (q: CardQuestion): Choice | null =>
  q.recommendedOptionId ? { kind: 'option', id: q.recommendedOptionId } : q.options[0] ? { kind: 'option', id: q.options[0].id } : null;

export function QuestionCard({ title, questions, onSubmit, onLater, onDone, onOpenRule }: QuestionCardProps) {
  const [index, setIndex] = useState(0);
  const [choices, setChoices] = useState<Choice[]>(() => questions.map(initialChoice));
  const [own, setOwn] = useState<string[]>(() => questions.map(() => ''));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const focusTarget = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const id = useId();

  const question = questions[index]!;
  const last = index === questions.length - 1;
  const remaining = questions.length - index;

  useEffect(() => {
    if (!sent) focusTarget.current?.focus();
  }, [index, sent]);

  useEffect(() => {
    if (!sent) return;
    const timer = setTimeout(onDone, ANSWERED_NOTICE_MS);
    return () => clearTimeout(timer);
  }, [sent, onDone]);

  const answerOf = (i: number, choice: Choice): CardAnswer | null => {
    if (choice.kind === 'option') return { optionId: choice.id };
    const text = own[i]!.trim();
    return text ? { text } : null;
  };

  const send = async (final: Choice[]) => {
    const answers: Array<{ questionId: string; answer: CardAnswer }> = [];
    for (const [i, q] of questions.entries()) {
      const answer = answerOf(i, final[i]!);
      if (!answer) {
        setIndex(i);
        setError(`Question ${i + 1} needs your own answer.`);
        return;
      }
      answers.push({ questionId: q.id, answer });
    }
    setError(null);
    setBusy(true);
    const result = await onSubmit(answers).catch((e: unknown) => ({
      ok: false as const,
      reason: e instanceof Error ? e.message : String(e),
    }));
    setBusy(false);
    if (result.ok) setSent(true);
    else setError(result.reason);
  };

  const answer = () => {
    if (!answerOf(index, choices[index]!)) return setError(`Question ${index + 1} needs your own answer.`);
    setError(null);
    if (last) void send(choices);
    else setIndex(index + 1);
  };

  const answerAllRecommended = () => {
    // The current question keeps the user's choice (pre-selected: the recommendation); later ones take theirs.
    const final = choices.map((c, i) => (i <= index ? c : (recommended(questions[i]!) ?? c)));
    setChoices(final);
    void send(final);
  };

  const select = (choice: Choice) => {
    setChoices((cs) => cs.map((c, i) => (i === index ? choice : c)));
    setError(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (busy || sent) return;
    const modifier = event.ctrlKey || event.metaKey;
    if (event.key === 'Enter' && modifier) {
      event.preventDefault();
      return answerAllRecommended();
    }
    const target = event.target as HTMLElement;
    // Typing an own answer and pressing a focused button keep their usual meaning.
    if (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON' || modifier || event.altKey) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      return answer();
    }
    if (event.key === 'l' || event.key === 'L') {
      event.preventDefault();
      return onLater();
    }
    const n = Number(event.key);
    if (Number.isInteger(n) && n >= 1 && n <= 4 && question.options[n - 1]) {
      event.preventDefault();
      select({ kind: 'option', id: question.options[n - 1]!.id });
    }
  };

  if (sent)
    return (
      <section aria-label="Questions answered" className="question-card">
        <p role="status" className="question-sent">
          <Icon icon={CircleCheck} />
          Answers sent — the run continues
        </p>
      </section>
    );

  const choice = choices[index]!;
  const progress = `Question ${index + 1} of ${questions.length}`;
  return (
    <section aria-label={`${title}: ${progress}`} className="question-card" onKeyDown={onKeyDown}>
      <header className="question-card-header">
        <span className="question-card-title">{title}</span>
        <span className="badge badge-warning" title="The run waits for your answer">
          <Icon icon={MessageCircleQuestion} />
          Blocking
        </span>
        <span className="question-progress">{progress}</span>
        {questions.length > 1 && (
          <span className="question-dots">
            {questions.map((q, i) => (
              <button
                key={q.id}
                type="button"
                className={`question-dot${i === index ? ' question-dot-current' : ''}`}
                aria-label={`Go to question ${i + 1}`}
                aria-current={i === index ? 'step' : undefined}
                disabled={i > index}
                onClick={() => setIndex(i)}
              />
            ))}
          </span>
        )}
      </header>
      <p className="question-text" id={`${id}-text`}>
        {question.text}
      </p>
      <p className="question-why">
        {question.why ? <>Why: {question.why}</> : 'No reason given'}
        {question.ruleIds.map((rule) => (
          <button
            key={rule}
            type="button"
            className="rule-chip mono"
            aria-label={`Rule ${rule}`}
            disabled={!onOpenRule}
            onClick={() => onOpenRule?.(rule)}
          >
            {rule}
          </button>
        ))}
      </p>
      <div role="radiogroup" aria-labelledby={`${id}-text`} className="question-options">
        {question.options.map((option, i) => {
          const checked = choice.kind === 'option' && choice.id === option.id;
          return (
            <label key={option.id} className={`question-option${checked ? ' question-option-selected' : ''}`}>
              <input
                type="radio"
                className="radio"
                name={`${id}-${question.id}`}
                checked={checked}
                ref={(el) => {
                  if (el && checked) focusTarget.current = el;
                }}
                onChange={() => select({ kind: 'option', id: option.id })}
              />
              <span className="question-option-body">
                <span className="question-option-label">
                  <span className="kbd">{i + 1}</span> {option.label}
                  {option.id === question.recommendedOptionId && <span className="badge badge-accent">Recommended</span>}
                </span>
                {option.tradeoffs && <span className="question-option-tradeoffs">{option.tradeoffs}</span>}
              </span>
            </label>
          );
        })}
      </div>
      {question.allowOwn && (
        <label className="field question-own">
          <span className="field-label">Own answer</span>
          <textarea
            className="textarea"
            rows={2}
            value={own[index]}
            ref={(el) => {
              if (el && question.options.length === 0) focusTarget.current = el;
            }}
            onChange={(e) => {
              const text = e.target.value;
              setOwn((os) => os.map((o, i) => (i === index ? text : o)));
              select(text.trim() ? { kind: 'own' } : initialChoice(question));
            }}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      <footer className="question-card-footer">
        <button className="btn btn-ghost" type="button" disabled={busy} onClick={onLater}>
          Later
        </button>
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={answerAllRecommended}>
          Answer all recommended ({remaining})
        </button>
        <button className="btn btn-primary" type="button" disabled={busy} onClick={answer}>
          Answer
        </button>
      </footer>
    </section>
  );
}
