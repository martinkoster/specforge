---
id: US-201
title: Settled blocker sections on Move to Ready
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Story files do not keep saying "US-017 ist noch nicht done" after US-017 is Done and the story has moved on.

## Description
As a **developer**, I want **Move to Ready to offer removing a Blockers section that only waited for stories that are now Done** so that **my story files stay true without manual clean-up**.

## Acceptance Criteria
- [x] AC-1: For an imported Backlog story without a Blocked marker, a blocker section whose lines all only wait for stories (FR-161) that are all Done (a line without ids: the story's dependencies) is reported with the stories it waited for.
- [x] AC-2: A story still open, a line naming another id (e.g. ADR-001), a Blocked marker or SpecForge's own format → no offer.
- [x] AC-3: Moving with *remove* writes the Ready value and removes the section in one write; without it only the status changes.
- [x] AC-4: The board asks *Move US-018 to Ready?* with the section, *The Blockers section only waits for US-017, which is Done* and *Also remove the Blockers section* (checked); Cancel does not move; without such a section the move happens at once.

## Technical Notes
- Related design document: ADR-037 (10c), use_cases.md#UC-060 6c
- Related requirements: FR-174, FR-161, FR-162
- Intent decision: D47
- Release: R4

## Dependencies
- US-186 Blocker lines that only wait for stories
- US-187 Remove the Blockers section with Clear blocked

## Implementation Details
- `packages/domain/src/project/blocker-lines.ts`: `settledStoryWaits(lines, {dependencies, done})`.
- `packages/application/src/board/board-service.ts`: `moveOptions` and `move(…, {removeBlockerSection})` (Backlog → Ready only; `removeSection` in the same write as the status).
- IPC query `stories.moveOptions`, `board.move {removeBlockerSection}`.
- `packages/ui/src/board/StaleBlockersDialog.tsx` (new); `KanbanArea.move` asks before a Backlog → Ready move (select and drag).

## Test Coverage
- `packages/domain/test/blocker-lines.test.ts` (+2), `packages/application/test/board-service.test.ts` (+3), `packages/core/test/spec-import-ipc.test.ts` (+1), `packages/ui/test/run-base.test.tsx` (2 of 5).
- 8 tests.
