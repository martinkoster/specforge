# SpecForge — Service Design (Core service components)

**Last updated:** 2026-12-17

All services run inside the Core utilityProcess (ADR-002). "Public interface" = IPC commands/queries/events exposed to the UI (via `ipc-contract`, ADR-015) and internal ports used by other services. Dependency direction is strictly top-down (no cycles): **Application services → Domain ← Infrastructure adapters**; application services may depend on Scheduler, PermissionBroker and infrastructure ports, never on each other except where listed.

Dependency order (acyclic; generated from each service's **Dependencies** list below — Persistence omitted):
```
ProjectService ───► WorkspaceIndexer, ExecutionSpaceManager, ExecutionService (startup recovery), Git port
SettingsService ──► AgentAdapter registry, SecretVault (main)
SetupService ─────► AgentAdapter registry, SettingsService, ExecutionService (connection test), Git port, SecretVault
SpecService ──────► WorkspaceIndexer, ExecutionService, ContextAssembler, DependencyGraph, SnapshotStore, Git port
BoardService ─────► WorkspaceIndexer, Scheduler, ExecutionSpaceManager (working-copy status), PipelineService (Release 4)
ReviewService ────► BoardService, Scheduler, ExecutionSpaceManager, QuestionBroker (assumptions, Release 4)
ExecutionService ─► Scheduler (post), ExecutionSpaceManager, ContextAssembler, PermissionBroker, AgentAdapter registry,
                    ResultParser, SecretRedactor, ProcessRegistry, SecretVault, CheckRunner (Release 3),
                    QuestionBroker, PipelineService (Release 4)
Scheduler ────────► SchedulingPolicy, DependencyGraph, ExecutionSpaceManager, RunLauncher port (implemented by ExecutionService)
ChatService ──────► ExecutionService, ContextAssembler, PermissionBroker, ExecutionSpaceManager / SnapshotStore, WorkspaceIndexer
QualityService ───► ExecutionService, ContextAssembler, SpecService
DecisionService ──► WorkspaceIndexer, ExecutionService, SpecService                       (Release 2)
PlanService ──────► BoardService, SettingsService, DependencyGraph                         (Release 2)
FeatureService ───► ExecutionService, ContextAssembler, ImpactService, SpecService,
                    BoardService, ReviewService, WorkspaceIndexer, Git port                (Release 2)
ImpactService ────► WorkspaceIndexer, ExecutionService                                     (Release 2)
SkillService ─────► WorkspaceIndexer (project skill files), bundled base skills           (Release 3)
WorkshopService ──► ExecutionService, ContextAssembler, SkillService, ExecutionSpaceManager / SnapshotStore (Release 3)
CheckRunner ──────► ProcessRegistry, SecretRedactor, SkillService                         (Release 3)
PipelineService ──► WorkspaceIndexer / ArtifactStore (pipeline file), SkillService      (Release 4)
StageOrchestrator ► PipelineService, Scheduler (post), BoardService, CheckRunner results (Release 4)
QuestionBroker ───► NotificationHub                                                      (Release 4)
DashboardService ─► PhaseStatusPolicy, NextStepPolicy, NotificationHub (read models)
PermissionBroker ─► PermissionPolicy, NotificationHub
ContextAssembler ─► WorkspaceIndexer, SkillService (Release 3), PipelineService (handover, Release 4)
WorkspaceIndexer ─► ArtifactStore ─► FileSystem port
ExecutionSpaceManager ─► Git port, SnapshotStore ─► FileSystem port
NotificationHub ◄── domain events (subscribe only)
```
The Scheduler calls back into execution through a `RunLauncher` port implemented by ExecutionService, keeping the graph acyclic at module level.

---

## ProjectService
**Purpose**: Create, open, adopt, list, rename, remove projects; detect their VCS mode; detect merged story branches.
**Public Interface**: `project.create({name, path, initGit?})` (path = picked empty or new folder, D24), `project.inspectFolder(path)` (project / empty / notEmpty, US-068; Release 2 adds `git: none | root | subfolder` and `suggestedSpecRoot`), `project.checkSpecRoot({path, specRoot})` (field validation of the adopt dialog, US-079), `project.open(id)`, `project.adopt({path, name, specRoot, initGit})` (brownfield registration, FR-079, ADR-024, Release 2: validates the folder and `specRoot`, writes `.specforge/` + the empty specification structure, optional `git init` committing only SpecForge files; the UI then starts `spec.analyze({projectId, limitTo?})`), `project.list()`, `project.rename`, `project.remove(id)`, `merge.refresh(projectId)` (manual *Refresh*, FR-115); events `ProjectOpened`, `VcsModeChanged`, `StoryMerged`.
**Merge detection (FR-115)**: for every approved story with an unmerged branch, calls `ExecutionSpaceManager.isMerged(branch, base)` (`git merge-base --is-ancestor`) on project open, on window focus, after git operations SpecForge performs, every `merge_check_interval_s` (default 60 s) and on `merge.refresh`; sets `story.merged_at`, emits `StoryMerged` (→ epic *Merged* status, "merged" count, "Merge n approved branches" next step; later stacked bases use the base branch).
**Dependencies**: WorkspaceIndexer, ExecutionSpaceManager (merge detection), Git port, Persistence, ExecutionService (startup recovery).
**Data Owned**: `project`, `.specforge/project.yaml` (incl. `specRoot`), `story.merged_at`.
**Scalability Notes**: ≥ 20 projects; only the open project is watched/indexed.
**Resilience Notes**: Missing folder → "Locate / Remove" flow; removal blocked while runs are active.

## SettingsService
**Purpose**: Manage runtimes, project settings, approval rules and secrets.
**Public Interface**: `runtime.detect()`, `runtime.verify(path)`, `runtime.update(cfg)`, `settings.get/update(projectId)`, `rules.list/add/remove`, `secret.set/delete(key)` (value goes to main process `safeStorage`).
**Dependencies**: AgentAdapter registry (detect/verify), Persistence, main-process SecretVault (IPC).
**Data Owned**: `agent_runtime`, `project_settings`, `permission_rule`, `project_rule_override`, `.specforge/instructions.md`.
**Resilience Notes**: Concurrency limit changes emit `LimitChanged` to the Scheduler; non-git forces 1.

## WorkspaceIndexer (+ FileWatcher, ArtifactStore)
**Purpose**: Keep the DB index consistent with workspace artifacts and write artifacts atomically.
**Public Interface**: internal `indexAll(projectId)`, `reindex(path)`, `writeArtifact(path, content, {expectedHash})`, `updateFrontMatter(path, patch)`; events `ArtifactChanged`, `StoryStatusChanged`, `DependenciesChanged`, `ArtifactInvalid`; query `artifacts.list`, `element.get`, `trace.get(ref)`.
**Dependencies**: FileSystem port (chokidar, fs), Markdown parser (unified/remark, gray-matter), Persistence.
**Data Owned**: `artifact`, `element`, `trace_link`, `story`, `story_dependency`, `epic` (index columns), `feature_intent` and `idea` (index columns, Release 2), `artifact_revision` (non-git, Release 2).
**Scalability Notes**: Incremental per-file re-index, debounced 200 ms; full index of 1,000 stories < 2 s.
**Specification root (ADR-024)**: all artifact paths are resolved against the project's `specRoot`; the watcher, indexer, spec-run write scopes, built-in permission denies and spec commits receive it from the open project instead of a literal `spec/`.
**Resilience Notes**: Self-writes identified by content hash (no echo); parse errors keep last valid state; optimistic concurrency on writes (`expectedHash`) → conflict error to UI. Indexes only the main workspace; run worktrees are never indexed (FR-116a).

## SpecService
**Purpose**: Intent/spec editing, approval, AI generation/refinement/clarification, impact flags.
**Public Interface**: `spec.save(path, content)`, `spec.approve(path)`, `spec.generate({target: requirements|design|epics|stories|test_concepts, epicIds?})` (stories generated per epic), `epic.create/update/merge/split/delete`, `epic.coverage(projectId)` (requirements not covered by any epic), `spec.refine({path, section?, instruction})`, `spec.clarify.start(intentPath)`, `spec.clarify.answer(runId, answers)`, `spec.applyProposal(runId, keep|discard)`, `impact.clear(ref)`, `spec.commitChanges({message})` (FR-072: commits only `spec/` and `.specforge/` on the current branch of the main workspace), `spec.history(path)` / `spec.compare(path, revA, revB)` (FR-015, Release 2; git log or `artifact_revision`), `spec.analyze(projectId, {folders?})` (`analyze` run, FR-079, Release 2; writes only below the specification root, which is snapshotted; a whole-workspace guard snapshot detects and restores any change outside it and fails the run, US-080), `spec.openAnalysis(projectId)`, `spec.analysisAvailable(projectId)` (workspace holds entries besides hidden folders and the specification root), direct-edit new-scope hint on `spec.save` of approved specs ("create a feature intent instead?", FR-114, Release 3).
**Dependencies**: WorkspaceIndexer, ExecutionService (`startSpecRun`), ContextAssembler, DependencyGraph (validation of proposed dependencies), SnapshotStore (target-folder snapshot), Git port (commit, history).
**Data Owned**: approval state (via front-matter), impact flags (`impact_flag`, ADR-025: set when an approved upstream element changes or a story with dependents changes, FR-017/FR-071; cleared only by the user).
**Release 4 (D48, ADR-038)**: *Keep* of a proposal that changes a story in Ready returns `{ok: false, confirm: 'back_to_backlog'}` unless called with `backToBacklog: true`, which writes `approval: draft` and the Backlog status (BoardService transition, human) in one write; the same gate applies to quality fixes of stories (they are kept through `spec.applyProposal`). A `split` spec run (`specs.split({projectId, storyId, instruction?})`) has write scope *none* and returns the parts in the structured result (`split`, stored in `run_result.split_proposal`); `specs.keepSplit(runId)` assigns the next free story ids and writes the part files, `split_from`, the original's `superseded_by` and the dependents' `depends_on` through ArtifactStore in one change (all-or-nothing; the original approval rules apply to the parts: Draft).
**Resilience Notes**: Discard restores the pre-run snapshot of the target folder; validation issues listed with "Ask agent to fix". In non-git mode, write-capable spec runs are denied writes while an implementation run is active (FR-116b, PermissionBroker).

## BoardService
**Purpose**: Kanban state, transitions and dependency editing.
**Public Interface**: `board.get(projectId, {view: byEpic | flat, epicFilter?})` (lanes with epic header — derived status, progress, derived epic dependencies — and cards with status, sub-state, badges, queue reason, epic tag), `board.move(storyId, toStatus, position)`, `board.reorder`, `board.reorderLanes`, `story.setEpic(storyId, epicId | null)`, `epic.start(epicId)` (Release 2; moves all Ready stories, each as human authorisation), `queue.remove(storyId)` (→ Ready, `StoryDequeued`), `queue.recheck(storyId)` (*Re-check* on *Blocked (conflict)* cards → `ConflictResolved`), `dependency.add/remove(from, to, type)`, `graph.get(projectId, {groupByEpic})`; events `CardUpdated`, `EpicStatusChanged`.
**Dependencies**: Domain (StoryStateMachine, DependencyGraph), WorkspaceIndexer (front-matter writes), Scheduler (`StoryAuthorised`, `StoryDequeued`, `DependencyChanged`, `ConflictResolved`), ExecutionSpaceManager (working-copy status).
**Data Owned**: board order, `epic.lane_order` / `epic.colour`; transitions' authorisation records.
**Editor tools (Release 4, D51, ADR-040)**: `specs.addAsset({projectId, documentPath, name, bytes (base64), mimeType})` → `{ok, path, relativePath} | {ok: false, reason}` — image MIME types only, magic bytes checked, ≤ 10 MB, name sanitised, written to `<spec root>/assets/` through ArtifactStore (numeric suffix on clash); `specs.asset({projectId, path})` → `{dataUrl} | null` for an image file inside the workspace (≤ 10 MB); `skills.sections({projectId, kind})` → the effective skill's required sections in order; `elements.search({projectId, query, limit})` → `[{id, title, kind, path}]` (index FTS5); `elements.nextId({projectId, prefix})` → `{id}` (highest number of the prefix across all artifacts incl. deprecated + 1, zero-padded as the existing IDs).

**Story details (Release 4, D48, ADR-038)**: `stories.details(projectId, storyId)` → `{path, hash, title, sections: [{id, heading, level, body}], properties, editable: null | reason, supersededBy, splitFrom, aiActions: {refine, review, split, chat: null | reason}}` (pure domain `storySections` / `editability`); `stories.saveSection({projectId, storyId, sectionId | 'title', body, expectedHash})` → `{ok, hash} | {ok: false, conflict}` — refused unless Backlog/Ready, replaces exactly one section through the domain `replaceSection` and ArtifactStore's atomic write (FR-012 conflict rules), keeps approval, returns the FR-114 scope hint for approved stories. Superseded stories are left out of `board.get` and `graph.get`.
**Release 4**: columns come from the project pipeline (`PipelineService.effective`); `board.move(storyId, toStatus, position, stageId?)` maps a drop to `moveToStage` / `startImplementation` (first stage) against the story's pinned pass, `stories.continueAnyway(storyId)` overrides a stopped automatic gate (recorded with `start_trigger = continue_anyway`), `stories.backToReady(storyId)` ends the pass; cards carry `stageId`, *Stage n of m*, open question and unconfirmed assumption counts, and per target column `allowed` + `reason` for drag feedback (FR-143). Front-matter writes set `status` and `stage` together.
**Resilience Notes**: Transition validation in domain; illegal moves return explanation (FR-021). A move to In Progress is persisted (status + `authorised_at`) **before** the Scheduler is notified, so a crash between the two is recovered by re-evaluating the queue at startup. In git mode, if the main working copy has uncommitted changes, the move returns a warning that these changes are not part of the run's base (FR-116c).

## Scheduler
**Purpose**: Decide when authorised stories, corrections, retries and resumes start, respecting dependencies, the concurrency limit and the shared working copy in non-git mode.
**Public Interface**: internal `post(event)` (`StoryAuthorised`, `CorrectionRequested`, `RetryRequested`, `ResumeRequested`, `RunFinished`, `StoryApproved`, `DependencyChanged`, `LimitChanged`, `ConflictResolved`, `StoryDequeued`, `WorkspaceWriterChanged`, `StageRequested {stageId, transition: start|advance|return, trigger?: auto_gate|continue_anyway}` (Release 4; `CorrectionRequested` / `RetryRequested` / `ResumeRequested` carry an optional `stage {stageId, transition}` for stage runs, US-170)); port `RunLauncher.launch(storyId, {startKind: implement|correct|retry|resume, parentRunId?, feedback?, reuseBranch?}, trigger)`; query `queue.get(projectId)`.
**Policy**: implementation, correction, retry and resume runs count toward the limit; corrections/resumes first, then FIFO by authorisation time; failed, interrupted and cancelled runs free their slot (FR-027). Non-git mode: an implementation run does not start while a write-capable chat or spec run is active → queued with reason `workspace` ("waiting for workspace", FR-116b); re-evaluated on `WorkspaceWriterChanged`. **Release 4**: every stage run is an implementation-type run; `queue_entry.stage_id` names the stage to launch; `StageRequested` with `advance` (automatic gate, *Continue anyway*) or `return` is queued with priority 0, `start` with priority 1 and the story's authorisation time; an automatic advance is posted right after the finished stage run is marked completed, so the next stage keeps the slot (ADR-033); its `trigger` becomes the run's `start_trigger` when it starts at once; `RunLauncher.launch` carries `stageId` and `passId`.
**Dependencies**: Domain `SchedulingPolicy`, DependencyGraph, Persistence (`queue_entry`, `run`), RunLauncher (implemented by ExecutionService), ExecutionSpaceManager (conflict pre-check).
**Data Owned**: `queue_entry`.
**Scalability Notes**: Evaluation O(queued × predecessors); negligible at 1,000 stories.
**Resilience Notes**: Single serialised event loop + DB transaction per evaluation (ADR-009); at startup re-evaluates all queues; idempotent `launch` (a story with a non-terminal run is never launched twice).

## ExecutionService
**Purpose**: Own the lifecycle of runs: prepare, launch, stream, finish, cancel, resume, retry, timeouts, recovery.
**Public Interface**: `run.list(projectId)`, `run.get(id)`, `run.stream.subscribe(id)` (batched events), `run.cancel(id)`, `run.retry(storyId, {reuseBranch})` and `run.resume(id)` (both post `RetryRequested` / `ResumeRequested` to the Scheduler — never started directly), `run.discard(id)`; internal `startSpecRun(...)` (outside the limit; emits `WorkspaceWriterChanged` for write-capable chat/spec runs in non-git mode), `RunLauncher.launch(...)` (the only start path for implement/correct/retry/resume runs); events `RunStarted`, `RunStatusChanged`, `RunFinished`.
**Dependencies**: Scheduler (`post`), AgentAdapter registry, ExecutionSpaceManager, ContextAssembler, PermissionBroker, ResultParser, SecretRedactor, ProcessRegistry, Persistence, main-process SecretVault (env secrets), CheckRunner (Release 3).
**Data Owned**: `run`, `run_event`, `run_result`, `execution_space` (with ExecutionSpaceManager), `recommendation`, `file_touch`.
**Scalability Notes**: One agent process per run; event writes batched in transactions every 100 ms or 200 events; per-run memory ring buffer for live UI.
**Resilience Notes**: Timeouts (max duration and idle; time in `awaiting_approval` pauses both, FR-042; no permission prompt timeout); persisted log loses at most the last 1 s on crash (FR-040, NFR-015); adapter errors → `failed` with reason (NFR-017); startup: non-terminal runs → `interrupted`, orphan PIDs killed via ProcessRegistry; on app close: abort all, mark `interrupted` (FR-041). **Release 3**: after an implementation/correction run completes, `CheckRunner.run(run)` executes the confirmed checks before the story moves to Review (sub-state `checking`, slot held; ADR-028); `run.checks.runNow(runId)` re-runs them in Review after a confirmation. **Release 4** (ADR-033, ADR-034): query `runs.decisions(runId)` (decision log grouped by rule with the rule texts of the run's skill snapshot, ADR-035); stage runs share the pass's execution space (`shared_with_run`); the stage's `maxDurationS` overrides the project maximum; the adapter's `onQuestion` hook goes to QuestionBroker (run status `awaiting_answer`, timers paused like `awaiting_approval`; a `specforge-question` block at turn end keeps the run in `awaiting_answer` and resumes the session with the answers); after a completed stage run with changes `ExecutionSpaceManager.commitStage` is called before the checks, then `StageOrchestrator.onStageFinished(run)` decides the next transition (next stage, *Review*, or stop with reason); a write-scope `none` stage with a non-empty diff fails with `write_scope_violation` and its changes are restored. Startup recovery: runs in `awaiting_answer` → `interrupted`, their open questions stay open.

## ExecutionSpaceManager
**Purpose**: Provide isolated execution spaces and compute changes.
**Public Interface**: internal `prepare(run, story) → ExecutionSpace | Conflict` (unmerged predecessors only; merged ones are based on the base branch, FR-115), `diff(space) → ChangedFile[]` + per-file patch, `restore(snapshotId)`, `isMerged(branch, base)` (`git merge-base --is-ancestor`), `workingCopyStatus()` (uncommitted changes in the main workspace, FR-116c), `cleanup(space)`, `markRejected(branch)`; query `diff.file(runId, path)`. **Release 4**: `commitStage(space, {storyId, stageName, summary}) → commitSha | null` (git: `add -A` + `commit`, identity fallback via `-c`; non-git: boundary snapshot id), `diff(space, {from, to})` for per-stage diffs (commit range / snapshot pair).
**Dependencies**: Git port (git CLI via execFile), SnapshotStore, Persistence.
**Data Owned**: worktrees, integration refs, `execution_space` (with ExecutionService); snapshots via SnapshotStore.
**Resilience Notes**: Worktree creation failures (locked, path exists) → retry with suffix, else `failed`; `git worktree prune` at startup; integration scratch worktree always removed in `finally`.

## ContextAssembler
**Purpose**: Build prompts and system-prompt appendices for runs.
**Public Interface**: internal `forImplementation(story, run) → {prompt, systemAppend, digest}`, `forSpec(kind, inputs)`, `forCorrection(parentRun, feedback)` (feedback pre-filled from `in_flight_decision.pending_feedback` when present, FR-110, Release 2).
**Dependencies**: WorkspaceIndexer (story, linked elements, instructions), Persistence (predecessor results, concurrent runs, file touches), SkillService (effective skill per run kind, Release 3).
**Content (implementation)**: story + acceptance criteria; epic goal, epic acceptance criteria and sibling stories (status; summaries and changed files of Done ones) (FR-099); linked requirements/design/ADRs (full text up to a budget, then titles + paths); project instructions; blocking predecessors with summary + changed files; related and concurrently running stories with status + touched files; scope rule ("implement only this story; do not modify `spec/`; report missing dependencies"); test expectation; result schema instruction (ADR-008). **Rework stories** (`reworks:`, FR-109, Release 2): additionally the original story text, its last run summary and changed files. **Skills** (Release 3, ADR-027): the effective skill of the run's artifact type replaces the built-in conventions; implementation runs also get the DoD items and the `dod` part of the result schema; the used skills are returned for `run_skill`. **Stage runs** (Release 4, ADR-033): the effective stage skill (with rules rendered by id and the citation instruction, ADR-035), the stage's write scope and question conventions (ADR-034), and the **handover** of the completed earlier stages of the pass — summary, plan, decisions, answered questions, assumptions with confirmation state, diff statistics; correction runs of a stage add the feedback, overridden assumptions and failed DoD items. Handover entries are truncated oldest-first to their summaries; the stage skill is never truncated.
**Resilience Notes**: Size budget with deterministic truncation; digest stored on the run (FR-037).

## PermissionBroker
**Purpose**: Single decision point for agent permission requests.
**Public Interface**: adapter-facing `ask(runId, PermissionAsk) → Promise<PermissionAnswer>`; UI `permission.pending()`, `permission.decide(id, allow|deny, {message, alwaysAllow})`; events `PermissionRequested`, `PermissionDecided`.
**Built-in denies** (before rules, ADR-013): writes to `spec/**` / `.specforge/**` in implementation runs (FR-116a); in non-git mode chat/spec writes while an implementation run is active (FR-116b); story status changes by agents; all chat writes in Release 1 (FR-089); **Release 4**: in stage runs with write scope `none` every tool except Read, Glob, Grep, LS and the question tool (ADR-033); the question tool never reaches the PermissionBroker (routed to QuestionBroker by the adapter).
**Dependencies**: Domain `PermissionPolicy`, Persistence (`permission_request`, `permission_rule`), NotificationHub.
**Data Owned**: `permission_request`.
**Resilience Notes**: Pending asks survive UI reloads (held in memory + DB); no prompt timeout; run abort cancels its pending asks (→ deny); dismissal/shutdown → deny all pending (`decided_by = default_deny`).

## ReviewService
**Purpose**: Review outcomes for implementation runs.
**Public Interface**: `review.get(storyId)` (result, diff summary, warnings, merge order), `review.approve(storyId)`, `review.correctionOptions(storyId)` (whether the agent session of the last run can be resumed, and why not), `review.requestCorrections(storyId, feedback, fresh?)` (feedback pre-filled from pending in-flight feedback, Release 2; emits `CorrectionRequested` to the Scheduler, which launches via `RunLauncher` with priority *correction*; the correction run reuses the story's branch/worktree and resumes the session unless `fresh`), `review.reject(storyId, {reason, restoreSnapshot})`; **Release 4**: `stories.returnToStage(storyId, stageId, feedback)` (= request corrections with a chosen stage; default the last stage that changed code; `CorrectionRequested` carries `stageId`), `stories.timeline(storyId)` (stage entries of the current pass: skill + hash + *changed since*, outcome, duration, commit, plan, decisions, questions, assumptions, DoD and checks, per-stage diff), `assumptions.confirm({runId | storyId, questionIds?})`, `assumptions.override(questionId, {optionId | text})` (marks the result *needs correction* and adds the override to the pending correction feedback); `review.approve` confirms remaining assumptions; epic review (Release 2): `epicReview.get(epicId)` (stories + outcomes, union of changed files with per-story diffs, epic acceptance criteria), `epicReview.aiCheck(epicId)` (`quality_check` run, target epic), `epicReview.confirm(epicId, checklist)`, `epicReview.skip(epicId)`, `epicReview.addFollowUp(epicId, storyDraft)`.
**Dependencies**: BoardService (status writes), Scheduler (`StoryApproved`, `CorrectionRequested`), ExecutionSpaceManager (diff, restore, markRejected), Persistence (`review_decision`).
**Data Owned**: `review_decision`.
**Resilience Notes**: Approval is a single transaction (decision + status write + event); session not resumable → the user is offered a fresh run on the same branch with feedback and the previous run summary (UC-022 2a); the feedback is kept in `story_state` until the correction run ends.

## NotificationHub
**Purpose**: Pending-decisions read model and notifications.
**Public Interface**: `pending.list(projectId)`, `pending.count()`; events `PendingChanged`, `Notify` (→ main process OS notification when window unfocused). Release 4: open question batches are pending items of kind `question` (one item per batch, one notification per batch, FR-147).
**Dependencies**: subscribes to domain events; Persistence view `v_pending_decision`.
**Data Owned**: none (derived).

## AgentAdapter: ClaudeCodeAdapter
**Purpose**: Implement the AgentAdapter port (ADR-008) for Claude Code using the Agent SDK (ADR-006).
**Public Interface**: `detect()`, `verify()`, `start(req, hooks)`.
**Mapping**:
| Port concept | Agent SDK |
|---|---|
| start | `query({ prompt, options: { cwd, model, pathToClaudeCodeExecutable, permissionMode: "default", systemPrompt: {type: "preset", preset: "claude_code", append}, resume?, abortController, env, maxTurns? } })` |
| onEvent | iterate `SDKMessage`: `system/init` → sessionId; `assistant` → output/tool_use; `user` → tool_result; `result` → outcome, usage, cost |
| onPermission | `canUseTool(toolName, input, {signal, toolUseID})` → `hooks.onPermission` → `{behavior:"allow", updatedInput: input}` / `{behavior:"deny", message}` |
| onQuestion (Release 4) | `canUseTool('AskUserQuestion', input)` → `hooks.onQuestion(map(input.questions))` → `{behavior:"allow", updatedInput: {...input, answers: {<question>: <label or own text>}}}`; recommended = option labelled `(Recommended)`, else the first; `Why: … [RULE-ID]` line parsed into `why` / `ruleIds`; abort → deny "The run was stopped." (ADR-034) |
| cancel | `abortController.abort()`; then ProcessRegistry tree-kill if the process remains after 5 s |
| resume | `options.resume = sessionId` with same `cwd` |
**Dependencies**: Agent SDK (pinned range), ProcessRegistry.
**Resilience Notes**: `result.subtype` error variants → failed with reason; SDK exceptions captured; executable version checked at verify; `--bare`-like modes not used.

## AgentAdapter: MockAdapter
**Purpose**: Deterministic scripted agent for unit/E2E tests (NFR-022/023): scripted events, permission asks, file edits in cwd, results, failures, hangs; Release 4: scripted questions (blocking via `onQuestion`, the `specforge-question` fallback block, non-blocking as `assumptions`) and `decisions` citing the skill's rule ids (the scripted test agent uses the first rule id and, for story titles with `deviate`, declares a deviation).

## SetupService
**Purpose**: Run the first-start setup wizard, health checks and publish capabilities (limited mode).
**Public Interface**: `setup.state()`, `setup.detectRuntime()`, `setup.saveProvider({kind, …})` (secrets → SecretVault), `setup.testConnection()` (tiny `connection_test` run), `setup.detectGit()`, `setup.suggestRules()`, `setup.saveDefaults(rules, execDefaults)`, `setup.complete()`, `setup.skip()`, `health.run()`; event `CapabilitiesChanged`.
**Dependencies**: AgentAdapter registry, SettingsService (global rules, defaults), ExecutionService (connection test), Git port, SecretVault.
**Data Owned**: `app_setup`. **Release 3** (ADR-030): `setup.providerGuide(kind)` (steps, allow-listed Console URLs), `setup.detectCloudCredentials(kind)` (presence only), `system.openExternal(urlId)` (main, allow-list); connection-test errors classified (`invalid_key` / `no_credit` / `rate_limited` / `network` / `runtime_error`).
**Resilience Notes**: Each step idempotent and resumable; health check at startup; capability loss (e.g. executable removed) switches to limited mode without crashing (ADR-018).

## DashboardService
**Purpose**: Provide the dashboard read model: phase statuses, next step, story stats, runs, pending decisions, artifacts, usage, activity.
**Public Interface**: `dashboard.get(projectId)`, `activity.list(projectId, {limit, before})`, `usage.summary(projectId, {from, to})` (Release 2); event `DashboardChanged` (debounced 250 ms).
**Dependencies**: Domain `PhaseStatusPolicy`, `NextStepPolicy` (ADR-017), Persistence (views), NotificationHub (pending decisions).
**Data Owned**: `activity` (append-only feed). **Release 3**: `setupChecklist.get(projectId)` / `setupChecklist.dismiss(projectId)` — rule-based items (spec root, intent, skills, DoD, check confirmation, approval rules, provider) computed like the next step (ADR-017); dismissal stored in `project_settings`.
**Scalability Notes**: Aggregates via indexed SQL (`story` by status, `run` by status, `run_result.usage`); < 1 s for 1,000 stories/runs (NFR-030).

## QualityService
**Purpose**: Run AI quality checks and manage findings.
**Public Interface**: `quality.check(artifactPath)`, `quality.findings(artifactPath)`, `quality.applyFix(findingId)` (→ refine proposal), `quality.dismiss(findingId, reason)`.
**Dependencies**: ExecutionService (`quality_check` spec run, read-only policy), ContextAssembler (phase criteria templates), SpecService (proposals).
**Data Owned**: `quality_finding`.

## DecisionService (Release 2)
**Purpose**: Collect open decision items and run decision review.
**Public Interface**: `decisions.open(projectId)`, `decisions.proposeOptions(itemId)` (agent `decision_options` run when options missing), `decisions.decide(itemId, {option | answer | defer})`, `decisions.applyAll(projectId)` (→ artifact proposals).
**Dependencies**: WorkspaceIndexer (parses "Open questions", "Assumptions", ADR `Status: Proposed`), Persistence (`recommendation`), ExecutionService, SpecService.
**Data Owned**: `decision_item`.

**Decision register (Release 4, D53, ADR-041)**: `decisions.register({projectId})` → `{entries: [{id, kind: 'adr' | 'intent', title, status, date?, path, line}], files: [{path, adrCount}], nextAdrId}` read from the index (`element` rows of type `adr` / `decision`, sorted by number); `decisions.newAdr({projectId, title, path?})` (a query: it writes nothing) → `{ok: true, id, path, line, text, hash}` or `{ok: false, reason}` (path outside the specification, unreadable file) — `path` defaults to the file with the most ADRs; the file text with the ADR template inserted (pure domain `insertAdr`: after the file's last ADR section, `### ADR-<next>: <title>`, `**Status**: Proposed (<date>)`, *Context* / *Decision* / *Alternatives* / *Consequences*; a decision-log table row when the file has one); nothing is written — the renderer opens the text unsaved in the editor and saves it through `artifact.save` with `hash` (FR-201). `decisions.forStory({projectId, storyId})` → `{decisions: [register entry + via]}` (`via` = the epic or linked element, null when the story references it directly) (references in the story, its epic and one trace hop through linked requirement/design elements; also part of `stories.details` as `decisions`). `dashboard.get` adds `decisions: {byStatus, proposed, latest} | null` (ADRs only, register entries; null before the design phase = no design artifact). `elements.search` returns `line` and accepts `kinds`; *Go to element* (FR-203) uses it with recent elements kept in the renderer.

## PlanService (Release 2)
**Purpose**: Compute implementation waves and critical path; start a wave.
**Public Interface**: `plan.get(projectId, {groupByEpic})` → waves, critical path, derived epic graph; `plan.startWave(projectId, waveNo)` → delegates per story to `BoardService.move(…, in_progress)` (each a human authorisation).
**Dependencies**: Domain DependencyGraph (topological levels, longest path weighted by size), BoardService, SettingsService (concurrency limit).
**Data Owned**: none (derived).

## ChatService
**Purpose**: Manage chat threads, run chat messages through the agent, track and revert changes (ADR-016).
**Public Interface**: `chat.threads(projectId)`, `chat.create(projectId, title?, contextPaths?)` (Release 4, FR-181: files attached to the thread, stored in `chat_thread.context_paths` and added to the context of every message), `chat.rename/archive(threadId)`, `chat.send(threadId, text)` → streams like a run, `chat.changes(runId)` and `chat.revert(runId | changeId)` (Release 2, FR-091 — Release 1 chat is read-only, FR-089); events `ChatMessageAdded`, `ChatChangeRecorded`.
**Dependencies**: ExecutionService (`chat` runs, session resume), ContextAssembler (project context: intent summary, artifact index, board state, instructions), PermissionBroker (chat policy), Git port / SnapshotStore (per-message baseline, ADR-026), WorkspaceIndexer (spec changes → Draft, impact).
**Change capture (Release 2, ADR-026)**: before each agent turn that may write, ChatService records a baseline of the workspace (git: `git add -A` into a temporary index + `write-tree`, respecting `.gitignore`; non-git: incremental SnapshotStore snapshot with the snapshot exclusions); after the turn it diffs the workspace against the baseline and writes one `chat_change` per changed path — also for files changed by approved shell commands, not only by write tools. *Revert* restores the baseline content of the selected paths.
**Data Owned**: `chat_thread`, `chat_message`, `chat_change`.
**Resilience Notes**: Session not resumable (expired) → new session seeded with thread summary; revert conflicts (file changed since) → show 3-way diff and require confirmation.

## FeatureService (Release 2)
**Purpose**: Manage feature intents end-to-end: wizard, lifecycle, feature-scoped phases, ideas and baselines.
**Public Interface**: `feature.wizard.start({text, details})`, `feature.wizard.review(wizardId)` (`feature_review` run), `feature.wizard.answer(wizardId, answers)` (resume), `feature.wizard.save(wizardId, {approve})`, `feature.list(projectId)`, `feature.get(featureId)` (stepper, impact, change sets, epics), `feature.withdraw(featureId)`, `feature.generateDelta(featureId, phase)` (`generate` run scoped by impact list), `changeSet.accept/discard(itemIds)` → in-flight check, `idea.capture/list/turnIntoFeature/merge/dismiss`, `baseline.offer/create(featureId?)`; events `FeatureStatusChanged`, `IdeaCaptured`.
**Dependencies**: ExecutionService (runs), ContextAssembler (main intent, requirement/epic index, ADR titles, impact scope), ImpactService, SpecService (writes, approvals), BoardService (in-flight decisions → cancel/dequeue), ReviewService (apply in corrections), Git port (tags), WorkspaceIndexer.
**Data Owned**: `feature_wizard` (ADR-025; index columns of `feature_intent` / `idea` are owned by WorkspaceIndexer), `change_set`, `change_item`, `baseline`.
**Resilience Notes**: Wizard state persisted after each step (resume after restart); change sets produced from a scratch copy of the target folder and applied atomically per accepted subset with optimistic concurrency on files (ADR-021). `feature.withdraw` discards open change sets, keeps applied changes and flags linked not-started stories for keep/delete; adding stories to a reviewed epic clears its `epic_review` outcome.

## ImpactService (Release 2)
**Purpose**: Compute feature impact from the trace graph and an agent analysis; detect in-flight conflicts.
**Public Interface**: `impact.trace(featureId)` (synchronous, < 2 s), `impact.analyse(featureId)` (`impact` run, streams items), `impact.confirm(featureId, items)`, `impact.inFlight(changeSet)` → affected queued/running/review stories; `inFlight.decide(storyId, decision)`.
**Dependencies**: WorkspaceIndexer (trace links), Persistence (`file_touch`, runs, stories), ExecutionService.
**Data Owned**: `impact_item`, `in_flight_decision` (incl. `pending_feedback` for *Apply in corrections* on running stories — stored, then pre-filled into *Request corrections* when the story reaches Review; never starts a correction itself).

## SnapshotStore
**Purpose**: Content-addressed file snapshots for non-git runs (ADR-011), spec-run target folders (ADR-014), feature delta scratch copies (ADR-021) and chat before-content.
**Public Interface**: internal `snapshot(root, {include?, exclusions}) → snapshotId`, `diff(snapshotId, root) → ChangedFile[]`, `restore(snapshotId, root)`, `copyTo(snapshotId, scratchPath)`, `blob(hash)`, `gc(projectId)`.
**Dependencies**: FileSystem port, Persistence (`snapshot`).
**Data Owned**: `snapshot`, blobs under `<appdata>/snapshots/<project_id>/objects`.

## ResultParser
**Purpose**: Extract and validate the structured `specforge-result` block (FR-036, ADR-008).
**Public Interface**: internal `parse(kind, finalText) → RunResult | ResultUnavailable` (zod schema per run kind). Release 4 (ADR-035): `decisions`, `assumptions`, `plan`; `validateRules(decisions, skillRules) → unknown ids per decision`; `parseQuestionBlock(finalText)` for the `specforge-question` fallback (ADR-034).
**Dependencies**: none (pure).

## SecretRedactor
**Purpose**: Remove known secret values and common key patterns from every event, log line and UI payload before persistence or display (NFR-006, ADR-012).
**Public Interface**: internal `register(runId, values[])`, `redact(text | json) → redacted`.
**Dependencies**: none (values supplied just-in-time by ExecutionService from SecretVault).

## ProcessRegistry
**Purpose**: Track and terminate agent process trees cross-platform.
**Public Interface**: `register(runId, pid)`, `killTree(pid)`, `cleanupOrphans()`.
**Notes**: Windows `taskkill /PID <pid> /T /F`; POSIX: signal process group (SIGTERM, then SIGKILL after 5 s). Orphan check validates PID + start time/command line before killing to avoid PID reuse.

## SkillService (Release 3)
**Purpose**: Provide the effective skill per artifact type and manage project skills.
**Public Interface**: `skills.list(projectId)` (artifact, effective source/mode, status, hash), `skills.get(projectId, artifact)` (base, project, effective text, diff), `skills.customize(projectId, artifact)` (creates the project skill from a template), `skills.save(projectId, artifact, content)`, `skills.reset(projectId, artifact)`, `skills.importCandidates(projectId)` / `skills.import(projectId, [{path, artifact, mode}])`; internal `resolve(projectId, artifact) → EffectiveSkill {text, requiredSections, requiredFields, keyPoints, dod, checks, uses: RunSkillUse[]}`; event `SkillsChanged` (file watcher on `.specforge/skills/**`).
**Dependencies**: WorkspaceIndexer / ArtifactStore (files), bundled base skills (`@specforge/skills`).
**Data Owned**: none (files are the source of truth; parsed skills cached per content hash).
**Resilience Notes**: Invalid project skill → issue reported, base skill used; skill writes are atomic; `.specforge/**` stays write-protected for agents (FR-116a).
**Release 4**: artifact type `stage` with several skills per type, resolved by name (`resolveStage(projectId, name)`; `implementation` is also a valid stage skill); base stage skills `design-story` and `test` (ADR-036); `rules` merged like `dod` — an `extend` project skill adds rules and replaces a base rule with the same id (ADR-035); `questions` (`blocking` | `non_blocking`, default for the skill's questions) and `writeScope` hint fields; `RunSkillUse` gains the rule snapshot for `run_skill.rules_json`; `skills.list` returns the stage skills for the pipeline editor's skill picker.

## WorkshopService (Release 3)
**Purpose**: Run intent workshop sessions.
**Public Interface**: `workshop.start(projectId, {intentPath})` (or returns the open session), `workshop.get(sessionId)`, `workshop.answer(sessionId, {answer | skip | focusKeyPoint})`, `workshop.undo(sessionId)`, `workshop.pause(sessionId)`, `workshop.finish(sessionId)`; events `WorkshopUpdated`.
**Dependencies**: ExecutionService (`workshop` runs, session resume), ContextAssembler (`forWorkshop`: intent skill, intent file, coverage, summary), SkillService, ExecutionSpaceManager / SnapshotStore (per-turn baseline, ADR-026 mechanism), ResultParser (`specforge-workshop` block).
**Data Owned**: `workshop_session`, `workshop_turn`.
**Resilience Notes**: State persisted after every turn; an interrupted turn is shown with *Retry*; lost agent session → new session with summary (ADR-029); the intent file is written only through the relay.

## CheckRunner (Release 3)
**Purpose**: Execute a run's confirmed check commands and evaluate them.
**Public Interface**: internal `run(run) → CheckResult[]`; UI `checks.confirm(projectId, fingerprint)`, `checks.pending(projectId)`.
**Dependencies**: SkillService (declared checks), ProcessRegistry (spawn, tree kill), SecretRedactor, Persistence (`check_confirmation`, `check_result`).
**Data Owned**: `check_confirmation`, `check_result`.
**Resilience Notes**: Sequential, one timeout per check; a check that cannot start → `error`; app close during checks → story stays In Progress with `interrupted` checks and *Run checks now* in the recovery path; never runs in the main workspace (ADR-028).

## PipelineService (Release 4)
**Purpose**: Own the project pipeline: load, validate, save, apply templates and pin the stage list per story pass (ADR-032).
**Public Interface**:
- UI: `pipeline.get(projectId)` → `{pipeline, source: file | default | classic, hash, valid, issues, lastValid}`; `pipeline.validate(projectId, pipeline)` → issues (live validation in the editor); `pipeline.save(projectId, {pipeline, expectedHash})` → diff preview / conflict / refusal with the blocking stories (FR-145); `pipeline.applyTemplate(projectId, {template: 'default' | 'classic'})` → the same preview, refused while a story is between *Ready* and *Review*; event `pipeline.changed`.
- Internal: `effective(projectId)` (last valid pipeline); `startPass(projectId, storyId)` → `pipeline_pass` row with `stages_json` and hash; `endPass(passId, outcome)`; `stageSettings(passId, stageId)` (skill, gate, write scope and `maxDurationS` read at launch).
**Dependencies**: Domain `validatePipeline` / `pipelineTransitions`, WorkspaceIndexer / ArtifactStore (atomic write of `.specforge/pipeline.yaml`, file watcher), SkillService (existing stage skills for validation), Persistence (`project_pipeline`, `pipeline_pass`).
**Data Owned**: `project_pipeline` (cache of the validated file and the last valid pipeline), `pipeline_pass`.
**Resilience Notes**: An invalid or unreadable file keeps the last valid pipeline in force, blocks new stage starts with the issues and lets running stages continue. Saves use optimistic concurrency on the file hash. A missing file resolves to the default or Classic pipeline from `project.yaml` `createdWith`.

## StageOrchestrator (Release 4)
**Purpose**: Decide what happens after a stage run, applying the transition gates (FR-142).
**Public Interface**: internal `onStageFinished({runId, stageId, report})`, called by ExecutionService after the checks and the stage commit. It calls domain `nextTransition(stages, stageId, {resultValid, checks, dod, openBlockingQuestions})` (`gateIssues` lists the findings; checks awaiting confirmation were not executed and do not count), which returns one of:
- `advance(stageId)`: the next gate is `auto` and everything passed → `completeStage` + `advanceStage`, then (once the run is completed) `StageRequested {transition: advance, trigger: auto_gate}`; a refused advance (e.g. invalid pipeline file) stops with that reason.
- `await_human(stageId)`: the next gate is `human` → the story stays in its stage with *Move to <next>*.
- `to_review`: the last stage passed → `completeRun`.
- `stopped(reason)`: the run failed or was interrupted, a DoD item is *not met*, a check failed, or a blocking question is open → the story stays in its stage with the reason.

`stopped` sets the sub-state `failed` with the reason as status notice (the run itself stays `completed`); `await_human` shows the findings as a hint (*Before Build: …*). Board cards of stories in a work stage carry `stage {id, name, seq, total, moveTo, continueAnyway, backToReady}` (US-167). UI: `stories.continueAnyway(storyId)` overrides a `stopped` gate (recorded as a line in the stopped run's log and `start_trigger = continue_anyway`); `stories.backToReady(storyId)` ends the pass (`backToReady`, branch kept as in *Reject*: listed under the rejected branches; *Discard* in the recovery dialog of a stage run is the same).
Corrections per stage (US-170, FR-144, UC-059): `correctionTargets(storyId)` lists the stages of the pass that brought the story to Review with each stage's latest run; the default is the last stage whose latest run changed files (domain `correctionStage`). `stories.returnToStage {storyId, stageId, feedback, fresh?}` reopens that pass (`PipelineService.reopenPass`: same pass id, pinned stage list and worktree), stores the feedback, applies `returnToStage` and posts `CorrectionRequested {parentRunId: the stage's latest run, stage: {stageId, transition: return}}` — the correction run resumes that stage's session unless `fresh` (a stage without a run in the pass gets a fresh correction run); afterwards the later stages run again according to their gates. `review.correctionOptions` returns the stages (with resumability) and `defaultStageId`; `review.requestCorrections` of such a story returns to the default stage. Retry and Resume of a stopped stage run post `RetryRequested` / `ResumeRequested` with the parent run's stage; they continue in the pass's worktree from the stopped run's stage base (corrections start their own diff at HEAD).
**Dependencies**: PipelineService (pinned stages, settings at launch), Scheduler (`post`), BoardService (status/stage writes), Persistence (`check_result`, `run_result`, `agent_question`).
**Data Owned**: none (decisions are recorded on the run as `start_trigger` of the next run and as activity entries).
**Resilience Notes**: Idempotent per run (a `RunFinished` replayed after a crash does not advance twice: the next stage run is created in the same transaction as the decision). At startup, passes whose last stage run completed without a follow-up are re-evaluated.

## QuestionBroker (Release 4)
**Purpose**: Single entry point for questions raised by agents (ADR-034).
**Public Interface**:
- Adapter-facing: `ask(runId, QuestionAsk) → Promise<QuestionAnswer[]>` (blocking); `recordAssumptions(runId, assumptions[])` (non-blocking, from the result or progress lines).
- UI: `questions.pending(projectId)` (batches with their questions, grouped by story / run); `questions.answer(questionId, {optionId | text})`; `questions.answerAllRecommended(batchId)`; event `questions.updated`.
- Assumptions: `assumptions.confirm` / `assumptions.override`, routed via ReviewService.
**Policy**:
- **Batching**: a run's questions raised within 3 s, or before the user has opened the batch, share one `batch_id`. One OS notification per batch goes out via NotificationHub.
- **Blocking**: the run and the story sub-state become `awaiting_answer` (timers paused, FR-042) until every question of the batch is answered; the answers are returned together and the run continues at once.
- **Non-blocking**: stored with status `assumed`; never waits.
- **Answers**: an answer is accepted only from the UI command, never from agent output (NFR-037).
**Dependencies**: NotificationHub, SecretRedactor, Persistence (`agent_question`).
**Data Owned**: `agent_question`.
**Resilience Notes**:
- Pending promises live in memory and the rows in the DB. At startup, runs in `awaiting_answer` are marked `interrupted` and their questions stay `open` (*answer to resume*); `run.resume` launches once they are answered, with the answers as the resume prompt.
- A run abort resolves its pending questions as `cancelled`.
- No question timeout.

## SpecificationMappingService (Release 4)
**Purpose**: Own the project's specification mapping (ADR-037, D43): load, validate, preview against the real files, save, and import a folder with an existing specification.
**Public Interface**:
- UI: `mapping.get(projectId)` → `{mapping, source: file | standard, hash, valid, issues}`; `mapping.preview({path, specRoot, mapping})` → files per kind, unmatched files, supporting files, story status values found with their target, stories per column, blocked stories, epic names (used by the import dialog before a project exists and by the settings editor); `mapping.save(projectId, {mapping, expectedHash})` → re-index; `projects.import({name, path, specRoot, mapping, initGit})` → like `projects.adopt` without the empty-folder rule, writes `project.yaml` + `mapping.yaml` only; `stories.clearBlocked(projectId, storyId)`; `epics.createFromNames(projectId, names)` → specification change for review; event `mapping.changed`.
- Internal: `effective(projectId)` (last valid mapping, used by the WorkspaceIndexer); `reverseStatus(projectId, status)`; `writeKey(path, key, value)` via the minimal front-matter editor (shared by BoardService, ApprovalService and the stage writes).
**Dependencies**: Domain `validateMapping` / `classifyPath` / `mapStoryStatus` / `reverseStatus` (pure), ProjectService (registration, Git detection), WorkspaceIndexer (re-index on a changed mapping hash), ArtifactStore (atomic writes, watcher), BoardService (refuses *Ready* while blocked).
**Data Owned**: `.specforge/mapping.yaml` (via ArtifactStore), `project.mapping_hash`.
**Resilience Notes**: An invalid mapping file keeps the last valid mapping in force and is reported like the pipeline file; the import is all-or-nothing (no `.specforge/` file is left behind when registration fails); the preview reads files with the same size limits as the indexer and never writes.

