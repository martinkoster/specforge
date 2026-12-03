// SPDX-License-Identifier: Apache-2.0
// Intent workshop sessions and turns (US-127, data_model.md §2.6, ADR-029): workflow state outside the rebuildable index.
import type { WorkshopKeyPoint, WorkshopQuestion, WorkshopSession, WorkshopState, WorkshopTurn } from '@specforge/application';
import type { Database as Sqlite } from 'better-sqlite3';

interface SessionRow {
  id: string;
  project_id: string;
  intent_path: string;
  state: WorkshopState;
  agent_session_id: string | null;
  skill_hash: string;
  key_points: string;
  summary: string;
  created_at: string;
  updated_at: string;
}

interface TurnRow {
  session_id: string;
  seq: number;
  status: WorkshopTurn['status'];
  question: string | null;
  answer: string | null;
  skipped: number;
  run_id: string | null;
  baseline_ref: string | null;
  after_ref: string | null;
  changed_sections: string;
  propose_finish: number;
  coverage_before: string;
  raw_answer: string | null;
  error: string | null;
  reverted_at: string | null;
  created_at: string;
}

const session = (r: SessionRow): WorkshopSession => ({
  id: r.id,
  projectId: r.project_id,
  intentPath: r.intent_path,
  state: r.state,
  agentSessionId: r.agent_session_id,
  skillHash: r.skill_hash,
  keyPoints: JSON.parse(r.key_points) as WorkshopKeyPoint[],
  summary: r.summary,
  createdAt: r.created_at,
  updatedAt: r.updated_at,
});

const turn = (r: TurnRow): WorkshopTurn => ({
  sessionId: r.session_id,
  seq: r.seq,
  status: r.status,
  question: r.question === null ? null : (JSON.parse(r.question) as WorkshopQuestion),
  answer: r.answer,
  skipped: r.skipped === 1,
  runId: r.run_id,
  baselineRef: r.baseline_ref,
  afterRef: r.after_ref,
  changedSections: JSON.parse(r.changed_sections) as string[],
  proposeFinish: r.propose_finish === 1,
  coverageBefore: JSON.parse(r.coverage_before) as WorkshopTurn['coverageBefore'],
  rawAnswer: r.raw_answer,
  error: r.error,
  revertedAt: r.reverted_at,
  createdAt: r.created_at,
});

export class WorkshopRepository {
  constructor(private readonly sqlite: Sqlite) {}

  saveSession(s: WorkshopSession): void {
    this.sqlite
      .prepare(
        `insert into workshop_session (id, project_id, intent_path, state, agent_session_id, skill_hash, key_points, summary,
           created_at, updated_at)
         values (@id, @projectId, @intentPath, @state, @agentSessionId, @skillHash, @keyPoints, @summary, @createdAt, @updatedAt)
         on conflict (id) do update set state = excluded.state, agent_session_id = excluded.agent_session_id,
           key_points = excluded.key_points, summary = excluded.summary, updated_at = excluded.updated_at`,
      )
      .run({ ...s, keyPoints: JSON.stringify(s.keyPoints) });
  }

  session(id: string): WorkshopSession | undefined {
    const row = this.sqlite.prepare('select * from workshop_session where id = ?').get(id) as SessionRow | undefined;
    return row ? session(row) : undefined;
  }

  openSession(projectId: string, intentPath: string): WorkshopSession | undefined {
    const row = this.sqlite
      .prepare(`select * from workshop_session where project_id = ? and intent_path = ? and state not in ('finished', 'abandoned')`)
      .get(projectId, intentPath) as SessionRow | undefined;
    return row ? session(row) : undefined;
  }

  saveTurn(t: WorkshopTurn): void {
    this.sqlite
      .prepare(
        `insert into workshop_turn (session_id, seq, status, question, answer, skipped, run_id, baseline_ref, after_ref,
           changed_sections, propose_finish, coverage_before, raw_answer, error, reverted_at, created_at)
         values (@sessionId, @seq, @status, @question, @answer, @skipped, @runId, @baselineRef, @afterRef, @changedSections,
           @proposeFinish, @coverageBefore, @rawAnswer, @error, @revertedAt, @createdAt)
         on conflict (session_id, seq) do update set status = excluded.status, question = excluded.question,
           answer = excluded.answer, skipped = excluded.skipped, run_id = excluded.run_id, after_ref = excluded.after_ref,
           changed_sections = excluded.changed_sections, propose_finish = excluded.propose_finish,
           raw_answer = excluded.raw_answer, error = excluded.error, reverted_at = excluded.reverted_at`,
      )
      .run({
        ...t,
        question: t.question === null ? null : JSON.stringify(t.question),
        skipped: t.skipped ? 1 : 0,
        changedSections: JSON.stringify(t.changedSections),
        proposeFinish: t.proposeFinish ? 1 : 0,
        coverageBefore: JSON.stringify(t.coverageBefore),
      });
  }

  recover(reason: string): void {
    this.sqlite.transaction(() => {
      this.sqlite.prepare(`update workshop_session set state = 'paused' where state = 'open'`).run();
      this.sqlite.prepare(`update workshop_turn set status = 'failed', error = ? where status = 'running'`).run(reason);
    })();
  }

  turns(sessionId: string): WorkshopTurn[] {
    return (this.sqlite.prepare('select * from workshop_turn where session_id = ? order by seq').all(sessionId) as TurnRow[]).map(turn);
  }
}
