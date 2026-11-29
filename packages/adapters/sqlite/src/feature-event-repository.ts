// SPDX-License-Identifier: Apache-2.0
// Feature status changes (US-094 AC-3, FR-104), spec baselines (US-096, FR-112), chat changes (US-098, ADR-026), epic
// review state (US-104/US-105), local artifact revisions (US-106) and decision items (US-111): workflow state outside the index.
import type { BaselineRecord, ChatChangeRecord, DecisionItem, EpicReviewState, FeatureEvent, RevisionRecord } from '@specforge/application';
import type { Database as Sqlite } from 'better-sqlite3';

interface Row {
  project_id: string;
  feature_id: string;
  status: FeatureEvent['status'];
  note: string | null;
  at: string;
}

const event = (r: Row): FeatureEvent => ({ projectId: r.project_id, featureId: r.feature_id, status: r.status, note: r.note, at: r.at });

export class FeatureEventRepository {
  constructor(private readonly sqlite: Sqlite) {}

  save(e: FeatureEvent): void {
    this.sqlite
      .prepare('insert into feature_event (project_id, feature_id, status, note, at) values (@projectId, @featureId, @status, @note, @at)')
      .run(e);
  }

  byFeature(projectId: string, featureId: string): FeatureEvent[] {
    return (
      this.sqlite
        .prepare('select * from feature_event where project_id = ? and feature_id = ? order by at desc, rowid desc')
        .all(projectId, featureId) as Row[]
    ).map(event);
  }

  recent(projectId: string, limit: number): FeatureEvent[] {
    return (
      this.sqlite
        .prepare('select * from feature_event where project_id = ? order by at desc, rowid desc limit ?')
        .all(projectId, limit) as Row[]
    ).map(event);
  }
}

interface BaselineRow {
  project_id: string;
  tag: string;
  commit_sha: string;
  created_at: string;
  feature_ids: string;
  epic_ids: string;
  notes: string;
}

/** Spec baselines created by SpecForge (US-096, FR-112): the index of their annotated Git tags. */
export class BaselineRepository {
  constructor(private readonly sqlite: Sqlite) {}

  save(b: BaselineRecord): void {
    this.sqlite
      .prepare(
        `insert or replace into baseline (project_id, tag, commit_sha, created_at, feature_ids, epic_ids, notes)
         values (@projectId, @tag, @commit, @createdAt, @featureIds, @epicIds, @notes)`,
      )
      .run({ ...b, featureIds: JSON.stringify(b.featureIds), epicIds: JSON.stringify(b.epicIds) });
  }

  list(projectId: string): BaselineRecord[] {
    return (
      this.sqlite
        .prepare('select * from baseline where project_id = ? order by created_at desc, rowid desc')
        .all(projectId) as BaselineRow[]
    ).map((r) => ({
      projectId: r.project_id,
      tag: r.tag,
      commit: r.commit_sha,
      createdAt: r.created_at,
      featureIds: JSON.parse(r.feature_ids) as string[],
      epicIds: JSON.parse(r.epic_ids) as string[],
      notes: r.notes,
    }));
  }
}

interface ChangeRow {
  id: string;
  project_id: string;
  thread_id: string;
  run_id: string;
  path: string;
  change_type: ChatChangeRecord['change'];
  before_ref: string | null;
  after_hash: string | null;
  is_spec: number;
  reverted_at: string | null;
  created_at: string;
}

const change = (r: ChangeRow): ChatChangeRecord => ({
  id: r.id,
  projectId: r.project_id,
  threadId: r.thread_id,
  runId: r.run_id,
  path: r.path,
  change: r.change_type,
  beforeRef: r.before_ref,
  afterRef: r.after_hash,
  isSpec: r.is_spec === 1,
  revertedAt: r.reverted_at,
  createdAt: r.created_at,
});

/** Files the chat changed per agent turn (US-098) and their reverts (US-099). */
export class ChatChangeRepository {
  constructor(private readonly sqlite: Sqlite) {}

  save(records: readonly ChatChangeRecord[]): void {
    const insert = this.sqlite.prepare(
      `insert into chat_change (id, project_id, thread_id, run_id, path, change_type, before_ref, after_hash, is_spec, reverted_at, created_at)
       values (@id, @projectId, @threadId, @runId, @path, @change, @beforeRef, @afterRef, @isSpec, @revertedAt, @createdAt)`,
    );
    this.sqlite.transaction(() => records.forEach((r) => insert.run({ ...r, isSpec: r.isSpec ? 1 : 0 })))();
  }

  byRun(runId: string): ChatChangeRecord[] {
    return (this.sqlite.prepare('select * from chat_change where run_id = ? order by rowid').all(runId) as ChangeRow[]).map(change);
  }

  get(id: string): ChatChangeRecord | undefined {
    const row = this.sqlite.prepare('select * from chat_change where id = ?').get(id) as ChangeRow | undefined;
    return row ? change(row) : undefined;
  }

  setReverted(id: string, at: string): void {
    this.sqlite.prepare('update chat_change set reverted_at = ? where id = ?').run(at, id);
  }

  /** The newest changes of a project (activity feed). */
  recent(projectId: string, limit: number): ChatChangeRecord[] {
    return (
      this.sqlite
        .prepare('select * from chat_change where project_id = ? order by created_at desc, rowid limit ?')
        .all(projectId, limit) as ChangeRow[]
    ).map(change);
  }
}

/** Epic review checklist and AI completeness check (US-104/US-105). */
export class EpicReviewRepository {
  constructor(private readonly sqlite: Sqlite) {}

  get(projectId: string, epicId: string): EpicReviewState | undefined {
    const row = this.sqlite
      .prepare('select checklist, ai_check from epic_review_state where project_id = ? and epic_id = ?')
      .get(projectId, epicId) as { checklist: string; ai_check: string | null } | undefined;
    return row
      ? {
          checklist: JSON.parse(row.checklist) as string[],
          aiCheck: row.ai_check ? (JSON.parse(row.ai_check) as EpicReviewState['aiCheck']) : null,
        }
      : undefined;
  }

  save(projectId: string, epicId: string, state: EpicReviewState): void {
    this.sqlite
      .prepare('insert or replace into epic_review_state (project_id, epic_id, checklist, ai_check) values (?, ?, ?, ?)')
      .run(projectId, epicId, JSON.stringify(state.checklist), state.aiCheck ? JSON.stringify(state.aiCheck) : null);
  }
}

/** Local artifact revisions in non-git mode (US-106). */
export class ArtifactRevisionRepository {
  constructor(private readonly sqlite: Sqlite) {}

  list(projectId: string, path: string): RevisionRecord[] {
    return (
      this.sqlite
        .prepare('select rev, content_hash, created_at, run_id from artifact_revision where project_id = ? and path = ? order by rev')
        .all(projectId, path) as { rev: number; content_hash: string; created_at: string; run_id: string | null }[]
    ).map((r) => ({ rev: r.rev, contentHash: r.content_hash, createdAt: r.created_at, runId: r.run_id }));
  }

  add(projectId: string, path: string, r: RevisionRecord): void {
    this.sqlite
      .prepare('insert into artifact_revision (project_id, path, rev, content_hash, created_at, run_id) values (?, ?, ?, ?, ?, ?)')
      .run(projectId, path, r.rev, r.contentHash, r.createdAt, r.runId);
  }
}

interface DecisionRow {
  id: string;
  project_id: string;
  type: DecisionItem['type'];
  source_ref: string;
  title: string;
  context: string;
  options: string;
  state: DecisionItem['state'];
  decision: string | null;
  decided_at: string | null;
  options_run_id: string | null;
}

const decisionItem = (r: DecisionRow): DecisionItem => ({
  id: r.id,
  projectId: r.project_id,
  type: r.type,
  sourceRef: r.source_ref,
  title: r.title,
  context: r.context,
  options: JSON.parse(r.options) as DecisionItem['options'],
  state: r.state,
  decision: r.decision,
  decidedAt: r.decided_at,
  optionsRunId: r.options_run_id,
});

/** Decision items of the decision review (US-111/US-112). */
export class DecisionItemRepository {
  constructor(private readonly sqlite: Sqlite) {}

  list(projectId: string): DecisionItem[] {
    return (this.sqlite.prepare('select * from decision_item where project_id = ? order by rowid').all(projectId) as DecisionRow[]).map(
      decisionItem,
    );
  }

  get(id: string): DecisionItem | undefined {
    const row = this.sqlite.prepare('select * from decision_item where id = ?').get(id) as DecisionRow | undefined;
    return row ? decisionItem(row) : undefined;
  }

  save(item: DecisionItem): void {
    this.sqlite
      .prepare(
        `insert into decision_item (id, project_id, type, source_ref, title, context, options, state, decision, decided_at, options_run_id)
         values (@id, @projectId, @type, @sourceRef, @title, @context, @options, @state, @decision, @decidedAt, @optionsRunId)
         on conflict(id) do update set title = excluded.title, context = excluded.context, options = excluded.options, state = excluded.state,
           decision = excluded.decision, decided_at = excluded.decided_at, options_run_id = excluded.options_run_id`,
      )
      .run({ ...item, options: JSON.stringify(item.options) });
  }

  remove(id: string): void {
    this.sqlite.prepare('delete from decision_item where id = ?').run(id);
  }
}
