// SPDX-License-Identifier: Apache-2.0
// Agent questions (US-156, ADR-034, FR-146): stores every question, batches a run's questions (3 s, or until the batch is
// opened), holds the run in *awaiting answer* and returns the user's answers to the waiting agent. Only `answer` — called
// by the `questions.answer` IPC command from the renderer — resolves a question; there is no agent-facing path (NFR-037).
import type { QuestionAnswer, QuestionAsk, QuestionOption } from '../ports/agent-adapter.js';
import type { ReportedAssumption } from '../execution/result-parser.js';

export type QuestionStatus = 'open' | 'answered' | 'assumed' | 'confirmed' | 'overridden' | 'cancelled';
export type QuestionTransport = 'tool' | 'block' | 'result';
export type StoredAnswer = { optionId: string } | { text: string };

export interface QuestionRecord {
  id: string;
  runId: string;
  batchId: string;
  seq: number;
  /** Redacted by the caller. */
  text: string;
  why: string | null;
  ruleIds: string[];
  options: QuestionOption[];
  recommendedOptionId: string | null;
  allowOwn: boolean;
  /** False for assumptions (non-blocking questions, US-161). */
  blocking: boolean;
  status: QuestionStatus;
  answer: StoredAnswer | null;
  rationale: string | null;
  transport: QuestionTransport;
  askedAt: string;
  answeredAt: string | null;
  answeredBy: 'user' | null;
}

export interface QuestionStore {
  insert(record: QuestionRecord): void;
  resolve(id: string, patch: Pick<QuestionRecord, 'status' | 'answer' | 'answeredAt' | 'answeredBy'>): void;
  /** Sets the run's open questions to `cancelled`. */
  cancelOpen(runId: string): void;
  /** Next order number within the run (1-based). */
  nextSeq(runId: string): number;
  /** The run's questions and assumptions in order. */
  forRun(runId: string): QuestionRecord[];
  /**
   * Resume after a restart (US-159): moves the open blocking questions of `fromRunId` to `toRunId`, numbered after the
   * target run's questions, as one new batch named after the first of them; returns them in their former order.
   */
  moveOpen(fromRunId: string, toRunId: string): QuestionRecord[];
}

export interface QuestionRunContext {
  runId: string;
  projectId: string;
  /** Null for runs without a story (spec runs, analysis, checks). */
  storyId: string | null;
  /** The run's redactor (US-157 AC-3): own answers are stored redacted; the agent gets the user's words. */
  redact?: (text: string) => string;
}

export interface PendingQuestion extends Omit<QuestionRecord, 'status' | 'answer' | 'answeredAt' | 'answeredBy' | 'rationale'> {
  projectId: string;
  storyId: string | null;
}

export interface QuestionBrokerDeps {
  store: QuestionStore;
  /** Run status *awaiting answer* while a run has unanswered blocking questions. */
  runs: { setAwaitingAnswer(runId: string, waiting: boolean): void };
  now(): string;
  newId(): string;
  /** Questions of the project changed (`questions.updated`, pending queue). */
  onUpdated?(projectId: string, runId: string): void;
  /** A new batch was opened (US-158 AC-4): one OS notification per batch. */
  onAsked?(batch: { projectId: string; runId: string; storyId: string | null; batchId: string; count: number }): void;
}

/** One pending question batch (US-158 AC-1): one item in the pending-decisions queue. */
export interface PendingBatch {
  batchId: string;
  runId: string;
  storyId: string | null;
  count: number;
  /** The first question of the batch. */
  text: string;
}

export type AnswerInput = { optionId: string } | { text: string };
export type AnswerOutcome = { ok: true } | { ok: false; reason: string };

const CLOSED = 'SpecForge was closed while the run waited for an answer.';

/** Questions of one run within this window form one batch (ADR-034). */
export const BATCH_WINDOW_MS = 3_000;

interface Waiter {
  run: QuestionRunContext;
  ids: string[];
  resolve(answers: QuestionAnswer[]): void;
  reject(error: Error): void;
}

export class QuestionBroker {
  private readonly open = new Map<string, PendingQuestion>();
  private readonly answers = new Map<string, QuestionAnswer>();
  private readonly waiters = new Set<Waiter>();
  private readonly batches = new Map<string, { id: string; startedAt: number; opened: boolean }>();
  private closed = false;

  constructor(private readonly deps: QuestionBrokerDeps) {}

  /** A blocking question of an agent (adapter `onQuestion`); resolves with the user's answers in question order. */
  ask(run: QuestionRunContext, ask: QuestionAsk, transport: QuestionTransport = 'tool'): Promise<QuestionAnswer[]> {
    const askedAt = this.deps.now();
    const ids = ask.questions.map(() => this.deps.newId());
    // A new batch is named after its first question.
    const before = this.batches.get(run.runId)?.id;
    const batchId = this.batchOf(run.runId, Date.parse(askedAt), ids[0]);
    const newBatch = ids.length > 0 && batchId !== before;
    ask.questions.forEach((q, i) => {
      const options = q.options.map((o) => ({ ...o }));
      const recommended = options.some((o) => o.id === q.recommendedOptionId) ? q.recommendedOptionId : (options[0]?.id ?? null);
      const record: QuestionRecord = {
        id: ids[i]!,
        runId: run.runId,
        batchId,
        seq: this.deps.store.nextSeq(run.runId),
        text: q.text,
        why: q.why ?? null,
        ruleIds: [...q.ruleIds],
        options,
        recommendedOptionId: recommended,
        allowOwn: q.allowOwn || options.length === 0,
        blocking: true,
        status: 'open',
        answer: null,
        rationale: null,
        transport,
        askedAt,
        answeredAt: null,
        answeredBy: null,
      };
      this.deps.store.insert(record);
      if (this.closed) return;
      const { status: _s, answer: _a, answeredAt: _t, answeredBy: _b, rationale: _r, ...rest } = record;
      this.open.set(record.id, { ...rest, projectId: run.projectId, storyId: run.storyId });
    });
    // Asked while SpecForge closes: stored open for Resume, but nobody can answer before the restart.
    if (this.closed) return Promise.reject(new Error(CLOSED));
    const promise = new Promise<QuestionAnswer[]>((resolve, reject) => {
      this.waiters.add({ run, ids, resolve, reject });
    });
    if (ids.length === 0) this.settleAnswered();
    else this.deps.runs.setAwaitingAnswer(run.runId, true);
    this.deps.onUpdated?.(run.projectId, run.runId);
    if (newBatch) this.deps.onAsked?.({ projectId: run.projectId, runId: run.runId, storyId: run.storyId, batchId, count: ids.length });
    return promise;
  }

  /**
   * Resume of an interrupted run (US-159 AC-2): the open questions stored for `fromRunId` move to the resumed run and
   * are asked again with their context (one new batch). Null when none is open.
   */
  reask(fromRunId: string, run: QuestionRunContext): { ask: QuestionAsk; answers: Promise<QuestionAnswer[]> } | null {
    if (this.closed) return null;
    const moved = this.deps.store.moveOpen(fromRunId, run.runId);
    if (moved.length === 0) return null;
    const batchId = moved[0]!.batchId;
    this.batches.set(run.runId, { id: batchId, startedAt: Date.parse(this.deps.now()), opened: false });
    for (const q of moved) {
      const { status: _s, answer: _a, answeredAt: _t, answeredBy: _b, rationale: _r, ...rest } = q;
      this.open.set(q.id, { ...rest, projectId: run.projectId, storyId: run.storyId });
    }
    const ids = moved.map((q) => q.id);
    const answers = new Promise<QuestionAnswer[]>((resolve, reject) => {
      this.waiters.add({ run, ids, resolve, reject });
    });
    this.deps.runs.setAwaitingAnswer(run.runId, true);
    this.deps.onUpdated?.(run.projectId, run.runId);
    this.deps.onAsked?.({ projectId: run.projectId, runId: run.runId, storyId: run.storyId, batchId, count: ids.length });
    const ask: QuestionAsk = {
      questions: moved.map((q) => ({
        text: q.text,
        ...(q.why !== null ? { why: q.why } : {}),
        ruleIds: [...q.ruleIds],
        options: q.options.map((o) => ({ ...o })),
        recommendedOptionId: q.recommendedOptionId,
        allowOwn: q.allowOwn,
      })),
    };
    return { ask, answers };
  }

  /**
   * After a restart (US-160 AC-4): open questions of runs that ended become pending again. Nobody waits for them; an
   * answer is only recorded (it unblocks *Keep* of a specification run).
   */
  restore(records: ReadonlyArray<QuestionRecord & { projectId: string; storyId: string | null }>): void {
    for (const q of records) {
      if (q.status !== 'open' || !q.blocking || this.open.has(q.id)) continue;
      const { status: _s, answer: _a, answeredAt: _t, answeredBy: _b, rationale: _r, ...rest } = q;
      this.open.set(q.id, rest);
    }
  }

  /**
   * Non-blocking questions (US-161, FR-148): the agent answered them itself and continued. Each is stored once per run
   * (a live line and the result may report the same one) as an `assumed` record with the chosen option and rationale,
   * redacted with the run's redactor; the run never waits for them.
   */
  recordAssumptions(run: QuestionRunContext, assumptions: readonly ReportedAssumption[]): void {
    const redact = run.redact ?? ((text: string) => text);
    const known = new Set(
      this.deps.store
        .forRun(run.runId)
        .filter((q) => !q.blocking)
        .map((q) => q.text),
    );
    const at = this.deps.now();
    let added = 0;
    for (const a of assumptions) {
      const text = redact(a.question);
      if (known.has(text)) continue;
      known.add(text);
      const id = this.deps.newId();
      this.deps.store.insert({
        id,
        runId: run.runId,
        batchId: id,
        seq: this.deps.store.nextSeq(run.runId),
        text,
        why: null,
        ruleIds: [...a.rules],
        options: [],
        recommendedOptionId: null,
        allowOwn: false,
        blocking: false,
        status: 'assumed',
        answer: { text: redact(a.chosen) },
        rationale: a.rationale ? redact(a.rationale) : null,
        transport: 'result',
        askedAt: at,
        answeredAt: at,
        answeredBy: null,
      });
      added += 1;
    }
    if (added > 0) this.deps.onUpdated?.(run.projectId, run.runId);
  }

  /** Open questions, oldest first. */
  pending(): PendingQuestion[] {
    return [...this.open.values()];
  }

  /** Open question batches of a project, oldest first. */
  pendingBatches(projectId: string): PendingBatch[] {
    const byBatch = new Map<string, PendingBatch>();
    for (const q of this.open.values()) {
      if (q.projectId !== projectId) continue;
      const batch = byBatch.get(q.batchId);
      if (batch) batch.count += 1;
      else byBatch.set(q.batchId, { batchId: q.batchId, runId: q.runId, storyId: q.storyId, count: 1, text: q.text });
    }
    return [...byBatch.values()];
  }

  /** The user opened the batch: later questions of the run start a new one. */
  openBatch(batchId: string): void {
    for (const batch of this.batches.values()) if (batch.id === batchId) batch.opened = true;
  }

  /** The user's answer (`questions.answer`, renderer only). */
  answer(questionId: string, input: AnswerInput): AnswerOutcome {
    const question = this.open.get(questionId);
    if (!question) return { ok: false, reason: `No open question ${questionId}.` };
    let answer: QuestionAnswer;
    let stored: StoredAnswer;
    if ('optionId' in input) {
      const option = question.options.find((o) => o.id === input.optionId);
      if (!option) return { ok: false, reason: `The question has no option ${input.optionId}.` };
      answer = { optionId: option.id, text: option.label };
      stored = { optionId: option.id };
    } else {
      if (!question.allowOwn) return { ok: false, reason: 'This question does not allow an own answer.' };
      const text = input.text.trim();
      if (!text) return { ok: false, reason: 'The answer is empty.' };
      answer = { optionId: null, text };
      const redact = [...this.waiters].find((w) => w.ids.includes(questionId))?.run.redact;
      stored = { text: redact ? redact(text) : text };
    }
    this.deps.store.resolve(questionId, { status: 'answered', answer: stored, answeredAt: this.deps.now(), answeredBy: 'user' });
    this.open.delete(questionId);
    // A restored question has no waiting agent call.
    if ([...this.waiters].some((w) => w.ids.includes(questionId))) this.answers.set(questionId, answer);
    this.settleAnswered();
    this.deps.onUpdated?.(question.projectId, question.runId);
    return { ok: true };
  }

  /** The run was cancelled or discarded: its open questions are cancelled and its waiting agent calls rejected. */
  cancelRun(runId: string): void {
    this.deps.store.cancelOpen(runId);
    const projects = new Set<string>();
    for (const [id, q] of this.open) {
      if (q.runId !== runId) continue;
      this.open.delete(id);
      projects.add(q.projectId);
    }
    this.release(runId, new Error('The run was cancelled.'));
    this.batches.delete(runId);
    for (const projectId of projects) this.deps.onUpdated?.(projectId, runId);
  }

  /** SpecForge is closing: waiting agent calls are released; the questions stay open for the restarted run (ADR-034). */
  shutdown(): void {
    this.closed = true;
    for (const waiter of [...this.waiters]) {
      this.waiters.delete(waiter);
      waiter.reject(new Error(CLOSED));
    }
    this.open.clear();
    this.batches.clear();
  }

  private batchOf(runId: string, at: number, firstId: string | undefined): string {
    const current = this.batches.get(runId);
    if (current && !current.opened && at - current.startedAt < BATCH_WINDOW_MS) return current.id;
    if (firstId === undefined) return current?.id ?? '';
    const batch = { id: firstId, startedAt: at, opened: false };
    this.batches.set(runId, batch);
    return batch.id;
  }

  private settleAnswered(): void {
    for (const waiter of [...this.waiters]) {
      if (!waiter.ids.every((id) => this.answers.has(id))) continue;
      this.waiters.delete(waiter);
      const answers = waiter.ids.map((id) => this.answers.get(id)!);
      for (const id of waiter.ids) this.answers.delete(id);
      if (![...this.waiters].some((w) => w.run.runId === waiter.run.runId)) this.deps.runs.setAwaitingAnswer(waiter.run.runId, false);
      waiter.resolve(answers);
    }
  }

  private release(runId: string, error: Error): void {
    let released = false;
    for (const waiter of [...this.waiters]) {
      if (waiter.run.runId !== runId) continue;
      this.waiters.delete(waiter);
      for (const id of waiter.ids) this.answers.delete(id);
      waiter.reject(error);
      released = true;
    }
    if (released) this.deps.runs.setAwaitingAnswer(runId, false);
  }
}
