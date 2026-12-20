// SPDX-License-Identifier: Apache-2.0
// Agent questions (US-156, data_model.md §2.7 `agent_question`): stored redacted by the QuestionBroker.
import type { AssumptionRecord, AssumptionStore, QuestionRecord, QuestionStore, StoredAnswer } from '@specforge/application';
import type { Database as Sqlite } from 'better-sqlite3';

interface QuestionRow {
  id: string;
  run_id: string;
  batch_id: string;
  seq: number;
  text: string;
  why: string | null;
  rule_ids: string;
  options_json: string;
  recommended_option_id: string | null;
  allow_own: number;
  blocking: number;
  status: QuestionRecord['status'];
  answer_json: string | null;
  rationale: string | null;
  transport: QuestionRecord['transport'];
  asked_at: string;
  answered_at: string | null;
  answered_by: 'user' | null;
  override_json: string | null;
}

const toRecord = (r: QuestionRow): QuestionRecord => ({
  id: r.id,
  runId: r.run_id,
  batchId: r.batch_id,
  seq: r.seq,
  text: r.text,
  why: r.why,
  ruleIds: JSON.parse(r.rule_ids) as string[],
  options: JSON.parse(r.options_json) as QuestionRecord['options'],
  recommendedOptionId: r.recommended_option_id,
  allowOwn: r.allow_own === 1,
  blocking: r.blocking === 1,
  status: r.status,
  answer: r.answer_json === null ? null : (JSON.parse(r.answer_json) as QuestionRecord['answer']),
  rationale: r.rationale,
  transport: r.transport,
  askedAt: r.asked_at,
  answeredAt: r.answered_at,
  answeredBy: r.answered_by,
});

const toAssumption = (r: QuestionRow): AssumptionRecord => ({
  ...toRecord(r),
  override: r.override_json === null ? null : (JSON.parse(r.override_json) as StoredAnswer),
});

const ASSUMPTION = `blocking = 0 and status in ('assumed', 'confirmed', 'overridden')`;

export class QuestionRepository implements QuestionStore, AssumptionStore {
  constructor(private readonly sqlite: Sqlite) {}

  insert(q: QuestionRecord): void {
    this.sqlite
      .prepare(
        `insert into agent_question (id, run_id, batch_id, seq, text, why, rule_ids, options_json, recommended_option_id,
           allow_own, blocking, status, answer_json, rationale, transport, asked_at, answered_at, answered_by)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        q.id,
        q.runId,
        q.batchId,
        q.seq,
        q.text,
        q.why,
        JSON.stringify(q.ruleIds),
        JSON.stringify(q.options),
        q.recommendedOptionId,
        q.allowOwn ? 1 : 0,
        q.blocking ? 1 : 0,
        q.status,
        q.answer === null ? null : JSON.stringify(q.answer),
        q.rationale,
        q.transport,
        q.askedAt,
        q.answeredAt,
        q.answeredBy,
      );
  }

  /** Answers an open question; an answered or cancelled one is never changed again. */
  resolve(id: string, patch: Pick<QuestionRecord, 'status' | 'answer' | 'answeredAt' | 'answeredBy'>): void {
    const changed = this.sqlite
      .prepare(`update agent_question set status = ?, answer_json = ?, answered_at = ?, answered_by = ? where id = ? and status = 'open'`)
      .run(patch.status, patch.answer === null ? null : JSON.stringify(patch.answer), patch.answeredAt, patch.answeredBy, id).changes;
    if (changed === 0) throw new Error(`Question ${id} is not open.`);
  }

  cancelOpen(runId: string): void {
    this.sqlite.prepare(`update agent_question set status = 'cancelled' where run_id = ? and status = 'open'`).run(runId);
  }

  nextSeq(runId: string): number {
    const row = this.sqlite.prepare('select max(seq) as n from agent_question where run_id = ?').get(runId) as { n: number | null };
    return (row.n ?? 0) + 1;
  }

  moveOpen(fromRunId: string, toRunId: string): QuestionRecord[] {
    return this.sqlite.transaction(() => {
      const moving = (
        this.sqlite
          .prepare(`select * from agent_question where run_id = ? and status = 'open' and blocking = 1 order by seq`)
          .all(fromRunId) as QuestionRow[]
      ).map(toRecord);
      let seq = this.nextSeq(toRunId);
      // One new batch, named after its first question.
      const batchId = moving[0]?.id ?? '';
      const update = this.sqlite.prepare('update agent_question set run_id = ?, seq = ?, batch_id = ? where id = ?');
      return moving.map((q) => {
        const next = { ...q, runId: toRunId, seq: seq++, batchId };
        update.run(toRunId, next.seq, batchId, q.id);
        return next;
      });
    })();
  }

  forRun(runId: string): QuestionRecord[] {
    return (this.sqlite.prepare('select * from agent_question where run_id = ? order by seq').all(runId) as QuestionRow[]).map(toRecord);
  }

  /** US-162: the run's assumptions with the user's overrides. */
  assumptionsForRun(runId: string): AssumptionRecord[] {
    return (
      this.sqlite.prepare(`select * from agent_question where run_id = ? and ${ASSUMPTION} order by seq`).all(runId) as QuestionRow[]
    ).map(toAssumption);
  }

  assumption(id: string): AssumptionRecord | undefined {
    const row = this.sqlite.prepare('select * from agent_question where id = ?').get(id) as QuestionRow | undefined;
    return row && toAssumption(row);
  }

  /** Confirmed by the user; only assumptions change. */
  confirm(ids: readonly string[], at: string): void {
    const update = this.sqlite.prepare(
      `update agent_question set status = 'confirmed', answered_at = ?, answered_by = 'user' where id = ? and ${ASSUMPTION}`,
    );
    this.sqlite.transaction(() => {
      for (const id of ids) update.run(at, id);
    })();
  }

  override(id: string, answer: StoredAnswer, at: string): void {
    this.sqlite
      .prepare(
        `update agent_question set status = 'overridden', override_json = ?, answered_at = ?, answered_by = 'user'
         where id = ? and ${ASSUMPTION}`,
      )
      .run(JSON.stringify(answer), at, id);
  }

  /** US-161 AC-3: unconfirmed assumptions (`assumed`) per story of the project, over all its runs. */
  assumedByStory(projectId: string): Map<string, number> {
    const rows = this.sqlite
      .prepare(
        `select run.story_id as story, count(*) as n from agent_question q join run on run.id = q.run_id
         where run.project_id = ? and run.story_id is not null and q.status = 'assumed' group by run.story_id order by run.story_id`,
      )
      .all(projectId) as { story: string; n: number }[];
    return new Map(rows.map((r) => [r.story, r.n]));
  }

  /** Open blocking questions of all runs, oldest first. */
  open(): QuestionRecord[] {
    return (this.sqlite.prepare(`select * from agent_question where status = 'open' order by asked_at, seq`).all() as QuestionRow[]).map(
      toRecord,
    );
  }
}
