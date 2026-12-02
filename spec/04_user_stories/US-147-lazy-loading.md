---
id: US-147
title: Load code on demand in the core and the renderer
status: ready for development
size: M
epic: Startup (Release 3)
---

## Business Value
Less code to load and compile at start means the core is ready sooner and the first screen renders sooner. Loading the core's modules took 0.8–1.4 s, and the renderer's start bundle is a single 2.1 MB chunk.

## Description
As a **user**, I want **SpecForge to load only what the first screen needs** so that **the start is faster**.

## Acceptance Criteria
- [ ] AC-1: The renderer bundle is split by area (`React.lazy`). CodeMirror (incl. merge), React Flow/dagre and dnd-kit are not in the start chunk. The start chunk is at most 40 % of today's 2.1 MB, checked by a build test.
- [ ] AC-2: Opening an area whose chunk is still loading shows the area's skeleton. No area fails or flashes unstyled content, and the CSP stays unchanged (no `unsafe-inline`, the style nonce still works).
- [ ] AC-3: The core loads the agent adapter (Agent SDK), the process-tree helpers and other services not needed for `ready` only on first use. The time from the core process spawning until its modules are loaded drops measurably; the before/after values are recorded in the story.
- [ ] AC-4: The packaged app (`pnpm package --dir`) and its smoke test (`pnpm test:packaged`) work with the split bundles, and the layering check stays green.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-031, spec/03_design/functional_design/ui_design_concept.md §6
- Related requirements: NFR-036, NFR-003
- Release: R3 (refinement, D35)
- Use Vite `manualChunks` / dynamic `import()`; keep chunk files under `packages/ui/dist/app/assets` (file URLs). In the core use dynamic `import()` behind the existing ports; the esbuild staging for the installers must include the split chunks.

## Dependencies
- None

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
