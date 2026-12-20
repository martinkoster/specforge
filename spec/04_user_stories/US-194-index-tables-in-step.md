---
id: US-194
title: Index files kept in step with written statuses
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
The project's own backlog and index files stay correct, so its skills and team keep trusting them after working on the board.

## Description
As a **developer**, I want to **have SpecForge update the status of a story in my index and backlog tables when it writes the story's status** so that **the files my skills call the source of truth do not drift from the board**.

## Acceptance Criteria
- [x] AC-1: After a status write of an imported story (move, Clear blocked, Mark as blocked, system transitions), each supporting file containing the story id is updated: in a table with a *Status* column the story's row gets the new value if the cell held the old one.
- [x] AC-2: In a table with *Status* followed by *Count*/*Anzahl*, the old value's count decreases and the new value's increases; a missing new row is added before the total row of a two-column table.
- [x] AC-3: Only these cells change: other lines, padding of untouched cells and line endings stay byte-identical; a file without a matching row is not written.
- [x] AC-4: Stories in SpecForge's own format (front matter with `kind:`) never touch supporting files.

## Technical Notes
- Related design document: ADR-037 (8c), use_cases.md#UC-060 6c
- Related requirements: FR-167, FR-157, FR-154
- Intent decision: D45
- Release: R4

## Dependencies
- US-180 Write back in the file's own format
- US-178 Index specification files through the mapping

## Implementation Details
- `packages/application/src/stories/index-tables.ts` (new): pure `updateIndexTables(content, {storyId, from, to})` — in tables with a *Status* column the story's row (ID column or first column, links and emphasis ignored) gets the new value only if it held the old one; *Status* followed by *Count*/*Anzahl* moves one count (a missing row is added before the total row of a two-column table); counts change only when a story row in the file changed; padding and line endings kept; `null` without a change.
- `packages/application/src/board/board-service.ts`: `writeStory` (used by every status/key write) writes, re-indexes and — for an imported story whose status value changed — updates each supporting file containing the story id with its expected hash; dep `supportingFiles(projectId)`.
- `packages/core/src/composition.ts`: `supportingFiles` = indexed artifacts of kind `supporting`.
- `packages/main/test/spec-import.e2e.test.ts`: the fixture has a `backlog.md`; the move to Ready changes exactly the row and the counts.

## Test Coverage
- `packages/application/test/index-tables.test.ts` (4), `packages/application/test/board-service.test.ts` (+3), `packages/core/test/spec-import-ipc.test.ts` (+1), E2E `spec-import.e2e.test.ts` (extended).
- Coverage: index-tables.ts 100 % lines (73 % branches), board-service.ts 99.5 % lines.
- 8 tests.
