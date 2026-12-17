---
id: US-197
title: SpecForge's words in the project's spelling
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
When the project has no word for a column (pmd has none for In Progress), the value SpecForge writes at least looks like the project's own (`in progress`, not `in_progress`).

## Description
As a **developer**, I want **SpecForge to write its column word in my project's spelling when my vocabulary has no value for that column** so that **story files and index tables stay consistent in style and my skills can read them**.

## Acceptance Criteria
- [x] AC-1: Without a `write` entry or mapped value for a column, the written value is the board word with spaces when one of the project's status values contains a space, with hyphens when one contains a hyphen, otherwise unchanged; an explicit `write` entry wins.
- [x] AC-2: Reading a status, a board word in any of these spellings (`in progress`, `In-Progress`, `in_progress`) maps to its column.
- [x] AC-3: The import keeps a declared or used value spelled differently from SpecForge's word (e.g. `in progress`) as a mapping entry, so it is the project's own (`isProjectStatusValue`).

## Technical Notes
- Related design document: ADR-037 (9b), domain_model.md (reverse mapping), use_cases.md#UC-060 6c
- Related requirements: FR-170, FR-157, FR-160
- Intent decision: D46
- Release: R4

## Dependencies
- US-185 Written-back status values asked at import
- US-180 Write back in the file's own format

## Implementation Details
- `packages/domain/src/project/spec-mapping.ts`: `reverseStatus` falls back to `spelled(mapping, status)` (separator from the mapping's status and write values); `mapStoryStatus` reads board words with spaces/hyphens; new `isProjectStatusValue(mapping, value)`.
- `packages/application/src/projects/spec-import.ts`: `known` — only an existing entry or SpecForge's word as written skips a value, so `in progress` stays an entry.
- The *Status values SpecForge writes* fields (adopt dialog, mapping editor) show the spelled word through `reverseStatus`.

## Test Coverage
- `packages/domain/test/spec-mapping.test.ts` (+3); `packages/application/test/spec-import.test.ts` (US-185 test keeps `in progress` as an entry).
- Coverage: spec-mapping.ts 96.6 % lines, spec-import.ts 100 % lines.
- 3 tests.
