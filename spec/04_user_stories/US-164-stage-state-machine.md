---
id: US-164
title: Story state machine with pipeline stages
status: done
size: M
epic: Story pipeline (Release 4)
---

## Business Value
The board's rules follow the project pipeline while human authorisation and Done stay protected.

## Description
As a **developer**, I want to **have the story state machine work with the stages of a pipeline** so that **stories move through configured stages safely**.

## Acceptance Criteria
- [x] AC-1: Story positions include the stage id; commands `moveToStage` (human gate), `advanceStage` (system, auto gate), `continueAnyway` (human override), `returnToStage` (human, from Review) and `backToReady` (human) follow `pipelineTransitions`.
- [x] AC-2: With the Classic pipeline every existing transition test passes unchanged (FR-021 behaviour).
- [x] AC-3: Agents can trigger no command; `Ready → stage` stays human-only and `Review → Done` stays the human approval (FR-023, FR-025).
- [x] AC-4: Story files keep `status: in_progress` and get `stage: <id>` while in a work stage; the indexer caches it as `story.stage_id`.
- [x] AC-5: Moves that are not allowed return a reason (e.g. *Build starts automatically after Design*).

## Technical Notes
- Related design document: domain model (state diagram), spec/03_design/technical_design/c4_architecture.md#ADR-032, spec/03_design/technical_design/data_model.md (story front matter)
- Related requirements: FR-021, FR-142, NFR-037
- Release: R4
- Generalise `packages/domain/src/story/state-machine.ts`.

## Dependencies
- US-163 Pipeline model, templates and validation
- US-156 Question broker and the awaiting-answer state

## Implementation Details
- `packages/domain/src/story/state-machine.ts`: `StoryState.stageId` (only inside In Progress, `isValidStoryState` checks it); new sub-state `stage_done` (a non-last stage completed and the next stage waits for a person; no slot held); `applyStageCommand(state, command, initiator, {stages, targetStageId?, stageCompleted?})` with `STAGE_COMMANDS` `moveToStage` (human), `advanceStage` (system), `continueAnyway` (human), `returnToStage` (human), `backToReady` (human) and `completeStage` (system: an ended stage run → `stage_done`, the last stage → Review). Agents are always refused; each command has one initiator; refusals give a reason (*Build starts automatically after Design.*, *Stages run in order: Build comes after Design.*, *Stories start in Design, the first stage.*, *Use Request corrections to return a story in Review to a stage.*, …). The FR-021 commands keep the stage inside In Progress (retry, resume, checks) and clear it when the story leaves.
- A failed automatic gate leaves the story `failed` in its stage; `continueAnyway` from `failed` needs `stageCompleted` (a crashed run must be retried or resumed first).
- `packages/application/src/indexing/parse-artifact.ts`: `ParsedStory.stageId` from `stage:` only while `status: in_progress`.
- `packages/adapters/sqlite/src/schema.ts`: migration 46 `story_stage` (`story.stage_id`, also in the rebuild DDL); `index-repository.ts` stores it and gives `BoardStoryRow.stageId`.
- `packages/application/src/board/board-service.ts`: `BoardService.stage(projectId, storyId, command, initiator, ctx)` applies a stage command, writes `status` + `stage` when they change (leaving In Progress removes `stage`), records the authorisation when a story leaves Ready, checks the AI capability for human moves that queue a run, and announces the command via `onTransition`. Scheduler events for stage runs come with the stage orchestration (US-166/US-167); `notifyScheduler` accepts stage commands without posting.
- `packages/ipc-contract` / `packages/ui/src/board/StoryCard.tsx`: sub-state `stage_done` (*Stage done*).
- Design gap closed: the design had no sub-state for "waiting at a human gate"; `stage_done` was added (domain_model.md updated). data_model.md: the delivered migration numbering 45 / 46 / 47.
- AC-2: every FR-021 transition row of `story-state-machine.test.ts` passes unchanged; only the count of valid positions grew by the new sub-state (2 × (4 + 10)).

## Test Coverage
- `packages/domain/test/stage-state-machine.test.ts` (30 tests incl. a fast-check property over random pipelines and command sequences: agents never move, nothing reaches Done, Ready is left only by a person into the first stage, Review only from the last stage, the stage is always one of the pipeline's).
- `packages/application/test/board-service.test.ts` (+3), `packages/application/test/parse-artifact.test.ts` (+2), `packages/adapters/sqlite/test/feature-index.test.ts` (+1).
- Domain coverage 98.7 % statements (`state-machine.ts` 97.5 % statements, 100 % lines).
