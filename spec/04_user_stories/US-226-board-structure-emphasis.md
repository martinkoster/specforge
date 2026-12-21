---
id: US-226
title: Blue emphasis in the board structure
status: done
size: XS
epic: Light theme colour refresh (Release 4, D50)
---

## Business Value
Counts, selection and drop targets in blue make the board readable at a glance and make drag and drop safer.

## Description
As a **SpecForge user**, I want **column counts, the selected card and drop targets highlighted in blue** so that **I read the board quickly and drop cards where I mean to**.

## Acceptance Criteria
- [x] AC-1: Column header counts are filled `--accent` pills with `--on-accent` text; a count of 0 stays neutral.
- [x] AC-2: The selected card (open in the drawer or selected for dependency lines) has a 2 px `--accent` ring.
- [x] AC-3: While dragging, allowed drop targets show `--accent-subtle` with a dashed `--accent` border; disallowed targets keep their reason text and no accent; gate columns of the pipeline show the gate icon in `--accent-text`.
- [x] AC-4: The 200-story board budget (`board-pipeline.e2e.test.ts`) still renders within 1 s.

## Technical Notes
- Related design document: ui_design_concept.md §4.2 (Kanban), §8.10 (group *Board structure*)
- Related requirements: FR-188, FR-143 (pipeline columns)
- Styles in `styles/areas/kanban.css` (`.column-allowed`, `.column-disallowed`, column header, card selection).

## Dependencies
- US-222 Blue accent palette and teal info status in the tokens

## Implementation Details
- `KanbanBoard.tsx`: column count pill is `pill-neutral` only for 0, otherwise filled accent; passes `open` to the card.
- `StoryCard.tsx`: `open` → class `card-open`; `kanban.css`: `.card-selected, .card-open` 2 px `--accent` outline; gate icon `--accent-text`; drop targets `column-allowed` keep `--accent-subtle` + dashed accent border, disallowed ones no accent.

## Test Coverage
- `packages/ui/test/colour-emphasis.test.tsx`, E2E `visual-refresh.e2e.test.ts` (count pills, open-card ring) and `board-pipeline.e2e.test.ts` (200 stories within 1 s, green).
