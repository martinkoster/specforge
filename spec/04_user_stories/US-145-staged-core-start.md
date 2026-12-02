---
id: US-145
title: Core ready after the database; reopen and environment check in the background
status: ready for development
size: M
epic: Startup (Release 3)
---

## Business Value
The app shell and the first screen no longer wait for the environment check and the full project reopen, which took about 3.5 s of the core start in the measurements (D35).

## Description
As a **user**, I want **SpecForge to become usable as soon as its database is open** so that **the start does not wait for background checks**.

## Acceptance Criteria
- [ ] AC-1: The core posts `ready` once the database is open and the IPC contract is served. The environment check and reopening the last project run afterwards and report their start steps (US-144).
- [ ] AC-2: While the last project is being reopened, the shell state says so (project id and name). The renderer keeps the splash until the reopen has finished, then shows the project. If the reopen fails, it shows the start screen with the reason.
- [ ] AC-3: The capabilities of the last start are published at once, marked as unverified, and replaced by the result of the background check (`capabilities.changed`). Limited mode starts only when the verified result says so. A capability lost since the last start disables AI functions no later than the check finishes.
- [ ] AC-4: Requests that need the reopened project (e.g. board, dashboard) and arrive during the reopen wait for it instead of failing.
- [ ] AC-5: The end-to-end tests that rely on the reopened project wait for it explicitly, and the whole E2E suite stays green.
- [ ] AC-6: For the NFR-003 project in the development build, the time from the core process spawning to `ready` is at most 1.0 s (in-app marks). The measured value is recorded in the story.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-031, spec/03_design/functional_design/use_cases.md#UC-002
- Related requirements: NFR-036, NFR-003, FR-136
- Release: R3 (refinement, D35)
- Measured baseline (2026-12-02, Windows dev machine): imports 0.8–1.4 s, capability check ≈ 1.0 s, reopen 2.6–2.7 s, all before `ready` (`packages/core/src/composition.ts`: `await Promise.all([setup.checkCapabilities(), reopening])`).
- Store the last capability result in the settings store.

## Dependencies
- US-144 Start steps and taskbar progress on the splash screen

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
