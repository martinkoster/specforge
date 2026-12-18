---
id: US-177
title: Specification mapping model and mapping file
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
A project's own folder layout and status words can be described once, so SpecForge can read specifications it did not write.

## Description
As a **developer**, I want **SpecForge to have a validated mapping of my specification's folders, file names and status values** so that **projects that use their own layout can be read without changing their files**.

## Acceptance Criteria
- [x] AC-1: `.specforge/mapping.yaml` is read and validated (data model 1.9): patterns relative to the specification root, kinds from the known artifact kinds, board statuses, `blocked: true` only with Backlog, unknown keys and patterns leaving the root are issues; an invalid file keeps the last valid mapping in force.
- [x] AC-2: A missing file equals the standard layout (SpecForge's folders, own status values, `## Dependencies` / `## Blockers`, every kind Draft); projects without a mapping index exactly as before (regression tests).
- [x] AC-3: Pure domain functions: `classifyPath(mapping, path)` (explicit `kind:` handled by the caller; first matching pattern wins; supporting files), `mapStoryStatus(mapping, value)` → `{status, blocked}` or unknown, `reverseStatus(mapping, status, {blocked})` (`write` override, else the first foreign value, else the own value).
- [x] AC-4: Migration 50 adds `project.mapping_hash`, `story.blocked_reason`, `story.epic_name` and `story.status_value`; a changed mapping hash rebuilds the project's index.
- [x] AC-5: No agent run can write `.specforge/mapping.yaml` (built-in deny, covered by a security test).

## Technical Notes
- Related design document: spec/03_design/technical_design/data_model.md#19-specification-mapping-file, ADR-037, domain_model.md#SpecificationMapping
- Related requirements: FR-154, FR-155, NFR-041
- Intent decision: D43
- Release: R4

## Dependencies
- US-020 Parse workspace artifacts into the index
- US-165 Load, watch and save the project pipeline

## Implementation Details
- `packages/domain/src/project/spec-mapping.ts` (new, exported) — `SpecMapping`, `STANDARD_MAPPING`, `mappingFromDocument` / `mappingToDocument` (validation: relative patterns inside the root, known kinds and columns, `blocked` only with backlog, approval defaults, `EP-xxx` epic files, unknown keys), `globToRegExp` (`**`, `*`, `?`), `classifyPath` (supporting patterns win, then the first artifact pattern), `mapStoryStatus` (case-insensitive; own values map to themselves), `reverseStatus` (`write` override → first foreign value of the column → own value; the blocked value for Backlog + blocked), `suggestStatusTarget` (column suggestions for common foreign words, used by the import preview).
- `packages/application/src/indexing/mapping-yaml.ts` (new) — `MAPPING_PATH`, `parseMappingYaml` (YAML errors are issues), `serializeMappingYaml`.
- `packages/application/src/indexing/workspace-indexer.ts` — option `specRoot`; reads `.specforge/mapping.yaml` before each full index (size + modification time first, like US-146, so a reopen reads nothing when it is unchanged); an invalid file keeps the last valid mapping in force and is reported by `mappingState()`; when the hash of the mapping in force differs from `project.mapping_hash`, the fast path is skipped and every file is parsed again.
- `packages/adapters/sqlite/src/schema.ts` — migration 50 `specification_mapping` (`project.mapping_hash`; `story.blocked_reason`, `epic_name`, `status_value`, `status_issue`; the latest `story` index DDL carries them); `index-repository.ts` — `mappingHash` / `setMappingHash`, the new story columns.
- `packages/core/src/project-context.ts` — the open project's indexer gets the specification root; the watcher reports `.specforge/mapping.yaml` and a change re-indexes the project; `composition.ts` passes the root for re-indexing other projects.
- **Deviation (AC-2 vs. the design text):** a *missing* mapping file means front matter only (exactly the earlier behaviour), not the standard layout — applying the standard patterns to every project would have turned kind-less Markdown files of existing projects into stories or parse errors. The standard layout is the pre-filled mapping of the import (US-179) and the editor (US-182); FR-154 and data model §1.9 are corrected accordingly.
- AC-5: the existing built-in deny of `.specforge/**` covers the mapping file; a guard test pins it for every run kind and the stage write scope.

## Test Coverage
- Lines: `domain/project/spec-mapping.ts` 93.9 %, `application/indexing/workspace-indexer.ts` 97.4 %, `mapping-yaml.ts` 100 %.
- Tests (11): `packages/domain/test/spec-mapping.test.ts` (7), `packages/core/test/spec-mapping-index.test.ts` (3 for US-177: no mapping = as before, migration 50 + re-index on a new/changed/removed file, invalid file keeps the last valid mapping), `packages/domain/test/built-in-denies.test.ts` (1, 8 run kinds).
