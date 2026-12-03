---
id: US-148
title: Startup time budget test
status: done
size: S
epic: Startup (Release 3)
---

## Business Value
The start stays fast because regressions in SpecForge's own start time are caught in CI.

## Description
As a **maintainer**, I want **a test that measures SpecForge's own start time** so that **slower starts are noticed before a release**.

## Acceptance Criteria
- [x] AC-1: The core and the renderer set start marks: core spawned, modules loaded, database open, ready, reopen done, splash painted, first screen interactive. Main can read the marks in test mode.
- [x] AC-2: A performance test (`*.perf.test.ts`) launches the packaged app with the NFR-003 project. It fails when core spawned → ready exceeds 1.0 s or core spawned → project interactive exceeds 2.5 s, and when the first contentful paint does not show the splash.
- [x] AC-3: The test prints the breakdown of all marks, and the CI job keeps it as an artifact on all three OSes.
- [x] AC-4: The measured values per OS are recorded in the story and in `technical_decisions.md` (NFR-036 row).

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
- Start marks (AC-1):
  - Core (`packages/core/src/main.ts`): `core-spawned` (process start = `Date.now() − process.uptime()`), `modules-loaded` (the entry's body runs after every bundled module was evaluated) and `ready`. `createCore` reports `database-open` and `reopen-done` through the new option `onMark(name, at)` (`composition.ts`). Each mark is posted as `{ type: 'startup-mark', name, at }` in wall-clock time.
  - Main (`packages/main/src/startup-steps.ts`): `parseStartupMark` accepts only the five known names with a finite time. `StartupTracker.mark` keeps the first time of each mark in `StartupState.marks`, and *Retry* clears them. The marks reach the page with the start steps (channel `core-startup`), so main can read them (`tracker.current().marks`).
  - Renderer (`packages/ui/src/splash.ts`): `applyStartup` records each core mark once as a User Timing mark `specforge:core:<name>` with the wall-clock time in `detail.at`. The core's clock does not share the page's time origin; the core can start before the page. The renderer's own marks are the existing `specforge:splash-shown`, `specforge:first-screen`, `specforge:project-interactive` and `specforge:splash-removed`. *Splash painted* is the browser's `first-contentful-paint` entry.
- Budget test (AC-2, `packages/main/test/startup-budget.perf.test.ts`):
  - Seeding: `startup-fixture.ts` (`seedNfr003Project`, now shared with the NFR-003 cold-start test) creates the NFR-003 project (200 stories, 50 runs) with the development build.
  - Starts: the test starts the packaged executable (`release/<os>-unpacked`, or `SPECFORGE_PACKAGED_EXECUTABLE`) with that profile in test mode and reads the marks over the DevTools protocol, because the fuses disable the Node inspector. One warm-up start is followed by three measured starts.
  - The test fails when the best core spawned → ready exceeds 1.0 s, when the best core spawned → project interactive exceeds 2.5 s, or when a first contentful paint came without the splash. The splash must be in the page before the bundle and must not yet be removed at the first paint.
  - Without a packaged app the test is skipped locally; in CI (`CI` set) it fails.
- Breakdown (AC-3): the test prints all marks relative to the core spawn and writes `test-results/startup-budget-<platform>.json` (all runs, the best run, the budgets). In `.github/workflows/ci.yml` the performance step now runs after *Package installers* (under `xvfb-run` on Linux), and *Keep the startup time breakdown* uploads the JSON as artifact `startup-budget-<os>` (`if: always()`). `tooling/test/packaging.test.ts` checks that order and the upload.
- Measured (AC-4), 2026-12-03, Windows development machine, packaged app (`pnpm package --dir`), best of three, ms after the core spawn:

  | Mark | ms |
  |---|---|
  | modules loaded | 281 |
  | database open | 294 |
  | ready | 624 |
  | reopen done | 672 |
  | splash shown (bundle started) | 136 |
  | first contentful paint (splash) | 460 |
  | first screen / project interactive | 823 |

  All runs → interactive: 1154 / 823 / 912 ms. Before US-143–US-147 the corresponding spans were 3.3–4.1 s (→ ready) and 4.3–5.4 s (→ interactive). The renderer's time origin lies about 4.5 s before the core spawn: the process start on this machine, outside SpecForge.
- NFR-003 cold-start test: SpecForge's share is now 0.9 s (5955 ms in total, 5065 ms bare-Electron baseline; 2.2 s before US-146).
- Deviation: macOS and Linux were not measured locally. Their values come from the CI artifact `startup-budget-<os>` of the first `build` run after the push and are added to the NFR-036 row then.

## Test Coverage
- Tests:
  - `packages/core/test/startup-steps.test.ts` (+1, AC-1): `database-open` and `reopen-done` in wall-clock time and in order.
  - `packages/main/test/startup-steps.test.ts` (+2, AC-1): only well-formed marks are accepted; the tracker keeps the first time, sends the marks to the page and clears them on *Retry*. The two existing state expectations include `marks: {}`.
  - `packages/ui/test/splash.test.ts` (+2, AC-1): core marks are recorded once as `specforge:core:<name>` with `detail.at`, also without a splash.
  - `packages/main/test/startup-budget.perf.test.ts` (+1, AC-2/AC-3): green on Windows, details above.
  - `tooling/test/packaging.test.ts` (+1, AC-3): the performance tests run after packaging, and the breakdown is uploaded on every runner. The installers check now finds its upload step by name.
  - `packages/main/test/cold-start.e2e.test.ts`: refactored to the shared fixture; still green.
  - 7 new tests in total.
- Coverage (lines): `packages/main/src/startup-steps.ts` 100 %, `packages/ui/src/splash.ts` 96.9 %; the core marks are covered by the core start test.
