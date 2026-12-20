---
id: US-180
title: Write back in the file's own format
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
Moving a card or approving a file never reformats files that other tools (like the team's Claude skills) still use.

## Description
As a **developer**, I want **SpecForge to change only the one front-matter line my action changed, in my file's own words** so that **my diffs stay small and my other tools keep working**.

## Acceptance Criteria
- [x] AC-1: One minimal front-matter editor writes every SpecForge front-matter change (status, stage, blocked, approval): it replaces or inserts a single key line and preserves all other bytes — line endings (LF/CRLF), comments, key order and the body; a file without front matter gets a minimal front matter only when a key must be written.
- [x] AC-2: Board moves of imported stories write the reverse-mapped status value (e.g. `ready for development`); moving into a stage also writes `stage:`; `specforge:` / `kind:` are never added to imported files.
- [x] AC-3: Approving or un-approving an imported artifact adds or changes only `approval:`.
- [x] AC-4: Property tests over generated front matter (comments, CRLF, quoted values, key order, missing front matter) show that only the target key changes; `git diff` after a move shows exactly one changed line.
- [x] AC-5: SpecForge's own-format files keep their current behaviour (regression tests for board, approval and stage writes).

## Technical Notes
- Related design document: ADR-037 (4), data_model.md#13-story-file
- Related requirements: FR-157, NFR-041
- Intent decision: D43
- Release: R4

## Dependencies
- US-177 Specification mapping model and mapping file
- US-037 Implement story state machine and transition rules

## Implementation Details
- `packages/application/src/stories/front-matter.ts` — `setFrontMatterKeys(content, changes)`: line editor that replaces, inserts (before the closing `---`) or deletes (`null`) single key lines, keeps line endings, comments, key order, block continuations and the body; a file without front matter gets a minimal one only when a key is written. `isOwnFormat(content)` = front matter with a `kind:` key.
- `packages/application/src/board/board-service.ts` — `writeStatus` writes `status` with `reverseStatus(mapping, status)` and `stage` (removed outside In Progress) through the line editor; new dep `mapping(projectId)`.
- `packages/application/src/specs/approval-service.ts` — approve / AI-change Draft through the line editor; imported files (not own format) get only `approval:` (no `approved_at`, `generated_by`, `kind`); new dep `parseContext(projectId)` so imported stories parse as stories for the rework check.
- `packages/application/src/indexing/external-changes.ts` — a reverted file status is written back in the file's own vocabulary (one line).
- `packages/core/src/execution.ts` — `branch:` is added as one line (merge detection reads it from the index, so imported stories get it too — the only SpecForge key besides status/stage/blocked/approval that imported files receive).
- `packages/core/src/composition.ts` — `mappingOf(projectId)` (the open project's indexer mapping) wired into `BoardService` and `ApprovalService`.
- Other `editFrontMatter` users (epics, features, workshop, decisions, dependencies) write SpecForge's own artifacts only and keep the YAML editor.

## Test Coverage
- `packages/application/test/minimal-front-matter.test.ts` (8, incl. fast-check properties over comments, CRLF, quoted values, key order, missing front matter) — AC-1, AC-4
- `packages/application/test/board-service.test.ts` (+2, *US-180 AC-2*; the existing 32 board/stage tests are the AC-5 regression) — AC-2, AC-5
- `packages/application/test/approval-service.test.ts` (+3) — AC-3, AC-5
- `packages/core/test/spec-mapping-index.test.ts` (+1, reverted external status edit in the file's vocabulary) — AC-1
- Coverage: board-service.ts 99 %, approval-service.ts 97 %, external-changes.ts 100 % lines; `setFrontMatterKeys` fully covered.
