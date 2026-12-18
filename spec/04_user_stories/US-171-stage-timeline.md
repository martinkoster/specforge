---
id: US-171
title: Stage timeline in the review and story drawer
status: done
size: M
epic: Story pipeline (Release 4)
---

## Business Value
The reviewer sees how each stage contributed and why.

## Description
As a **reviewer**, I want to **see a timeline of the story's stages with their decisions, questions and diffs** so that **I review the story stage by stage when needed**.

## Acceptance Criteria
- [x] AC-1: The review and story drawer show `StageTimeline` entries per stage of the pass: skill and version, outcome, duration, commit; *skill changed since this run* when applicable.
- [x] AC-2: Expanding an entry shows plan (planning stages), decision log, questions and answers, assumptions, DoD checklist and check results of that stage.
- [x] AC-3: Selecting an entry shows the diff of that stage's commit; the overall diff stays the default.
- [x] AC-4: IPC `stories.timeline {storyId}`; keyboard-operable, contrast passes.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8 (StageTimeline), spec/03_design/functional_design/use_cases.md#UC-058, spec/03_design/functional_design/user_flows.md#UF-28
- Related requirements: FR-151, FR-047
- Release: R4

## Dependencies
- US-166 Stage runs on a shared story branch with handover
- US-152 Decision log in the review and run panel
- US-162 Confirm or override assumptions in the review

## Implementation Details
- `packages/adapters/sqlite/src/schema.ts` — migration 49 `stage_commit` (`run.stage_commit`); `execution-store.ts` `setStageCommit` / `stageCommit`.
- `packages/application/src/execution/execution-service.ts` — the stage commit id is stored with the run (`ExecutionStorePort.setStageCommit`).
- `packages/application/src/pipeline/stage-timeline.ts` (new, exported) — pure `buildStageTimeline`: one entry per pinned stage from its latest run (status done / failed / running / waiting / not started, gate findings = failed *Stopped at the gate*, `current` while the story is in the stage), skill name + source + short hash + *changed*, duration, commit, attempts and counters (decisions, deviations, questions, open questions, assumptions, unconfirmed, DoD met/total incl. the latest check attempt, needs correction, plan, files).
- `packages/core/src/stage-timeline.ts` (new) — `storyTimeline` gathers the run facts (result, `run_skill`, `run_decision`, `agent_question`, check results, stage commit) of the open pass, else the pass that reached Review; overall diff = `CoreExecutionSpaces.storyChanges` (branch base; git: latest run of the pass, non-git: first run's snapshot).
- `packages/core/src/execution.ts` — `storyChanges` next to `changes` (shared `changesSince`); `packages/core/src/review.ts` — `versions(..., scope)`: `stage` compares the stage commit (uncommitted: worktree) with its stage base; `composition.ts` — IPC `stories.timeline`, `review.fileVersions {scope}`.
- `packages/ipc-contract/src/contract.ts` — `stories.timeline {projectId, storyId}` → `{passId, entries, overall {runId, files}}`; `review.fileVersions` optional `scope: 'run' | 'stage'`.
- UI: `packages/ui/src/review/StageTimeline.tsx` (new; `full`: tablist *Overall diff* + steps with roving focus (←/→, Home, End, automatic activation), selected stage opens `Stage sections` tabs Diff / Plan / Decisions / Questions / Assumptions / Definition of done — empty ones hidden — reusing `ChangedFiles` (`scope: 'stage'`), `RunDecisionLog`, `RunQuestions`, `AssumptionList`, `DodChecklist`; `compact`: vertical list, `aria-current="step"` for the current stage with a pulsing dot (static with reduced motion), a step expands its sections; a failed load renders nothing), `ChangedFiles.tsx` (extracted from `ReviewPanel`), `ReviewPanel.tsx` (timeline above the summary; a pipeline story's *Changed files* are the overall diff of its branch), `StoryDrawer.tsx` / `KanbanBoard.tsx` (`renderTimeline(card)`, `timeline`, inline *Move to <next stage>* gate action) and `KanbanArea.tsx`; styles `styles/components/stage-timeline.css` (tokens only).
- Spec: `data_model.md` — `run.stage_commit`, migration 49.
- Deviation: in non-git mode there are no stage commits; the stage diff shows the run's changes since its snapshot against the current files.

## Test Coverage
- Coverage of the new/changed files (lines): `application/pipeline/stage-timeline.ts` 100 %, `core/stage-timeline.ts` 93.9 %, `core/review.ts` 81.5 %, `StageTimeline.tsx` 97.9 %, `ChangedFiles.tsx` 94.4 %, `StoryDrawer.tsx` 81.8 % — 94.3 % together.
- Tests (18): `packages/application/test/stage-timeline.test.ts` (4), `packages/application/test/execution-service.test.ts` (1, stage commit stored), `packages/adapters/sqlite/test/stage-runs-store.test.ts` (1, migration 49), `packages/core/test/stage-timeline-ipc.test.ts` (1, real core + Git: entries, commits, overall and per-stage diffs), `packages/ui/test/stage-timeline.test.tsx` (8), `packages/ui/test/kanban-pipeline.test.tsx` (2, drawer timeline + gate action), `packages/main/test/stage-timeline.e2e.test.ts` (1, Default pipeline with the scripted agent, keyboard, stage diff, axe contrast light/dark).
- Full suite: 2,230 tests, the two failures it found (lint formatting of the new E2E, `review-panel.test.tsx` alert from the timeline's failed load) fixed and re-run green.
