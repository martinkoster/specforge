---
id: US-106
title: Artifact history and revision compare
status: done
size: M
epic: Change awareness
---

## Business Value
Seeing how a specification evolved, and comparing revisions, supports reviews and audits (FR-015).

## Description
As a **SpecForge user**, I want to **view an artifact's history and compare two revisions** so that **I understand how and why a specification changed**.

## Acceptance Criteria
- [x] AC-1: *History* in the artifact editor lists revisions: in git mode from `git log` of the file (commits plus the uncommitted working state); in non-git mode from local revisions.
- [x] AC-2: In non-git mode, every save and every accepted spec-run/delta write stores a revision in `artifact_revision` with its blob in the snapshot store.
- [x] AC-3: Selecting two revisions shows the diff in the themed diff view.
- [x] AC-4: FR-015 acceptance passes in both modes.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-011; technical_design/data_model.md artifact_revision
- Related requirements: FR-015
- Release: R2

## Dependencies
- US-078 Per-project specification root

## Implementation Details
Files created / modified:
- `packages/application/src/specs/artifact-history.ts` (new) — `ArtifactHistoryService`: `history` (git: commits of the file, newest first, plus *Uncommitted changes* when the file differs from its last commit; non-git: local revisions plus *Current file (not recorded)* after an external edit), `content` / `compare`, `beforeWrite` (non-git: the content on disk becomes revision 1 before the first SpecForge write) and `record` (non-git: new revision unless unchanged)
- `packages/adapters/git/src/file-history.ts` (new) — `FileHistory.log` (`git log --follow`) and `fileAt`
- `packages/adapters/snapshot/src/index.ts` — `SnapshotStore.putObject` (single blobs in the content-addressed object store)
- `packages/adapters/sqlite/src/schema.ts` — migration 33 `artifact_revision`; `feature-event-repository.ts` — `ArtifactRevisionRepository`
- `packages/ipc-contract/src/contract.ts` — queries `artifact.history`, `artifact.compare`
- `packages/core/src/composition.ts` — recording on `artifact.save`, on kept spec runs (with the run ID) and on applied delta changes
- UI: `specs/ArtifactHistory.tsx` (new: revisions with checkboxes, *Compare* of two selected revisions — older on the left — in the side-by-side diff view), `specs/ArtifactEditor.tsx` (*History* button), `specs/SpecificationsArea.tsx`, `intent/IntentArea.tsx`, `styles/areas/specs.css`

Decisions / deviations:
- The IPC operations are named `artifact.history` / `artifact.compare` (service design: `spec.history` / `spec.compare`), next to `artifact.read` / `artifact.save`.
- Non-git mode also records the content before the first save, so the first edit can be compared as well.

## Test Coverage
- Coverage (lines): `artifact-history.ts` 100 %, `file-history.ts` 100 %, `ArtifactHistory.tsx` 100 %
- Test files: `packages/application/test/artifact-history.test.ts` (4), `packages/adapters/git/test/file-history.test.ts` (1), `packages/adapters/snapshot/test/snapshot.test.ts` (+1), `packages/core/test/artifact-history-ipc.test.ts` (FR-015 acceptance in non-git and git mode), `packages/ui/test/artifact-history.test.tsx` (2)
- 10 new tests
