---
id: US-143
title: Animated splash screen from the first frame
status: done
size: M
epic: Startup (Release 3)
---

## Business Value
Users see SpecForge come to life from the first frame instead of an empty window, so the start feels fast and deliberate.

## Description
As a **user**, I want to **see an animated splash screen while SpecForge starts** so that **I know the app is starting and do not stare at an empty window**.

## Acceptance Criteria
- [x] AC-1: The splash is static markup in the page (`index.html`) and is rendered before the renderer bundle runs. The window's first contentful paint shows the splash, not an empty page.
- [x] AC-2: The animation is *Forge sparks*:
  - the SpecForge mark (an anvil with a spec sheet) draws itself line by line;
  - sparks fly up with every hammer blow (loop);
  - the mark glows in the accent colour;
  - the lettering shimmers;
  - the version is shown below.
- [x] AC-3: With `prefers-reduced-motion: reduce`, no animation runs (static mark, no sparks or shimmer).
- [x] AC-4: The colours follow the theme preference (light/dark) from the first frame, and the splash passes the axe colour-contrast check in both themes.
- [x] AC-5: As soon as the first screen (setup wizard, start screen or the reopened project) is interactive, the splash cross-fades into it within 300 ms and is removed from the DOM, and focus is in the app. There is no minimum display time.
- [x] AC-6: The splash uses only CSS and SVG, with no script, no inline styles (CSP `style-src 'self'`) and colours from tokens only (`pnpm check:tokens`). Its markup and stylesheet together are ≤ 20 KB.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-25, spec/03_design/technical_design/c4_architecture.md#ADR-031
- Related requirements: FR-136, NFR-033
- Release: R3 (refinement, D35)
- Link `splash.css` and the token stylesheet from `index.html` before the bundle, so the splash has its tokens without the bundle. Use SVG `stroke-dasharray`/`stroke-dashoffset` keyframes for the drawing, and transform/opacity keyframes for sparks and glow (compositor-only, no layout).
- The splash has `role="status"` and the accessible name *Starting SpecForge*. The app's existing interactive marks (e.g. `specforge:project-interactive`) trigger the fade-out; add one for the setup wizard and the start screen if they do not have one yet.

## Dependencies
- None

## Implementation Details
- `packages/ui/index.html`: the static splash `#splash` (`role="status"`, *Starting SpecForge*) comes before `#root` and the module script.
  - The mark is an SVG: a spec sheet on an anvil, drawn with `pathLength="100"` strokes, plus a hammer and six sparks.
  - Below it: *SpecForge*, *Version x.y.z* and a progress line.
  - It has no script and no `style` attributes; the stylesheet `./src/styles/splash.css` is linked in the head.
- `packages/ui/src/styles/splash.css` (new, unlayered so the app's layers cannot override it):
  - It declares the app's layer order first and then imports the tokens. Vite bundles it first into the one render-blocking stylesheet.
  - *Forge sparks*: `splash-draw` (stroke-dashoffset), `splash-strike` (hammer), `splash-spark` (six directions via `--dx`/`--dy`), `splash-glow` (drop-shadow in the accent colour) and `splash-shimmer` (gradient text), plus an indeterminate progress line. Only transform, opacity, filter and background-position are animated.
  - With `prefers-reduced-motion: reduce` everything is static: the mark is fully drawn, and there are no sparks or shimmer.
  - Splash markup and stylesheet together are 6 KB.
- `packages/ui/src/splash.ts` (new):
  - `noteSplash()` sets the mark `specforge:splash-shown` when the bundle starts.
  - `markFirstScreen()` sets `specforge:first-screen` once and calls `dismissSplash()`.
  - `dismissSplash()` adds `splash-leaving` (250 ms opacity transition), then removes the element and sets `specforge:splash-removed`. With reduced motion it removes the element at once; with `?splash=hold` (test mode) it keeps it.
- Call sites:
  - `packages/ui/src/main.tsx` calls `noteSplash()`.
  - `packages/ui/src/App.tsx` marks the first screen for the setup wizard, the start screen, another area or the feature page, and the component gallery. It dismisses the splash when the core has failed.
  - `packages/ui/src/dashboard/DashboardArea.tsx` marks it once the dashboard data (or its error) is shown.
  - `App` waits for the first shell state (`stateLoaded`) so the start screen does not flash before a reopened project.
- `packages/ui/vite.config.ts`: the plugin `specforge-splash-version` replaces `%SPECFORGE_VERSION%` with the root `package.json` version.
- `packages/main/src/main.ts`: `SPECFORGE_SPLASH_HOLD=1` (test mode only) adds `&splash=hold` to the page URL.
- Test support: `launch()` in `packages/main/test/e2e-support.ts` takes extra `env`; `contrastViolations(page, context)` can check one element.
- `packages/ui/test/styles.test.ts`: `splash.css` is exempt from the "imported by index.css, wrapped in its layer" rule (linked from index.html, unlayered on purpose).

## Test Coverage
- Tests:
  - `packages/ui/test/splash.test.ts` (new, 9):
    - markup before root and script, and the stylesheet in the head;
    - the shown mark;
    - Forge sparks elements and keyframes;
    - reduced motion;
    - theme tokens and layer order;
    - fade and removal within 300 ms with a single first-screen mark;
    - immediate removal with reduced motion;
    - hold and no-op;
    - no script or inline styles, ≤ 20 KB.
  - E2E `packages/main/test/startup-splash.e2e.test.ts` (new, 2):
    - held splash with version, running animations, none with reduced motion, and contrast in light and dark;
    - normal start: the first contentful paint comes before the splash is removed, and the splash is gone ≤ 300 ms after the first-screen mark.
  - Startup-sensitive E2E are green with the splash: shell, setup and specs, accessibility, cold start (9.95 s − 6.17 s baseline = 3.8 s), dashboard layout.
  - Full unit suite 1759 passed; the one failure (the layer rule above) is fixed.
  - 11 new tests in total.
- Coverage (lines): `splash.ts` 96.2 %.
