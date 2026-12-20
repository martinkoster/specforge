---
id: US-188
title: Board workflow chosen at import
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
An imported project starts with the familiar single In Progress column unless the team opts into stages.

## Description
As a **developer**, I want **choose the board workflow when I import an existing specification** so that **the board matches how my team already works**.

## Acceptance Criteria
- [x] AC-1: The import dialog shows *Workflow on the board* with *Classic (In Progress)* pre-selected and *Default (Design → Build → Test)*.
- [x] AC-2: Importing with Classic writes the Classic template to `.specforge/pipeline.yaml`; the board shows *In Progress*.
- [x] AC-3: Importing with Default writes no pipeline file; the board shows *Design*, *Build*, *Test*.
- [x] AC-4: The dialog's note lists the files the import writes (incl. `pipeline.yaml` for Classic).

## Technical Notes
- Related design document: ADR-037 (7d), use_cases.md#UC-060 step 2
- Related requirements: FR-163, FR-138
- Intent decision: D44
- Release: R4

## Dependencies
- US-179 Import an existing specification in the adopt dialog
- US-165 Load, watch and save the project pipeline

## Implementation Details
- `packages/ipc-contract/src/contract.ts`: `projects.import {pipeline?: 'classic' | 'default'}`.
- `packages/application/src/projects/project-service.ts`: `ImportProjectInput.pipelineYaml`, `ProjectWorkspace.writeImport(…, pipelineYaml?)`.
- `packages/adapters/workspace-fs/src/project-folders.ts`: writes `.specforge/pipeline.yaml` (`wx`), removed again by `removeImport` on failure.
- `packages/core/src/composition.ts`: pins `classicPipeline` (`serializePipelineYaml`) unless `pipeline === 'default'`.
- `packages/ui/src/projects/AdoptProjectDialog.tsx`: radio group *Workflow on the board* (Classic pre-selected), note lists the files written; `styles/areas/projects.css` (`.import-workflow`).

## Test Coverage
- Coverage: project-folders.ts 92.9 %, project-service.ts 100 %, AdoptProjectDialog.tsx 93.3 %, composition.ts 92.3 % lines
- `packages/adapters/workspace-fs/test/project-folders.test.ts` (+1), `packages/application/test/project-service.test.ts` (+1), `packages/core/test/spec-import-ipc.test.ts` (+1: Classic → `in_progress`, Default → no file, Design/Build/Test; US-179 test now expects `pipeline.yaml`), `packages/ui/test/import-specification.test.tsx` (+2); E2E in US-191.
- 5 tests.
