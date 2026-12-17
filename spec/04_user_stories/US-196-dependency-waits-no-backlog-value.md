---
id: US-196
title: Dependency waits are no own Backlog value
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Clearing a blocker in a project like pmd never writes SpecForge's `backlog` into the story file and the index, even when other stories only wait for their dependencies.

## Description
As a **developer**, I want *Clear blocked* to still ask *Then* when the only "Backlog" stories in my project are stories waiting for their dependencies so that **my files keep using only the status words my skills know**.

## Acceptance Criteria
- [x] AC-1: A story whose file holds a blocked value (e.g. `blocked`) but carries no Blocked marker because it only waits for its dependencies (FR-161) does not count as a story using an own Backlog value: *Clear blocked* still asks *Then* with *Move to Ready* selected.
- [x] AC-2: A story whose file holds a value mapped to Backlog without the marker (or SpecForge's `backlog`) still counts; the dialog then does not ask, as before.

## Technical Notes
- Related design document: ADR-037 (9a), use_cases.md#UC-060 6b
- Related requirements: FR-169, FR-165, FR-161
- Intent decision: D46
- Release: R4

## Dependencies
- US-192 Clear blocked without a Backlog status value
- US-186 Blocker lines that only wait for stories

## Implementation Details
- `packages/application/src/board/board-service.ts`: `BoardStoryRow.statusValue` (the written value when it differs from the column word); `clearOptions` counts a story only when `mapStoryStatus(mapping, statusValue ?? status)` is Backlog without `blocked` and the story has no marker.
- `packages/adapters/sqlite/src/index-repository.ts`: the board rows carry `story.status_value`.
- Found in the third pmd trial: US-018/019/020/026 (`blocked`, waiting only for stories) made *Clear blocked* of US-003 write `status: backlog` and add `| backlog | 1 |` to `backlog.md`.

## Test Coverage
- `packages/application/test/board-service.test.ts` (+2), `packages/adapters/sqlite/test/feature-index.test.ts` (+1), `packages/core/test/spec-import-ipc.test.ts` (D45 test extended by a dependency-only story — fails without the fix).
- Coverage: board-service.ts 99.5 % lines; full suite 2451 tests green, 95.2 % lines overall.
- 3 tests (+1 extended).
