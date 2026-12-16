---
id: US-192
title: Clear blocked without a Backlog status value
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
A project whose vocabulary has no Backlog word gets no foreign status from SpecForge when a blocker is lifted.

## Description
As a **developer**, I want to **clear a blocker and move the story straight to Ready when the project has no Backlog status** so that **my story files keep using only the status words my own skills know**.

## Acceptance Criteria
- [x] AC-1: *Clear blocked* of an imported story in a project without an own Backlog value (no `write` entry, no non-blocked value mapped to Backlog, no story holding one) shows *Then* with *Move to Ready (writes "<Ready value>")* selected and *Keep in Backlog (writes "backlog", not used by the project)*.
- [x] AC-2: Confirming *Move to Ready* writes the Ready value in one write (with the section removal if chosen) and the card is in Ready; a refused transition (e.g. unapproved story) shows the reason and changes nothing.
- [x] AC-3: *Keep in Backlog* behaves as before (writes the Backlog value).
- [x] AC-4: With an own Backlog value (e.g. `to do`) the dialog does not ask; a story without blocker section is then cleared at once, as before.

## Technical Notes
- Related design document: ADR-037 (8a), use_cases.md#UC-060 6b
- Related requirements: FR-165, FR-162, FR-030
- Intent decision: D45
- Release: R4

## Dependencies
- US-187 Remove the Blockers section with Clear blocked
- US-185 Written-back status values asked at import

## Implementation Details
- `packages/domain/src/project/spec-mapping.ts`: `ownsStatusValue(mapping, column)` — a `write` entry or a non-blocked status value mapped to the column.
- `packages/application/src/board/board-service.ts`: `clearOptions(projectId, storyId)` → `{section, askThen: {backlog, ready} | null}` (`askThen` only for imported files when the project owns no Backlog value and no story sits unblocked in Backlog); `clearBlocked(…, {removeSection, then: 'ready'})` checks Backlog → Ready with `moveStory` (blocked cleared) before writing, writes the Ready value and the section removal in one write, places the card in Ready.
- `packages/ipc-contract/src/contract.ts`: `stories.blockerSection` output `askThen`, `stories.clearBlocked` input `then`; `packages/core/src/composition.ts` handlers.
- `packages/ui/src/board/ClearBlockedDialog.tsx`: radio group *Then* (*Move to Ready (writes "…")* pre-selected, *Keep in Backlog (writes "…", not used by the project)*), the section part only when there is a section; `KanbanArea` opens the dialog for a section or `askThen`; `styles/areas/kanban.css` (`.clear-then`).

## Test Coverage
- `packages/domain/test/spec-mapping.test.ts` (+1), `packages/application/test/board-service.test.ts` (+4), `packages/ui/test/clear-blocked.test.tsx` (+2), `packages/core/test/spec-import-ipc.test.ts` (+1, shared with US-193/US-194).
- Coverage: board-service.ts 99.5 %, spec-mapping.ts 96 %, ClearBlockedDialog.tsx 86 % lines.
- 8 tests.
