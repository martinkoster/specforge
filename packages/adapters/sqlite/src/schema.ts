// SPDX-License-Identifier: Apache-2.0
// Database schema (spec/03_design/technical_design/data_model.md §2).
import type { Database as Sqlite } from 'better-sqlite3';
import type { Migration } from './migrations.js';

export interface IndexTable {
  name: string;
  ddl: string;
}

/**
 * Workspace index tables: rebuildable from the Markdown files at any time (ADR-004).
 * DB-only state (board order, execution sub-state, epic layout) lives in separate tables so a rebuild never loses it.
 */
const R1_INDEX_TABLES: readonly IndexTable[] = [
  {
    name: 'artifact',
    ddl: `create table artifact (
      project_id text not null references project(id) on delete cascade,
      path text not null,
      kind text not null,
      approval_state text not null,
      content_hash text not null,
      parse_state text not null,
      parse_error text,
      generated_by_run text,
      indexed_at text not null,
      primary key (project_id, path)
    )`,
  },
  {
    name: 'element',
    ddl: `create table element (
      project_id text not null references project(id) on delete cascade,
      element_id text not null,
      type text not null,
      title text not null,
      artifact_path text not null,
      anchor text,
      impact_flag integer not null default 0,
      impact_source text,
      primary key (project_id, element_id)
    );
    create index element_by_artifact on element (project_id, artifact_path)`,
  },
  {
    name: 'trace_link',
    ddl: `create table trace_link (
      id integer primary key,
      project_id text not null references project(id) on delete cascade,
      artifact_path text not null,
      source_ref text not null,
      target_ref text not null,
      link_type text not null,
      origin text not null
    );
    create index trace_link_by_source on trace_link (project_id, source_ref);
    create index trace_link_by_target on trace_link (project_id, target_ref);
    create index trace_link_by_artifact on trace_link (project_id, artifact_path)`,
  },
  {
    name: 'story',
    ddl: `create table story (
      project_id text not null references project(id) on delete cascade,
      story_id text not null,
      epic_id text,
      feature_id text,
      title text not null,
      board_status text not null,
      approval_state text not null,
      size text,
      branch text,
      reworks text not null default '[]',
      primary key (project_id, story_id)
    );
    create index story_by_status on story (project_id, board_status);
    create index story_by_epic on story (project_id, epic_id, board_status)`,
  },
  {
    name: 'story_dependency',
    ddl: `create table story_dependency (
      project_id text not null references project(id) on delete cascade,
      from_story text not null,
      to_story text not null,
      type text not null,
      rationale text,
      origin text not null,
      approved integer not null default 0,
      primary key (project_id, from_story, to_story, type)
    );
    create index story_dependency_by_target on story_dependency (project_id, to_story)`,
  },
  {
    name: 'epic',
    ddl: `create table epic (
      project_id text not null references project(id) on delete cascade,
      epic_id text not null,
      feature_id text,
      title text not null,
      approval_state text not null,
      review_outcome text,
      review_decided_at text,
      primary key (project_id, epic_id)
    )`,
  },
];

/** Feature intents (US-081, data_model.md §2.5); added by migration 21. */
const FEATURE_INTENT_TABLE: IndexTable = {
  name: 'feature_intent',
  ddl: `create table feature_intent (
      project_id text not null references project(id) on delete cascade,
      feature_id text not null,
      title text not null,
      approval_state text not null,
      status text not null,
      source_idea text,
      baseline_tag text,
      primary key (project_id, feature_id)
    )`,
};

/** Ideas of the idea inbox file (US-095, data_model.md §2.5); added by migration 29. */
const IDEA_TABLE: IndexTable = {
  name: 'idea',
  ddl: `create table idea (
      project_id text not null references project(id) on delete cascade,
      idea_id text not null,
      artifact_path text not null,
      text text not null,
      note text,
      source text not null,
      created_at text not null,
      state text not null,
      feature_id text,
      dismiss_reason text,
      primary key (project_id, idea_id)
    )`,
};

/**
 * Release 2 element table (US-086): content hash per element; impact flags moved to `impact_flag` (ADR-025). US-247
 * (migration 53, D53): heading line, and status/date of ADRs and intent decisions (`decision`) for the decision register.
 */
const ELEMENT_TABLE: IndexTable = {
  name: 'element',
  ddl: `create table element (
      project_id text not null references project(id) on delete cascade,
      element_id text not null,
      type text not null,
      title text not null,
      artifact_path text not null,
      anchor text,
      content_hash text,
      line integer,
      decision_status text,
      decision_date text,
      primary key (project_id, element_id)
    );
    create index element_by_artifact on element (project_id, artifact_path)`,
};

/** US-146 (migration 41): the artifact row records the file's size and modification time for the reopen fast path. */
const ARTIFACT_TABLE: IndexTable = {
  name: 'artifact',
  ddl: `create table artifact (
      project_id text not null references project(id) on delete cascade,
      path text not null,
      kind text not null,
      approval_state text not null,
      content_hash text not null,
      parse_state text not null,
      parse_error text,
      generated_by_run text,
      indexed_at text not null,
      file_size integer,
      file_mtime_ms real,
      primary key (project_id, path)
    )`,
};

/**
 * US-164: `stage_id` caches the `stage` front-matter of In Progress stories (migration 46). US-177 (migration 50, D43):
 * the Blocked marker (`blocked_reason`, NULL = not blocked), a free epic name, and the status as written in the file
 * when it differs from the board status (with the issue when the value is unknown). US-209 (migration 52): a split
 * story's parts (`superseded_by`, JSON array) and a part's original (`split_from`).
 */
const STORY_TABLE: IndexTable = {
  name: 'story',
  ddl: `create table story (
      project_id text not null references project(id) on delete cascade,
      story_id text not null,
      epic_id text,
      feature_id text,
      title text not null,
      board_status text not null,
      approval_state text not null,
      size text,
      branch text,
      reworks text not null default '[]',
      stage_id text,
      blocked_reason text,
      epic_name text,
      status_value text,
      status_issue text,
      superseded_by text,
      split_from text,
      primary key (project_id, story_id)
    );
    create index story_by_status on story (project_id, board_status);
    create index story_by_epic on story (project_id, epic_id, board_status)`,
};

const LATEST_INDEX_TABLE: Readonly<Record<string, IndexTable>> = { element: ELEMENT_TABLE, artifact: ARTIFACT_TABLE, story: STORY_TABLE };

export const INDEX_TABLES: readonly IndexTable[] = [
  ...R1_INDEX_TABLES.map((t) => LATEST_INDEX_TABLE[t.name] ?? t),
  FEATURE_INTENT_TABLE,
  IDEA_TABLE,
];

export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    name: 'project_registry',
    sql: `create table project (
      id text primary key,
      name text not null,
      workspace_path text not null unique,
      vcs_mode text not null check (vcs_mode in ('git', 'none')),
      base_branch text,
      created_at text not null,
      last_opened_at text
    );`,
  },
  {
    version: 2,
    name: 'workspace_index',
    sql: R1_INDEX_TABLES.map((t) => `${t.ddl};`).join('\n'),
  },
  {
    version: 3,
    name: 'db_only_board_state',
    sql: `create table story_state (
      project_id text not null references project(id) on delete cascade,
      story_id text not null,
      exec_substate text not null default 'none',
      board_order real,
      merged_at text,
      authorised_at text,
      rejected_branches text not null default '[]',
      primary key (project_id, story_id)
    );
    create table epic_layout (
      project_id text not null references project(id) on delete cascade,
      epic_id text not null,
      lane_order real,
      colour text,
      primary key (project_id, epic_id)
    );`,
  },
  {
    version: 4,
    name: 'index_trace_link_artifact_path',
    // Index tables are rebuildable by design: recreate them with the current definitions.
    sql: [...[...R1_INDEX_TABLES].reverse().map((t) => `drop table if exists ${t.name};`), ...R1_INDEX_TABLES.map((t) => `${t.ddl};`)].join(
      '\n',
    ),
  },
  {
    version: 5,
    name: 'permission_rules',
    sql: `create table permission_rule (
      id text primary key,
      scope text not null check (scope in ('global', 'project')),
      project_id text references project(id) on delete cascade,
      effect text not null check (effect in ('allow', 'deny')),
      tool_name text not null,
      pattern text,
      applies_to text not null default 'all',
      created_from text not null,
      created_at text not null,
      check ((scope = 'global' and project_id is null) or (scope = 'project' and project_id is not null))
    );
    create index permission_rule_lookup on permission_rule (scope, project_id, tool_name);
    create table project_rule_override (
      project_id text not null references project(id) on delete cascade,
      rule_id text not null references permission_rule(id) on delete cascade,
      primary key (project_id, rule_id)
    );`,
  },
  {
    version: 6,
    name: 'agent_runtime',
    sql: `create table agent_runtime (
      adapter_type text primary key,
      executable_path text not null,
      detected_version text,
      capabilities text not null default '{}',
      default_config text not null default '{}',
      verified_at text,
      updated_at text not null
    );`,
  },
  {
    version: 7,
    name: 'story_status_notice',
    // DB-only notice when an external status edit was rejected and reverted (US-021, FR-023).
    sql: 'alter table story_state add column status_notice text;',
  },
  {
    version: 8,
    name: 'execution_store',
    // Runs, the scheduler queue and the permission log (data_model.md §2.3; US-042, US-052).
    sql: `create table run (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      story_id text,
      kind text not null,
      start_kind text,
      parent_run_id text references run(id),
      runtime_id text,
      config_snapshot text check (config_snapshot is null or json_valid(config_snapshot)),
      agent_session_id text,
      status text not null,
      failure_reason text,
      start_trigger text,
      authorised_by text,
      authorised_at text,
      created_at text not null,
      started_at text,
      ended_at text,
      pid integer,
      context_digest text,
      last_event_seq integer not null default 0
    );
    create index run_by_status on run (project_id, status);
    create index run_by_story on run (project_id, story_id, started_at);
    create table queue_entry (
      project_id text not null references project(id) on delete cascade,
      story_id text not null,
      queued_at text not null,
      priority integer not null check (priority in (0, 1)),
      start_kind text not null,
      parent_run_id text,
      reason text,
      waiting_for text not null default '[]' check (json_valid(waiting_for)),
      primary key (project_id, story_id)
    );
    create index queue_fifo on queue_entry (project_id, priority, queued_at);
    create table permission_request (
      id text primary key,
      run_id text not null references run(id) on delete cascade,
      tool_name text not null,
      input text not null check (json_valid(input)),
      cwd text not null,
      outside_workspace integer not null,
      requested_at text not null,
      decision text check (decision in ('allow', 'deny')),
      decided_by text,
      decided_at text,
      message text
    );
    create index permission_pending on permission_request (decision) where decision is null;
    create index permission_by_run on permission_request (run_id);
    create trigger permission_request_immutable before update on permission_request
      when old.decision is not null
      begin select raise(abort, 'permission_request is immutable after its decision'); end;`,
  },
  {
    version: 9,
    name: 'settings_and_setup',
    // Setup state, provider configuration, global agent and execution defaults (single row), project settings
    // (data_model.md §2.1; US-012, US-015). Secret values are never stored here, only references.
    sql: `create table app_setup (
      id integer primary key check (id = 1),
      setup_state text not null default 'not_started' check (setup_state in ('not_started', 'incomplete', 'complete')),
      completed_steps text not null default '{}' check (json_valid(completed_steps)),
      runtime_ok integer,
      provider_ok integer,
      git_detected integer,
      provider_kind text,
      provider_config text not null default '{}' check (json_valid(provider_config)),
      agent_defaults text not null default '{"env":[]}' check (json_valid(agent_defaults)),
      exec_defaults text check (exec_defaults is null or json_valid(exec_defaults)),
      last_health_check_at text
    );
    insert into app_setup (id) values (1);
    create table project_settings (
      project_id text primary key references project(id) on delete cascade,
      concurrency_limit integer not null default 3,
      max_run_duration_s integer default 3600,
      max_idle_s integer default 600,
      worktree_root text,
      branch_pattern text default 'specforge/{storyId}',
      snapshot_exclusions text check (snapshot_exclusions is null or json_valid(snapshot_exclusions)),
      log_retention_days integer default 30,
      merge_check_interval_s integer default 60,
      log_level text default 'info',
      agent_overrides text check (agent_overrides is null or json_valid(agent_overrides)),
      runtime_id text
    );`,
  },
  {
    version: 10,
    name: 'run_events_and_execution_spaces',
    // Append-only run log and the execution space per run (data_model.md §2.3; US-048).
    sql: `create table run_event (
      run_id text not null references run(id) on delete cascade,
      seq integer not null,
      ts text not null,
      type text not null,
      payload text not null check (json_valid(payload)),
      primary key (run_id, seq)
    );
    create table execution_space (
      run_id text primary key references run(id) on delete cascade,
      mode text not null check (mode in ('worktree', 'in_place')),
      branch text,
      worktree_path text,
      base_ref text,
      stacked_on text not null default '[]' check (json_valid(stacked_on)),
      integration_ref text,
      snapshot_id text,
      shared_with_run text,
      cleaned_up integer not null default 0
    );`,
  },
  {
    version: 11,
    name: 'run_results_touches_recommendations',
    // Structured results and computed changes, touched files per story, recommendations (data_model.md §2.3; US-051).
    sql: `create table run_result (
      run_id text primary key references run(id) on delete cascade,
      outcome text,
      summary text,
      tests_run integer,
      tests_passed integer,
      tests_failed integer,
      coverage real,
      reported_files text not null default '[]' check (json_valid(reported_files)),
      computed_files text not null default '[]' check (json_valid(computed_files)),
      open_issues text not null default '[]' check (json_valid(open_issues)),
      usage text check (usage is null or json_valid(usage)),
      raw_result text,
      unavailable_reason text
    );
    create table file_touch (
      project_id text not null references project(id) on delete cascade,
      story_id text not null,
      run_id text not null references run(id) on delete cascade,
      path text not null,
      primary key (project_id, path, story_id)
    );
    create index file_touch_by_path on file_touch (project_id, path);
    create table recommendation (
      id text primary key,
      run_id text not null references run(id) on delete cascade,
      type text not null,
      payload text not null check (json_valid(payload)),
      state text not null default 'open' check (state in ('open', 'accepted', 'dismissed'))
    );`,
  },
  {
    version: 12,
    name: 'run_process_identity',
    // ProcessRegistry: pid + start time + command line of the agent process, for orphan cleanup after a crash (US-049).
    sql: `alter table run add column pid_start_time text;
    alter table run add column pid_command_line text;`,
  },
  {
    version: 13,
    name: 'run_event_search',
    // Full-text search over run logs (NFR-005, US-054): text of output, tool calls and errors per event.
    sql: `create virtual table run_event_fts using fts5(text, run_id unindexed, seq unindexed, tokenize = 'unicode61');`,
  },
  {
    version: 14,
    name: 'spec_review',
    // Review of a specification run (US-027, ADR-014): target folder, snapshot, changed files and validation issues.
    sql: `create table spec_review (
      run_id text primary key references run(id) on delete cascade,
      project_id text not null references project(id) on delete cascade,
      target text not null,
      kind text not null,
      instruction text not null,
      snapshot_id text not null,
      parent_run_id text,
      state text not null check (state in ('running', 'open', 'failed', 'cancelled', 'kept', 'discarded', 'superseded')),
      files text not null default '[]',
      issues text not null default '[]',
      reason text,
      created_at text not null
    );
    create index spec_review_target on spec_review (project_id, target, state);`,
  },
  {
    version: 15,
    name: 'retry_mode',
    // Retry choice of the user (US-055, FR-035): reuse the story branch or start from a fresh branch.
    sql: `alter table story_state add column retry_mode text check (retry_mode in ('fresh', 'reuse'));`,
  },
  {
    version: 16,
    name: 'quality_finding',
    // Findings of AI quality checks (US-029, data_model.md §2.4); fix_run_id links an *Apply fix* refine proposal.
    sql: `create table quality_finding (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      run_id text not null references run(id) on delete cascade,
      artifact_path text not null,
      element_id text,
      severity text not null check (severity in ('critical', 'major', 'minor', 'info')),
      category text not null,
      explanation text not null,
      suggested_fix text not null,
      state text not null default 'open' check (state in ('open', 'applied', 'dismissed')),
      dismiss_reason text,
      fix_run_id text
    );
    create index quality_finding_artifact on quality_finding (project_id, artifact_path, state);`,
  },
  {
    version: 17,
    name: 'clarification',
    // Intent clarification dialogues (US-028): agent session, items with the user's answers (kept as a draft on cancel).
    sql: `create table clarification (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      intent_path text not null,
      state text not null,
      session_id text,
      items text not null default '[]',
      last_run_id text,
      proposal_run_id text,
      reason text,
      created_at text not null
    );
    create index clarification_intent on clarification (project_id, intent_path, created_at);`,
  },
  {
    version: 18,
    name: 'chat',
    // Read-only project chat (US-062, data_model.md §2.4): threads are resumable agent sessions; agent messages reference their run.
    sql: `create table chat_thread (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      title text not null,
      agent_session_id text,
      created_at text not null,
      last_used_at text not null,
      archived integer not null default 0
    );
    create index chat_thread_recent on chat_thread (project_id, last_used_at desc);
    create table chat_message (
      id text primary key,
      thread_id text not null references chat_thread(id) on delete cascade,
      seq integer not null,
      role text not null check (role in ('user', 'agent')),
      text text not null,
      run_id text references run(id) on delete set null,
      tool_uses text not null default '[]',
      recommendations text not null default '[]',
      error integer not null default 0,
      created_at text not null
    );
    create index chat_message_thread on chat_message (thread_id, seq);`,
  },
  {
    version: 19,
    name: 'correction',
    // Requested corrections (US-059, FR-045): review feedback and whether the agent session is resumed or started fresh;
    // kept until the correction run has started.
    sql: `alter table story_state add column correction_feedback text;
    alter table story_state add column correction_fresh integer;`,
  },
  {
    version: 20,
    name: 'project-spec-root',
    // Specification root per project (US-078, ADR-024), cached from .specforge/project.yaml; Release 1 projects use spec.
    sql: `alter table project add column spec_root text not null default 'spec';`,
  },
  {
    version: 21,
    name: 'feature_intent',
    // Feature intents in the workspace index (US-081, ADR-021); story/epic feature_id and reworks exist since migration 2.
    sql: `${FEATURE_INTENT_TABLE.ddl};`,
  },
  {
    version: 22,
    name: 'feature_wizard',
    // Resumable feature wizard drafts (US-082, ADR-025): workflow state, not part of the rebuildable index.
    sql: `create table feature_wizard (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      step text not null,
      draft text not null,
      session_id text,
      source_idea text,
      feature_id text,
      updated_at text not null
    );
    create index feature_wizard_by_project on feature_wizard (project_id, updated_at desc);`,
  },
  {
    version: 23,
    name: 'impact_flag',
    // Potentially impacted flags as workflow state (US-086, ADR-025); the R1 index columns were never set persistently.
    sql: `create table impact_flag (
      project_id text not null references project(id) on delete cascade,
      element_id text not null,
      source_ref text not null,
      reason text not null,
      flagged_at text not null,
      primary key (project_id, element_id)
    );
    alter table element drop column impact_flag;
    alter table element drop column impact_source;
    alter table element add column content_hash text;`,
  },
  {
    version: 24,
    name: 'impact_item',
    // Feature impact items (US-087, ADR-025): trace, agent and user items; confirmed by *Approve impact*.
    sql: `create table impact_item (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      feature_id text not null,
      category text not null,
      target_ref text not null,
      reason text not null,
      confidence text not null,
      origin text not null,
      confirmed integer not null default 0
    );
    create index impact_item_by_feature on impact_item (project_id, feature_id);`,
  },
  {
    version: 25,
    name: 'change_set',
    // Delta change sets and items (US-089, ADR-021): the section text before/after per element for applying (US-090).
    sql: `create table change_set (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      feature_id text not null,
      phase text not null,
      run_id text not null,
      state text not null,
      reason text,
      created_at text not null
    );
    create index change_set_by_feature on change_set (project_id, feature_id, phase);
    create table change_item (
      id text primary key,
      change_set_id text not null references change_set(id) on delete cascade,
      path text not null,
      element_id text,
      kind text not null,
      before_text text,
      after_text text not null,
      patch text not null,
      state text not null
    );
    create index change_item_by_set on change_item (change_set_id);`,
  },
  {
    version: 26,
    name: 'in_flight_decision',
    // In-flight decisions when applying change sets (US-091, FR-110, ADR-025).
    sql: `create table in_flight_decision (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      story_id text not null,
      feature_id text not null,
      change_set_id text not null,
      decision text not null,
      pending_feedback text,
      decided_at text not null
    );
    create index in_flight_decision_by_story on in_flight_decision (project_id, story_id);`,
  },
  {
    version: 27,
    name: 'feature_epic_choice',
    // The approved epic choice of a feature's Epic & stories phase (US-093, FR-108): a new epic or epics to extend.
    sql: `create table feature_epic_choice (
      project_id text not null references project(id) on delete cascade,
      feature_id text not null,
      mode text not null,
      epic_ids text not null,
      title text,
      decided_at text not null,
      primary key (project_id, feature_id)
    );`,
  },
  {
    version: 28,
    name: 'feature_event',
    // Feature status changes for the activity feed (US-094, FR-104): completion, withdrawal and the other derived states.
    sql: `create table feature_event (
      project_id text not null references project(id) on delete cascade,
      feature_id text not null,
      status text not null,
      note text,
      at text not null
    );
    create index feature_event_by_feature on feature_event (project_id, feature_id, at);`,
  },
  {
    version: 29,
    name: 'idea',
    // The idea inbox in the workspace index (US-095, FR-111): rebuilt from `01_intent/ideas.md`.
    sql: `${IDEA_TABLE.ddl};`,
  },
  {
    version: 30,
    name: 'baseline',
    // Spec baselines (US-096, FR-112): the annotated Git tags SpecForge created, with the included features and epics.
    sql: `create table baseline (
      project_id text not null references project(id) on delete cascade,
      tag text not null,
      commit_sha text not null,
      created_at text not null,
      feature_ids text not null,
      epic_ids text not null,
      notes text not null,
      primary key (project_id, tag)
    );`,
  },
  {
    version: 31,
    name: 'chat_change',
    // Chat changes per message (US-098, ADR-026): the workspace baseline before each agent turn and every changed path.
    sql: `alter table chat_message add column baseline_ref text;
    alter table chat_message add column untracked text not null default '[]';
    create table chat_change (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      thread_id text not null references chat_thread(id) on delete cascade,
      run_id text not null,
      path text not null,
      change_type text not null,
      before_ref text,
      after_hash text,
      is_spec integer not null,
      reverted_at text,
      created_at text not null
    );
    create index chat_change_by_run on chat_change (run_id);
    create index chat_change_recent on chat_change (project_id, created_at);`,
  },
  {
    version: 32,
    name: 'epic_review_state',
    // Epic review (US-104/US-105, FR-100): the checklist and AI completeness check kept with the review decision; the
    // outcome itself lives in the epic file.
    sql: `create table epic_review_state (
      project_id text not null references project(id) on delete cascade,
      epic_id text not null,
      checklist text not null,
      ai_check text,
      primary key (project_id, epic_id)
    );`,
  },
  {
    version: 33,
    name: 'artifact_revision',
    // Local artifact revisions in non-git mode (US-106, FR-015); the content lives in the snapshot object store.
    sql: `create table artifact_revision (
      project_id text not null references project(id) on delete cascade,
      path text not null,
      rev integer not null,
      content_hash text not null,
      created_at text not null,
      run_id text,
      primary key (project_id, path, rev)
    );`,
  },
  {
    version: 34,
    name: 'decision_item',
    // Decision review (US-111/US-112, FR-083): open questions, assumptions, proposed ADRs and recommendations with options
    // and decisions; workflow state that *Rebuild index* never touches.
    sql: `create table decision_item (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      type text not null check (type in ('question', 'assumption', 'adr', 'recommendation')),
      source_ref text not null,
      title text not null,
      context text not null,
      options text not null check (json_valid(options)),
      state text not null check (state in ('open', 'decided', 'deferred', 'applied')),
      decision text,
      decided_at text,
      options_run_id text,
      unique (project_id, source_ref)
    );
    create index decision_item_state on decision_item (project_id, state);`,
  },
  {
    version: 35,
    name: 'run_skill',
    // Skills a run used (US-117, FR-128, ADR-027): source, mode and content hash per artifact type.
    sql: `create table run_skill (
      run_id text not null references run(id) on delete cascade,
      artifact text not null,
      source text not null check (source in ('base', 'project')),
      mode text check (mode in ('extend', 'replace')),
      content_hash text not null,
      base_version text not null,
      primary key (run_id, artifact)
    );`,
  },
  {
    version: 36,
    name: 'run_result_dod_items',
    // Definition-of-done item reports of a run (US-122, FR-129, ADR-028): [{itemId, status, note}].
    sql: `alter table run_result add column dod_items text not null default '[]' check (json_valid(dod_items));`,
  },
  {
    version: 37,
    name: 'check_commands',
    // Check commands (US-123, FR-130, FR-131, ADR-028): the confirmed command list per project (machine-local, so a
    // clone never arrives confirmed) and the results per run and attempt.
    sql: `create table check_confirmation (
      project_id text primary key references project(id) on delete cascade,
      fingerprint text not null,
      commands text not null check (json_valid(commands)),
      confirmed_at text not null
    );
    create table check_result (
      run_id text not null references run(id) on delete cascade,
      attempt integer not null,
      check_id text not null,
      argv text not null check (json_valid(argv)),
      status text not null check (status in ('passed', 'failed', 'timed_out', 'awaiting_confirmation', 'error')),
      exit_code integer,
      measured_value real,
      duration_ms integer not null,
      output_ref text,
      created_at text not null,
      primary key (run_id, attempt, check_id)
    );`,
  },
  {
    version: 38,
    name: 'workshop',
    // Intent workshop (US-127, FR-118–FR-120, ADR-029): sessions with key-point coverage and one row per agent turn with
    // the intent file's baseline blob before and after the turn. Workflow state outside the rebuildable index.
    sql: `create table workshop_session (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      intent_path text not null,
      state text not null check (state in ('open', 'paused', 'finished', 'abandoned')),
      agent_session_id text,
      skill_hash text not null,
      key_points text not null check (json_valid(key_points)),
      summary text not null default '',
      created_at text not null,
      updated_at text not null
    );
    create unique index workshop_session_open on workshop_session (project_id, intent_path)
      where state not in ('finished', 'abandoned');
    create table workshop_turn (
      session_id text not null references workshop_session(id) on delete cascade,
      seq integer not null,
      status text not null check (status in ('running', 'completed', 'failed')),
      question text check (question is null or json_valid(question)),
      answer text,
      skipped integer not null default 0,
      run_id text references run(id) on delete set null,
      baseline_ref text,
      after_ref text,
      changed_sections text not null default '[]' check (json_valid(changed_sections)),
      propose_finish integer not null default 0,
      coverage_before text not null default '{}' check (json_valid(coverage_before)),
      raw_answer text,
      error text,
      reverted_at text,
      created_at text not null,
      primary key (session_id, seq)
    );`,
  },
  {
    version: 39,
    name: 'setup_checklist_dismissed',
    // Project setup checklist (US-132, FR-122): the dashboard card was dismissed; the project overview keeps the entry.
    sql: `alter table project_settings add column setup_checklist_dismissed integer not null default 0;`,
  },
  {
    version: 40,
    name: 'last_capabilities',
    // Staged startup (US-145, ADR-031): the capabilities of the last health check, shown at once on the next start.
    sql: `alter table app_setup add column last_capabilities text check (last_capabilities is null or json_valid(last_capabilities));`,
  },
  {
    version: 41,
    name: 'artifact_file_stamp',
    // Faster reopen (US-146): unchanged files (same size and modification time) are not read again.
    sql: `alter table artifact add column file_size integer;
    alter table artifact add column file_mtime_ms real;`,
  },
  {
    version: 42,
    name: 'run_skill_rules',
    // Skill rules (US-149, FR-149, NFR-040): snapshot of the rule ids and texts of the skill version a run used.
    sql: `alter table run_skill add column rules_json text not null default '[]' check (json_valid(rules_json));`,
  },
  {
    version: 43,
    name: 'run_decision',
    // Decision log (US-151, FR-150, ADR-035): the decisions a run reported, with cited and unknown rule ids.
    sql: `create table run_decision (
      run_id text not null references run(id) on delete cascade,
      seq integer not null,
      text text not null,
      rule_ids text not null default '[]' check (json_valid(rule_ids)),
      unknown_rule_ids text not null default '[]' check (json_valid(unknown_rule_ids)),
      rationale text not null default '',
      deviation integer not null default 0 check (deviation in (0, 1)),
      deviation_reason text,
      primary key (run_id, seq)
    );`,
  },
  {
    version: 44,
    name: 'agent_question',
    // Agent questions and assumptions (US-156, FR-146–FR-148, ADR-034); only the UI command answers them (NFR-037).
    sql: `create table agent_question (
      id text primary key,
      run_id text not null references run(id) on delete cascade,
      batch_id text not null,
      seq integer not null,
      text text not null,
      why text,
      rule_ids text not null default '[]' check (json_valid(rule_ids)),
      options_json text not null default '[]' check (json_valid(options_json)),
      recommended_option_id text,
      allow_own integer not null default 1 check (allow_own in (0, 1)),
      blocking integer not null default 1 check (blocking in (0, 1)),
      status text not null
        check (status in ('open', 'answered', 'assumed', 'confirmed', 'overridden', 'cancelled')),
      answer_json text check (answer_json is null or json_valid(answer_json)),
      rationale text,
      transport text not null check (transport in ('tool', 'block', 'result')),
      asked_at text not null,
      answered_at text,
      answered_by text check (answered_by is null or answered_by = 'user')
    );
    create index agent_question_run on agent_question (run_id, seq);
    create index agent_question_pending on agent_question (status) where status in ('open', 'assumed');`,
  },
  {
    version: 45,
    name: 'assumption_review',
    // US-162 (FR-148): an override keeps the agent's choice (`answer_json`) and stores the user's (`override_json`);
    // a run whose assumption was overridden needs correction.
    sql: `alter table agent_question add column override_json text check (override_json is null or json_valid(override_json));
    alter table run_result add column needs_correction integer not null default 0 check (needs_correction in (0, 1));`,
  },
  {
    version: 46,
    name: 'story_stage',
    // US-164 (ADR-032): the work stage of an In Progress story, from its `stage` front-matter.
    sql: 'alter table story add column stage_id text;',
  },
  {
    version: 47,
    name: 'project_pipeline',
    // US-165 (FR-137, ADR-032): the validated `.specforge/pipeline.yaml` of a project with the last valid pipeline, which
    // stays in force while the file is invalid. Workflow state: *Rebuild index* never touches it.
    sql: `create table project_pipeline (
      project_id text primary key references project(id) on delete cascade,
      source text not null check (source in ('file', 'default', 'classic')),
      hash text not null,
      pipeline_json text check (pipeline_json is null or json_valid(pipeline_json)),
      valid integer not null check (valid in (0, 1)),
      issues_json text not null default '[]' check (json_valid(issues_json)),
      last_valid_json text not null check (json_valid(last_valid_json)),
      last_valid_hash text not null,
      updated_at text not null
    );`,
  },
  {
    version: 48,
    name: 'pipeline',
    // US-166 (ADR-032, ADR-033): a story's pass through the pipeline pins its stage list; stage runs record pass,
    // stage, position and transition and share the pass's execution space (each with its own stage base commit);
    // queue entries name the stage to launch; a planning stage's result keeps its plan.
    sql: `create table pipeline_pass (
      id text primary key,
      project_id text not null references project(id) on delete cascade,
      story_id text not null,
      pipeline_hash text not null,
      stages_json text not null check (json_valid(stages_json)),
      started_at text not null,
      ended_at text,
      outcome text check (outcome is null or outcome in ('review', 'ready', 'cancelled'))
    );
    create unique index pipeline_pass_open on pipeline_pass (project_id, story_id) where ended_at is null;
    alter table run add column stage_id text;
    alter table run add column pass_id text references pipeline_pass(id);
    alter table run add column stage_seq integer;
    alter table run add column stage_transition text check (stage_transition is null or stage_transition in ('start', 'advance', 'return'));
    create index run_pass on run (pass_id, created_at) where pass_id is not null;
    alter table queue_entry add column stage_id text;
    alter table queue_entry add column stage_transition text;
    alter table run_result add column plan text;
    alter table execution_space add column stage_base_ref text;`,
  },
  {
    version: 49,
    name: 'stage_commit',
    // US-171 (FR-151): the commit a stage run made on the story branch — the stage timeline shows it and its diff.
    sql: `alter table run add column stage_commit text;`,
  },
  {
    version: 50,
    name: 'specification_mapping',
    // US-177 (D43, ADR-037): the mapping hash the index was built with (a change re-indexes every file) and the story
    // columns read through the mapping. Index columns: *Rebuild index* recreates them from the files.
    sql: `alter table project add column mapping_hash text;
    alter table story add column blocked_reason text;
    alter table story add column epic_name text;
    alter table story add column status_value text;
    alter table story add column status_issue text;`,
  },
  {
    version: 51,
    name: 'story_hash_without_blockers',
    // US-193 (FR-166, D45): story content hashes no longer include the blocker section. Forgetting the stored ones lets
    // the next index store the new hash without reporting a change (no impact flags caused by the upgrade).
    sql: `update element set content_hash = null where type = 'story';`,
  },
  {
    version: 52,
    name: 'story_details',
    // US-209 / US-211 (D48, ADR-038): split stories (`superseded_by` / `split_from` front matter, index columns), the
    // split proposal of a split run, and the context files of a chat thread.
    sql: `alter table story add column superseded_by text;
    alter table story add column split_from text;
    alter table run_result add column split_proposal text check (split_proposal is null or json_valid(split_proposal));
    alter table chat_thread add column context_paths text not null default '[]' check (json_valid(context_paths));`,
  },
  {
    version: 53,
    name: 'decision_register',
    // US-247 (D53, ADR-041): heading lines and decision status per element. Forgetting the file stamps makes the next
    // open re-read every file once (US-146 fast path), so existing elements get their lines and intent decisions appear.
    sql: `alter table element add column line integer;
    alter table element add column decision_status text;
    alter table element add column decision_date text;
    update artifact set file_size = null, file_mtime_ms = null;`,
  },
];

/** "Rebuild index": drops and recreates all workspace index tables in one transaction. */
export function rebuildIndex(sqlite: Sqlite): void {
  sqlite.transaction(() => {
    for (const table of [...INDEX_TABLES].reverse()) sqlite.exec(`drop table if exists ${table.name}`);
    for (const table of INDEX_TABLES) sqlite.exec(table.ddl);
  })();
}

/** Kysely table types. */
export interface ProjectTable {
  id: string;
  name: string;
  workspace_path: string;
  vcs_mode: 'git' | 'none';
  base_branch: string | null;
  spec_root: string;
  created_at: string;
  last_opened_at: string | null;
}

export interface DatabaseSchema {
  project: ProjectTable;
}
