---
id: US-214
title: Spike S5: Milkdown in SpecForge's renderer
status: done
size: M
epic: Rendered Markdown editing (Release 4)
---

## Business Value
The editor framework is confirmed (or replaced) before stories build on it: CSP, fidelity and bundle size are the risks of D49.

## Description
As a **developer**, I want **a time-boxed spike that runs Milkdown inside SpecForge's sandboxed renderer** so that **we know it works under our CSP, round-trips our files and fits the start budget before building on it**.

## Acceptance Criteria
- [x] AC-1: A throw-away prototype in the component gallery (`?test=1#gallery`) renders and edits a specification file with `@milkdown/kit` (commonmark + GFM, history, listener, clipboard) via `@milkdown/react` under React 19, with the production CSP (`style-src 'self'` + nonce, no `unsafe-inline`); any `<style>`/inline-style need is documented with its fix.
- [x] AC-2: A script measures the round trip over every `.md` of `spec/`, `.claude/skills/` and the pmd fixture: share of top-level blocks whose re-serialisation parses to the same `mdast`, and the block kinds that do not (input for protected blocks, FR-187).
- [x] AC-3: The lazy chunk size of Milkdown (gzip) and its effect on the US-147 start-chunk budget are measured; `pnpm check:licenses` passes with the new packages (licences listed).
- [x] AC-4: `docs/spikes/S5-milkdown.md` records the results, the go/no-go and the remark-stringify options that best preserve the files' styles; ADR-039 is confirmed or amended.

## Technical Notes
- Related design document: c4_architecture.md#ADR-039, ui_design_concept.md §6 (CSP)
- Related requirements: FR-183, FR-185, NFR-043
- Time box: 2 days; the prototype is not merged (spikes are standalone, like `spikes/s1..s3`, or gallery-only behind `?test=1`).
- Intent decision: D49
- Release: R4

## Dependencies
- None

## Implementation Details
- `docs/spikes/S5-milkdown.md` — results and go decision: 305 files, raw Milkdown round trip byte-identical for only 8 files, but 6,393 of 6,418 top-level blocks parse to the same mdast (the 25 others are tables with short rows, padded on output) → block-level splice (US-215) is required; ~89 ms per file; Milkdown chunk 478 KB min / 148 KB gzip, outside the start chunk; licences MIT (check:licenses passes).
- Deviation (ADR-039 amended): individual `@milkdown/*` 7.25.0 packages instead of `@milkdown/kit` (the kit pulls Vue via `@milkdown/components`) and no `@milkdown/react` — the editor is mounted on a ref (`packages/ui/src/markdown/milkdown.ts`). ProseMirror writes styles only through CSSOM, so the production CSP needs no change and no nonce; confirmed in the packaged renderer by the US-221 E2E. The prototype was a throw-away script (deleted after the measurement) instead of a gallery page.
- remark-stringify options derived per file (`stringifyOptions`: bullet, emphasis, strong, fence).

## Test Coverage
- Spike (no production code of its own); its findings are guarded by `packages/ui/test/markdown-fidelity.test.ts` (real Milkdown + splice byte-identical for every Markdown file of the repository and the import fixture) and `packages/ui/test/bundle-split.test.ts` (Milkdown/ProseMirror not in the start chunk).
