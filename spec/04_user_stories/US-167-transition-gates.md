---
id: US-167
title: Transition gates and automatic stage starts
status: done
size: M
epic: Story pipeline (Release 4)
---

## Business Value
Stories flow through automatic stages without clicks but stop where a human must look.

## Description
As a **developer**, I want to **have automatic transitions start the next stage only after a clean stage** so that **I intervene only when something needs me**.

## Acceptance Criteria
- [x] AC-1: `StageOrchestrator` queues the next stage when the previous stage run completed with a valid result, all confirmed checks passed, no DoD item is *not met* and no blocking question is open; the slot is kept when it starts immediately.
- [x] AC-2: Otherwise the story stays in its stage with the reason and the actions *Retry*, *Resume*, *Continue anyway* (recorded human override) and *Back to Ready*.
- [x] AC-3: A human gate leaves the story in its stage with *Move to <next stage>*; the last stage moves to Review automatically.
- [x] AC-4: The scheduler keeps its order (corrections and resumes first, then FIFO by authorisation time).

## Technical Notes
- Related design document: spec/03_design/technical_design/service_design.md (StageOrchestrator, Scheduler), spec/03_design/functional_design/business_processes.md#BP-10, spec/03_design/functional_design/use_cases.md#UC-056
- Related requirements: FR-142, FR-027
- Release: R4

## Dependencies
- US-166 Stage runs on a shared story branch with handover
- US-042 Scheduler: queue, slots and automatic start

## Implementation Details
Implemented 2026-12-11.

- **Domain** — `packages/domain/src/pipeline/gates.ts`: `StageRunReport`, `gateIssues` (no valid result; checks failed / timed out / could not run — checks awaiting confirmation were not executed and do not count; DoD items *not met*; open blocking questions) and `nextTransition(stages, stageId, report)` → `advance` / `await_human` (with the findings as hint) / `to_review` (the last stage always; Review is the human step that shows the findings) / `stopped` (*Build did not start automatically: …*).
- **Application**
  - `pipeline/stage-orchestrator.ts` — `StageOrchestrator.onStageFinished` (`completeStage`, then per decision: notice for a human gate, `stop` = sub-state `failed` + reason for a stopped gate, `advanceStage` + a follow-up that posts `StageRequested {advance, trigger: auto_gate}`; a refused advance, e.g. an invalid pipeline file, stops with that reason); `continueAnyway` (needs a completed run of the current stage, logs *Continue anyway: a person started Build despite the stopped gate.* in that run's log, queues the next stage with trigger `continue_anyway`, or moves to Review after the last stage); `backToReady` (ends the pass, cancels a still active run); `actions` for the card (*Stage n of m*, `moveTo` for a waiting human gate, `continueAnyway`, `backToReady`).
  - `execution/execution-service.ts` — `transitions.stageCompleted(…, {runId, report})` with result validity, check results and DoD reports; a returned follow-up runs after the run is marked completed, so the next stage takes over the slot.
  - `scheduling/scheduler.ts` — `StageRequested.trigger` becomes the run's start trigger when it starts at once; `advance` and `return` are queued with priority 0 (ADR-033: the next stage keeps the slot), `start` keeps the FIFO order by authorisation time.
- **IPC** — `stories.continueAnyway`, `stories.backToReady`; `board.get` cards carry `stage {id, name, seq, total, moveTo, continueAnyway, backToReady}` (null/absent outside the work stages).
- **Core** — `composition.ts`: `StageOrchestrator` wiring (pinned stages, open blocking questions from `agent_question`, run log line, `StageRequested` with the authorisation time); `scheduling.ts`: `STAGE_RUN_COMMANDS` only `moveToStage` / `returnToStage` (automatic and overridden starts are queued by the orchestrator).
- **UI** — `StoryCard` shows *Stage n of m · Name* and the buttons *Move to <next>*, *Continue anyway*, *Back to Ready* (`onStageAction`, refusals in the board's alert); `KanbanArea` maps them to `board.move {stageId}` / `stories.continueAnyway` / `stories.backToReady`; styles `.card-stage`, `.card-stage-actions`.
- **Decisions / deviations**: the event is `StageRequested {transition: 'advance', trigger}` instead of a separate `StageAdvanced` (service_design.md updated). The start trigger is recorded on the run when the stage starts in the same scheduler evaluation (otherwise the evaluating event's trigger); the override itself is always logged in the stopped run's log. *Retry* / *Resume* of stage runs follow with US-170; the board columns per stage with US-168.

## Test Coverage
- 25 tests: `packages/domain/test/stage-gates.test.ts` (5), `packages/application/test/stage-orchestrator.test.ts` (9), `execution-service.test.ts` (1: report + follow-up after completion), `scheduler.test.ts` (2: start trigger; slot kept / corrections first / FIFO), `packages/core/test/stage-gates-ipc.test.ts` (4: automatic gate → Build → Review with `auto_gate`; stopped gate + Continue anyway; Back to Ready + new pass; human gate with *Move to Build*), `packages/ui/test/kanban-board.test.tsx` (2).
- Coverage (2026-12-11, `pnpm coverage`: 294 files / 2163 tests passed, thresholds met): overall 92.9 % statements / 95.2 % lines; stage-orchestrator 96.9 %, application pipeline folder 97.8 %, execution-service 94.1 %, scheduler 95.2 %, StoryCard 100 %, KanbanBoard 90.2 %, core composition 89.5 %.
