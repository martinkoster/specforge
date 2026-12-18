---
id: US-165
title: Load, watch and save the project pipeline
status: done
size: M
epic: Story pipeline (Release 4)
---

## Business Value
The pipeline is project-specific, versioned with the repository and safe against broken edits.

## Description
As a **developer**, I want to **have SpecForge read the pipeline from `.specforge/pipeline.yaml` and keep the last valid one** so that **my team shares one pipeline and a typo never breaks running work**.

## Acceptance Criteria
- [x] AC-1: `PipelineService` loads and validates `.specforge/pipeline.yaml` on open and on watcher changes, caching the last valid one in `project_pipeline` (migration per data model) with its issues.
- [x] AC-2: No file: projects created with R4 or later (`project.yaml` `createdWith`) use the Default pipeline, older projects the Classic pipeline.
- [x] AC-3: An invalid file keeps the last valid pipeline, shows the issues, and blocks new stage starts with an explanation; running stages continue (FR-137).
- [x] AC-4: IPC `pipeline.get`, `pipeline.validate`, `pipeline.save {pipeline, expectedHash}` (conflict on a stale hash), `pipeline.applyTemplate`; event `pipeline.changed`.
- [x] AC-5: No agent run can write `.specforge/pipeline.yaml` (existing built-in deny covers it; test).

## Technical Notes
- Related design document: spec/03_design/technical_design/service_design.md (PipelineService), spec/03_design/technical_design/c4_architecture.md#ADR-032, spec/03_design/technical_design/data_model.md (`project_pipeline`, `project.yaml createdWith`)
- Related requirements: FR-137, FR-138, NFR-037
- Release: R4
- Keep Git calls out of the reopen fast path (NFR-036).

## Dependencies
- US-163 Pipeline model, templates and validation

## Implementation Details
- `packages/domain/src/pipeline/pipeline.ts` — `SPECFORGE_RELEASE = 'R4'` and `pipelineForMissingFile(createdWith)`: `R<n>` with n ≥ 4 → Default, anything else (missing, earlier, unrecognised) → Classic.
- `packages/application/src/pipeline/pipeline-service.ts` (new) — `PipelineService` with `PIPELINE_PATH`, `refresh` (read + parse + `validatePipeline` against `implementation` and the effective stage skills; cache only when source, hash, validity, issues or last valid hash change), `get`, `effective`, `startBlock`, `validate`, `save(pipeline, expectedHash)` (invalid → issues, stale hash → `conflict`, else atomic write, refresh and `onChanged`) and `applyTemplate('default' | 'classic', expectedHash)`. An invalid file keeps the cached last valid pipeline; without one it falls back to the project's template.
- `packages/application/src/board/board-service.ts` — optional dep `stageStartBlock(projectId)`: refuses the move to In Progress (`startImplementation`) and every stage command that queues a run; completing a stage, *Back to Ready* and other moves stay possible (FR-137).
- `packages/application/src/projects/project-service.ts` — `ProjectDescriptor.createdWith`; create and adopt write `createdWith: R4` (not stored in the registry).
- `packages/adapters/workspace-fs/src/project-folders.ts` — writes / reads `createdWith` in `.specforge/project.yaml`.
- `packages/adapters/workspace-fs/src/watcher.ts` — option `files`: workspace-relative non-Markdown files reported as well.
- `packages/adapters/sqlite/src/schema.ts` — migration 47 `project_pipeline`; `packages/adapters/sqlite/src/pipeline-repository.ts` (new) `PipelineRepository`.
- `packages/ipc-contract/src/contract.ts` — commands `pipeline.save`, `pipeline.applyTemplate`; queries `pipeline.get`, `pipeline.validate`; event `pipeline.changed`.
- `packages/core/src/composition.ts` — wiring: refresh on open (file reads only, no Git — NFR-036) without announcement; watcher changes of the pipeline file or of skill files refresh and announce `pipeline.changed` when the cache changed; saves announce it directly (the watcher ignores SpecForge's own writes); `stageStartBlock` for the board. `packages/core/src/project-context.ts` — the watcher reports `PIPELINE_PATH`; only Markdown paths go to the reconciler.
- Docs: `data_model.md` — migration 47 is `project_pipeline`; `pipeline_pass` and the run columns move to 48 (US-166); `createdWith` is the release marker `R4`.

**Decisions / deviations**
- `createdWith` is a release marker (`R4`), not the application version: all package versions are still `0.0.0`.
- `pipeline.save` / `pipeline.applyTemplate` write directly with the hash check; the diff preview (US-174) and the in-flight refusals (FR-145, US-172) come with those stories.
- AC-5 needed no code: the US-126 built-in deny on `.specforge/**` already covers `pipeline.yaml`; the new tests guard it.

## Test Coverage

- Coverage: changed files 94.1 % statements combined — `pipeline-service.ts` 97.8 %, `pipeline.ts` 98.3 %, `board-service.ts` 95.1 %, `watcher.ts` 97.8 %; `pipeline-repository.ts` is not listed in the text report (probably fully covered, not confirmed). The full `pnpm coverage` run on 2026-12-10 had 2110 passing tests and 1 failure (`epic-review.test.tsx`, timing under load; it passes when run on its own), so it printed no totals.
- Tests (33):
  - `packages/domain/test/pipeline.test.ts` (+2, AC-2)
  - `packages/domain/test/built-in-denies.test.ts` (+8, AC-5)
  - `packages/application/test/pipeline-service.test.ts` (11, AC-1–AC-4)
  - `packages/application/test/board-service.test.ts` (+2, AC-3)
  - `packages/application/test/project-service.test.ts` (+1, AC-2)
  - `packages/adapters/sqlite/test/pipeline-repository.test.ts` (3, AC-1)
  - `packages/adapters/workspace-fs/test/project-folders.test.ts` (+1, AC-2), `watcher.test.ts` (+1, AC-1)
  - `packages/core/test/pipeline-ipc.test.ts` (4, AC-1–AC-4 over IPC, incl. the watcher)
