---
id: US-200
title: Classic runs commit their work
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
The branch named by the merge instructions always holds the approved work, even when the agent did not commit it.

## Description
As a **developer**, I want **SpecForge to commit a run's changes on the story branch** so that **merging the branch it names actually brings the work into my branch**.

## Acceptance Criteria
- [x] AC-1: After a completed implementation, retry or resume run outside a pipeline stage (git mode) with changed files, SpecForge commits them on the story branch as `<story>: Implementation` with the run summary, after the checks and before the story moves to Review; the run log names the commit.
- [x] AC-2: A correction run commits `<story>: Corrections`; a run without changes commits nothing; non-git mode has no commit; a failing commit is logged and the story still moves to Review.

## Technical Notes
- Related design document: ADR-037 (10b), ADR-033 (stage commits), use_cases.md#UC-017 6b
- Related requirements: FR-173, FR-141
- Intent decision: D47
- Release: R4

## Dependencies
- US-166 Stage runs on a shared story branch

## Implementation Details
- `packages/application/src/execution/execution-service.ts`: after the checks, a non-stage run with computed changes calls the `commitStage` port with stage name `Implementation` / `Corrections` (no stage commit record; log line *Committed the run’s changes on the story branch (sha).*).
- The git adapter's `commitStage` (user identity, else SpecForge's; `--no-verify`, no signing) is reused unchanged; the core skips non-worktree spaces.
- Found in the fourth pmd trial: after approval `specforge/US-017` still pointed at the base commit, the change was uncommitted in the worktree.

## Test Coverage
- `packages/application/test/execution-service.test.ts` (+2), `packages/core/test/approve-reject-ipc.test.ts` (real Git: `git log -1 specforge/US-001` = `US-001: Implementation`).
- 3 tests.
