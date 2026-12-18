// SPDX-License-Identifier: Apache-2.0
// The cached project pipeline (US-165, data_model.md §2.7 `project_pipeline`): written by the PipelineService.
import type { PassOutcome, PipelinePass, PipelineStore, ProjectPipelineRecord } from '@specforge/application';
import type { Pipeline } from '@specforge/domain';
import type { Database as Sqlite } from 'better-sqlite3';

interface PipelineRow {
  project_id: string;
  source: ProjectPipelineRecord['source'];
  hash: string;
  pipeline_json: string | null;
  valid: number;
  issues_json: string;
  last_valid_json: string;
  last_valid_hash: string;
  updated_at: string;
}

interface PassRow {
  id: string;
  project_id: string;
  story_id: string;
  pipeline_hash: string;
  stages_json: string;
  started_at: string;
  ended_at: string | null;
  outcome: PassOutcome | null;
}

const toPass = (r: PassRow): PipelinePass => ({
  id: r.id,
  projectId: r.project_id,
  storyId: r.story_id,
  pipelineHash: r.pipeline_hash,
  stages: JSON.parse(r.stages_json) as PipelinePass['stages'],
  startedAt: r.started_at,
  endedAt: r.ended_at,
  outcome: r.outcome,
});

export class PipelineRepository implements PipelineStore {
  constructor(private readonly sqlite: Sqlite) {}

  get(projectId: string): ProjectPipelineRecord | undefined {
    const row = this.sqlite.prepare('select * from project_pipeline where project_id = ?').get(projectId) as PipelineRow | undefined;
    if (!row) return undefined;
    return {
      projectId: row.project_id,
      source: row.source,
      hash: row.hash,
      pipeline: row.pipeline_json === null ? null : (JSON.parse(row.pipeline_json) as Pipeline),
      valid: row.valid === 1,
      issues: JSON.parse(row.issues_json) as ProjectPipelineRecord['issues'],
      lastValid: JSON.parse(row.last_valid_json) as Pipeline,
      lastValidHash: row.last_valid_hash,
      updatedAt: row.updated_at,
    };
  }

  put(r: ProjectPipelineRecord): void {
    this.sqlite
      .prepare(
        `insert or replace into project_pipeline
           (project_id, source, hash, pipeline_json, valid, issues_json, last_valid_json, last_valid_hash, updated_at)
         values (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        r.projectId,
        r.source,
        r.hash,
        r.pipeline === null ? null : JSON.stringify(r.pipeline),
        r.valid ? 1 : 0,
        JSON.stringify(r.issues),
        JSON.stringify(r.lastValid),
        r.lastValidHash,
        r.updatedAt,
      );
  }

  /** US-166 (`pipeline_pass`): the unique partial index allows one open pass per story. */
  createPass(p: PipelinePass): void {
    this.sqlite
      .prepare(
        `insert into pipeline_pass (id, project_id, story_id, pipeline_hash, stages_json, started_at, ended_at, outcome)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(p.id, p.projectId, p.storyId, p.pipelineHash, JSON.stringify(p.stages), p.startedAt, p.endedAt, p.outcome);
  }

  openPass(projectId: string, storyId: string): PipelinePass | undefined {
    const row = this.sqlite
      .prepare('select * from pipeline_pass where project_id = ? and story_id = ? and ended_at is null')
      .get(projectId, storyId) as PassRow | undefined;
    return row ? toPass(row) : undefined;
  }

  pass(passId: string): PipelinePass | undefined {
    const row = this.sqlite.prepare('select * from pipeline_pass where id = ?').get(passId) as PassRow | undefined;
    return row ? toPass(row) : undefined;
  }

  endPass(passId: string, outcome: PassOutcome, at: string): void {
    this.sqlite.prepare('update pipeline_pass set ended_at = ?, outcome = ? where id = ? and ended_at is null').run(at, outcome, passId);
  }

  /** US-170: the story's latest pass, open or ended (insertion order breaks ties of the start time). */
  /** US-172: the project's open passes (stories between Ready and Review). */
  openPasses(projectId: string): PipelinePass[] {
    return (
      this.sqlite
        .prepare('select * from pipeline_pass where project_id = ? and ended_at is null order by started_at, rowid')
        .all(projectId) as PassRow[]
    ).map(toPass);
  }

  lastPass(projectId: string, storyId: string): PipelinePass | undefined {
    const row = this.sqlite
      .prepare('select * from pipeline_pass where project_id = ? and story_id = ? order by started_at desc, rowid desc limit 1')
      .get(projectId, storyId) as PassRow | undefined;
    return row ? toPass(row) : undefined;
  }

  /** US-170: a correction continues an ended pass. */
  reopenPass(passId: string): void {
    this.sqlite.prepare('update pipeline_pass set ended_at = null, outcome = null where id = ?').run(passId);
  }
}
