---
id: US-148
title: Startup time budget test
status: ready for development
size: S
epic: Startup (Release 3)
---

## Business Value
The start stays fast because regressions in SpecForge's own start time are caught in CI.

## Description
As a **maintainer**, I want **a test that measures SpecForge's own start time** so that **slower starts are noticed before a release**.

## Acceptance Criteria
- [ ] AC-1: The core and the renderer set start marks: core spawned, modules loaded, database open, ready, reopen done, splash painted, first screen interactive. Main can read the marks in test mode.
- [ ] AC-2: A performance test (`*.perf.test.ts`) launches the packaged app with the NFR-003 project. It fails when core spawned → ready exceeds 1.0 s or core spawned → project interactive exceeds 2.5 s, and when the first contentful paint does not show the splash.
- [ ] AC-3: The test prints the breakdown of all marks, and the CI job keeps it as an artifact on all three OSes.
- [ ] AC-4: The measured values per OS are recorded in the story and in `technical_decisions.md` (NFR-036 row).

## Technical Notes
- Related design document: spec/03_design/technical_design/technical_decisions.md (NFR coverage), spec/03_design/technical_design/c4_architecture.md#ADR-031
- Related requirements: NFR-036, NFR-003
- Release: R3 (refinement, D35)
- Keep the existing NFR-003 cold-start test, which measures against a bare-Electron baseline. The new test excludes the OS process start by measuring from the core's spawn mark.

## Dependencies
- US-143 Animated splash screen from the first frame
- US-146 Faster project reopen
- US-147 Load code on demand in the core and the renderer

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
