---
id: US-170
title: Corrections and retries per stage
status: done
size: M
epic: Story pipeline (Release 4)
---

## Business Value
Feedback goes back to the stage that caused the problem instead of starting over.

## Description
As a **reviewer**, I want to **choose the stage a correction returns to** so that **the right skill fixes the problem and later stages re-verify it**.

## Acceptance Criteria
- [x] AC-1: *Request corrections* offers a stage picker (default: last stage that changed code); the correction run of that stage resumes its session where possible with the feedback, overridden assumptions and failed DoD items.
- [x] AC-2: After the correction the later stages of the pass run again according to their gates; the pass keeps its pinned stage list.
- [x] AC-3: Failed or interrupted stage runs offer *Retry* (fresh session) and *Resume* in their stage; *Back to Ready* ends the pass and keeps the branch as for *Reject*.
- [x] AC-4: IPC `stories.returnToStage {storyId, stageId, feedback}`.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md#UC-059, spec/03_design/functional_design/user_flows.md#UF-28, spec/03_design/technical_design/service_design.md (StageOrchestrator)
- Related requirements: FR-144, FR-045
- Release: R4

## Dependencies
- US-167 Transition gates and automatic stage starts
- US-059 Request corrections with session resume

## Implementation Details
- `packages/domain/src/pipeline/corrections.ts` (new): `correctionStage(stages, runs)` is the default stage of a correction: the last pinned stage whose latest run changed files. Without one it is the last stage that ran, and without any run the last stage.
- `packages/application/src/pipeline/stage-orchestrator.ts`:
  - `correctionTargets(projectId, storyId)`: the stages of the pass that reached Review, each with its latest run, and `defaultStageId`.
  - `returnToStage(projectId, storyId, stageId, feedback, {fresh})`:
    - reopens the pass and stores the feedback;
    - applies the domain `returnToStage`;
    - asks for the correction run with the stage's latest run as parent.
    - A refused return restores the previous correction and ends the pass again.
  - `backToReady` keeps the branch (`keepBranch`).
  - New optional deps `corrections` (`reviewPass`, `reopenPass`, `endPass`, `passRuns`, `get`/`set`, `request`) and `keepBranch`.
- `packages/application/src/pipeline/pipeline-service.ts`:
  - `reviewPass` and `reopenPass` (same pass id, pinned stages and worktree).
  - `passStages` of a story in Review uses the stages of the pass that brought it there.
  - Store port `lastPass`, `reopenPass`; implemented in `packages/adapters/sqlite/src/pipeline-repository.ts` (no migration).
- `packages/application/src/scheduling/scheduler.ts`: `CorrectionRequested` / `RetryRequested` / `ResumeRequested` take an optional `stage {stageId, transition}`. The queue entry, run and launch then carry the stage and pass like `StageRequested`.
- `packages/core/src/scheduling.ts`:
  - Retry and Resume post the parent run's stage.
  - `returnToStage` is no longer a `STAGE_RUN_COMMANDS` entry; the orchestrator queues the correction run.
- `packages/core/src/execution.ts`:
  - Every stage run with a pass continues in the pass's worktree.
  - Retry and resume keep the stopped run's `stageBaseRef`, so their diff covers the stage's uncommitted work; corrections diff from HEAD.
  - A fresh stage correction gets the summary of that stage's previous run (UC-059 3a).
- `packages/core/src/composition.ts`:
  - Orchestrator deps; `review.correctionOptions` returns `stages` (with resumability) and `defaultStageId`.
  - `review.requestCorrections` of a pipeline story returns to the default stage.
  - New handler `stories.returnToStage`.
  - A non-resumable stage session needs `fresh`, as in US-059. A stage without a run in the pass gets a fresh correction run on the story's last run.
  - `board.runAction` *discard* of a stage story is Back to Ready.
  - `runs.recovery` returns the stopped run's `stage`.
- `packages/ipc-contract/src/contract.ts`: `stories.returnToStage {projectId, storyId, stageId, feedback, fresh?}` (AC-4); `review.correctionOptions.stages/defaultStageId`; `runs.recovery.stage`.
- `packages/ui/src/review/ReviewPanel.tsx`:
  - *Return to stage* select (read-only stages marked), pre-selected with the default.
  - Note *X and Y will run again afterwards.*
  - Fresh-run hint per stage; sends `stories.returnToStage`.
- `packages/ui/src/board/RunRecoveryDialog.tsx`: for a stage run, *Recover US-x in Build*, *Retry Build* (no branch choice, pass worktree), *Resume Build*, *Back to Ready* (ends the pass, branch kept).
- **Deviations:**
  - The overridden assumptions and failed DoD items reach the correction through the pre-filled feedback (US-125 / US-162), not as separate fields.
  - A stage retry always continues in the pass's worktree; the US-055 branch choice does not apply.
  - The handover of a correction run still lists the latest run of every stage of the pass.
## Test Coverage
- Coverage (2026-12-11, `vitest run --coverage`): overall 93.01 % statements, 85.84 % branches, 90.65 % functions, 95.35 % lines; domain 99.9 % lines; `corrections.ts` 100 %, `scheduler.ts` 95.2 %, `ReviewPanel.tsx` 88.8 %, `composition.ts` 89.4 %, core `execution.ts` 84.9 % statements. 2207 tests passed; the one failure was the intermittent license-scan test in `tooling/test/ci.test.ts`, which shells out to `pnpm check:licenses` and passed on re-run.
- 22 tests:
  - `packages/domain/test/stage-corrections.test.ts` (3)
  - `packages/application/test/stage-orchestrator.test.ts` (+5)
  - `packages/application/test/scheduler.test.ts` (+2)
  - `packages/application/test/pipeline-service.test.ts` (+1)
  - `packages/adapters/sqlite/test/stage-runs-store.test.ts` (+1)
  - `packages/core/test/stage-corrections-ipc.test.ts` (4, real core + Git + MockAdapter): correction to Build with a resumed session, then Test again, one pass, the correction commit; *Request corrections* picks the default stage; Retry and Resume in the stage; Back to Ready keeps the branch.
  - `packages/ui/test/review-panel.test.tsx` (+2)
  - `packages/ui/test/run-recovery.test.tsx` (+1)
- Note: the SQLite `lastPass` / `reopenPass` were written just before their test (the test passed at once); every other piece went red first.