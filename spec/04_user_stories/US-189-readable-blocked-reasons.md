---
id: US-189
title: Readable blocked reasons and blocked count
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Blocked stories are understandable at a glance, even with several reasons and on narrow columns.

## Description
As a **developer**, I want **see several blocker lines as a list and the blocked count on one line** so that **I can read why a story is blocked without deciphering joined text**.

## Acceptance Criteria
- [x] AC-1: A Blocked reason of several blocker lines is stored newline-separated and shown as a list (one item per line, as written) on the card, in the drawer and in the import summary.
- [x] AC-2: The Backlog header's *n blocked* count stays on one line in a 180 px column (no overflow).
- [x] AC-3: A single-line reason is shown as before.

## Technical Notes
- Related design document: ADR-037 (7b), ui_design_concept.md
- Related requirements: FR-164, FR-155
- Intent decision: D44
- Release: R4

## Dependencies
- US-181 Blocked marker on the board

## Implementation Details
- `packages/domain/src/project/blocker-lines.ts`: reasons stored newline-separated; `blockedReasonLines`, `blockedReasonText` (joined by `; ` without doubled dots); `packages/domain/src/story/state-machine.ts` refusal message uses it.
- `packages/ui/src/board/BlockedReason.tsx` (new): paragraph for one line, list *Blocked reasons* for several — used in `StoryCard` (badge title via `blockedReasonText`), `StoryDrawer`, `ImportSummaryDialog`.
- `packages/ui/src/styles/areas/kanban.css`: `.column h2` wraps, the *n blocked* pill does not shrink and stays on one line; `.blocked-reasons`.

## Test Coverage
- Coverage: blocker-lines.ts 100 %, BlockedReason.tsx 100 %, state-machine.ts 100 % lines
- `packages/domain/test/blocker-lines.test.ts` (1 of 4), `packages/domain/test/story-state-machine.test.ts` (+1), `packages/ui/test/blocked-reasons.test.tsx` (4).
- 6 tests.
