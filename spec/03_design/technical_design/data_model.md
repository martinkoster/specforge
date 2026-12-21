# SpecForge — Data Model

**Last updated:** 2026-12-17

SpecForge has two persistence layers (D2, ADR-004):

1. **Workspace files** (source of truth for specifications, story status and dependencies) — Markdown with YAML front-matter under `spec/` and `.specforge/` in the project workspace.
2. **Local database** (SQLite, one file per user in the OS app-data directory, ADR-005) — project registry, index of workspace artifacts (rebuildable), runs, events, permissions, queue, settings.

---

## 1. Workspace file formats

### 1.1 Folder layout

```
<workspace>/
├── .specforge/
│   ├── project.yaml          # id, name, schemaVersion, specRoot (default `spec`, D27), createdWith (release marker `R4`, Release 4)
│   ├── instructions.md       # project instructions & conventions (FR-050)
│   ├── skills/<name>/SKILL.md  # project skills (Release 3, ADR-027)
│   ├── pipeline.yaml         # story pipeline (Release 4, ADR-032; missing = default or Classic pipeline)
│   └── mapping.yaml          # specification mapping (Release 4, ADR-037; missing = front matter only)
└── spec/                     # = specRoot; e.g. docs/spec/ for an adopted repository (ADR-024)
    ├── 01_intent/intent.md            # main intent
    ├── 01_intent/FI-xxx-<slug>.md     # feature intents (beside the main intent)
    ├── 01_intent/ideas.md             # idea inbox
    ├── 02_requirements/*.md   # FR-xxx, NFR-xxx, CON-xxx elements
    ├── 03_design/**/*.md      # UC-xxx, ADR-xxx, components
    ├── 04_user_stories/US-xxx-<slug>.md
    ├── 04_user_stories/epics/EP-xxx-<slug>.md
    ├── 05_test_concepts/*.md  # TC-xxx
    └── assets/*.png|jpg|gif|svg|webp  # images inserted by the editor (Release 4, D51, FR-191); not indexed as artifacts
```

### 1.2 Common front-matter (all artifacts)

```yaml
---
specforge: 1                 # schema version
kind: requirements           # intent | feature_intent | idea_inbox | requirements | design | adr | epic | story | test_concept
approval: draft              # draft | approved   (approval state, same key in all artifact kinds)
approved_at: 2026-10-13T10:12:00Z   # optional
generated_by: run_8f3c…      # optional, last run that changed the file
---
```

`approval` is the only approval key in every artifact kind. `status` is used only for the story board state (1.3) and the feature-intent lifecycle (1.5).

**Element IDs** are recognised in headings: `### FR-012: Title`, `## UC-004: Title`, `### ADR-003: Title`. References to other IDs anywhere in the body (`FR-012`, `US-007`) become TraceLinks (`derives_from` / `addresses` depending on artifact kinds).

### 1.3 Story file

```yaml
---
specforge: 1
kind: story
id: US-005
title: Session handling for logged-in users
approval: approved          # draft | approved
status: ready               # backlog | ready | in_progress | review | done
stage: build                # Release 4: work stage id of the project pipeline, only while status is in_progress
size: M
epic: EP-001                # optional, at most one epic
requirements: [FR-003, FR-007]
design: [UC-004, ADR-002]
depends_on:                 # blocking
  - id: US-002
    rationale: Needs the user entity and login endpoint
related_to:                 # non-blocking; plain IDs ([US-006]) are accepted, agent proposals carry a rationale
  - id: US-006
    rationale: Shares the session timeout setting
branch: specforge/US-005    # set by SpecForge when a run starts (git mode)
split_from: US-003          # Release 4 (D48): the story this one was split from
---
## Description
As a … I want … so that …
## Acceptance criteria
- [ ] AC-1 …
```

Rules:
- `status` and `approval` are written only by SpecForge on human actions or system transitions. An externally made change to `status` is accepted only if it is a legal *human* transition (user editing the file manually) (FR-023).
- Story status, approval, epic and dependencies are read **only from the main workspace** (FR-116a): run worktrees are never indexed, implementation runs cannot write `spec/**` or `.specforge/**` (built-in deny, ADR-013), and "Commit spec changes" (FR-072) commits on the current branch of the main workspace.
- Execution sub-states (queued, running, failed …) are **not** written to files — they are DB-only and volatile per machine.
- `blocked` (Release 4, D43, optional): the Blocked marker in SpecForge's own format — `blocked: "ADR-001 not yet approved"` (reason) or `blocked: true`; only with `status: backlog`; set and cleared only by a human action. Imported files express it through the status mapping instead (1.9).
- Imported files (1.9): `kind`, `specforge` and `approval` may be missing; SpecForge writes only the key a human action changed, in the file's own vocabulary (FR-157); besides `status` (and `blocked`/`epic` on request), the only key SpecForge adds is `branch:` while the story is worked on — merge detection reads it from the index (D46 (4)). Removing a blocker section is the only body change, and only on the user's explicit choice (*Clear blocked*, FR-162; *Move to Ready* with settled story waits, D47/FR-174).
- `superseded_by: [US-031, US-032]` (Release 4, D48, ADR-038): written by SpecForge only when a User keeps a split; the story then leaves the board (index: `story.superseded_by`) and stays read-only. The parts carry `split_from:`. Both keys are written with the minimal front-matter editor, also in imported files (they are the only keys besides `status`/`blocked`/`epic`/`branch` SpecForge adds there, and only on this explicit action).
- **Section edits** (Release 4, D48, ADR-038): a section is a Markdown heading (any level ≥ 2 below the title, or the first `#` heading's body) up to the next heading of the same or a higher level; a drawer edit replaces exactly the lines of one section's body (or the `title` key / the `#` title line), keeping line endings and every other byte.
- `stage` (Release 4, ADR-032) is written by SpecForge together with `status` and only while `status` is `in_progress`; `in_progress` means "in one of the pipeline's work stages" (Classic pipeline: the single stage `in_progress`). A missing `stage` on an `in_progress` story means the first stage of the story's pinned pass (files written before R4). An external change of `stage` is accepted only if it is a legal human move (`moveToStage`).

### 1.4 Epic file

```yaml
---
specforge: 1
kind: epic
id: EP-001
title: User authentication
approval: approved
requirements: [FR-001, FR-002, FR-003]
epic_review:                # written when the epic review is completed
  outcome: confirmed        # confirmed | skipped
  decided_at: 2026-11-02T14:00:00Z
---
## Goal
## Business value
## Epic acceptance criteria
- [ ] EAC-1 A user can register, log in, log out and reset the password end-to-end
## Scope notes
```
Derived epic status is **not** stored in the file (computed from stories, FR-095); only the epic review outcome is. Adding a story to an epic whose review outcome is `confirmed` / `skipped` removes the stored `epic_review` block, so the epic returns to *In progress*. Epics created for a feature carry `feature: FI-xxx` (Release 2).

### 1.5 Feature intent file (Release 2)

```yaml
---
specforge: 1
kind: feature_intent
id: FI-003
title: Task comments
approval: approved
status: in_delivery         # draft | approved | in_delivery | done | withdrawn (lifecycle, SpecForge-managed; withdrawn is terminal)
priority: should
related_epics: [EP-002]
related_requirements: [FR-034]
source_idea: IDEA-007
baseline: spec-v1.3         # set when baseline created
---
## Problem
## Goal
## Scope
### In scope
### Out of scope
## Success criteria
## Constraints
## Assumptions
## Clarified decisions
| # | Question | Decision |
```

Elements introduced or changed by a feature carry the feature ID: requirement/design headings get a metadata line `**Feature**: FI-003` (new) or a changelog entry `Changed by FI-003` (modified); story front-matter gets `feature: FI-003` and, for rework stories, `reworks: [US-008]`. A feature intent is *done* when all stories linked to it (`feature: FI-xxx`) are Done (FR-104). On *withdraw*, open change sets are discarded, already-applied delta changes stay (the user may deprecate them manually), and linked not-started stories are flagged for a keep/delete decision.

### 1.6 Idea inbox file (`spec/01_intent/ideas.md`, Release 2)

```markdown
## IDEA-007: Export board as PDF
- created: 2026-10-20 · source: chat · state: turned_into_feature → FI-004
Optional note text.
```

---

### 1.7 Project skill file (`.specforge/skills/<name>/SKILL.md`, Release 3)

```markdown
---
name: stories                 # Claude skill fields
description: Format and rules for user stories
artifact: stories             # intent | requirements | design | epics | stories | test_concepts | implementation | quality_check | analyze | stage (Release 4)
mode: extend                  # extend (default) | replace
requiredSections: [Business Value, Acceptance Criteria]
requiredFields: [size, epic]
# intent only:
keyPoints: [{id: compliance, label: Compliance}]
# implementation only:
dod:
  - {id: tdd, text: Tests written before the code}
checks:
  - {id: test, label: Tests, argv: [pnpm, test], timeoutSec: 600}
  - {id: cov, label: Coverage, argv: [pnpm, coverage], passCondition: {pattern: "All files\\s*\\|\\s*([\\d.]+)", min: 75}}
# Release 4 — all skills:
rules:                        # cited by id in decisions and questions (ADR-035)
  - {id: IMP-1, text: Write a failing test for every acceptance criterion before the code}
# stage and implementation skills (Release 4):
questions: blocking           # blocking (default) | non_blocking — default kind of the skill's questions (ADR-034)
writeScope: code              # hint for the pipeline editor: none | code (the pipeline decides)
---
Every story has … (Markdown rules appended to / replacing the base skill)
```

Base skills use the same format (no `mode`) and ship with SpecForge. List fields of an `extend` skill are merged with the base lists; `checks`, `dod` and `rules` ids must be unique (Release 4: a project rule with the id of a base rule replaces it). Skills of artifact `stage` are identified by `name` (several per project); an `extend` stage skill extends the base stage skill of the same name.

### 1.8 Pipeline file (`.specforge/pipeline.yaml`, Release 4)

```yaml
# Default pipeline (new projects; equals a missing file when project.yaml has createdWith ≥ R4)
version: 1
stages:
  - id: design
    name: Design
    description: Plan the story without changing code; ask what is unclear
    skill: design-story        # skill name (artifact stage or implementation)
    gate: human                # human | auto — the first stage is always human
    writeScope: none           # none | code
  - id: build
    name: Build
    skill: implementation
    gate: auto                 # starts after Design completed, checks passed, no blocking question open
    writeScope: code
  - id: test
    name: Test
    skill: test
    gate: auto
    writeScope: code
    maxDurationS: 3600         # optional override of the project's maximum run duration
```

```yaml
# Classic pipeline (projects created before R4; equals a missing file when project.yaml has no createdWith)
version: 1
stages:
  - {id: in_progress, name: In Progress, skill: implementation, gate: human, writeScope: code}
```

Rules (validated by `validatePipeline`, ADR-032):
- 1–8 stages.
- `id`: kebab-case or snake_case, unique, not `backlog` / `ready` / `review` / `done`.
- `skill`: must resolve to an effective skill of artifact `stage` or `implementation`.
- `gate`: the first stage's gate must be `human`.
- `writeScope`: only `none` / `code`; no path lists, so the specification root and `.specforge/**` can never be granted (NFR-037).
- The last stage → *Review* is always automatic, and *Review* → *Done* is always the human approval; neither is configurable.
- Unknown keys are reported as issues.
- Only SpecForge writes the file: Settings → Pipeline or a template. Agent runs are denied by the built-in rule on `.specforge/**`.

### 1.9 Specification mapping file (`.specforge/mapping.yaml`, Release 4)

```yaml
# Written by the import (FR-153) or Settings → Project → Specification mapping; missing file = front matter only (`kind:`); this standard layout is the pre-fill
version: 1
artifacts:                         # glob relative to specRoot; first match wins; front-matter `kind:` always wins
  - {pattern: 01_intent/intent.md, kind: intent}
  - {pattern: 01_intent/FI-*.md, kind: feature_intent}
  - {pattern: 02_requirements/**/*.md, kind: requirements}
  - {pattern: 03_design/**/*.md, kind: design}
  - {pattern: 04_user_stories/epics/EP-*.md, kind: epic}
  - {pattern: 04_user_stories/US-*.md, kind: story}
  - {pattern: 05_test_concepts/**/*.md, kind: test_concept}
supporting: ['**/README.md', '**/backlog.md', '**/_TEMPLATE.md']   # indexed as files, no artifact
storyStatus:                       # foreign value → board position (own values need no entry)
  ready for development: ready
  in progress: in_progress
  blocked: {status: backlog, blocked: true}
write: {}                          # optional reverse override, e.g. {ready: ready for development}
sections: {dependencies: Dependencies, blockers: Blockers}   # headings (any level)
approvalDefaults: {story: approved, intent: approved, requirements: draft, design: draft}
epicFiles: {}                      # epic name → epic id, after "Create epic files" (FR-159)
```

Rules (validated by `validateMapping`, ADR-037):
- `kind` ∈ the kinds of 1.2; patterns are relative and may not leave the specification root.
- Board statuses ∈ `backlog` / `ready` / `in_progress` / `review` / `done`; `blocked: true` only with `backlog`.
- Unknown keys are reported as issues; an invalid file keeps the last valid mapping in force (like the pipeline file).
- Reverse mapping: `write[status]`, else the first `storyStatus` key mapped to that status, else the own value.
- Only SpecForge writes the file; agent runs are denied by the built-in rule on `.specforge/**`.

## 2. Database schema (SQLite)

Conventions: `TEXT` UUIDs, timestamps as ISO-8601 `TEXT` (UTC), JSON columns as `TEXT` with `json_valid` check. WAL mode, `foreign_keys=ON`. Migrations versioned (`schema_migrations`).

### 2.1 Registry and configuration

**project**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | = `.specforge/project.yaml` id |
| name | TEXT NOT NULL | |
| workspace_path | TEXT NOT NULL UNIQUE | normalised absolute path |
| spec_root | TEXT NOT NULL DEFAULT 'spec' | cached from `project.yaml` on open (Release 2, ADR-024) |
| mapping_hash | TEXT NULL | hash of `.specforge/mapping.yaml` the index was built with (Release 4, D43; NULL = no mapping file, front matter only) |
| vcs_mode | TEXT NOT NULL | `git` / `none` (last detected) |
| base_branch | TEXT | |
| created_at, last_opened_at | TEXT | |

**project_settings**
| Column | Type | Notes |
|---|---|---|
| project_id | TEXT PK FK→project | |
| concurrency_limit | INTEGER NOT NULL DEFAULT 3 | effective = 1 when vcs_mode = none |
| max_run_duration_s | INTEGER DEFAULT 3600 | |
| max_idle_s | INTEGER DEFAULT 600 | |
| worktree_root | TEXT | default `<appdata>/wt/<projectShortId>`; worktree path `<root>/<storyId>` (ADR-010) |
| branch_pattern | TEXT DEFAULT 'specforge/{storyId}' | |
| snapshot_exclusions | TEXT (JSON array) | defaults: `node_modules/**`, `.venv/**`, build dirs |
| log_retention_days | INTEGER DEFAULT 30 | |
| merge_check_interval_s | INTEGER DEFAULT 60 | periodic merge detection (FR-115) |
| setup_checklist_dismissed | INTEGER DEFAULT 0 | project setup checklist card hidden (Release 3, FR-122) |
| log_level | TEXT DEFAULT 'info' | |
| agent_overrides | TEXT (JSON AgentConfig) | |
| runtime_id | TEXT FK→agent_runtime | |

**agent_runtime**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| adapter_type | TEXT NOT NULL | `claude-code` (MVP), `mock` (tests) |
| executable_path | TEXT NOT NULL | |
| detected_version | TEXT | |
| capabilities | TEXT (JSON) | |
| default_config | TEXT (JSON AgentConfig) | runtime-specific config (secret env values as `{ "secretRef": "<key>" }`); the user-facing global agent defaults live in `app_setup.agent_defaults` |
| verified_at | TEXT | |

**permission_rule**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| scope | TEXT NOT NULL | `global` / `project` (ADR-019) |
| project_id | TEXT FK→project NULL | NULL for global rules |
| effect | TEXT | `allow` / `deny` |
| tool_name | TEXT | e.g. `Bash`, `Edit`, `*` |
| pattern | TEXT | command prefix or path glob |
| applies_to | TEXT DEFAULT 'all' | `implementation` / `chat` / `spec` / `all` (bucket per run kind, see below) |
| created_from | TEXT | `setup` / `settings` / `prompt` / `suggestion` |
| created_at | TEXT | |
Index: `(scope, project_id, tool_name)` — rule lookup on every permission request.

Run kind → `applies_to` bucket (ADR-013):

| Run kind | Bucket |
|---|---|
| implement, correct | `implementation` |
| chat | `chat` |
| clarify, generate, refine, quality_check, decision_options, analyze, feature_review, impact | `spec` |
| connection_test | none — no tools needed; no rules applied, all writes denied |

**project_rule_override** — global rules disabled per project
| Column | Type | Notes |
|---|---|---|
| project_id | TEXT FK | PK (project_id, rule_id) |
| rule_id | TEXT FK→permission_rule | |

**app_setup** (single row)
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK CHECK (id = 1) | |
| setup_state | TEXT | not_started / incomplete / complete |
| completed_steps | TEXT (JSON) | |
| runtime_ok, provider_ok, git_detected | INTEGER | last health check |
| provider_kind | TEXT | `anthropic_api_key` / `bedrock` / `vertex` / `foundry` (secrets in keychain) |
| provider_config | TEXT (JSON) | provider environment for the agent (`{env: [{name, value} \| {name, secretRef}]}`); secret values only as keychain references |
| agent_defaults | TEXT (JSON AgentConfig) | global agent defaults (model, effort, max turns, env with secret refs); kept here rather than on `agent_runtime` so they can be set before a runtime is detected (2026-10-15, US-015) |
| exec_defaults | TEXT (JSON) | max run duration, idle timeout, notifications, log retention, log level |
| last_health_check_at | TEXT | |

**UI preferences (not in SQLite)** — the colour theme (FR-117) is owned by the main process because it must be applied before the window and the core exist (ADR-023): `<userData>/ui-preferences.json` = `{ "theme": "system" | "light" | "dark" }` (default `system`; unknown or unreadable → `system`). Per-viewer conveniences such as the collapsed sidebar stay in renderer `localStorage`. Neither is domain state.

### 2.2 Workspace index (rebuildable from files)

**artifact**
| Column | Type | Notes |
|---|---|---|
| project_id | TEXT FK | |
| path | TEXT | relative path; PK (project_id, path) |
| kind | TEXT | front-matter `kind` (see 1.2) |
| approval_state | TEXT | front-matter `approval` |
| content_hash | TEXT | change detection |
| parse_state | TEXT | `valid` / `invalid` |
| parse_error | TEXT | |
| generated_by_run | TEXT FK→run NULL | |
| indexed_at | TEXT | |

**element**
| Column | Type | Notes |
|---|---|---|
| project_id | TEXT | PK (project_id, element_id) |
| element_id | TEXT | `FR-012`, `UC-004`, `US-005` … |
| type | TEXT | `fr`, `nfr`, `con`, `uc`, `adr`, `decision` (intent decisions `Dn` from the intent's decisions table, Release 4), `story`, `tc`, … |
| title | TEXT | |
| artifact_path | TEXT | FK→artifact |
| anchor | TEXT | heading anchor |
| content_hash | TEXT NULL | hash of the element's section (story/epic/feature intent: the body); a changed hash on re-index raises *Potentially impacted* flags (US-086) |
| decision_status | TEXT NULL | Release 4 (D53, migration 53): for `adr` and `decision` elements the status parsed at index time — `proposed` / `accepted` / `deprecated` / `superseded` / `unknown` (from the `**Status**` line of an ADR or the text of an intent-decision row); NULL for other types |
| decision_date | TEXT NULL | Release 4 (D53, migration 53): the date (`YYYY-MM-DD`) next to the status of an ADR (`Accepted (2026-10-13)`) or in the title of an intent-decision row; NULL when none is given |
| line | INTEGER NULL | Release 4 (D53): 1-based line of the element's heading (or table row) in the file, for *open at heading* (FR-200, FR-203) |
Index: `(project_id, artifact_path)` — re-index per file. Impact flags are **not** index columns (they would be lost on re-index of the file or *Rebuild index*); they live in `impact_flag` (2.4, ADR-025).

**trace_link**
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| project_id | TEXT | |
| artifact_path | TEXT | artifact the link was parsed from (replaced per artifact on reindex; US-020) |
| source_ref | TEXT | element id / `run:<id>` / `file:<path>` |
| target_ref | TEXT | |
| link_type | TEXT | |
| origin | TEXT | `ws` / `run` |
Indexes: `(project_id, source_ref)`, `(project_id, target_ref)` — bidirectional navigation and impact traversal.

**story** (extends element; one row per story)
| Column | Type | Notes |
|---|---|---|
| project_id, story_id | TEXT | PK; FK→element |
| epic_id | TEXT NULL | from file; FK→epic |
| feature_id | TEXT NULL | from file (`feature:`, Release 2) |
| reworks | TEXT (JSON array) | from file (`reworks:`, Release 2) |
| size | TEXT NULL | from file (`size:`) |
| board_status | TEXT | from file |
| approval_state | TEXT | from file |
| title | TEXT | from file |
| branch | TEXT | from file |
| stage_id | TEXT NULL | from file (`stage:`, Release 4); only with board_status `in_progress` |
| blocked_reason | TEXT NULL | Blocked marker (Release 4, D43): NULL = not blocked, else the reason (`''` without one); from the status mapping + blocker section or the key `blocked:`; several blocker lines newline-separated, lines that only wait for stories left out (D44, FR-161); the blocker section is not part of the story's element content hash (D45, FR-166) |
| epic_name | TEXT NULL | free `epic:` value that is no epic id (Release 4, D43; swimlane by name) |
| status_value | TEXT NULL | the status value as written in the file when it differs from board_status (Release 4; for write-back and issues; D46: on the board rows, so a dependency wait — value `blocked` without the marker — is no own Backlog value) |
| status_issue | TEXT NULL | why a foreign status value could not be mapped (Release 4; the story is shown in Backlog with this issue) |
| superseded_by | TEXT NULL (JSON array) | from file (`superseded_by:`, Release 4, D48); a non-empty list keeps the story off the board and the dependency graph |
| split_from | TEXT NULL | from file (`split_from:`, Release 4, D48) |
Indexes: `(project_id, board_status)`, `(project_id, epic_id, board_status)` — board rendering and lanes.

**story_state** (DB-only, **not** part of the rebuildable index — survives "Rebuild index"; US-007)
| Column | Type | Notes |
|---|---|---|
| project_id, story_id | TEXT | PK |
| exec_substate | TEXT | FR-021: none/queued/blocked_conflict/preparing/running/awaiting_permission/checking/failed/interrupted; `awaiting_answer` from Release 4 (FR-146) |
| board_order | REAL | fractional ordering |
| rejected_branches | TEXT (JSON array) | branches marked rejected |
| merged_at | TEXT NULL | detected via `git merge-base --is-ancestor` (FR-115) |
| authorised_at | TEXT NULL | last human move to In Progress |
| correction_feedback | TEXT NULL | review feedback of requested corrections (US-059); cleared when the correction run ends |
| correction_fresh | INTEGER (bool) NULL | the correction starts a fresh agent session on the same branch (session not resumable, FR-045) |

**epic** (extends element)
| Column | Type | Notes |
|---|---|---|
| project_id, epic_id | TEXT | PK; FK→element |
| title | TEXT | from file |
| approval_state | TEXT | from file |
| review_outcome | TEXT NULL | from file (`confirmed` / `skipped`) |
| review_decided_at | TEXT NULL | |
| feature_id | TEXT NULL | from file (Release 2) |

**epic_layout** (DB-only, survives "Rebuild index"): `project_id, epic_id` (PK), `lane_order REAL`, `colour TEXT` (auto-assigned). **epic_review_state** (DB-only, Release 2, US-104/US-105): `project_id, epic_id` (PK), `checklist TEXT` (JSON: ticked epic acceptance criteria IDs), `ai_check TEXT NULL` (JSON: run ID, status, per-criterion covered/gap with explanation and pre-filled follow-up story) — kept with the review decision; the outcome itself is in the epic file.

View `v_epic_status` computes derived status and progress from `story` (counts per board_status, size-weighted, merged flags). Index on `story(project_id, epic_id, board_status)` — lane rendering and epic progress.

**story_dependency**
| Column | Type | Notes |
|---|---|---|
| project_id | TEXT | |
| from_story | TEXT | dependent |
| to_story | TEXT | predecessor |
| type | TEXT | `blocking` / `related` |
| rationale | TEXT | |
| origin | TEXT | `user` / `agent_proposed` |
| approved | INTEGER (bool) | derived: dependent story approved (agent-proposed edges are Draft until then) |
PK `(project_id, from_story, to_story, type)`; Index `(project_id, to_story)` — find dependents when a story becomes Done.

### 2.3 Execution

**run**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT FK | |
| story_id | TEXT NULL | NULL for specification runs |
| kind | TEXT | clarify/generate/refine/quality_check/feature_review/impact/decision_options/analyze/chat/workshop/connection_test/implement/correct (identical to domain Run.kind; `workshop` from Release 3) |
| start_kind | TEXT NULL | implement / correct / retry / resume for scheduler-launched runs |
| stage_id | TEXT NULL | Release 4: pipeline stage of a stage run (Classic: `in_progress`) |
| pass_id | TEXT FK→pipeline_pass NULL | Release 4 |
| stage_seq | INTEGER NULL | Release 4: 1-based position of the stage in the pass |
| stage_transition | TEXT NULL | Release 4: `start` (first stage) / `advance` (later stage) / `return` (back to an earlier stage) |
| stage_commit | TEXT NULL | Release 4: the commit the stage run made on the story branch (`<story>: <stage>`); NULL without changes, in non-git mode and for runs outside a pass — shown and diffed by the stage timeline (US-171) |
| created_at | TEXT | row creation (queue → run); `started_at` is set when the agent starts |
| feature_id | TEXT NULL | feature runs (Release 2) |
| chat_thread_id | TEXT FK→chat_thread NULL | chat runs |
| parent_run_id | TEXT FK→run NULL | correction/resume chain |
| runtime_id | TEXT FK | |
| config_snapshot | TEXT (JSON) | effective AgentConfig (secrets as refs) |
| agent_session_id | TEXT | for resume (D5) |
| status | TEXT | preparing/running/awaiting_approval/awaiting_answer (Release 4)/completed/completed_no_result/failed/cancelled/interrupted (waiting is a `queue_entry`, not a run status) |
| failure_reason | TEXT | |
| start_trigger | TEXT | e.g. `human_move`, `queue`; Release 4: `auto_gate`, `continue_anyway`, `return_to_stage` |
| authorised_by, authorised_at | TEXT | |
| started_at, ended_at | TEXT | |
| pid | INTEGER | process registry for orphan cleanup |
| context_digest | TEXT | assembled prompt/context (FR-037) |
| last_event_seq | INTEGER | |
Indexes: `(project_id, status)` — slot counting and startup recovery; `(project_id, story_id, started_at)` — story history; `(pass_id)` — runs of a pass (handover, Release 4).

**execution_space**
| Column | Type | Notes |
|---|---|---|
| run_id | TEXT PK FK→run | correction runs reference parent's space via `shared_with_run` |
| mode | TEXT | `worktree` / `in_place` |
| branch | TEXT | |
| worktree_path | TEXT | |
| base_ref | TEXT | commit SHA the branch was created from |
| stacked_on | TEXT (JSON array) | predecessor branches |
| integration_ref | TEXT | temp merge commit (multi-predecessor) |
| snapshot_id | TEXT | non-git |
| shared_with_run | TEXT NULL | Release 4: later stage runs of a pass reference the first stage run's space |
| stage_base_ref | TEXT NULL | Release 4: commit a stage run started from (its diff and restore base; the first stage: `base_ref`) |
| cleaned_up | INTEGER | |

**run_event** (append-only, high volume)
| Column | Type | Notes |
|---|---|---|
| run_id | TEXT | PK (run_id, seq) |
| seq | INTEGER | |
| ts | TEXT | |
| type | TEXT | |
| payload | TEXT | redacted |
Indexed by PK; full-text search via FTS5 virtual table `run_event_fts(payload)` (NFR-005). Large raw output (> 64 KB per event) stored in a sidecar log file under `<appdata>/logs/<run_id>/` with a pointer.

**permission_request**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| run_id | TEXT FK | |
| tool_name | TEXT | |
| input | TEXT (JSON, redacted) | |
| cwd | TEXT | |
| outside_workspace | INTEGER | |
| requested_at | TEXT | |
| decision | TEXT NULL | |
| decided_by | TEXT | `user` / `rule:<id>` / `built_in` (built-in deny, ADR-013) / `default_deny` |
| decided_at | TEXT | |
| message | TEXT | |
Index: `(decision) WHERE decision IS NULL` (partial) — pending prompts; `(run_id)`. Rows are immutable after decision (enforced by trigger).

**run_result**
| Column | Type | Notes |
|---|---|---|
| run_id | TEXT PK FK | |
| outcome | TEXT | |
| summary | TEXT | |
| tests_run, tests_passed, tests_failed | INTEGER | |
| coverage | REAL | |
| reported_files | TEXT (JSON) | |
| computed_files | TEXT (JSON) | `[{path, change: A/M/D, additions, deletions}]` |
| open_issues | TEXT (JSON) | |
| usage | TEXT (JSON) | cost/tokens if reported (not filled: usage is read from the run's latest `usage` event, US-109) |
| dod_items | TEXT (JSON) | `[{itemId, status, note}]` — DoD item reports (Release 3, FR-129) |
| plan | TEXT NULL | plan of a planning stage (Release 4, FR-141) |
| needs_correction | INTEGER DEFAULT 0 | set when an assumption is overridden (Release 4, FR-148) |
| split_proposal | TEXT NULL (JSON) | `[{title, size, body, dependsOnParts: [index]}]` — the parts proposed by a `split` run (Release 4, FR-180); written to files only on *Keep* |
| raw_result | TEXT | original structured payload |

**review_decision**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| run_id | TEXT FK | |
| story_id | TEXT | |
| decision | TEXT | approve / request_corrections / reject |
| feedback | TEXT | |
| decided_at | TEXT | |

**queue_entry**
| Column | Type | Notes |
|---|---|---|
| project_id, story_id | TEXT | PK |
| queued_at | TEXT | |
| priority | INTEGER | 0 = correction / resume, 1 = normal (incl. retry) |
| start_kind | TEXT | implement / correct / retry / resume — all launched via the Scheduler (FR-027) |
| parent_run_id | TEXT NULL | run being corrected / retried / resumed |
| stage_id | TEXT NULL | Release 4: stage to launch (automatic gate, human move, return to stage) |
| reason | TEXT | dependency / slot / workspace / conflict (`conflict` = *Blocked (conflict)*; `workspace` = non-git mode with a write-capable chat/spec run active, FR-116b) |
| waiting_for | TEXT (JSON array) | |
Index: `(project_id, priority, queued_at)` — scheduler FIFO.

**recommendation**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| run_id | TEXT FK | |
| type | TEXT | |
| payload | TEXT (JSON) | |
| state | TEXT | open / accepted / dismissed |

**file_touch** (overlap detection, FR-070)
| Column | Type | Notes |
|---|---|---|
| project_id | TEXT | |
| story_id | TEXT | |
| run_id | TEXT | |
| path | TEXT | |
PK `(project_id, path, story_id)`; rows removed when the story's branch is merged or rejected. Index `(project_id, path)` — overlap query.

**snapshot** (non-git, FR-039)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT | |
| created_at | TEXT | |
| manifest | TEXT (JSON) | path → content hash, size, mtime |
Blobs are stored content-addressed under `<appdata>/snapshots/<project_id>/objects/<hash>` (deduplicated across snapshots).

### 2.4 Workflow, dashboard and chat

**quality_finding**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT | |
| run_id | TEXT FK→run | |
| artifact_path | TEXT | |
| element_id | TEXT NULL | |
| severity | TEXT | critical / major / minor / info |
| category | TEXT | |
| explanation | TEXT | |
| suggested_fix | TEXT | |
| state | TEXT | open / applied / dismissed |
| dismiss_reason | TEXT | |
Index: `(project_id, artifact_path, state)` — badges and pending decisions.

**decision_item**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT | |
| type | TEXT | question / assumption / adr / recommendation |
| source_ref | TEXT | artifact path#anchor or recommendation id |
| context | TEXT | |
| title | TEXT | question / assumption text, ADR heading or recommendation text |
| options | TEXT (JSON) | `[{label, description, recommended}]` (defaults for ADRs, assumptions and recommendations; proposed by a `decision_options` run otherwise) |
| options_run_id | TEXT NULL | the `decision_options` run |
| state | TEXT | open / decided / deferred / applied |
| decision | TEXT (JSON) | |
| decided_at | TEXT | |
Index: `(project_id, state)`.

**chat_thread**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT FK | |
| title | TEXT | |
| agent_session_id | TEXT | |
| created_at, last_used_at | TEXT | |
| archived | INTEGER | |
| context_paths | TEXT NULL (JSON array) | workspace-relative files attached to the thread (Release 4, FR-181: *Ask in chat* attaches the story file); added to the context of every message |
Index: `(project_id, last_used_at DESC)`.

**chat_message**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| thread_id | TEXT FK | |
| seq | INTEGER | |
| role | TEXT | user / agent |
| text | TEXT | redacted |
| run_id | TEXT FK→run NULL | agent messages reference their run (events, permissions, usage) |
| baseline_ref | TEXT NULL | (Release 2, ADR-026) workspace state before the agent turn: git — tree SHA written from a temporary index; non-git — snapshot id |
| untracked | TEXT (JSON array) | (Release 2, US-098) files an allowed write tool changed that are not tracked (ignored by Git / excluded from snapshots) |
| tool_uses | TEXT (JSON) | tool calls of the agent turn, shown collapsed (US-062) |
| recommendations | TEXT (JSON) | proposed story transitions / run starts, shown as recommendation cards only (US-062) |
| error | INTEGER | the agent could not answer (message holds the reason) |
| created_at | TEXT | |

**chat_change**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| run_id | TEXT FK | |
| thread_id | TEXT | |
| path | TEXT | |
| change_type | TEXT | A / M / D |
| before_ref | TEXT | git blob SHA or snapshot object hash |
| after_hash | TEXT | |
| is_spec | INTEGER | |
| reverted_at | TEXT NULL | |
| project_id, created_at | TEXT | (US-098) activity feed and reverts |

**impact_flag** (Release 2, FR-017/FR-071, ADR-025 — persistent workflow state, survives re-index and *Rebuild index*)
| Column | Type | Notes |
|---|---|---|
| project_id, element_id | TEXT | PK; element or story id |
| source_ref | TEXT | element / story / feature that changed |
| reason | TEXT | e.g. "acceptance criteria of US-002 changed" |
| flagged_at | TEXT | |
Row deleted when the user clears the flag; flags of IDs that no longer exist are shown as orphaned and can be cleared.

**activity** (append-only feed for the dashboard)
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| project_id | TEXT | |
| ts | TEXT | |
| type | TEXT | generated / approved / run_started / run_finished / reviewed / chat_change / … |
| ref | TEXT | element/story/run id |
| summary | TEXT | |
Index: `(project_id, ts DESC)`.

Usage (FR-090) is what the agent runtime reports as `usage` run events (input/output tokens, cost in USD); the latest one per run is the run's usage, and the run's `model` event carries provider and model (FR-057). The phase of a run (intent, requirements, design, stories, implementation, chat) follows from its kind, story and trigger (target folder) — computed by the domain function `runPhase` instead of a SQL view `v_usage_by_phase` (US-109).

### 2.5 Feature evolution (Release 2)

**feature_intent** (extends element)
| Column | Type | Notes |
|---|---|---|
| project_id, feature_id | TEXT | PK; FK→element |
| title | TEXT | |
| approval_state | TEXT | from file |
| status | TEXT | lifecycle (from file, SpecForge-managed) |
| source_idea | TEXT NULL | |
| baseline_tag | TEXT NULL | |

**feature_wizard** (resumable wizard drafts, ADR-025 — not an index table; the feature intent file exists only after *Save*)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT FK→project | |
| step | TEXT | describe / review / clarify / save |
| draft | TEXT (JSON) | entered text, details, enhanced draft, overlaps, conflicts, open questions, answers |
| session_id | TEXT NULL | `feature_review` session for multi-turn clarification |
| source_idea | TEXT NULL | |
| feature_id | TEXT NULL | set on save; row deleted when the feature intent is approved or withdrawn |
| updated_at | TEXT | |
Index `(project_id, updated_at DESC)`.

**impact_item**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id, feature_id | TEXT | |
| category | TEXT | requirement_change / … / code_area |
| target_ref | TEXT | element id, story id or path |
| reason | TEXT | |
| confidence | REAL | |
| origin | TEXT | trace / agent / user |
| confirmed | INTEGER | |
Index `(project_id, feature_id)`.

**change_set** / **change_item** — delta proposals per feature phase (produced as described in ADR-021)
| Column | Type | Notes |
|---|---|---|
| change_set.id | TEXT PK | |
| change_set.feature_id, phase, run_id, state | | phase: requirements_delta / design_delta / stories; state: open / applied / discarded |
| change_item.id, change_set_id, path, element_id, kind (new/modified/deprecated), patch, state (open/accepted/discarded) | | |

**in_flight_decision**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| story_id, feature_id, change_set_id | TEXT | |
| decision | TEXT | continue / cancel / apply_in_corrections |
| pending_feedback | TEXT NULL | apply_in_corrections for a running story: stored and pre-filled into "Request corrections" when the story reaches Review (FR-110); cleared when used |
| decided_at | TEXT | |

**feature_epic_choice** (US-093 — workflow state; the approved epic choice of a feature's *Epic & stories* phase)
| Column | Type | Notes |
|---|---|---|
| project_id, feature_id | TEXT | PK |
| mode | TEXT | `new` / `extend` |
| epic_ids | TEXT (JSON array) | the new epic's ID, or the epics to extend |
| title | TEXT NULL | title of a new epic |
| decided_at | TEXT | |
A `stories` change set holds one item per changed story/epic file (`element_id` = the story or epic ID, `before_text`/`after_text` = whole file); applying writes the file with `feature:` (new) or `Changed by FI-x.` (adjusted).

**feature_event** (US-094 — workflow state; status changes of feature intents for the activity feed)
| Column | Type | Notes |
|---|---|---|
| project_id, feature_id | TEXT | |
| status | TEXT | the new derived or user-set status (`done`, `withdrawn`, …) |
| note | TEXT NULL | e.g. "Deleted US-010; kept US-011." on withdrawal |
| at | TEXT | |
Index `(project_id, feature_id, at)`.

**idea** (index of `ideas.md`)
| Column | Type | Notes |
|---|---|---|
| project_id, idea_id | TEXT | PK |
| artifact_path | TEXT | `ideas.md` the idea was parsed from (replaced per artifact on reindex) |
| text, note, source, created_at, state, feature_id, dismiss_reason | | state: `new` / `turned_into_feature` / `merged` / `dismissed` |

**baseline** (index of Git tags created by SpecForge)
| Column | Type | Notes |
|---|---|---|
| project_id, tag | TEXT | PK |
| commit_sha, created_at | TEXT | |
| feature_ids, epic_ids | TEXT (JSON) | |
| notes | TEXT | |

Feature columns on `story` (`feature_id`, `reworks`), `epic` (`feature_id`) and `run` (`feature_id`) are listed in their tables above; trace link types add `introduces`, `changes`, `reworks`.

**artifact_revision** (non-git versioning, FR-015, Release 2)
| Column | Type | Notes |
|---|---|---|
| project_id, path, rev | | PK |
| content_hash | TEXT | blob in snapshot object store |
| created_at, run_id | | |

---

### 2.6 Skills, definition of done and intent workshop (Release 3)

**run_skill**
| Column | Type | Notes |
|---|---|---|
| run_id | TEXT FK→run | PK (run_id, artifact) |
| artifact | TEXT | artifact type of the skill |
| source | TEXT | `base` / `project` |
| mode | TEXT NULL | `extend` / `replace` (project) |
| content_hash | TEXT | SHA-256 of the effective skill text |
| base_version | TEXT | SpecForge version of the base skill |
| rules_json | TEXT (JSON) | Release 4: `[{id, text}]` snapshot of the effective rules of the version used (NFR-040) |

**check_confirmation**
| Column | Type | Notes |
|---|---|---|
| project_id | TEXT PK FK→project | one confirmed set per project |
| fingerprint | TEXT | SHA-256 of the normalised declared check list |
| commands | TEXT (JSON) | confirmed list (for display / diff on change) |
| confirmed_at | TEXT | |

**check_result**
| Column | Type | Notes |
|---|---|---|
| run_id | TEXT FK→run | PK (run_id, attempt, check_id) |
| attempt | INTEGER | 1 after the run; +1 per *Run checks now* |
| check_id | TEXT | id from the skill |
| argv | TEXT (JSON) | executed argument list |
| status | TEXT | passed / failed / timed_out / awaiting_confirmation / error |
| exit_code | INTEGER NULL | |
| measured_value | REAL NULL | value of the pass condition |
| duration_ms | INTEGER | |
| output_ref | TEXT | redacted output in the run log store |
| created_at | TEXT | |

**workshop_session**
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT FK→project | |
| intent_path | TEXT | workspace-relative; unique among non-finished sessions (partial index) |
| state | TEXT | open / paused / finished / abandoned |
| agent_session_id | TEXT NULL | resume (D5) |
| skill_hash | TEXT | effective intent skill at start |
| key_points | TEXT (JSON) | `[{id, label, coverage}]` |
| summary | TEXT | rolling summary for a resume without agent session |
| created_at, updated_at | TEXT | |

**workshop_turn**
| Column | Type | Notes |
|---|---|---|
| session_id | TEXT FK→workshop_session | PK (session_id, seq) |
| seq | INTEGER | |
| status | TEXT | running / completed / failed |
| question | TEXT (JSON) NULL | `{text, keyPointId, why, suggestions[]}`; null when the block was missing or invalid |
| answer | TEXT NULL | |
| skipped | INTEGER DEFAULT 0 | |
| run_id | TEXT FK→run NULL | |
| baseline_ref | TEXT NULL | git blob or snapshot blob of the intent file before the turn (null: file did not exist) |
| after_ref | TEXT NULL | blob after the turn (= baseline_ref when the turn did not change the file); undo compares it with the current file (three-way when edited since) |
| changed_sections | TEXT (JSON) | |
| propose_finish | INTEGER DEFAULT 0 | |
| coverage_before | TEXT (JSON) | key-point coverage before the turn; undo restores it |
| raw_answer | TEXT NULL | the agent's answer when the `specforge-workshop` block was missing or invalid |
| error | TEXT NULL | failed turn |
| reverted_at | TEXT NULL | |
| created_at | TEXT | |

### 2.7 Pipeline, agent questions and decision logs (Release 4)

**project_pipeline** (cache of the validated pipeline file; workflow state, not index)
| Column | Type | Notes |
|---|---|---|
| project_id | TEXT PK FK→project | |
| source | TEXT | `file` / `default` / `classic` (no file) |
| hash | TEXT | SHA-256 of the file content (null source: of the template) |
| pipeline_json | TEXT (JSON) | parsed pipeline as read |
| valid | INTEGER (bool) | |
| issues_json | TEXT (JSON) | `[{path, message}]` validation issues |
| last_valid_json | TEXT (JSON) | pipeline in force while the file is invalid |
| last_valid_hash | TEXT | |
| updated_at | TEXT | |

**pipeline_pass** (a story's journey from leaving *Ready* to *Review* or back to *Ready*)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| project_id | TEXT FK→project | |
| story_id | TEXT | |
| pipeline_hash | TEXT | pipeline in force when the pass started |
| stages_json | TEXT (JSON) | pinned `[{id, name}]` in order (FR-145) |
| started_at | TEXT | |
| ended_at | TEXT NULL | |
| outcome | TEXT NULL | `review` / `ready` / `cancelled` |
Index: `(project_id, story_id) WHERE ended_at IS NULL` (partial, unique) — at most one open pass per story. A correction from *Review* (return to stage) reopens the story's last pass (`ended_at` cleared); approval or rejection closes it for good.

**agent_question** (questions and assumptions, FR-146–FR-148)
| Column | Type | Notes |
|---|---|---|
| id | TEXT PK | |
| run_id | TEXT FK→run | |
| batch_id | TEXT | questions of one run within 3 s or before the batch was opened (ADR-034) |
| seq | INTEGER | order within the run |
| text | TEXT | redacted |
| why | TEXT NULL | reason given by the agent |
| rule_ids | TEXT (JSON array) | cited skill rules |
| options_json | TEXT (JSON) | `[{id, label, tradeoffs?}]` (2–4) |
| recommended_option_id | TEXT NULL | |
| allow_own | INTEGER (bool) | |
| blocking | INTEGER (bool) | 0 = assumption |
| status | TEXT | open / answered / assumed / confirmed / overridden / cancelled (run aborted) |
| answer_json | TEXT (JSON) NULL | `{optionId}` or `{text}` (redacted); for assumptions the agent's chosen option |
| override_json | TEXT (JSON) NULL | assumptions: the reviewer's override `{optionId}` or `{text}` (redacted); the agent's choice in `answer_json` is kept (US-162) |
| rationale | TEXT NULL | assumptions: the agent's rationale |
| transport | TEXT | `tool` (adapter question tool) / `block` (`specforge-question`) / `result` (assumption) |
| asked_at | TEXT | |
| answered_at | TEXT NULL | |
| answered_by | TEXT NULL | `user` (only the UI command resolves questions, NFR-037) |
Indexes: `(run_id, seq)`; `(status) WHERE status IN ('open', 'assumed')` (partial) — pending queue and card counters.

**run_decision** (decision log, FR-150)
| Column | Type | Notes |
|---|---|---|
| run_id | TEXT FK→run | PK (run_id, seq) |
| seq | INTEGER | |
| text | TEXT | what was decided |
| rule_ids | TEXT (JSON array) | cited rules |
| unknown_rule_ids | TEXT (JSON array) | cited ids not in the run's skill snapshot |
| rationale | TEXT | |
| deviation | INTEGER (bool) | declared deviation from a cited rule |
| deviation_reason | TEXT NULL | |
Rule texts are read from `run_skill.rules_json` of the same run, so later skill edits do not change the log (NFR-040).

## 3. ERD

```
project 1──1 project_settings ──n permission_rule
   │  └─n agent_runtime (via runtime_id)
   │
   ├─n artifact 1──n element ──n trace_link n── element/run/file
   │                   │
   │                   ├─1 epic 1──n story (epic_id)
   │                   └─1 story ──n story_dependency n── story
   │                         │  └─0..1 queue_entry
   │                         │
   ├─n run ──────────────────┘ (story_id)
        │ 1──1 execution_space ──0..1 snapshot
        │ 1──n run_event
        │ 1──n permission_request ──0..1 permission_rule (decided_by)
        │ 1──1 run_result
        │ 1──n review_decision
        │ 1──n recommendation
        │ 1──n file_touch
        │ 1──n quality_finding
        │ 1──n chat_change
        └─0..1 parent run

project 1──n chat_thread 1──n chat_message ──0..1 run
project 1──n decision_item · project 1──n activity
(Release 2) feature_intent 1──n change_set 1──n change_item · feature_intent 1──n impact_item · in_flight_decision n──1 story
app_setup (1 row) · permission_rule (global | project) ──n project_rule_override
(Release 3) run 1──n run_skill · run 1──n check_result · project 1──0..1 check_confirmation · project 1──n workshop_session 1──n workshop_turn ──0..1 run
(Release 4) project 1──0..1 project_pipeline · story 1──n pipeline_pass 1──n run (pass_id) · run 1──n agent_question · run 1──n run_decision
```

## 4. Domain ↔ data mapping

| Domain entity | Table(s) | Source of truth |
|---|---|---|
| Project | project, `.specforge/project.yaml` | DB registry + WS id |
| ProjectSettings | project_settings, permission_rule, `.specforge/instructions.md` | DB / WS |
| AgentRuntime, AgentConfig | agent_runtime, JSON columns | DB (secrets: OS keychain) |
| Artifact, ArtifactElement, TraceLink | artifact, element, trace_link | WS (DB = index) |
| Story, StoryDependency | story, story_dependency | WS (DB = index + exec_substate, order, rejected branches, merged_at) |
| Epic | epic, `v_epic_status` | WS (DB = index + lane order, colour, review checklist / AI check run; status derived) |
| Run, RunEvent, RunResult, ExecutionSpace | run, run_event, run_result, execution_space | DB |
| PermissionRequest, PermissionRule | permission_request, permission_rule | DB |
| ReviewDecision | review_decision (+ story status in WS) | DB / WS |
| QueueEntry, Recommendation | queue_entry, recommendation | DB |
| PendingDecision | SQL view `v_pending_decision` | derived |
| AppSetup | app_setup | DB |
| PhaseStatus, NextStep | computed (ADR-017) | derived |
| QualityFinding | quality_finding | DB |
| DecisionItem | decision_item (decisions written back to WS) | DB / WS |
| ChatThread, ChatChange | chat_thread, chat_message, chat_change | DB |
| UsageRecord | `usage` / `model` run events, `runPhase` (domain) | DB |
| FeatureIntent | feature_intent (+ FI file), feature_wizard (draft before save) | WS (DB = index); wizard draft DB |
| ArtifactElement.impactFlag | impact_flag | DB (workflow state, ADR-025) |
| ImpactItem, InFlightDecision | impact_item, in_flight_decision | DB |
| ChangeSet, ChangeItem | change_set, change_item (accepted items applied to WS files) | DB → WS |
| Idea | idea (+ `ideas.md`) | WS → DB |
| Baseline | baseline (+ Git tag) | Git → DB |
| Skill | `.specforge/skills/**/SKILL.md`; base skills bundled | WS / application |
| RunSkillUse | run_skill | DB |
| CheckConfirmation, CheckResult | check_confirmation, check_result | DB |
| DodItemReport | run_result.dod_items | DB |
| WorkshopSession, WorkshopTurn | workshop_session, workshop_turn | DB (workflow state, ADR-025) |
| SetupChecklist | computed (ADR-017) + project_settings.setup_checklist_dismissed | derived |
| Pipeline, Stage | `.specforge/pipeline.yaml`; project_pipeline (cache, last valid) | WS (DB = cache) |
| PipelinePass | pipeline_pass | DB (workflow state, ADR-025) |
| Story.stage | `stage:` front matter; story.stage_id (index) | WS |
| Story.supersededBy / splitFrom | `superseded_by:` / `split_from:` front matter; story.superseded_by / split_from (index) | WS |
| AgentQuestion (incl. assumptions) | agent_question | DB |
| RunDecision | run_decision; rule texts from run_skill.rules_json | DB |
| SpecificationMapping | `.specforge/mapping.yaml`; project.mapping_hash | WS (DB = change detection) |

## 5. Migration notes

No predecessor system — no data migration. Schema evolution via numbered SQL migrations run at startup inside a transaction; the workspace index tables can be dropped and rebuilt at any time (`Rebuild index` command). Front-matter carries `specforge: <schemaVersion>`; older files are upgraded lazily on write.

**Release 2 migrations** (R1 databases upgrade in place): add `project.spec_root` (default `spec`; `project.yaml` without `specRoot` means `spec`); drop the index columns `element.impact_flag` / `impact_source` (R1 never set them persistently — flags start empty) and add `element.content_hash`; create `impact_flag`, `feature_wizard`, `chat_change`, `chat_message.baseline_ref`, `impact_item`, `change_set`, `change_item`, `in_flight_decision`, `feature_epic_choice`, `feature_event`, `baseline`, `epic_review_state`, `artifact_revision`, `decision_item` and the index tables `feature_intent` / `idea`; add `feature_id` / `reworks` to the index tables (filled by the next indexing). Workflow-state tables (`impact_flag`, `feature_wizard`, `impact_item`, `change_*`, `in_flight_decision`, `feature_epic_choice`, `feature_event`, `baseline`, `epic_review_state`, `artifact_revision`, `decision_item`) are never touched by *Rebuild index*.

**Release 3 migrations**: create `run_skill`, `check_confirmation`, `check_result`, `workshop_session`, `workshop_turn`; add `run_result.dod_items` and `project_settings.setup_checklist_dismissed`. All are workflow/execution state and never touched by *Rebuild index*.

**Release 4 migrations** (after migration 41 `artifact_file_stamp`; numbered in the delivery order of D42): **42 `run_skill_rules`** — add `run_skill.rules_json` (US-149). **43 `run_decision`** — create `run_decision` (US-151). **44 `agent_question`** — create `agent_question`; extend the `run.status` and `story_state.exec_substate` checks by `awaiting_answer` (SQLite: table rebuild of the check constraint inside the migration transaction) (US-156). **45 `assumption_review`** — add `agent_question.override_json` and `run_result.needs_correction` (US-162). **46 `story_stage`** — add the index column `story.stage_id` (US-164; also in the rebuild DDL). **47 `project_pipeline`** — create `project_pipeline` (US-165). **48 `pipeline`** — create `pipeline_pass` (partial unique index `pipeline_pass_open`); add `run.stage_id`, `run.pass_id`, `run.stage_seq`, `run.stage_transition` (index `run_pass`), `queue_entry.stage_id`, `queue_entry.stage_transition`, `run_result.plan`, `execution_space.stage_base_ref` (US-166). **49 `stage_commit`** — add `run.stage_commit` (US-171). Existing runs keep `stage_id` NULL and are shown as Classic (`in_progress`); no `pipeline_pass` rows are back-filled — stories in flight at the upgrade finish their current run as Classic. `project.yaml` files without `createdWith` are treated as pre-R4 (Classic pipeline); SpecForge writes `createdWith` only when creating or adopting a project, as the release marker `R4` (format `R<n>`; a missing, earlier or unrecognised marker means Classic). All new tables are workflow/execution state and never touched by *Rebuild index*; `story.stage_id` is index data refilled from the files. **50 `specification_mapping`** (D43) — add `project.mapping_hash`, `story.blocked_reason` (NULL = not blocked; `''` = blocked without reason), `story.epic_name`, `story.status_value` and `story.status_issue`; the index is rebuilt (US-177). **51 `story_hash_without_blockers`** (D45) — `element.content_hash = NULL` for story elements: story hashes no longer include the blocker section, and the next index stores the new hash without reporting a change (no impact flags caused by the upgrade, US-193). **52 `story_details`** (D48) — add `story.superseded_by`, `story.split_from` (index columns, refilled from the files by the next index), `run_result.split_proposal` and `chat_thread.context_paths`. **53 `decision_register`** (D53) — add `element.decision_status`, `element.decision_date` and `element.line` (index columns; the index is rebuilt so ADRs get their status and every element its line, and intent decisions `Dn` become elements of type `decision`).
