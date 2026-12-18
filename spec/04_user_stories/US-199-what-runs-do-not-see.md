---
id: US-199
title: What runs do not see
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
A project whose specification or Claude skills were never committed (like pmd) learns before the first run that agents in their worktrees would not see them, and fixes it with one click.

## Description
As a **developer**, I want **the board to tell me what runs started now would not see, and to commit my specification for me** so that **agents work with the specification and skills my project relies on**.

## Acceptance Criteria
- [x] AC-1: In git mode the board shows *Runs start from the last commit on <branch>* with the number of specification files never committed, new or changed `.claude/skills/` files and changed code files, while any of them exists; non-git mode shows nothing.
- [x] AC-2: *Commit specification* (only with uncommitted specification or skill files) commits exactly the uncommitted files under the specification root, `.specforge/` and `.claude/skills/` on the current branch; the notice then shows what is left.
- [x] AC-3: Other `.claude/` files (e.g. `settings.local.json`) and code are never committed by it; *Dismiss* hides the notice for the session until what is uncommitted changes.
- [x] AC-4: The import summary shows the same notice.

## Technical Notes
- Related design document: ADR-037 (10a), use_cases.md#UC-017, UC-060
- Related requirements: FR-172, FR-072
- Intent decision: D47
- Release: R4

## Dependencies
- US-023 Commit spec changes
- US-179 Import an existing specification in the adopt dialog

## Implementation Details
- `packages/adapters/git/src/spec-commits.ts`: `runBase(repo)` (`RunBase`: branch, untrackedSpec, skills, codeChanges, commitPaths) from one `git status --porcelain=v2 -z --untracked-files=all`; `commit` also accepts `.claude/skills/**`.
- `packages/ipc-contract/src/contract.ts` + `packages/core/src/composition.ts`: query `specCommit.runBase` (null outside git mode).
- `packages/ui/src/board/RunBaseNotice.tsx` (new): warning callout (region *Run base*) with *Commit specification* (`specCommit.commit` with `commitPaths`) and *Dismiss* (per project and signature, this session); in `KanbanArea` and — lazily — in the import summary (`ImportSummaryDialog.notice`).
- The existing run-log warning about uncommitted changes in the main working copy stays.

## Test Coverage
- `packages/adapters/git/test/spec-commits.test.ts` (+2), `packages/core/test/approve-reject-ipc.test.ts` (+2), `packages/ui/test/run-base.test.tsx` (3 of 5).
- 7 tests.
