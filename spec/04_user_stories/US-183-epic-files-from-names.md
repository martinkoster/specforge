---
id: US-183
title: Epic names as swimlanes and epic files from names
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Free epic names keep the board organised at once, and real epics can follow later without touching the stories.

## Description
As a **developer**, I want **stories with epic names to be grouped by those names and to turn the names into epic files when I am ready** so that **I keep my grouping and can later use SpecForge's epic features**.

## Acceptance Criteria
- [x] AC-1: Stories with an `epic_name` are shown in swimlanes named after it (filters and drawer as well); no link issue is raised for the name.
- [x] AC-2: The import summary and Specifications offer *Create epic files for n epic names*; SpecForge drafts one epic per name (next free EP ids, title from the name, stories listed) as a specification change the user reviews and keeps or discards.
- [x] AC-3: Keeping it records name → id in `epicFiles` of the mapping; the swimlanes then show *EP-001 plattform*; no story file is changed.
- [x] AC-4: Discarding leaves no file behind.

## Technical Notes
- Related design document: ADR-037 (6), use_cases.md#UC-060 5a
- Related requirements: FR-159
- Intent decision: D43
- Release: R4

## Dependencies
- US-178 Index specification files through the mapping
- US-039 Show epics as swimlanes on the board
- US-023 Commit specification changes

## Implementation Details
- `packages/application/src/board/board-service.ts` — swimlanes by `laneKey`: a card with an `epic_name` and no `EP-` id gets a named lane (`epicId` = the name, `named: true`); colours follow the epic ids; a name recorded in the mapping's `epicFiles` resolves to its epic (*EP-001 plattform*).
- `packages/application/src/specs/epic-service.ts` — `assign` accepts names (only `EP-\d+` ids are checked against the epic files, so a name raises no link issue); `moveStories` writes through `setFrontMatterKeys`; `draftEpicsFromNames` + `EpicDraft` (next free EP ids, title from the name, stories listed, `yamlScalar` for safe YAML).
- `packages/ipc-contract/src/contract.ts` — lane field `named`; query `epics.draftFromNames`; command `epics.createFromNames {projectId, names}` (writes the drafted files, then records name → id in the mapping's `epicFiles`; removes the files again when saving the mapping fails).
- `packages/core/src/composition.ts` — `epicDrafts` / `createEpicsFromNames`; the mapping save re-indexes, so the lanes switch to the epic ids without a story file change.
- `packages/ui/src/specs/EpicNamesDialog.tsx` — preview of the drafts (*Keep* writes them, *Discard* writes nothing), `epicNamesLabel` (*Create epic files for n epic names*); `EpicsPanel.tsx` callout `EpicNamesAction`; the import summary's button; `KanbanBoard.tsx` `laneLabel`, named lanes hide *Start epic* / *Review epic* and lane reordering; `App.tsx` (lazy dialog), `specs.css`.
- Deviation: the drafts are written only on *Keep* (a preview dialog instead of a spec run with a review), because the files are generated without an agent; *Discard* therefore leaves nothing behind by construction.

## Test Coverage
- `packages/application/test/board-service.test.ts` (+2) — AC-1, AC-3
- `packages/application/test/epic-service.test.ts` (+1) — AC-1 (names are not link issues)
- `packages/application/test/epics-from-names.test.ts` (2) — AC-2
- `packages/core/test/epics-from-names-ipc.test.ts` (2, real core) — AC-2–AC-4
- `packages/ui/test/epic-names.test.tsx` (5) — AC-1, AC-2, AC-4
- Coverage: board-service.ts 99 %, epic-service.ts 100 %, EpicNamesDialog.tsx 86 %, KanbanBoard.tsx 79 % lines.
