---
id: US-217
title: Protected source blocks
status: done
size: S
epic: Rendered Markdown editing (Release 4)
---

## Business Value
Content the rendered editor cannot represent (HTML, comments, skill placeholders) is never damaged by a save.

## Description
As a **user**, I want **unrepresentable content to appear as protected source blocks** so that **saving from the rendered view never changes it**.

## Acceptance Criteria
- [x] AC-1: A remark plugin marks top-level `html`, `definition`, `footnoteDefinition`, unknown syntax and any block whose re-serialisation does not parse to the same `mdast` as protected; Milkdown shows them as a custom node (monospace, label *Source*, *Edit in Source*).
- [x] AC-2: Text typed into a protected block is written back exactly; the splice never re-serialises it.
- [x] AC-3: A base skill with `{{folders.stories}}` and an HTML comment: editing another paragraph and saving leaves both byte-identical (test).

## Technical Notes
- Related design document: ADR-039 (4), ui_design_concept.md §8.9
- Related requirements: FR-187, NFR-043
- Intent decision: D49 (3)
- Release: R4

## Dependencies
- US-216 Markdown document editor with Rendered and Source tabs

## Implementation Details
- `packages/ui/src/markdown/protected-blocks.ts` (new): `protectedRemark` (registered before the presets, whose remark-inline-links would drop definitions) replaces protected top-level children of the parsed tree by raw `protectedBlock` nodes; `protectedSchema` node `protected_block` (monospace `pre`, label *Source*, *Edit in Source* button → source view at the block's first line), serialised as raw `html` text so the splice keeps its bytes.
- Reasons: `html`, `definition`, `footnote`, `placeholder` (`{{…}}`), `round_trip` (re-serialisation parses to another mdast, e.g. reference links).
- Deviation (NFR-043): the round-trip check (a stringify and a parse per block) runs only for blocks with escapes, entities, `<`, `[`, tabs or block quotes (`needsRoundTripCheck`) — none of the 5,535 blocks of this repository's specification needs it otherwise; the tree Milkdown already parsed is used (no second parse).

## Test Coverage
- `packages/ui/test/protected-blocks.test.tsx` (6 tests: classification incl. round trip and the cheap pre-check, Source blocks with *Edit in Source*, typed text written back, placeholder + HTML comment byte-identical after editing another paragraph). Coverage: protected-blocks.ts 97.6 % statements.
