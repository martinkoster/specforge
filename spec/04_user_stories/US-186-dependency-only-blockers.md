---
id: US-186
title: Blocker lines that only wait for stories
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Stories waiting only for other stories are not double-blocked; SpecForge's dependencies handle the wait and the board shows the real blockers.

## Description
As a **developer**, I want **blocker lines that only wait for other stories to be ignored as Blocked reasons** so that **I only clear the blockers that need a human decision**.

## Acceptance Criteria
- [x] AC-1: A blocker line that references only story ids, or no id while naming stories and the story has dependencies, is not part of the Blocked reason; other lines (e.g. with `ADR-001`, `D1`, or plain text) stay.
- [x] AC-2: A story whose blocker section holds only such lines has no Blocked marker and sits in the column its status maps to (Backlog for a blocked value), with its dependency badges.
- [x] AC-3: The import preview and summary say *n stories only wait for dependencies*.
- [x] AC-4: The story file is not changed by the import or the index.

## Technical Notes
- Related design document: ADR-037 (7b), domain_model.md (Story)
- Related requirements: FR-161, FR-155
- Intent decision: D44
- Release: R4

## Dependencies
- US-178 Index specification files through the mapping
- US-181 Blocked marker on the board

## Implementation Details
- `packages/domain/src/project/blocker-lines.ts` (new): `waitsOnlyForStories(line, {hasDependencies})` (only `US-` ids, or no id while naming stories and the story has dependencies) and `blockerReason(lines, ctx)` (`''` empty section, `null` when only story waits remain, else the real lines).
- `packages/application/src/indexing/parse-artifact.ts`: blocker lines are collected and reduced after the dependencies are parsed; `ParsedStory.dependencyWait`.
- `packages/application/src/projects/spec-import.ts`: `ImportPreview.dependencyWaits`; `packages/ipc-contract/src/contract.ts`.
- `packages/ui/src/projects/import-format.ts` `dependencyWaitsLine`, shown in the adopt dialog's preview and in `ImportSummaryDialog` (*Waiting for dependencies*).
- The story file is never written: the reduction happens only in the index.

## Test Coverage
- Coverage: blocker-lines.ts 100 %, parse-artifact.ts 98.7 %, spec-import.ts 100 %, ImportSummaryDialog.tsx 85.7 % lines
- `packages/domain/test/blocker-lines.test.ts` (3 of 4), `packages/application/test/spec-import.test.ts` (+1, file bytes unchanged), `packages/ui/test/blocked-reasons.test.tsx` (summary row); E2E in US-191 (US-017 without marker).
- 5 tests.
