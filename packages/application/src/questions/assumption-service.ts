// SPDX-License-Identifier: Apache-2.0
// Assumptions in the review (US-162, FR-148, UC-058): the user confirms the agent's non-blocking choices or overrides
// single ones. An override keeps the agent's choice, marks the run's result *needs correction* and feeds the
// *Request corrections* text; approval confirms the remaining ones. Only the UI commands change them (NFR-037).
import type { QuestionOption } from '../ports/agent-adapter.js';
import type { QuestionRecord, QuestionStatus, StoredAnswer } from './question-broker.js';

export type AssumptionRecord = QuestionRecord & { override: StoredAnswer | null };

export interface AssumptionStore {
  assumptionsForRun(runId: string): AssumptionRecord[];
  assumption(id: string): AssumptionRecord | undefined;
  /** Sets the records to `confirmed` (by the user, at `at`). */
  confirm(ids: readonly string[], at: string): void;
  /** Sets the record to `overridden` with the user's answer; the agent's choice stays in `answer`. */
  override(id: string, answer: StoredAnswer, at: string): void;
}

export interface AssumptionServiceDeps {
  store: AssumptionStore;
  runs: {
    setNeedsCorrection(runId: string): void;
    projectOf(runId: string): string | undefined;
    /**
     * US-176 (FR-148): the runs of `runId`'s pipeline pass up to and including it, oldest first — the review of a
     * pipeline story shows the assumptions of every stage. Without it (or outside a pass) only `runId` itself.
     */
    passRunsUpTo?(runId: string): string[];
  };
  now(): string;
  /** Assumptions of the run changed (`questions.updated`, board counts). */
  onChanged?(projectId: string, runId: string): void;
}

export interface AssumptionView {
  id: string;
  text: string;
  /** The agent's choice: the option label or its own text. */
  chosen: string;
  rationale: string | null;
  ruleIds: string[];
  /** Options of the original question, if it had any (overrides may pick one). */
  options: QuestionOption[];
  status: Extract<QuestionStatus, 'assumed' | 'confirmed' | 'overridden'>;
  /** The user's answer of an override. */
  override: string | null;
  /** When the user confirmed or overrode it. */
  decidedAt: string | null;
}

export type AssumptionOutcome = { ok: true } | { ok: false; reason: string };

const ASSUMPTION_STATUSES = new Set<QuestionStatus>(['assumed', 'confirmed', 'overridden']);

const label = (record: QuestionRecord, answer: StoredAnswer | null): string | null => {
  if (!answer) return null;
  if ('text' in answer) return answer.text;
  return record.options.find((o) => o.id === answer.optionId)?.label ?? answer.optionId;
};

export class AssumptionService {
  constructor(private readonly deps: AssumptionServiceDeps) {}

  list(runId: string): AssumptionView[] {
    return this.assumptions(runId).map((r) => ({
      id: r.id,
      text: r.text,
      chosen: label(r, r.answer) ?? '',
      rationale: r.rationale,
      ruleIds: [...r.ruleIds],
      options: r.options.map((o) => ({ ...o })),
      status: r.status as AssumptionView['status'],
      override: label(r, r.override),
      decidedAt: r.answeredBy === 'user' ? r.answeredAt : null,
    }));
  }

  /** Confirms the run's unconfirmed assumptions (all, or the given ones). */
  confirm({ runId, questionIds }: { runId: string; questionIds?: readonly string[] }): { ok: true; confirmed: number } {
    const wanted = questionIds ? new Set(questionIds) : null;
    const ids = this.assumptions(runId)
      .filter((r) => r.status === 'assumed' && (!wanted || wanted.has(r.id)))
      .map((r) => r.id);
    if (ids.length > 0) {
      this.deps.store.confirm(ids, this.deps.now());
      this.changed(runId);
    }
    return { ok: true, confirmed: ids.length };
  }

  /** Overrides one assumption with another option of the original question or an own text. */
  override(questionId: string, input: { optionId: string } | { text: string }): AssumptionOutcome {
    const record = this.deps.store.assumption(questionId);
    if (!record) return { ok: false, reason: `No assumption ${questionId}.` };
    if (record.blocking || !ASSUMPTION_STATUSES.has(record.status)) return { ok: false, reason: 'This question is not an assumption.' };
    let answer: StoredAnswer;
    if ('optionId' in input) {
      if (!record.options.some((o) => o.id === input.optionId))
        return { ok: false, reason: `The question has no option ${input.optionId}.` };
      answer = { optionId: input.optionId };
    } else {
      const text = input.text.trim();
      if (!text) return { ok: false, reason: 'The override is empty.' };
      answer = { text };
    }
    if (label(record, answer) === label(record, record.answer)) return { ok: false, reason: 'The agent already chose this.' };
    this.deps.store.override(questionId, answer, this.deps.now());
    this.deps.runs.setNeedsCorrection(record.runId);
    this.changed(record.runId);
    return { ok: true };
  }

  /** The overridden assumptions of the run as *Request corrections* feedback; empty without overrides. */
  correctionFeedback(runId: string): string {
    const overridden = this.assumptions(runId).filter((r) => r.status === 'overridden' && r.override);
    if (overridden.length === 0) return '';
    return [
      'These assumptions were overridden:',
      ...overridden.map((r) => `- ${r.text}: assumed "${label(r, r.answer) ?? ''}"; use "${label(r, r.override) ?? ''}" instead.`),
    ].join('\n');
  }

  private assumptions(runId: string): AssumptionRecord[] {
    const runs = this.deps.runs.passRunsUpTo?.(runId) ?? [runId];
    return runs.flatMap((id) => this.deps.store.assumptionsForRun(id)).filter((r) => !r.blocking && ASSUMPTION_STATUSES.has(r.status));
  }

  private changed(runId: string): void {
    const projectId = this.deps.runs.projectOf(runId);
    if (projectId) this.deps.onChanged?.(projectId, runId);
  }
}
