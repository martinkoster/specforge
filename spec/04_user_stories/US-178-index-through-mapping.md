---
id: US-178
title: Index specification files through the mapping
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
Imported specifications become real artifacts — intent, requirements, design and stories — instead of a list of unknown files.

## Description
As a **developer**, I want **the indexer to recognise my files through the project mapping** so that **my intent, requirements, design and stories appear in SpecForge with their correct type and status**.

## Acceptance Criteria
- [x] AC-1: A file without `kind:` gets its kind from the first matching pattern; an explicit `kind:` always wins; supporting files are indexed as files without an artifact; files without front matter are accepted.
- [x] AC-2: A story found by the mapping needs `id: US-xxx`; its title falls back to the first `#` heading; the status goes through the status mapping — unknown values give the issue *Unknown status "x"* and Backlog.
- [x] AC-3: A status mapped to Backlog + blocked sets the Blocked marker with the text of the blocker section as reason; the own-format key `blocked:` does the same.
- [x] AC-4: When `depends_on` is absent, list items of the dependencies section that start with a story id become blocking dependencies with the rest of the line as rationale; unknown ids and cycles are issues (FR-033).
- [x] AC-5: A non-id `epic:` value is stored as `epic_name` without a dangling-reference issue; an artifact without `approval:` gets `approvalDefaults[kind]`.
- [x] AC-6: Indexing a copy of a pmd-like fixture (16 stories, no `kind:`, `status: blocked` / `done`) yields 16 stories, 1 intent and the supporting files, with no file changed.

## Technical Notes
- Related design document: ADR-037 (2), service_design.md#SpecificationMappingService, data_model.md#13-story-file
- Related requirements: FR-154, FR-155, FR-156, FR-158, FR-159, NFR-041
- Intent decision: D43
- Release: R4

## Dependencies
- US-177 Specification mapping model and mapping file

## Implementation Details
- `packages/application/src/indexing/parse-artifact.ts` — `parseArtifact(path, content, context?)` with `ParseContext {specRoot, mapping}`: explicit `kind:` > the mapping's pattern (relative to the specification root) > `other`; files without front matter are parsed; supporting files get kind `supporting`; `approval` absent → `approvalDefaults[kind]`; stories: title falls back to the first `#` heading, foreign status values through `mapStoryStatus` (unknown → Backlog with `statusIssue`), Backlog + blocked takes the blocker section (list markers removed, items joined with `; `) as reason, the own-format key `blocked:` works with and without a mapping, `statusValue` keeps the written value; without `depends_on`, list items of the dependencies section that start with a story id become blocking dependencies (rest of the line = rationale); a non-id `epic:` becomes `epicName` (id from `epicFiles` when recorded) and is no trace reference.
- `packages/adapters/sqlite/src/index-repository.ts` — stores `blocked_reason`, `epic_name`, `status_value`, `status_issue`.
- Without a mapping file the parser behaves exactly as before (including the error for unknown status values and `epic:` as a plain reference).
- Other `parseArtifact` callers (approval, feature stories, spec validation) still parse without the mapping; the approval path for imported files follows with US-180.

## Test Coverage
- Lines: `application/indexing/parse-artifact.ts` 98.7 % (branches 91.1 %).
- Tests (6): `packages/core/test/spec-mapping-index.test.ts` — AC-1 kinds/supporting/no front matter, AC-2 id + heading title + unknown status, AC-3 Blocked marker from the blocker section and from `blocked:`, AC-4 dependencies section vs. `depends_on`, AC-5 epic names and approval defaults, AC-6 pmd-like repository (16 stories, 1 intent, 3 supporting files, file hashes unchanged).
