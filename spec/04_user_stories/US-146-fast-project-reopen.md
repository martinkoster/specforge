---
id: US-146
title: Faster project reopen
status: ready for development
size: M
epic: Startup (Release 3)
---

## Business Value
Reopening the last project was the largest part of SpecForge's own start time (2.6–2.7 s for 200 stories). Making it faster shortens the time behind the splash screen.

## Description
As a **user**, I want **my last project to open quickly** so that **I can continue working right after the start**.

## Acceptance Criteria
- [ ] AC-1: When a project opens, the index reconciliation reads and hashes only files whose size or modification time differ from the index. New, changed and deleted files are still detected, including changes made while SpecForge was closed.
- [ ] AC-2: The file watcher, merge detection and the remaining Git work start after the first screen is interactive. Changes made in between are picked up when they start; none are lost.
- [ ] AC-3: Every Git invocation and file scan of the reopen path is listed in the story with its measured time. Repeated Git invocations are merged or cached for the reopen.
- [ ] AC-4: For the NFR-003 project in the development build, the reopen takes at most 1.0 s on the development machine, and the time from the core process spawning to an interactive project screen is at most 2.5 s (in-app marks). The measured values are recorded in the story.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-031, spec/03_design/functional_design/use_cases.md#UC-002
- Related requirements: NFR-036, NFR-003, FR-018
- Release: R3 (refinement, D35)
- The reopen path is `contexts.activate` (indexer, watcher), `watchMerges`, VCS detection and `syncFeatures` in `packages/core/src/composition.ts`. Each Git call costs about 0.3–0.5 s on Windows.
- If a file is changed but keeps its size and modification time (rare), the change shows up on the next watcher event. Record this as an accepted limitation.

## Dependencies
- US-145 Core ready after the database; reopen and environment check in the background

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
