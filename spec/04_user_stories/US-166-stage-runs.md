---
id: US-166
title: Stage runs on a shared story branch with handover
status: done
size: L
epic: Story pipeline (Release 4)
---

## Business Value
Each pipeline stage is one attributable run; later stages build on the earlier ones.

## Description
As a **developer**, I want to **have each stage run its skill on the story's branch and hand its results to the next stage** so that **Design, Build and Test work together on one story**.

## Acceptance Criteria
- [x] AC-1: The first stage run creates the execution space (worktree/branch or snapshot, stacked bases as before); later stage runs of the pass reuse it; each run has a fresh agent session.
- [x] AC-2: A `pipeline_pass` pins the stage list and pipeline hash when the story leaves Ready; runs store `pass_id`, `stage_id`, `stage_seq` and the transition.
- [x] AC-3: The prompt contains the stage skill (rules, DoD, checks) and a handover from earlier stages of the pass: summaries, plan, decisions, answered questions, assumptions with their state, diff statistics — counted in the context budget, never cut below the skill.
- [x] AC-4: Write scope *none* denies every write by built-in rule without a prompt; *code* follows the implementation write rules.
- [x] AC-5: After a completed stage with changes SpecForge commits them on the story branch (`<story>: <stage name>`); check commands of the stage skill run before the commit is made.
- [x] AC-6: Stage runs count as implementation runs for slots and queue order; non-git mode runs stages sequentially with snapshots.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-033, spec/03_design/technical_design/service_design.md (ExecutionService, ContextAssembler, ExecutionSpaceManager), spec/03_design/functional_design/business_processes.md#BP-10, spec/03_design/technical_design/data_model.md (`pipeline_pass`, `run`)
- Related requirements: FR-140, FR-141, FR-128
- Release: R4
- Flagged L: execution space reuse, handover and commit are tightly coupled; split only if the handover grows (candidate split: handover assembly as its own story).

## Dependencies
- US-164 Story state machine with pipeline stages
- US-165 Load, watch and save the project pipeline
- US-046 Prepare isolated worktree execution spaces
- US-050 Assemble agent context for story runs

## Implementation Details
Implemented 2026-12-10.

- **Domain** — `packages/domain/src/permissions/built-in-denies.ts`: `PermissionContext.stageWriteScope` (`none` / `code`); a `none` stage allows only `READ_ONLY_STAGE_TOOLS` (Read, Glob, Grep, LS, AskUserQuestion) and denies everything else by built-in rule before any other check (*This is a read-only stage (write scope none) …*). `packages/domain/src/scheduling/policy.ts`: `QueueEntry.stageId` / `stageTransition`, type `StageTransition` (`start` / `advance` / `return`).
- **Application**
  - `pipeline/pipeline-service.ts`: `PipelinePass` and the store methods `createPass` / `openPass` / `pass` / `endPass`; `startPass` pins `[{id, name}]` and the last valid pipeline hash, `endPass(project, story, outcome)`, `stageRun` (pass id + 1-based position), `passStages` (pinned order with the current stage settings; a stage removed from the file falls back to the implementation skill, human gate, write scope `code`), `stageSettings`.
  - `board/board-service.ts`: dependency `passes` — leaving Ready for In Progress starts a pass, leaving In Progress for Review or Ready ends it.
  - `scheduling/scheduler.ts` + `ports.ts`: event `StageRequested` (priority 0 for `return`, otherwise 1 — like corrections/resumes vs. FIFO), `startKind: 'implement'` so stage runs count as implementation runs for slots (AC-6); `SchedulingContext.stageRun`; `NewRun.stage` / `LaunchRequest.stage` / `RunRecord` stage fields; a conflict re-check keeps the stage.
  - `execution/context-assembler.ts`: `ContextInput.stage` — task *Stage n of m (Name) of user story …*, the stage skill replaces the implementation skill (rules, DoD, checks), a *Stage rules* read-only note for write scope `none`, and *Handover from earlier stages* (outcome, summary, plan, decisions with rule ids, answered questions, assumptions with confirmed / not yet confirmed / overridden, diff statistics); over budget the oldest handover entries are shortened to their summary (never the skill).
  - `execution/result-parser.ts`: result field `plan`.
  - `execution/execution-service.ts`: stage prompt settings (name, write scope, maximum duration overrides the run timeout), the permission context carries the write scope; after a completed stage run: write scope `none` with changes → restore + *Write scope violation* failure; otherwise result, checks, then `ExecutionSpaces.commitStage` (log line *Committed the X stage on the story branch (sha).*) and `transitions.stageCompleted` instead of `completed`.
  - `permissions/permission-broker.ts`: `PermissionRunContext.stageWriteScope`.
- **Adapters**
  - `sqlite/src/schema.ts` migration 48 `pipeline`: `pipeline_pass` (partial unique index on the open pass), `run.stage_id/pass_id/stage_seq/stage_transition` (+ index `run_pass`), `queue_entry.stage_id/stage_transition`, `run_result.plan`, `execution_space.stage_base_ref`; `pipeline-repository.ts` pass methods; `execution-store.ts` stage fields, `passRuns`, `sharedWithRun` / `stageBaseRef`, `plan`.
  - `git/src/execution-spaces.ts`: `head`, `commitStage` (`add -A`, commit `<story>: <stage name>` with the summary as body, `--no-verify`, no signing, SpecForge identity when none is configured, `null` when nothing changed), `restore` (`reset --hard` + `clean -fd` to the stage base).
- **Core** — `core/src/execution.ts`: `CoreExecutionSpaces` reuses the latest space of the pass for later stage runs (`shared_with_run`, `stage_base_ref = HEAD`; re-prepares the worktree from the branch if it was removed), stage diffs against `stage_base_ref`, `restore` (git: stage base; non-git: the run's snapshot) and `commitStage` (non-git: no commit — each stage run takes its own snapshot, AC-6); `ContextPromptBuilder` reads the stage settings and skill at launch and builds the handover (`stageHandover`: latest completed run per pinned stage). `composition.ts`: pass start/end on the board, `StageRequested` after stage commands that queue a run, `stageCompleted` → `completeStage` (system), `board.move` with `stageId` → `moveToStage`. `scheduling.ts`: `STAGE_RUN_COMMANDS`, `stageRun`.
- **IPC** — `board.move` takes an optional `stageId`; `runs.list` returns `stageId`, `passId`, `stageSeq`, `stageTransition`; `runs.result` returns `plan`.
- **Decisions / deviations**: a Classic `board.move` without `stageId` is unchanged (no pass, no stage fields). A completed stage that is not the last waits in `stage_done`; automatic gates follow with US-167. Old runs are not back-filled with `stage_id = 'in_progress'` (data_model.md updated). Stage commits skip hooks and signing (SpecForge-made commits on its own story branch). `data_model.md` gained `run.stage_transition`, `execution_space.stage_base_ref` and the migration 48 details.

## Test Coverage
- 32 tests: `packages/domain/test/built-in-denies.test.ts` (write scopes), `packages/application/test/stage-result.test.ts`, `context-assembler.test.ts` (stage prompt + handover + budget), `scheduler.test.ts` (StageRequested, priority, slots, conflict re-queue), `pipeline-service.test.ts` (passes), `board-service.test.ts` (pass start/end), `execution-service.test.ts` (3: stage commit + stageCompleted, write-scope violation, stage duration), `permission-broker.test.ts`, `packages/adapters/sqlite/test/stage-runs-store.test.ts` (5), `packages/adapters/git/test/stage-commits.test.ts` (4), `packages/core/test/stage-runs-ipc.test.ts` (2: Plan → Build on one worktree with handover and one commit; read-only stage write restored and failed).
- Coverage (2026-12-10, `pnpm coverage`: 291 files / 2140 tests passed, thresholds met): overall 93.0 % statements / 95.34 % lines; changed files — context-assembler 99.1 %, execution-spaces (git) 97.5 %, execution-store 97.1 %, board-service 95.1 %, scheduler 95.1 %, result-parser 98.9 %, core scheduling 100 %, core composition 89.3 %, core execution 83.3 %.
- Adjusted existing tests: `execution-store.test.ts` (the execution space now returns `sharedWithRun` / `stageBaseRef`), `core/test/pipeline-ipc.test.ts` (waits for the second `pipeline.changed`, which the watcher may announce instead of the save).
