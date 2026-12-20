---
id: US-212
title: Full view of a story
status: done
size: S
epic: Story details on the board (Release 4)
---

## Business Value
Long stories can be read and edited with the whole window when the drawer is too narrow.

## Description
As a **developer**, I want **to maximize the story drawer to a full page and restore it** so that **long stories are comfortable to read and edit**.

## Acceptance Criteria
- [x] AC-1: *Maximize* in the drawer header shows the same `StoryView` as a full page over the board (content max 960 px, centred); *Restore* returns to the drawer at its previous width.
- [x] AC-2: Esc in the full view restores first, a second Esc closes (with the unsaved-edits guard of US-206).
- [x] AC-3: Toggling keeps an open section editor with its unsaved text and the active tab.
- [x] AC-4: *Maximize* / *Restore* are keyboard reachable and announced (`aria-pressed`).

## Technical Notes
- Related design document: ui_design_concept.md §8.8 Full view, user_flows.md#UF-29 step 9
- Related requirements: FR-182
- Intent decision: D48 (1)
- Release: R4

## Dependencies
- US-206 Read-only states and unsaved edits in the drawer

## Implementation Details
- `packages/ui/src/board/StoryDrawer.tsx`: *Maximize* switches to the full view (`.story-full`) with the same content, open editor and tab; Esc and *Restore* return to the drawer width; the resize handle is hidden in the full view.
- `packages/ui/src/styles/areas/kanban.css`: `.story-full`.

## Test Coverage
- Coverage (lines): `StoryDrawer.tsx` 81 %.
- Tests: `packages/ui/test/story-drawer.test.tsx` (1 covering AC-1 – AC-4), E2E `story-drawer.e2e.test.ts` (Maximize by keyboard, Esc restores, axe in the full view).
