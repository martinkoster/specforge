---
id: US-169
title: Grouped board view for long pipelines
status: done
size: S
epic: Story pipeline (Release 4)
---

## Business Value
Long pipelines stay readable on smaller screens.

## Description
As a **developer**, I want to **group more than five work stages into one *In Progress* column with stage chips** so that **the board fits my window**.

## Acceptance Criteria
- [x] AC-1: With more than five work stages a toggle groups them into one *In Progress* column; each card shows its stage as a chip.
- [x] AC-2: The toggle is remembered per project; the chips are filterable (click a chip to show only that stage).
- [x] AC-3: Drag targets in the grouped view offer the allowed stage via a drop menu.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8 (board)
- Related requirements: FR-143
- Release: R4

## Dependencies
- US-168 Board columns from the pipeline

## Implementation Details
- `packages/ui/src/board/KanbanBoard.tsx`:
  - `GROUP_THRESHOLD` (5) and `canGroup(board)`.
  - `viewColumns(board, { grouped })` shows one *In Progress* column when the pipeline has more than five stages; shorter pipelines and Classic keep their columns.
  - `resolveDrop(board, active, over, { grouped })` returns `chooseStage` for a card dropped onto the grouped column from outside it. A reorder inside the column keeps the card's stage.
  - `StageDropMenu` (exported) is a dialog with `role="menu"`: the allowed stages are enabled, the others are disabled and show the reason from the card's `targets`. Choosing a stage moves the card through `requestMove` (early-queue warning and capability gating as before).
  - `StageFilter`: stage chips with counts on top of the grouped column (also in epic lanes); a pressed chip shows only that stage.
  - Drag feedback on the grouped column: allowed when any stage is allowed.
  - Keyboard *Move to…* options still list each allowed stage.
  - Prop `grouped`.
- `packages/ui/src/board/StoryCard.tsx`: prop `stageChip` shows the stage name as a chip (`.stage-chip`) next to *Stage n of m*.
- `packages/ui/src/board/KanbanArea.tsx`: segmented *Stages / Grouped* (`Stage view`) for pipelines that can be grouped, remembered per project in `localStorage` (`specforge.board.stageView.<projectId>`; like the sidebar state, a renderer preference).
- `packages/ui/src/styles/areas/kanban.css`:
  - `.stage-chip`, `.stage-filter`, `.stage-filter-chip(-active)`, `.stage-menu`, `.stage-menu-item`.
  - `.kanban-columns` is now one flex row (`overflow-x: auto`); full columns have `flex: 1 1 0` with the minimum width, strips are fixed.
- `packages/main/test/board-pipeline.e2e.test.ts`: grouped journey (8 stages).
- **Fixes to US-168 found by the E2E journeys:**
  - The board still used the 5-column grid (`repeat(5, …)`). Stage columns and strips therefore wrapped into rows and the strips filled wide grid cells.
  - `closestCorners` let a drop near a narrow strip land on the strip. Collision detection now takes the droppable under the pointer and falls back to the closest corners (keyboard).
  - The collapse minimum is 180 px instead of 240 px (`COLUMN_MIN_WIDTH`, same value in the CSS). With 240 px, the five columns of a Classic board collapsed Ready in an ordinary window and broke `kanban.e2e.test.ts`.
- **Deviations:** the drop menu is a small dialog with a menu, not a popover at the drop point. It is shown for every drop from outside, even when only one stage is allowed, so the user sees where the story goes.

## Test Coverage
- Coverage (2026-12-11, `vitest run --coverage`): overall 92.93 % statements, 85.77 % branches, 90.53 % functions, 95.28 % lines; domain 99.2 % lines; `KanbanBoard.tsx` 89.8 %, `KanbanArea.tsx` 83.9 %, `StoryCard.tsx` 96.9 % statements. 2189 tests passed; the only failures in that run were the US-170 tests written first (red) for the next story.
- 11 tests:
  - `packages/ui/test/kanban-grouped.test.tsx` (10): threshold, grouped column, chips, five columns at 1000 px, chip filter, remembered toggle per project, no toggle for short pipelines, drop resolution, drop menu, drag feedback, keyboard targets.
  - `packages/ui/test/kanban-pipeline.test.tsx` (US-168 tests now use the width constants).
  - `packages/main/test/board-pipeline.e2e.test.ts` (+1 E2E: toggle, chip filter, mouse drag from Ready, menu with Stage 1 enabled and Stage 2 explained). The US-168 board budget is still green (best 90–220 ms); `kanban.e2e.test.ts` is green again.