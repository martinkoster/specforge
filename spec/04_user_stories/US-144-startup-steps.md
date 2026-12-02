---
id: US-144
title: Start steps and taskbar progress on the splash screen
status: ready for development
size: S
epic: Startup (Release 3)
---

## Business Value
Users see what SpecForge is doing during the start and get a clear message with a way out when the start fails.

## Description
As a **user**, I want to **see the start steps on the splash screen and progress in the taskbar** so that **I can tell the start is progressing and what to do if it fails**.

## Acceptance Criteria
- [ ] AC-1: The splash lists the start steps *Starting SpecForge*, *Checking environment* and *Opening “<project>”*, each as pending / running / done, with a progress line of one segment per step. Without a last-opened project, the project step is omitted.
- [ ] AC-2: The core posts `{ type: 'startup', step, state }` on its parent port; main relays it to the renderer on the existing core-status channel. Steps reported before the renderer has loaded are not lost.
- [ ] AC-3: If the core fails to start (crash or failed restart), the running step shows ✖ with the error and *Show details* / *Retry*. *Retry* uses the existing core restart.
- [ ] AC-4: While the app starts, the taskbar (Windows) or dock (macOS) shows indeterminate progress (`BrowserWindow.setProgressBar`). It ends when the first screen is interactive or the start has failed.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-25, spec/03_design/technical_design/c4_architecture.md#ADR-031
- Related requirements: FR-136
- Release: R3 (refinement, D35)
- Main keeps the latest step states, like `RendererLink` does for the core status, and sends them once the page has loaded. Step texts come from the renderer, not from the core message (no core strings in the UI).

## Dependencies
- US-143 Animated splash screen from the first frame

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
