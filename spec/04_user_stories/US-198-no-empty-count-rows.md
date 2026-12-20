---
id: US-198
title: No empty count rows of SpecForge's words
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
The project's index files do not collect `| in progress | 0 |` rows that SpecForge added while a story passed through a column the project has no word for.

## Description
As a **developer**, I want **count rows SpecForge added for its own words to disappear when they drop to 0** so that **my backlog summary only lists the statuses my project uses or currently has**.

## Acceptance Criteria
- [x] AC-1: When a count in a two-column *Status / Count* table drops to 0 and its value is not part of the project's vocabulary (mapped or written values), the row is removed; the new value's row is counted or added as before.
- [x] AC-2: Rows of the project's own values stay, also at 0; without a vocabulary every row stays.
- [x] AC-3: Count columns in wider tables are only counted, never removed.

## Technical Notes
- Related design document: ADR-037 (9c), use_cases.md#UC-060 6c
- Related requirements: FR-171, FR-167
- Intent decision: D46
- Release: R4

## Dependencies
- US-194 Index files kept in step with written statuses
- US-197 SpecForge's words in the project's spelling

## Implementation Details
- `packages/application/src/stories/index-tables.ts`: `updateIndexTables(content, change, {vocabulary})` removes a two-column count row dropping to 0 whose value the vocabulary does not know (insertions after a removed row keep their place).
- `packages/application/src/board/board-service.ts`: `writeStory` passes `isProjectStatusValue(mapping, value)` as the vocabulary.

## Test Coverage
- `packages/application/test/index-tables.test.ts` (+3), `packages/application/test/board-service.test.ts` (+1).
- Coverage: index-tables.ts 100 % lines.
- 4 tests.
