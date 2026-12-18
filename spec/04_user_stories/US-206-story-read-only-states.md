---
id: US-206
title: Read-only states and unsaved edits in the drawer
status: done
size: S
epic: Story details on the board (Release 4)
---

## Business Value
Nobody edits a story the agent is already implementing or one that is Done, and no typed text is lost by switching stories.

## Description
As a **developer**, I want **the drawer to explain why a story cannot be edited and to protect unsaved edits** so that **I steer running work the right way and never lose changes**.

## Acceptance Criteria
- [x] AC-1: Domain `editability(state)` returns null for Backlog/Ready and a reason otherwise; superseded stories are read-only too.
- [x] AC-2: In Progress / Review: no edit icons; info callout "Changes would not reach the running agent — use *Request corrections*" (Review: the button opens the corrections dialog).
- [x] AC-3: Done: read-only with *Create rework story* (opens the rework flow of FR-109 pre-filled with the story).
- [x] AC-4: With unsaved section edits, switching to another card, closing the drawer or Esc asks *Discard changes?* (*Discard* / *Keep editing*); the section heading shows an unsaved dot.

## Technical Notes
- Related design document: ADR-038 (2), user_flows.md#UF-29 steps 4/9
- Related requirements: FR-177, FR-109
- Intent decision: D48 (3)
- Release: R4

## Dependencies
- US-205 Edit a story section in the drawer

## Implementation Details
- `packages/domain/src/story/sections.ts` `editability(state, {supersededBy})`: Backlog/Ready editable; In Progress, Review, Done and superseded stories give the reason.
- `packages/ui/src/board/StoryDetailsTab.tsx` `ReadOnly` callout: Review → *Request corrections* (switches to *Activity* with the review), Done → *Create rework story* (feature wizard pre-filled with `Rework US-x: title`).
- `packages/ui/src/board/StoryDrawer.tsx`: unsaved edits ask *Discard changes?* (Keep editing / Discard) before closing, Esc and switching cards (`onDirtyChange` → `KanbanBoard` guards `setOpen`).

## Test Coverage
- Coverage (lines): `sections.ts` 100 %, `StoryDetailsTab.tsx` 100 %, `StoryDrawer.tsx` 81 %.
- Tests: `packages/domain/test/story-sections.test.ts` (1), `packages/ui/test/story-drawer.test.tsx` (2), `packages/core/test/story-details-ipc.test.ts` (Done refused).
