---
id: US-181
title: Blocked marker on the board
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Stories waiting for a human decision are visible as blocked and cannot slip into Ready by accident.

## Description
As a **developer**, I want **blocked stories to show their reason and to need an explicit unblock** so that **nobody starts work that is waiting for a decision**.

## Acceptance Criteria
- [x] AC-1: A story with the Blocked marker shows a *Blocked* badge with its reason on the card and in the drawer; Backlog shows the count of blocked stories.
- [x] AC-2: Moving it to Ready (drag, *Move to…*, keyboard) is refused with the reason; the domain state machine refuses the transition as well (not only the UI).
- [x] AC-3: *Clear blocked* (card menu, drawer) is a human command (`stories.clearBlocked`) that writes the cleared state back through the minimal editor (reverse mapping of Backlog, or removes `blocked:`); afterwards the move to Ready is allowed if the story is approved.
- [x] AC-4: The marker is independent of dependency badges (*Blocked by n*), which keep their meaning.
- [x] AC-5: In SpecForge's own format, *Mark as blocked…* with a reason writes `blocked: "reason"`.

## Technical Notes
- Related design document: domain_model.md#Story, use_cases.md#UC-014, ADR-037 (5)
- Related requirements: FR-155, FR-157
- Intent decision: D43
- Release: R4

## Dependencies
- US-178 Index specification files through the mapping
- US-180 Write back in the file's own format
- US-038 Kanban board with drag & drop

## Implementation Details
- `packages/domain/src/story/state-machine.ts` — `StoryState.blocked` (reason, `''` = none given, null = not blocked); `approveForReady` is refused with *Blocked: <reason>. Clear the Blocked marker before moving it to Ready.* — so `moveStory`, `moveTargets` and every board path refuse it.
- `packages/application/src/board/board-service.ts` — `BoardStoryRow.blocked` / `epicName`, card field `blocked`; `move` passes the marker to the domain; `markBlocked(projectId, storyId, reason)` (Backlog only; own format → `blocked: reason`, imported file → the mapping's Blocked status value, refused when the mapping has none) and `clearBlocked` (removes `blocked:`, a Blocked status value becomes the reverse-mapped Backlog value) through the line editor (US-180).
- `packages/adapters/sqlite/src/index-repository.ts` — board rows read `blocked_reason` and `epic_name`.
- `packages/ipc-contract/src/contract.ts` — card fields `blocked`, `epicName`; commands `stories.clearBlocked`, `stories.markBlocked`.
- `packages/core/src/composition.ts` — handlers; `board.get` targets include the marker.
- `packages/ui/src/board/StoryCard.tsx` (*Blocked* badge with the reason as title, reason line, *Clear blocked*), `StoryDrawer.tsx` (`BlockedMarker`: reason + *Clear blocked*, or *Mark as blocked…* with a reason field in Backlog), `KanbanBoard.tsx` (`onBlockedAction`, Backlog header *n blocked*), `KanbanArea.tsx` (IPC); styles in `kanban.css` / `badge.css` (`pill-danger`).
- Deviation: there is no card menu; *Clear blocked* is a card button, *Mark as blocked…* is in the drawer (keeps Backlog cards compact).

## Test Coverage
- `packages/domain/test/story-state-machine.test.ts` (+2), `packages/domain/test/move-targets.test.ts` (+1) — AC-2
- `packages/application/test/board-service.test.ts` (+6) — AC-1–AC-5
- `packages/core/test/blocked-marker-ipc.test.ts` (2, real core + mapping file) — AC-1–AC-3, AC-5
- `packages/ui/test/kanban-blocked.test.tsx` (5) — AC-1, AC-3–AC-5
- Coverage: board-service.ts 99 % lines, StoryDrawer.tsx 89 %, state-machine.ts covered by the domain suites.
