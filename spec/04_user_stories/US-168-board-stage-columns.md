---
id: US-168
title: Board columns from the pipeline
status: done
size: M
epic: Story pipeline (Release 4)
---

## Business Value
The board shows exactly the project's workflow and explains what each card is waiting for.

## Description
As a **developer**, I want to **see the project's stages as board columns with clear card states** so that **I know where every story is and what I can do**.

## Acceptance Criteria
- [x] AC-1: The board renders one column per pipeline state in order (swimlanes, dependency badges and queue as before) and re-renders on `pipeline.changed`.
- [x] AC-2: Cards show the sub-state incl. *Awaiting answer*, *Stage n of m*, and counters for open questions and unconfirmed assumptions; clicking the counter opens the question card.
- [x] AC-3: While dragging, allowed targets are highlighted; disallowed ones explain why on hover and keyboard focus.
- [x] AC-4: Columns below their minimum width collapse to a strip with name and count; keyboard moves (card menu *Move to…*) offer only allowed targets.
- [x] AC-5: Board performance stays within NFR budgets for 200 stories with 8 stages.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8 (board), spec/03_design/functional_design/use_cases.md#UC-056
- Related requirements: FR-143
- Release: R4

## Dependencies
- US-164 Story state machine with pipeline stages
- US-038 Kanban board with drag & drop

## Implementation Details
Implemented 2026-12-11.

- **Domain** — `packages/domain/src/pipeline/move-targets.ts`: `moveTargets(state, stages)` → per board column (`backlog`, `ready`, each stage id, `review`, `done`) null (allowed, or the card's own column) or the reason, from the same rules that decide the move (`moveStory` for the fixed states, `applyStageCommand` `moveToStage` for stages, `backToReady` for a stage card → Ready; Classic: the classic moves).
- **Application** — `PipelineService.effective` (and so `passStages` / `stageSettings`) reads the cached pipeline (refreshed on open, save, watcher and skill changes) instead of re-reading and re-validating the file per call; `StageOrchestrator.actions(…, known?)` takes an already loaded story state.
- **IPC / core** — `board.get` returns `stages [{id, name, gate}]` (the pipeline in force) and per card `targets`; `board.move` to Ready of a card in a work stage goes *Back to Ready* (the pass ends).
- **UI** — `KanbanBoard`: `viewColumns` (Backlog, Ready, one column per stage, Review, Done; Classic keeps *In Progress*; cards without a stage are shown in the first stage), stage headers with a gate icon (`Hand` *You move stories here* / `Zap` *Stories move here automatically after X*), `resolveDrop` with `stageId`, drag feedback while a card is dragged (`column-allowed` / `column-disallowed` with the reason as label and tooltip), `collapsedColumns` (the emptiest columns that do not fit collapse to 40 px strips with name and count, click expands; width measured with a `ResizeObserver`, nothing collapses before it is known), keyboard *Move to…* lists only the allowed targets (`moveOptions`), reordering inside the own stage stays a plain move; `StoryCard` *Stage n of m* with a segmented bar (text for screen readers), *Awaiting answer* chip and assumption count as before; `KanbanArea` reloads on `pipeline.changed` and passes `stageId` to `board.move`; styles in `areas/kanban.css` (tokens only).
- **Performance (AC-5)** — the board of 200 stories in 8 stages renders in ≈ 0.3–0.4 s (best of three; `packages/main/test/board-pipeline.e2e.test.ts`, budget 1 s, NFR-013). Two findings on the way: per-card stage lookups re-read the pipeline file (0.8–2.7 s in the core; now 6–22 ms), and the E2E global setup built the renderer with Vitest's `NODE_ENV=test`, i.e. React's development runtime — it now builds the production bundle the app ships (`e2e-global-setup.ts`), which also affects the timing of the existing E2E budget tests.
- **E2E helpers** — new projects use the Default pipeline; `createProject` pins the Classic pipeline (`.specforge/pipeline.yaml`) for the journeys of Releases 1–3 unless `pipeline: 'default'` is passed (US-176 covers the zero-configuration journey).
- **Deviations**: the grouped view (> 5 stages) is US-169; the column min width was 240 px (strip 40 px), lowered to 180 px by US-169 so that five columns fit an ordinary window; a refused drop shows the reason in the board's alert callout (existing pattern) rather than a separate toast.

## Test Coverage
- Coverage (2026-12-11, `vitest run --coverage`): overall 93.05 % statements, 85.83 % branches, 90.68 % functions, 95.39 % lines; domain 99.9 % lines; `KanbanBoard.tsx` 91.4 %, `StoryCard.tsx` 96.9 % statements. 2178 tests passed; each full run had one or two different timing flakes under load (`capabilities`, `app`, `epic-review`, the license scan in `ci.test.ts`), and each of them passed when re-run alone.
- 22 tests: `packages/domain/test/move-targets.test.ts` (4), `packages/domain/test/move-targets.perf.test.ts` (1), `packages/application/test/pipeline-service.test.ts` (2, cached lookups), `packages/core/test/board-pipeline-ipc.test.ts` (1), `packages/ui/test/kanban-pipeline.test.tsx` (9: columns, Classic, drops, card details, drag feedback, keyboard targets, collapse function and strips, reload on `pipeline.changed`), `packages/main/test/board-pipeline.e2e.test.ts` (1, render budget); existing board, swimlane and dependency UI tests unchanged and green; E2E journeys `decision-log` and `question-card` re-run green with the Classic pinning.
