---
id: US-143
title: Animated splash screen from the first frame
status: ready for development
size: M
epic: Startup (Release 3)
---

## Business Value
Users see SpecForge come to life from the first frame instead of an empty window, so the start feels fast and deliberate.

## Description
As a **user**, I want to **see an animated splash screen while SpecForge starts** so that **I know the app is starting and do not stare at an empty window**.

## Acceptance Criteria
- [ ] AC-1: The splash is static markup in the page (`index.html`) and is rendered before the renderer bundle runs. The window's first contentful paint shows the splash, not an empty page.
- [ ] AC-2: The animation is *Forge sparks*:
  - the SpecForge mark (an anvil with a spec sheet) draws itself line by line;
  - sparks fly up with every hammer blow (loop);
  - the mark glows in the accent colour;
  - the lettering shimmers;
  - the version is shown below.
- [ ] AC-3: With `prefers-reduced-motion: reduce`, no animation runs (static mark, no sparks or shimmer).
- [ ] AC-4: The colours follow the theme preference (light/dark) from the first frame, and the splash passes the axe colour-contrast check in both themes.
- [ ] AC-5: As soon as the first screen (setup wizard, start screen or the reopened project) is interactive, the splash cross-fades into it within 300 ms and is removed from the DOM, and focus is in the app. There is no minimum display time.
- [ ] AC-6: The splash uses only CSS and SVG, with no script, no inline styles (CSP `style-src 'self'`) and colours from tokens only (`pnpm check:tokens`). Its markup and stylesheet together are ≤ 20 KB.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-25, spec/03_design/technical_design/c4_architecture.md#ADR-031
- Related requirements: FR-136, NFR-033
- Release: R3 (refinement, D35)
- Link `splash.css` and the token stylesheet from `index.html` before the bundle, so the splash has its tokens without the bundle. Use SVG `stroke-dasharray`/`stroke-dashoffset` keyframes for the drawing, and transform/opacity keyframes for sparks and glow (compositor-only, no layout).
- The splash has `role="status"` and the accessible name *Starting SpecForge*. The app's existing interactive marks (e.g. `specforge:project-interactive`) trigger the fade-out; add one for the setup wizard and the start screen if they do not have one yet.

## Dependencies
- None

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
