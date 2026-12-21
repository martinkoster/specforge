# SpecForge — Domain Model

**Last updated:** 2026-12-17

Persistence column: **WS** = stored in workspace Markdown/YAML (source of truth, D2); **DB** = stored in the local database; **WS→DB** = workspace is source of truth, DB holds a rebuildable index.

## Overview

```
                        ┌──────────────┐
                        │ AgentRuntime │ (global config)
                        └──────┬───────┘
                               │ used by
┌─────────┐ 1   n ┌────────────┴───┐
│ Project │───────│ ProjectSettings│ (instructions, limits, rules, overrides)
└────┬────┘       └────────────────┘
     │ 1
     │ n                 n ┌──────────────┐ n
     ├───────────────────│ Artifact     │───────┐ contains
     │                   │ (Intent,     │       │
     │                   │ Requirements,│   ┌───┴──────────────┐
     │                   │ Design, ADR, │   │ ArtifactElement  │ (FR-001, NFR-003, ADR-002, …)
     │                   │ TestConcept) │   └───┬──────────────┘
     │                   └──────────────┘       │ n  TraceLink  n (any element/story/run ↔ any)
     │ n                                        │
     ├──────────────┐ n   0..1 ┌────────┐        │
     │ Story        │──────────│ Epic   │────────┤ addresses (TraceLink)
     │              │ belongs  │ EP-001 │        │
     │              │ to       └────────┘        │
     │              │───────────────────────────┘ implements (TraceLink)
     │ (US-001)     │◄────┐
     └──┬───────┬───┘     │ StoryDependency (blocking | related)
        │ 1     └─────────┘
        │ n
     ┌──┴─────────┐ 1   n ┌──────────────────┐
     │ Run        │───────│ RunEvent         │ (output, tool use, status change)
     │            │───────│ PermissionRequest│──── decided by ─── PermissionRule (optional)
     │            │ 1   1 │ RunResult        │
     │            │ 1   1 │ ExecutionSpace   │ (branch+worktree | snapshot)
     └──┬─────────┘       └──────────────────┘
        │ 1  n
     ┌──┴──────────┐
     │ ReviewDecision │ (approve | corrections | reject)
     └─────────────┘

  QueueEntry (Story waiting to start) · PendingDecision (derived view) · Recommendation (from agent)
  AppSetup (global) · PermissionRule (global | project) · PhaseStatus (derived) · QualityFinding · DecisionItem
  ChatThread 1──n Run(kind=chat) 1──n ChatChange
  (Release 2) Idea ──0..1 FeatureIntent 1──n ImpactItem · FeatureIntent ──introduces/changes── ArtifactElement
  (Release 2) FeatureIntent 1──n ChangeSet 1──n ChangeItem · FeatureIntent 1──n Epic · Story ──reworks── Story(Done) · Baseline (git tag) ──n FeatureIntent
  (Release 4) Project 1──1 Pipeline 1──n Stage ──skill── Skill(artifact=stage) 1──n SkillRule
  (Release 4) Story 1──n PipelinePass 1──n Run(stage) 1──n AgentQuestion (blocking | assumption) · Run 1──n RunDecision ──cites── SkillRule
```

---

## Project
**Description**: A software project managed by SpecForge, bound to one local workspace folder.
**Key Attributes**: id (UUID), name (string), workspacePath (path), specRoot (relative path, default `spec`, D27), vcsMode (`git` | `none`), baseBranch (string, git), createdAt, lastOpenedAt.
**Persistence**: DB (registry) + WS `.specforge/project.yaml` (id, name, conventions version, specRoot).
**Business Rules**:
- A workspace path belongs to at most one registered project.
- vcsMode is re-detected on every open; switching to `none` forces concurrency limit 1 (D12).
- Removing a project never deletes workspace files.
- specRoot is set at creation (default `spec`; chosen during adoption, FR-079) and fixed afterwards; it is relative, inside the workspace and outside `.specforge/`. All artifact paths are relative to it.
- (Release 2) An adopted workspace is a repository root or not under version control.
**Relationships**: Has one ProjectSettings; has many Artifacts, Stories, Runs.

## ProjectSettings
**Description**: Project-level configuration.
**Key Attributes**: instructions (markdown), conventions (markdown), concurrencyLimit (int, default 3), maxRunDuration (duration), maxIdleTime (duration), worktreeRoot (path), branchPattern (string, default `specforge/{storyId}`), snapshotExclusions (glob[]), logRetentionDays (int), logLevel, agentOverrides (AgentConfig).
**Persistence**: instructions/conventions in WS (`.specforge/instructions.md`); remaining values in DB.
**Business Rules**:
- concurrencyLimit ≥ 1; effective limit = 1 if vcsMode = `none`.
- Secret environment values are referenced by key; values live in the OS credential store.
**Relationships**: Belongs to Project; has many PermissionRules.

## AgentRuntime
**Description**: An installed coding-agent runtime available to SpecForge (MVP: Claude Code).
**Key Attributes**: id, adapterType (`claude-code`), executablePath, detectedVersion, capabilities (models[], supportsResume, supportsPermissionRelay, supportsStructuredOutput), defaultConfig (AgentConfig), boundaryNotice (text).
**Persistence**: DB.
**Business Rules**:
- A runtime must be verified (executable runs, version ≥ minimum) before it can be used.
**Relationships**: Used by many Runs.

## AgentConfig (value object)
**Key Attributes**: model?, effort/params (map), allowedTools[], disallowedTools[], env (map of plain values or secret refs), extraArgs[] (validated allow-list).

## Artifact
**Description**: A specification document in the workspace.
**Key Attributes**: path (relative), kind (`intent` | `feature_intent` | `idea_inbox` | `requirements` | `design` | `adr` | `epic` | `story` | `test_concept` | `other`), approvalState (`draft` | `approved`), approvedAt?, generatedByRunId?, contentHash, parseState (`valid` | `invalid`), parseError?.
**Persistence**: WS (front-matter: `approval`, `approved_at`, `generated_by` — `approval` in all kinds; `status` only for story board state and feature-intent lifecycle) → DB index.
**Business Rules**:
- Any AI-made change sets approvalState to `draft` (FR-013).
- Only a User action sets `approved`.
- Invalid files keep their last valid indexed state.
**Relationships**: Has many ArtifactElements.

## ArtifactElement
**Description**: An identified element within an artifact: requirement, NFR, constraint, use case, component, ADR, test scenario.
**Key Attributes**: elementId (string, e.g. `FR-012`; unique per project), type, title, artifactPath, anchor, impactFlag (bool), impactSource?.
**Persistence**: WS → DB index; impactFlag / impactSource in DB workflow state (`impact_flag`, ADR-025), not in the index.
**Business Rules**:
- elementId is stable; renumbering is not allowed (deprecate instead).
- impactFlag is set when an upstream linked element changes; cleared only by User; it survives edits of the element's file and *Rebuild index*.
**Relationships**: Belongs to Artifact; participates in many TraceLinks.

## Story
**Description**: An implementable work item with acceptance criteria; a card on the Kanban board.
**Key Attributes**: storyId (e.g. `US-007`), epicId?, featureId?, reworks (storyId[]), title, description, acceptanceCriteria[], size?, boardStatus (`backlog` | `ready` | `in_progress` | `review` | `done`; from R4 `in_progress` means "in a work stage of the pipeline"), stageId? (Release 4: the current work stage, set exactly while `in_progress`), execSubState (`none` | `queued` | `blocked_conflict` | `preparing` | `running` | `awaiting_approval` | `awaiting_answer` (Release 4) | `checking` (Release 3) | `stage_done` (Release 4: a non-last stage completed and the next stage waits for a person — human gate; no run slot held) | `failed` | `interrupted`; FR-021 In Progress sub-states, `awaiting_approval` displayed as "Awaiting permission", `awaiting_answer` as "Awaiting answer"), approvalState, dependsOn (storyId[]), relatedTo (storyId[]), branch?, mergedAt?, rejectedBranches[], boardOrder (int), impactFlag, blocked? (Release 4, D43: the Blocked marker with its reason), epicName? (Release 4: a free `epic:` value that is no epic id), supersededBy (storyId[], Release 4, D48: the parts a split replaced this story with), splitFrom? (Release 4, D48: the story this one was split from), sections (derived: the Markdown sections of the body with their headings, the unit of drawer edits).
**Persistence**: WS story file front-matter for storyId, title, status, stage (Release 4; only while status is `in_progress`), approval, size, epic, feature, reworks, depends_on, related_to, requirement links, branch, superseded_by / split_from (Release 4); DB for stageId (index cache `story.stage_id` of the front-matter `stage`), execSubState, boardOrder, rejectedBranches, mergedAt (derived, FR-115). Read only from the main workspace — run worktrees are never indexed (FR-116a).
**Business Rules**:
- Transitions per FR-021; `ready` requires approvalState = `approved` (artifact approval; there is no separate story approval).
- Only a User can set `ready`, `in_progress` (from ready), `done`, and the review outcomes; only the Scheduler sets `review` (run completed) and execSubState changes.
- In Progress sub-state exits (FR-021): Queued → Running (system); Queued / Blocked → Ready (user: remove from queue); Blocked → Queued (user: *Re-check* → `ConflictResolved`); Running / Awaiting → Review (system: completed) or → Failed (system); Failed / Interrupted → Running (user: Retry / Resume, via Scheduler); Failed / Interrupted / Running / Awaiting → Ready (user: Cancel / Discard). No system-initiated Review → In Progress.
- An agent writing `status` in a story file is rejected (FR-023).
- (Release 4) Stage moves follow the pinned stage list of the story's open PipelinePass: Ready → first stage (user only); stage → next stage (user for gate `human`, system for gate `auto` after success, user via *Continue anyway* after a failed condition); last stage → Review (system); Review → chosen stage (user: *Request corrections*, FR-144); any stage → Ready (user: cancel / discard / *Back to Ready*). `awaiting_answer` is entered from `running` (blocking question) and left to `running` (answer) or Ready (cancel); it pauses timeouts like `awaiting_approval`. An agent can never move a story between stages (NFR-037).
- A story may start only if every `dependsOn` story is `done` (D11).
- (Release 4, D43) A story with the Blocked marker stays in `backlog` and cannot be moved to `ready` until a User clears the marker; the marker comes from the status mapping (e.g. `status: blocked` → backlog + blocked) or the own-format key `blocked:`; its reason is the blocker section's text without the lines that only wait for stories (D44: a story with no other line is not blocked; *Clear blocked* may also remove the section on the User's explicit choice; D45: without an own Backlog status value *Clear blocked* offers *Move to Ready* (pre-selected) or *Keep in Backlog*; the blocker section does not count for the story's content hash, so it never flags impact; status writes of imported stories also update the story's row and the status counts in the specification's index tables). Dependencies may also come from the mapping's dependencies section; front-matter `depends_on` wins.
- (Release 4, D48) A User may edit a story's content (a section or the title) only while it is in `backlog` or `ready`; In Progress, Review and Done stories are read-only (Done: rework stories, FR-109). A manual edit keeps approvalState; a kept AI change sets it to `draft`, and because `ready` requires `approved`, a kept AI change of a Ready story moves it to `backlog` in the same write — only after the User confirmed it.
- (Release 4, D48) **Split**: a User keeps a split proposal of a `backlog` / `ready` story → the parts are new Stories (next free ids, `draft`, `backlog`, the original's epic and dependencies plus the dependencies among the parts, `splitFrom` = original); the original gets `supersededBy` = the parts, is no longer a board card, cannot be moved or started and is never deleted or renumbered; every story that depended on the original depends on all parts. A superseded story is no dependency target for new links.
**Relationships**: Has many Runs; has many StoryDependencies (out/in); has many TraceLinks to ArtifactElements.

## Epic
**Description**: A group of user stories that together form a bigger feature (D21). Planning and tracking unit — never executed by agents.
**Key Attributes**: epicId (e.g. `EP-001`), title, goal, businessValue, requirements[] (element IDs), acceptanceCriteria[], scopeNotes, approvalState, laneOrder (int), colour, derivedStatus (`not_started` | `in_progress` | `ready_for_review` | `done` | `merged`), progress (doneCount/total, size-weighted), epicReview? ({decidedAt, outcome: confirmed | skipped, checklist[], aiCheckRunId?}).
**Persistence**: WS (epic file, front-matter: id, title, approval, requirements, epic review outcome + decidedAt) → DB index; laneOrder, colour, review checklist, aiCheckRunId in DB; derivedStatus computed.
**Business Rules**:
- A story belongs to at most one epic; stories without an epic are allowed.
- derivedStatus: not_started if no story beyond Ready; in_progress if any story In Progress/Review/Done and not all Done; ready_for_review if all Done and no review outcome; done after review confirmed or skipped; merged when done and all story branches merged (merge detection, FR-115). Adding a story to an epic whose review outcome is confirmed/skipped clears the stored epic review outcome and the epic returns to in_progress.
- Epic dependencies are derived: EP-B depends on EP-A iff ∃ blocking dependency from a story of EP-B to a story of EP-A.
- An epic is never moved on the board and has no runs of its own (except quality-check runs).
**Relationships**: Has many Stories; has many TraceLinks to requirement elements.

## FeatureIntent (Release 2)
**Description**: A delta intent describing a new feature or change for an existing project (D22), stored beside the main intent.
**Key Attributes**: featureId (`FI-xxx`), title, problem, goal, scopeIn[], scopeOut[], successCriteria[], constraints[], assumptions[], clarifiedDecisions[], relatedEpics[], relatedRequirements[], priority?, status (`draft` | `approved` | `in_delivery` | `done` | `withdrawn`), sourceIdeaId?, impactList (confirmed ImpactItems), baselineTag?.
**Persistence**: WS (`spec/01_intent/FI-xxx-<slug>.md`) → DB index; wizard draft (`feature_wizard`, exists before the file) and impact list in DB (ADR-025).
**Business Rules**:
- `in_delivery` once any delta change or story linked to it exists; `done` when all stories linked to it (`feature: FI-xxx`) are Done; `withdrawn` only by the user and terminal.
- On withdraw: open ChangeSets are discarded; already-applied delta changes stay (the user may deprecate them manually); linked not-started stories are flagged for a user decision (keep / delete).
- Elements created/changed for the feature carry `feature: FI-xxx` and trace links `introduces` / `changes`.
- Delta changes never renumber or delete elements; removals are deprecations.
**Relationships**: Has many ImpactItems and ChangeSets; introduces/changes many ArtifactElements; has one or more Epics; may originate from an Idea.

## ChangeSet (Release 2)
**Description**: A delta proposal produced by one feature delta run for one phase (FR-107).
**Key Attributes**: changeSetId, featureId, phase (`requirements_delta` | `design_delta` | `stories`), runId, state (`open` | `applied` | `discarded`).
**Persistence**: DB; accepted items are applied to WS files.
**Business Rules**: Produced by diffing the run's scratch copy of the target folder against the current files (ADR-021); applying first runs the in-flight check; withdrawn feature → open change sets discarded.
**Relationships**: Belongs to FeatureIntent; has many ChangeItems; produced by one Run.

## ChangeItem (Release 2)
**Key Attributes**: changeItemId, changeSetId, path, elementId, kind (`new` | `modified` | `deprecated`), patch, state (`open` | `accepted` | `discarded`).
**Business Rules**: Applied with optimistic concurrency on the target file; a stale item must be regenerated; IDs never renumbered.

## ImpactItem (Release 2)
**Key Attributes**: featureId, category (`requirement_change` | `requirement_deprecate` | `requirement_add` | `design` | `adr` | `epic_extend` | `epic_new` | `story_adjust` | `story_in_flight` | `story_rework` | `code_area`), targetRef, reason, confidence, origin (`trace` | `agent` | `user`), confirmed (bool).

## InFlightDecision (Release 2)
**Key Attributes**: storyId, featureId, changeSetId, decision (`continue` | `cancel` | `apply_in_corrections`), pendingFeedback?, decidedAt.
**Business Rules**: `apply_in_corrections` for a story in Review pre-fills the correction feedback (user confirms); for a running story the feedback is stored as pendingFeedback and pre-filled into *Request corrections* when the story reaches Review. The user always triggers the correction.

## Idea (Release 2)
**Key Attributes**: ideaId, text, note?, source (`dashboard` | `chat` | `shortcut`), createdAt, state (`open` | `turned_into_feature` | `merged` | `dismissed`), featureId?, dismissReason?.
**Persistence**: WS (`spec/01_intent/ideas.md`, one entry per idea with ID) → DB index.

## Baseline (Release 2)
**Key Attributes**: tag, commit, createdAt, featureIds[], epicIds[], notes.
**Persistence**: Git annotated tag (source of truth) → DB index.

## StoryDependency
**Description**: Directed relationship between two stories.
**Key Attributes**: fromStoryId (dependent), toStoryId (predecessor), type (`blocking` | `related`), rationale?, origin (`user` | `agent_proposed`), approved (bool).
**Persistence**: WS (front-matter of the dependent story) → DB index.
**Business Rules**:
- No self-dependencies; the graph of `blocking` edges must be acyclic.
- `related` is symmetric for display, stored once.
- Agent-proposed dependencies are Draft until the story is approved.
**Relationships**: Connects two Stories.

## TraceLink
**Description**: A navigable relationship used for traceability and impact analysis.
**Key Attributes**: sourceRef, targetRef (element, story, run, or file), linkType (`derives_from` | `implements` | `addresses` | `decided_by` | `verifies` | `changed_file`), origin (`ws` | `run`).
**Persistence**: WS-declared links (IDs referenced in artifacts) → DB index; run-derived links (story ↔ changed file) in DB.
**Business Rules**:
- Links referencing unknown IDs are reported as validation issues.

## Run
**Description**: One execution of an agent — either a specification run or an implementation run (including correction rounds).
**Key Attributes**: runId (UUID), projectId, storyId? (implementation), chatThreadId? (chat), featureId? (feature runs), kind (`clarify` | `generate` | `refine` | `quality_check` | `feature_review` | `impact` | `decision_options` | `analyze` | `chat` | `workshop` (Release 3) | `connection_test` | `implement` | `correct`; from R4 every story run is a stage run of kind `implement` or `correct`), stageId?, passId? and stageSeq? (Release 4: the stage, pipeline pass and position of a stage run), transition? (Release 4: `<from>→<stage>`), parentRunId? (for correction rounds/resume), runtimeId, configSnapshot (AgentConfig), agentSessionId?, status (`preparing` | `running` | `awaiting_approval` | `awaiting_answer` (Release 4) | `completed` | `completed_no_result` | `failed` | `cancelled` | `interrupted`), failureReason?, startTrigger (`user_move` | `queue:<event>` | `retry` | `resume` | `correction`), authorisedBy, authorisedAt, startedAt, endedAt, pid?, contextDigest (assembled prompt, stored).
**Persistence**: DB (continuously written).
**Business Rules**:
- At most `effectiveConcurrencyLimit` implementation, correction, retry and resume runs per project in status `preparing | running | awaiting_approval`; all of them are started via the Scheduler (corrections/resumes first, then FIFO). Failed, interrupted and cancelled runs free their slot (FR-027).
- Spec, chat, quality_check, impact, feature_review, analyze, decision_options and connection_test runs do not count towards the limit (they are user-attended), but are subject to permission relay.
- Waiting to start is modelled by QueueEntry, not by a run status.
- Time in `awaiting_approval` or `awaiting_answer` pauses both the idle and the max-duration timeout (FR-042, FR-146).
- (Release 4) Every stage run uses a fresh agent session (corrections resume the stage's session where possible) and the stage skill of its transition; all stage runs of one pass share the story's ExecutionSpace.
- Status transitions are monotonic towards a terminal state; terminal states: completed*, failed, cancelled, interrupted.
- On startup, non-terminal runs become `interrupted`.
**Relationships**: Belongs to Project (and Story, and from R4 a PipelinePass); has many RunEvents, PermissionRequests, AgentQuestions (R4) and RunDecisions (R4); has one RunResult; has one ExecutionSpace; has many ReviewDecisions.

## ExecutionSpace
**Description**: Where a run executes.
**Key Attributes**: mode (`worktree` | `in_place`), branch?, worktreePath?, baseRef (commit SHA), stackedOn (branch[]), integrationRef? (temporary merge commit), snapshotId? (non-git), cleanedUp (bool).
**Persistence**: DB; snapshots in app data dir.
**Business Rules**:
- Each concurrent implementation run has its own worktree.
- A correction round reuses the parent run's ExecutionSpace.

## RunEvent
**Description**: An item of the run's stream.
**Key Attributes**: runId, seq (int), ts, type (`output` | `tool_use` | `tool_result` | `status` | `system` | `error`), payload (redacted JSON/text).
**Persistence**: DB (append-only).
**Business Rules**: Secret values are redacted before persistence (NFR-006).

## PermissionRequest
**Description**: A request from an agent to perform an action needing approval.
**Key Attributes**: requestId, runId, toolName, input (JSON, redacted), cwd, outsideWorkspace (bool), requestedAt, decision (`allow` | `deny` | null), decidedBy (`user` | `rule:<id>` | `default_deny`), decidedAt, message?.
**Persistence**: DB (immutable after decision; NFR-012).
**Business Rules**:
- Undecided requests block only their run.
- outsideWorkspace requests can never be decided by a rule.
- No prompt timeout; dismissal or shutdown → deny (`default_deny`).

## PermissionRule
**Description**: Auto-decision rule, either global default (set in setup, inherited by all projects) or project-specific.
**Key Attributes**: ruleId, scope (`global` | `project`), projectId? (project scope), effect (`allow` | `deny`), toolName, pattern (e.g. command prefix `npm test`, path glob), appliesTo (`implementation` | `chat` | `spec` | `all`), createdFrom (`setup` | `settings` | `prompt` | `suggestion`), disabledInProject (bool, for global rules overridden per project), createdAt.
**Persistence**: DB.
**Business Rules**: effective rules = global rules (minus those disabled in the project) + project rules; deny rules win over allow rules; default with no match = relay to user; outside-workspace actions are never rule-decided.

## AppSetup
**Description**: Global installation state and defaults.
**Key Attributes**: setupState (`not_started` | `incomplete` | `complete`), completedSteps[], runtimeOk, providerOk, gitDetected, defaults (concurrency, timeouts, notifications, logRetention), lastHealthCheckAt.
**Persistence**: DB (app scope).
**Business Rules**: `mode = full` only if runtimeOk ∧ providerOk; otherwise `limited` (AI functions disabled). Health check re-evaluates on start and on demand.

## PhaseStatus (derived)
**Description**: Status of a guided phase (intent, requirements, design, stories, kanban) for a project.
**Key Attributes**: phase, state (`not_started` | `in_progress` | `awaiting_approval` | `approved` | `impacted`), artifacts[], recommended (bool).
**Business Rules**: Exists at project level (initial delivery; switches to *maintenance* when all initial epics are Done) and per FeatureIntent (phases: feature_intent, impact, requirements_delta, design_delta, epic_stories, kanban, epic_review). Derived from artifact approval states and impact flags: no artifacts → not_started; any Draft → awaiting_approval (in_progress while a generation run is active); all Approved → approved; any impact flag → impacted. `kanban` is available when ≥ 1 story exists. Current phase = first phase not approved (soft gate — any phase may be opened).

## QualityFinding
**Description**: A finding from an AI quality check on an artifact.
**Key Attributes**: findingId, runId, artifactPath, elementId?, severity (`critical` | `major` | `minor` | `info`), category (e.g. ambiguity, testability, coverage, consistency, INVEST), explanation, suggestedFix?, state (`open` | `applied` | `dismissed`), dismissReason?.
**Persistence**: DB.

## DecisionItem
**Description**: An open item for decision review: open question, assumption, proposed ADR, or agent recommendation.
**Key Attributes**: itemId, source (artifact path + anchor, or recommendationId), type (`question` | `assumption` | `adr` | `recommendation`), context, options[] ({label, description, recommended}), state (`open` | `decided` | `deferred`), decision?, decidedAt?.
**Persistence**: DB (collected from artifacts; decisions written back to artifacts on acceptance).

## ChatThread
**Description**: A resumable conversation with the project agent.
**Key Attributes**: threadId, projectId, title, createdAt, lastUsedAt, agentSessionId, messages (ordered), archived (bool).
**Persistence**: DB; each user message starts a `chat` Run (resuming the session); message ↔ run linkage.
**Business Rules**: chat runs never change story status or start implementation runs; in Release 1 the chat is read-only (all write requests denied by policy with explanation, FR-089); from Release 2 (FR-091) writes follow PermissionPolicy with `appliesTo ∈ {chat, all}`; in non-git mode writes are denied while an implementation run is active (FR-116b).

## ChatChange (Release 2)
**Description**: A file change produced by a chat message.
**Key Attributes**: changeId, runId, threadId, path, changeType (A/M/D), beforeRef (git blob or snapshot blob), afterHash, revertedAt?.
**Persistence**: DB (+ blob store for non-git before-content).
**Business Rules**: revert restores `beforeRef`; spec paths set artifact Draft and trigger impact analysis.

## UsageRecord (value object on Run, Release 2)
**Key Attributes**: inputTokens?, outputTokens?, cacheTokens?, costUsd?, reportedBy (runtime), phase (derived from run kind/story).

## RunResult
**Description**: Structured outcome reported by the agent and validated by SpecForge.
**Key Attributes**: outcome (`success` | `partial` | `failure`), summary, testsRun, testsPassed, testsFailed, coverage?, changedFiles[] (as reported), openIssues[], recommendations[] (e.g. dependency suggestions), computedChangedFiles[] (from git/snapshot diff — authoritative), costUsage? (if adapter reports), dodItems[] (Release 3), decisions[] (Release 4, → RunDecision), assumptions[] (Release 4, → AgentQuestion with status `assumed`), plan? (Release 4, planning stages such as *Design*), needsCorrection (Release 4: an assumption was overridden).
**Persistence**: DB.

## ReviewDecision
**Description**: The human outcome of a review.
**Key Attributes**: runId, storyId, decision (`approve` | `request_corrections` | `reject`), feedback?, decidedAt.
**Persistence**: DB; approve/reject also reflected in story front-matter (status).

## QueueEntry
**Description**: A story authorised for execution but not yet started.
**Key Attributes**: storyId, queuedAt (= human authorisation time), startKind (`implement` | `correct` | `retry` | `resume`), stageId? (Release 4: the stage to run), trigger (Release 4: `human` | `auto_gate` | `continue_anyway`), reason (`dependency` | `slot` | `workspace` | `conflict`), waitingFor (storyId[]), priority (`normal` | `correction`).
**Persistence**: DB.
**Business Rules**: FIFO by queuedAt within priority; `correction` (corrections, resumes) before `normal`. `workspace` = non-git mode while a write-capable chat or specification run is active (FR-116b); `conflict` = *Blocked (conflict)*, left only by the user's *Re-check* (`ConflictResolved`) or removal from the queue.

## Recommendation
**Description**: A suggestion produced by an agent (dependency, status transition, follow-up).
**Key Attributes**: id, runId, type (`add_dependency` | `ready_suggestion` | `other`), payload, state (`open` | `accepted` | `dismissed`).
**Business Rules**: Never applied automatically.

## PendingDecision (derived)
**Description**: Read model aggregating everything awaiting the user: open PermissionRequests, stories in Review, failed/interrupted runs, blocked queue entries, open Recommendations, impact flags, unapproved generated artifacts, open critical/major QualityFindings, open DecisionItems, approved-but-unmerged branches (from merge detection, FR-115); from R4 open AgentQuestion batches (one item per batch, FR-147) and stories waiting at a human gate or a failed automatic gate.

## NextStep (derived)
**Description**: The single recommended next action shown on the dashboard.
**Key Attributes**: code, label, target (screen/action), reason.
**Business Rules**: evaluated by fixed priority: (1) setup incomplete; (2) pending permission requests (from R4 also open blocking agent questions: "Answer 2 questions for US-012"); (3) failed/interrupted runs; (4) stories in Review; (5) blocked queue (conflict); (5b) epics ready for epic review; (5c) in-flight decisions pending; (6) current phase action (D45: earlier phases without artifacts are skipped when a later phase has artifacts) (incl. "Approve epic structure" before story generation) — in maintenance mode: the most advanced active feature's next phase action ("Answer questions for FI-002", "Review impact of FI-001", "Approve delta requirements for FI-001") (write intent → quality check → approve → generate next phase …); (7) open decision items; (8) Ready stories with free slots → "Start stories / wave"; (9) approved unmerged branches → "Merge n approved branches" (count from merge detection, FR-115); (10) all Done → "Plan next increment".

## Skill (Release 3)
**Description**: The standards an artifact-producing run must follow: a base skill shipped with SpecForge or a project skill in `.specforge/skills/<name>/SKILL.md` (Claude skill format).
**Key Attributes**: name, description, artifact (`intent` | `requirements` | `design` | `epics` | `stories` | `test_concepts` | `implementation` | `quality_check` | `analyze` | `stage` (Release 4: pipeline stage skills; the `implementation` skill can also serve as a stage skill)), source (`base` | `project`), mode (`extend` | `replace`, project only), body (Markdown), requiredSections[], requiredFields[], keyPoints[] (intent), dod[] (implementation: {id, text}), checks[] (implementation and stage skills: CheckCommand), rules[] (Release 4: SkillRule), questionMode? (Release 4, stage skills: default `blocking` | `non_blocking`), writeScopeHint? (Release 4, stage skills: `none` | `code`, proposed by the pipeline editor), contentHash, baseVersion (base: SpecForge version).
**Persistence**: WS (project skills); base skills bundled with the application.
**Business Rules**:
- At most one project skill per artifact type; two levels only (base, project).
- Effective skill = base (+ project body appended under "Project rules" for `extend`) or project only (`replace`); list fields of an `extend` skill are merged (union) with the base lists.
- An invalid project skill is reported and ignored (base skill used).
- Skills are prompt content only; they never grant permissions (NFR-034).
- (Release 4) Base skills are adapted from SpecForge's own spec-driven skills (FR-152); base stage skills: *design-story*, *implementation*, *test*. Several `stage` project skills may exist (one per name); the pipeline references them by name.
- (Release 4) Rules of an `extend` skill = base rules plus project rules; a project rule with a base rule's id replaces it.
**Relationships**: Used by many Runs (RunSkillUse); belongs to Project (project skills).

## RunSkillUse (value object on Run, Release 3)
**Key Attributes**: artifact, name (Release 4), source, mode, contentHash, baseVersion, rules[] (Release 4: snapshot of the rule ids and texts of the version used, NFR-040).
**Persistence**: DB.

## CheckCommand (value object in the implementation skill, Release 3)
**Key Attributes**: id, label, argv[] (no shell), timeoutSec (default 600), passCondition? ({pattern (regex with one numeric group), min | max}).
**Business Rules**: runs only when the project's confirmed fingerprint equals the fingerprint of the declared command list (FR-131); passed = exit code 0 and pass condition met.

## CheckConfirmation (Release 3)
**Description**: The user's confirmation of a project's exact check command list.
**Key Attributes**: projectId, fingerprint (SHA-256 of the normalised command list), commands (snapshot), confirmedAt.
**Persistence**: DB (machine-local on purpose: a cloned repository never arrives pre-confirmed).

## CheckResult (Release 3)
**Key Attributes**: runId, checkId, argv, status (`passed` | `failed` | `timed_out` | `awaiting_confirmation` | `error`), exitCode?, measuredValue?, durationMs, outputRef (redacted).
**Persistence**: DB (+ output in the run log store).

## DodItemReport (value object on RunResult, Release 3)
**Key Attributes**: itemId, status (`met` | `not_met` | `not_applicable` | `not_reported`), note.

## WorkshopSession (Release 3)
**Description**: A resumable intent workshop for one intent file.
**Key Attributes**: sessionId, projectId, intentPath, state (`open` | `paused` | `finished` | `abandoned`), agentSessionId, skillHash, keyPoints[] ({id, label, coverage: `open` | `partial` | `covered`}), summary (for resume without agent session), createdAt, updatedAt.
**Persistence**: DB (workflow state, ADR-025).
**Business Rules**: one non-finished session per intent file; every turn that may write is preceded by a baseline of the intent file; writes limited to the intent file.
**Relationships**: Has many WorkshopTurns; each agent turn is a `workshop` Run.

## WorkshopTurn (Release 3)
**Key Attributes**: sessionId, seq, question ({text, keyPointId, suggestions[]}), answer?, skipped, runId, baselineRef, changedSections[], revertedAt?.
**Persistence**: DB.

## SetupChecklist (derived, Release 3)
**Description**: Project setup items with status, computed rule-based like the next-step engine (ADR-017).
**Key Attributes**: items[] ({id: `spec_root` | `intent` | `skills` | `dod` | `check_confirmation` | `approval_rules` | `provider` | `pipeline` (Release 4: done when the pipeline is valid; recommended until reviewed once), status: `done` | `recommended` | `missing`, link}), dismissed (project setting).

## Pipeline (Release 4)
**Description**: The project-specific story lifecycle between *Ready* and *Review* (D36): an ordered list of work stages. The fixed states *Backlog*, *Ready*, *Review*, *Done* are not part of the file.
**Key Attributes**: version (`1`), stages[] (Stage, 1–8), hash (SHA-256 of the normalised file), template (`default` | `classic` | `custom`, derived), valid, issues[].
**Persistence**: WS `.specforge/pipeline.yaml` (source of truth, versioned with the repository); DB `project_pipeline` caches the last valid pipeline and the current issues. Missing file → default pipeline for projects created from R4, Classic pipeline for older projects (`project.yaml` without an R4 `createdWith` version).
**Business Rules**:
- Transitions are derived: Ready → stage 1, stage i → stage i+1, last stage → Review; each transition into a stage carries that stage's skill, gate and write scope.
- Validation (`validatePipeline`, pure domain): unique stage ids (kebab-case, not `backlog` / `ready` / `review` / `done`), 1–8 stages, every skill resolves to an effective skill of artifact `stage` or `implementation`, first stage gate = `human`, writeScope ∈ {`none`, `code`}. An invalid file keeps the last valid pipeline in force and blocks new stage starts.
- No agent run may write `.specforge/pipeline.yaml` (built-in deny, NFR-037).
- Templates: **default** = design (skill `design-story`, gate human, writeScope none) → build (skill `implementation`, gate auto, code) → test (skill `test`, gate auto, code); **classic** = in_progress "In Progress" (skill `implementation`, gate human, code).
- Saving a change that removes or reorders stages holding stories is refused; switching the template is refused while any story is `in_progress` (FR-145).
**Relationships**: Belongs to Project; has many Stages; referenced (pinned copy) by PipelinePasses.

## Stage (value object in Pipeline, Release 4)
**Key Attributes**: id, name, description?, skill (skill name), gate (`human` | `auto`), writeScope (`none` | `code`), maxDurationS?.
**Business Rules**: `none` → every write of the stage run is denied by the built-in rules without a prompt; `code` → the implementation write rules (never the specification root or `.specforge/**`). The gate governs the transition *into* this stage; `auto` = start when the previous stage run completed with a valid result, all confirmed checks passed, no DoD item `not_met` and no blocking question open.

## PipelinePass (Release 4)
**Description**: One journey of a story from leaving *Ready* until it reaches *Review* (including its correction rounds) or returns to *Ready*.
**Key Attributes**: passId, projectId, storyId, pipelineHash, stages (pinned copy of the stage list), startedAt, endedAt?, outcome? (`review` | `ready` | `cancelled`), overrides[] ({stageId, reason: `continue_anyway`, at}).
**Persistence**: DB (workflow state, never touched by *Rebuild index*).
**Business Rules**: at most one open pass per story; stage runs of the pass are ordered by stageSeq; the handover of a stage run is built from the completed stage runs of the same pass (summary, plan, decisions, answered questions, confirmed assumptions, diff statistics). Renamed stages or changed skills / gates / write scopes take effect at the next run of that transition; removed or reordered stages cannot affect an open pass.
**Relationships**: Belongs to Story; has many Runs.

## AgentQuestion (Release 4)
**Description**: A question an agent raised during a run (D38) — blocking (the run waits) or non-blocking (an **assumption**: the agent continued with its recommended option).
**Key Attributes**: questionId, runId, batchId, seq, text, why, ruleIds[], options[] ({id, label, tradeoffs}), recommendedOptionId, allowOwn, blocking, status (`open` | `answered` | `assumed` | `confirmed` | `overridden` | `cancelled`), answer? ({optionId} | {text}), answeredAt?.
**Persistence**: DB (redacted like run logs).
**Business Rules**:
- Blocking: `open` → `answered` (user only). Non-blocking: `assumed` → `confirmed` (user, individually, *Confirm all*, or implicitly on approval) or `overridden` (user; marks the run result *needs correction* and pre-fills the correction feedback). `open` → `cancelled` when the run is cancelled or discarded while waiting.
- Questions of one run raised within 3 s, or before the user opened the batch, share a batchId; a batch is one PendingDecision item.
- An answer is never produced by an agent (NFR-037). Open questions of a run that ended by a restart are asked again on *Resume*.
**Relationships**: Belongs to Run; may cite SkillRules.

## RunDecision (Release 4)
**Description**: A decision an agent reports in its structured result, citing the skill rule(s) it followed (D39).
**Key Attributes**: runId, seq, text, ruleIds[], rationale, deviation (bool), deviationReason?, unknownRuleIds[] (computed against the rules of the run's RunSkillUse).
**Persistence**: DB.
**Business Rules**: grouped by rule in the decision log; deviations, unknown rule ids and decisions without a rule are highlighted; a result without decisions is shown as *no decisions reported*.

## ArchitectureDecision (derived from the index, Release 4)
**Description**: An entry of the decision register (D53): an ADR (`ADR-n` heading in a design file) or an intent decision (`Dn` row of the intent's decisions table).
**Key Attributes**: id, kind (`adr` / `intent`), title, status (`proposed` / `accepted` / `deprecated` / `superseded` / `unknown`), date?, artifactPath, line.
**Persistence**: Workspace (Markdown) as source of truth; indexed as an Element of type `adr` / `decision` with `decision_status` and `line`.
**Business Rules**: only the decision review or the user's own edit changes a status — agents may only propose; *New ADR* takes the next free ADR number (deprecated included) and starts as `proposed`; the status of an ADR is read from its `**Status**` line, of an intent decision from its row text (default `accepted`).

## SkillRule (value object in Skill, Release 4)
**Key Attributes**: id (unique within the skill, e.g. `IMP-1`), text.
**Business Rules**: rendered into the prompt with its id; a snapshot is stored per run (RunSkillUse.rules) so decision logs stay readable after the skill changes (NFR-040).

## Story board state machine with stages (Release 4)

Generalises FR-021: the board position is `status/subState` plus `stageId` while `in_progress`. Commands added to the pure domain state machine (`applyStageCommand`, US-164): `moveToStage` (user: Ready → first stage, or `stage_done` → next stage with gate human), `advanceStage` (system: `stage_done` → next stage with gate auto), `completeStage` (system: an ended stage run → `stage_done`, or Review after the last stage), `continueAnyway` (user override after a failed automatic gate — the story is `failed` in its stage although the stage run completed — or at `stage_done`: next stage or Review), `returnToStage` (user, from Review, chosen stage), `backToReady` (user, any work-stage position). A failed automatic gate leaves the story `failed` in its stage with the reason; *Retry* / *Resume* are the FR-021 commands. Refusals carry a reason (e.g. *Build starts automatically after Design.*). `pipelineTransitions(pipeline)` yields the allowed moves for the board.

```mermaid
stateDiagram-v2
  [*] --> Backlog
  Backlog --> Ready: user (story approved)
  Ready --> Backlog: user
  Ready --> Stage: user (authorisation, opens pass)
  state "Work stage i (in_progress + stageId)" as Stage {
    [*] --> queued
    queued --> preparing: Scheduler
    preparing --> running
    running --> awaiting_approval: permission
    awaiting_approval --> running
    running --> awaiting_answer: blocking question
    awaiting_answer --> running: user answers
    running --> checking: agent done
    checking --> stage_done: not the last stage, result stored, stage committed
    checking --> [*]: last stage, or next gate auto
    running --> failed
    running --> interrupted
    failed --> queued: user retry / resume
    interrupted --> queued: user retry / resume
  }
  Stage --> Stage: next stage (auto = system, human = user, Continue anyway = user)
  Stage --> Review: system (last stage completed)
  Stage --> Ready: user (cancel / discard / Back to Ready)
  Review --> Done: user (approve)
  Review --> Stage: user (corrections, chosen stage)
  Review --> Ready: user (reject)
```

## SpecificationMapping (Release 4)
**Description**: How SpecForge reads a project's specification files that were not written in its own format (D43): which file is which artifact kind, which story status value means which board position, and where dependencies and blockers stand.
**Key Attributes**: version (`1`), artifacts[] ({pattern (glob relative to the specification root), kind}) — ordered, first match wins; supporting[] (glob patterns of files that are no artifacts); storyStatus (foreign value → {status: BoardStatus, blocked?: true}); write? (BoardStatus → foreign value, overrides the derived reverse mapping); sections ({dependencies: heading, blockers: heading}); approvalDefaults (artifact kind → `approved` | `draft`); epicFiles (epic name → epic id, set when epic files are created for names); hash.
**Persistence**: WS `.specforge/mapping.yaml` (source of truth, versioned); missing file = front matter only (kinds from `kind:`, as before Release 4); the standard layout (SpecForge's folders, own status values, `## Dependencies` / `## Blockers`, every kind `draft`) is the pre-fill of a new mapping. DB `project.mapping_hash` detects changes for re-indexing.
**Business Rules**:
- An explicit front-matter `kind:` always wins over a pattern; files without front matter are accepted; a story file needs an `id:` (`US-xxx`), its title falls back to the first `#` heading.
- SpecForge's own status values map to themselves; an unknown value is an index issue and the story is shown in Backlog.
- Reverse mapping for writes (FR-157): `write[status]`, else the first foreign value mapped to that status, else SpecForge's own value in the project's spelling (D46/FR-170: `in progress` when the project's values use spaces, `in-progress` with hyphens; every spelling of a board word reads back into its column); the Blocked marker is written back as the foreign value mapped to `{backlog, blocked}` (or the key `blocked:` in own-format files).
- `approvalDefaults` applies only to files without `approval:`; changing it re-indexes and never writes files.
- Only SpecForge writes the file (Settings or the import dialog); agent runs are denied by the built-in rule on `.specforge/**`.
**Relationships**: Belongs to Project; applied by the artifact indexer to every file under the specification root.
