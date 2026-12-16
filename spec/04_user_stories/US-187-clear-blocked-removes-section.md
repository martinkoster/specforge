---
id: US-187
title: Remove the Blockers section with Clear blocked
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Clearing a blocker leaves no stale explanation in the file that the project's own skills would still read.

## Description
As a **developer**, I want **choose to remove the Blockers section when I clear the Blocked marker** so that **the story file says the same as the board**.

## Acceptance Criteria
- [x] AC-1: *Clear blocked* (card or drawer) of a story whose file has the blocker section opens *Clear the Blocked marker of US-xxx?* showing the section text and the checkbox *Also remove the Blockers section* (checked).
- [x] AC-2: Confirming with the checkbox checked writes the status (FR-157) and removes the heading and its lines up to the next heading of the same or higher level (subsections included); nothing else changes.
- [x] AC-3: With the checkbox unchecked only the status line changes; *Cancel* changes nothing.
- [x] AC-4: A story in SpecForge's own format (`blocked:` key) is cleared without the question.

## Technical Notes
- Related design document: ADR-037 (7c), use_cases.md#UC-060 6b
- Related requirements: FR-162, FR-157
- Intent decision: D44
- Release: R4

## Dependencies
- US-181 Blocked marker on the board
- US-180 Write back in the file's own format

## Implementation Details
- `packages/application/src/stories/front-matter.ts`: `sectionRange` (heading of any level, case-insensitive, up to the next heading of the same or a higher level, subsections included), `sectionText`, `removeSection`.
- `packages/application/src/board/board-service.ts`: `blockerSection(projectId, storyId)` (null for SpecForge's own format), `clearBlocked(…, {removeSection})`; `writeKeys` takes an optional body transform so status and section change in one write.
- `packages/ipc-contract/src/contract.ts`: `stories.clearBlocked {removeSection?}`, query `stories.blockerSection`; handlers in `packages/core/src/composition.ts`.
- `packages/ui/src/board/ClearBlockedDialog.tsx` (new): shows the section, *Also remove the Blockers section* checked; `KanbanArea` opens it when the file has a section, otherwise clears at once.

## Test Coverage
- Coverage: front-matter.ts 100 %, board-service.ts 99.4 %, ClearBlockedDialog.tsx 100 %, KanbanArea.tsx 81.9 % lines
- `packages/application/test/minimal-front-matter.test.ts` (+2), `packages/application/test/board-service.test.ts` (+3), `packages/ui/test/clear-blocked.test.tsx` (3), `packages/core/test/blocked-marker-ipc.test.ts` (+1); E2E in US-191.
- 9 tests.
