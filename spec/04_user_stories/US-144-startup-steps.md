---
id: US-144
title: Start steps and taskbar progress on the splash screen
status: done
size: S
epic: Startup (Release 3)
---

## Business Value
Users see what SpecForge is doing during the start and get a clear message with a way out when the start fails.

## Description
As a **user**, I want to **see the start steps on the splash screen and progress in the taskbar** so that **I can tell the start is progressing and what to do if it fails**.

## Acceptance Criteria
- [x] AC-1: The splash lists the start steps *Starting SpecForge*, *Checking environment* and *Opening “<project>”*, each as pending / running / done, with a progress line of one segment per step. Without a last-opened project, the project step is omitted.
- [x] AC-2: The core posts `{ type: 'startup', step, state }` on its parent port; main relays it to the renderer on the existing core-status channel. Steps reported before the renderer has loaded are not lost.
- [x] AC-3: If the core fails to start (crash or failed restart), the running step shows ✖ with the error and *Show details* / *Retry*. *Retry* uses the existing core restart.
- [x] AC-4: While the app starts, the taskbar (Windows) or dock (macOS) shows indeterminate progress (`BrowserWindow.setProgressBar`). It ends when the first screen is interactive or the start has failed.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-25, spec/03_design/technical_design/c4_architecture.md#ADR-031
- Related requirements: FR-136
- Release: R3 (refinement, D35)
- Main keeps the latest step states, like `RendererLink` does for the core status, and sends them once the page has loaded. Step texts come from the renderer, not from the core message (no core strings in the UI).

## Dependencies
- US-143 Animated splash screen from the first frame

## Implementation Details
- Core (`packages/core/src/composition.ts`): `CoreOptions.onStartup(report)` with `StartupReport` (`step`: core / environment / project; `state`: running / done / failed / skipped; optional `project` name).
  - *core* is done once the database is open.
  - *environment* runs during the capability check.
  - *project* runs with the project's name while the last project reopens, or is *skipped* without a last project or with a missing folder.
  - `packages/core/src/main.ts` posts the reports as `{ type: 'startup', … }` on the parent port.
  - The test-only switch `SPECFORGE_TEST_CORE_START_FAILS=1` makes the core crash at start.
- Main (`packages/main/src/startup-steps.ts`, new):
  - `parseStartupMessage` accepts only known steps and states and limits the name to 200 characters.
  - `StartupTracker` keeps the latest state: core running, the others pending. Like `RendererLink`, it delivers the state once the page has loaded, then every change. `fail(message, details)` marks the running step failed; `reset()` is for *Retry*.
  - `TaskbarProgress` uses `setProgressBar(2, { mode: 'indeterminate' })` while starting, `-1` once the first screen is interactive, and `1, { mode: 'error' }` on a failed start.
- `packages/main/src/main.ts` wires it up:
  - core messages are passed to the tracker;
  - supervisor status `failed` → `tracker.fail('SpecForge could not start its core.', <last crash entry of logs/core.log>)` and taskbar error;
  - IPC `specforge:first-screen` ends the progress; `specforge:retry-core` resets the tracker, restarts the progress and calls `CoreSupervisor.retry()` (new: launches again with a fresh restart budget after a failed start).
- Preload: `onStartup`, `firstScreen`, `retryCore`.
- Renderer:
  - `index.html` adds the list *Start steps* (texts in the page; the project name is set as text), one progress segment per step and the alert `.splash-error` with *Show details* / *Hide details* and *Retry*.
  - `splash.ts` adds `applyStartup(view, bridge)`, which sets `data-state`, hides the project step when it is skipped or has no name, and wires the buttons once. `markFirstScreen()` notifies main.
  - `main.tsx` subscribes. `App` no longer dismisses the splash when the core has failed; the splash shows the error instead.
- Styles in `splash.css`:
  - state icons ◌ / ◐ (spinning) / ✔ / ✖;
  - segments in the accent colour, pulsing while running, danger when failed;
  - an error block with a scrollable, wrapping details box.

  The indeterminate bar of US-143 is replaced by the segments. Markup and stylesheet together are still under 20 KB.
- Deviation (AC-2): main relays the steps on a separate channel `core-startup` next to `core-status`. The status channel carries one string that the session already interprets, so a structured message there would have changed its meaning.
- Deviation: the story says texts come from the renderer. They are static in `index.html` rather than in the bundle, so the steps show before the bundle runs.

## Test Coverage
- Tests:
  - `packages/main/test/startup-steps.test.ts` (new, 6: message parsing, buffering until loaded and then every change, failure and reset, failure before any step, taskbar progress, destroyed window).
  - `packages/main/test/core-supervisor.test.ts` (+1: *Retry* after a failed start).
  - `packages/core/test/startup-steps.test.ts` (new, 2: steps with the reopened project's name; project skipped without one).
  - `packages/ui/test/splash.test.ts` (+4: step states and segments, project omitted, the name is text, error with details toggle and *Retry*).
  - E2E `packages/main/test/startup-splash.e2e.test.ts` (+2: the held splash ticks off all steps and names *Task Manager*; a core that cannot start shows ✖, the error, the crash message in the details and *Retry* starting over).
  - Full unit suite 1773 passed.
  - 15 new tests in total.
- Coverage (lines): `startup-steps.ts` 100 %, `splash.ts` 96.7 %.
