---
id: US-145
title: Core ready after the database; reopen and environment check in the background
status: done
size: M
epic: Startup (Release 3)
---

## Business Value
The app shell and the first screen no longer wait for the environment check and the full project reopen, which took about 3.5 s of the core start in the measurements (D35).

## Description
As a **user**, I want **SpecForge to become usable as soon as its database is open** so that **the start does not wait for background checks**.

## Acceptance Criteria
- [x] AC-1: The core posts `ready` once the database is open and the IPC contract is served. The environment check and reopening the last project run afterwards and report their start steps (US-144).
- [x] AC-2: While the last project is being reopened, the shell state says so (project id and name). The renderer keeps the splash until the reopen has finished, then shows the project. If the reopen fails, it shows the start screen with the reason.
- [x] AC-3: The capabilities of the last start are published at once, marked as unverified, and replaced by the result of the background check (`capabilities.changed`). Limited mode starts only when the verified result says so. A capability lost since the last start disables AI functions no later than the check finishes.
- [x] AC-4: Requests that need the reopened project (e.g. board, dashboard) and arrive during the reopen wait for it instead of failing.
- [x] AC-5: The end-to-end tests that rely on the reopened project wait for it explicitly, and the whole E2E suite stays green.
- [x] AC-6: For the NFR-003 project in the development build, the time from the core process spawning to `ready` is at most 1.0 s (in-app marks). The measured value is recorded in the story.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-031, spec/03_design/functional_design/use_cases.md#UC-002
- Related requirements: NFR-036, NFR-003, FR-136
- Release: R3 (refinement, D35)
- Measured baseline (2026-12-02, Windows dev machine): imports 0.8–1.4 s, capability check ≈ 1.0 s, reopen 2.6–2.7 s, all before `ready` (`packages/core/src/composition.ts`: `await Promise.all([setup.checkCapabilities(), reopening])`).
- Store the last capability result in the settings store.

## Dependencies
- US-144 Start steps and taskbar progress on the splash screen

## Implementation Details
- `packages/core/src/composition.ts`:
  - `createCore` resolves once the database is open and the services are built, so main posts `ready` and the IPC contract is served.
  - Before that it determines the last project (registry query plus folder check) and reports *project running* with its name.
  - Reopening it (`openById`) and the capability check run afterwards in the background. *environment done* and *project done* follow, then the event `project.changed`.
  - `shell.state` has `reopening: { projectId, name } | null` while the project is opened.
  - Every handler except `shell.state`, `capabilities.get` and `system.ping` waits for the reopen while one is in progress (AC-4).
  - The test seam `CoreOptions.startupGate` holds the background start.
- Capabilities (AC-3):
  - `SetupService.restoreCapabilities()` publishes the stored result of the last health check with `verified: false`. `checkCapabilities()` stores its result (`SetupStore.saveCapabilities`) and publishes it with `verified: true`.
  - `SettingsRepository.lastCapabilities` / `saveCapabilities` use the new column `app_setup.last_capabilities` (migration 40).
  - `Capabilities.verified` (optional) is in the IPC contract.
  - `App` enters limited mode (banner, disabled AI actions) only when `verified !== false`.
- `packages/ui/src/App.tsx` (AC-2): with `reopening` and no open project it shows the skeleton *Opening <name>* instead of the start screen and does not mark the first screen, so the splash stays. `project.changed` refreshes the shell state, and the project then marks the first screen. If the reopen fails, the start screen follows with *<name> could not be opened: <reason>* (`shell.state.reopenFailed`, set by the core when `openById` throws).
- Measured (development build, NFR-003 project with 200 stories, 4 starts): core spawned → `ready` 554 / 485 / 483 / 573 ms (before: 3.3–4.1 s). Spawned → project interactive: 3.5–5.2 s (US-146). NFR-003 cold start: 7.47 s − 5.27 s baseline = 2.2 s (before 3.5–3.8 s).
- The US-144 core test now waits for the background steps.
- Found by the full E2E run: the skill names in Settings → Skills (`.skills-open`, US-119) used `--accent` as text colour and failed the dark-mode contrast check. They now use `--accent-text`.

## Test Coverage
- Tests:
  - `packages/core/test/startup-steps.test.ts` (+1, AC-1–AC-4, with `startupGate`):
    - `ready` comes before the reopen, and `shell.state` names the reopening project;
    - `capabilities.get` returns the stored result unverified;
    - `dashboard.get` waits for the reopen and then answers;
    - afterwards the project is open, `reopening` is null and the capabilities are verified.
  - `packages/application/test/setup-service.test.ts` (+2: restore unverified, then check, store and publish verified; nothing to restore).
  - `packages/adapters/sqlite/test/settings.test.ts` (+1: stored capabilities across restarts).
  - `packages/ui/test/app.test.tsx` (+2: *Opening <name>* instead of the start screen while reopening; no limited mode from unverified capabilities, limited mode after the verified check).
  - Updated for AC-5 (they wait for the reopen or the verified check): `core/test/project-lifecycle.test.ts`, `core/test/capabilities-ipc.test.ts` and the US-144 core test.
  - Failed reopen (+2): the core reports `reopenFailed` for an unreadable `project.yaml`; the start screen shows the reason.
  - 8 new tests in total.
- Full unit suite: 1778 of 1781 passed in the first run; the three failures were tests that expected the old start order and are updated above (core and UI rerun: 697 passed). Full E2E suite: 37/38 passed; the accessibility test failed on the contrast bug above and passes after the fix.
- Coverage (lines): `setup-service.ts` 89.8 %; `composition.ts` is covered by the core IPC tests.
