---
id: US-147
title: Load code on demand in the core and the renderer
status: done
size: M
epic: Startup (Release 3)
---

## Business Value
Less code to load and compile at start means the core is ready sooner and the first screen renders sooner. Loading the core's modules took 0.8–1.4 s, and the renderer's start bundle is a single 2.1 MB chunk.

## Description
As a **user**, I want **SpecForge to load only what the first screen needs** so that **the start is faster**.

## Acceptance Criteria
- [x] AC-1: The renderer bundle is split by area (`React.lazy`). CodeMirror (incl. merge), React Flow/dagre and dnd-kit are not in the start chunk. The start chunk is at most 40 % of today's 2.1 MB, checked by a build test.
- [x] AC-2: Opening an area whose chunk is still loading shows the area's skeleton. No area fails or flashes unstyled content, and the CSP stays unchanged (no `unsafe-inline`, the style nonce still works).
- [x] AC-3: The core loads the agent adapter (Agent SDK), the process-tree helpers and other services not needed for `ready` only on first use. The time from the core process spawning until its modules are loaded drops measurably; the before/after values are recorded in the story.
- [x] AC-4: The packaged app (`pnpm package --dir`) and its smoke test (`pnpm test:packaged`) work with the split bundles, and the layering check stays green.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-031, spec/03_design/functional_design/ui_design_concept.md §6
- Related requirements: NFR-036, NFR-003
- Release: R3 (refinement, D35)
- Use Vite `manualChunks` / dynamic `import()`; keep chunk files under `packages/ui/dist/app/assets` (file URLs). In the core use dynamic `import()` behind the existing ports; the esbuild staging for the installers must include the split chunks.

## Dependencies
- None

## Implementation Details
- Renderer (`packages/ui/src/App.tsx`):
  - These load with `React.lazy` as their own chunks: the areas Kanban, Executions, Intent, Specifications, Chat, Projects and Settings, the feature page and the dialogs FeatureWizard, BaselineDialog, CommitSpecDialog and DecisionReview, and the test gallery.
  - The first screens stay in the start chunk: dashboard, start wizard and setup wizard.
  - The area content is wrapped in `<Suspense>` with a *Loading …* skeleton; the dialogs in a `<Suspense fallback={null}>`.
- `packages/ui/src/review/DiffView.tsx` is now a thin lazy shell. Its fallback is an empty diff frame with the same `data-testid`. The CodeMirror implementation moved to `review/DiffViewEditor.tsx`, which also owns `DiffViewProps`, so the dependency graph has no cycle. That keeps CodeMirror out of the start chunk although statically loaded parts (trace panel, decisions, review) use diffs.
- Start chunk in the production build (entry plus preloaded modules): 0.56 MB instead of the single 2.1 MB bundle (27 %). CodeMirror (`editor-theme`, `ArtifactEditor`, `DiffViewEditor`), React Flow/dagre and dnd-kit (`KanbanArea`) are separate chunks. The CSP is unchanged.
- Core: instead of single lazy imports, the development build now runs the core from an esbuild bundle, like the installers.
  - `tooling/src/packaging/bundle.ts` (new) holds the shared `bundleEntry` and `moduleOwners`, and `resolvedExternals`, which imports `better-sqlite3` and the Agent SDK from file URLs in their owning packages, because pnpm's layout does not resolve them by name from `packages/core/dist`.
  - `tooling/src/cli/bundle-core.ts` (new, part of `pnpm build`) writes `packages/core/dist/core.bundle.js` with a linked source map.
  - `packages/main/src/app-paths.ts` forks this bundle in development; main passes `--enable-source-maps` there.
  - `tooling/src/cli/package-app.ts` uses the shared bundler.
  - Measured on the development machine (3 starts each, from core process spawned to all modules evaluated): before 1.39 / 1.46 / 1.53 s (workspace ES modules), after 0.58 / 0.56 / 0.90 s (bundle). Spawned → `ready` went from 3.3–4.1 s to 2.5–3.1 s.
  - The Agent SDK was already imported on first use by `@specforge/agent-claude-code` (19 ms).
- Deviation (AC-3): the story asks for on-demand imports in the core. Measurements showed the time goes into resolving and loading thousands of small ES modules (Kysely ≈ 450 ms, yaml ≈ 300 ms, zod ≈ 170 ms), which are all needed before `ready`. Bundling removes that cost; the installers already shipped a bundle (≈ 0.1 s to load).
- Seven UI tests wait for lazily loaded areas or diffs (`findBy…` / `waitFor` with 5 s): `app.test.tsx`, `baselines.test.tsx`, `decision-review.test.tsx`, `review-panel.test.tsx`, `specs-design.test.tsx`.

## Test Coverage
- Tests:
  - `packages/ui/test/bundle-split.test.ts` (new, 2): builds the renderer in production mode into a temporary folder; the start chunk is ≤ 40 % of 2.1 MB and contains no CodeMirror, React Flow or dnd-kit code.
  - `tooling/test/core-bundle.test.ts` (new, 2): a bundled entry imports `better-sqlite3` from its owning package and runs; `pnpm build` bundles the core.
  - `packages/main/test/app-paths.test.ts` (development path is now the core bundle).
  - 4 new tests in total.
- AC-2: the whole UI suite and the full E2E suite (20 files) run with lazily loaded areas. The one E2E failure in the full run, responsiveness under load, passes on its own.
- AC-4: `package-app.ts --dir` and `pnpm test:packaged` are green with the split bundles; the layering check passes after breaking the `DiffView` cycle.
- Full unit suite 1777 passed.
- Coverage: the changed UI modules are thin shells (`DiffView.tsx`, lazy declarations in `App.tsx`) covered by the existing tests; `tooling/src/packaging/bundle.ts` is exercised by `core-bundle.test.ts` and `package-app.ts`.
