---
id: US-215
title: Block-level splice keeps unchanged Markdown
status: done
size: M
epic: Rendered Markdown editing (Release 4)
---

## Business Value
Editing in the rendered view never reformats what the user did not touch — the precondition for using Milkdown on imported specifications.

## Description
As a **developer**, I want **a pure splice that writes only changed top-level blocks back into the original text** so that **diffs stay one block wide and files keep their format**.

## Acceptance Criteria
- [x] AC-1: Pure `spliceBlocks(original, edited, {lineEnding})` in `packages/ui/src/markdown/block-splice.ts`: parses both with remark (GFM, positions), aligns top-level blocks (LCS over a normalised fingerprint), copies unchanged blocks and the text between them from `original`, writes changed/new blocks with the file's line ending, cuts deleted blocks with their separating blank line; front matter is copied verbatim.
- [x] AC-2: `spliceBlocks(x, x)` returns `x` for every file of `spec/`, `.claude/skills/` and the pmd fixture (fidelity test).
- [x] AC-3: fast-check property tests over generated documents (LF/CRLF, `*`/`-`/`+` bullets, tight/loose lists, nested lists, tables with alignment, fenced code with `#` lines, block quotes): changing one block changes only that block's lines.
- [x] AC-4: `stringifyOptions(original)` derives remark-stringify options from the file's predominant bullet, emphasis marker and fence, so a changed block follows the file's style where possible.

## Technical Notes
- Related design document: c4_architecture.md#ADR-039 (3)
- Related requirements: FR-185, NFR-043
- Intent decision: D49 (3)
- Release: R4

## Dependencies
- US-214 Spike S5: Milkdown in SpecForge's renderer

## Implementation Details
- `packages/ui/src/markdown/block-splice.ts` (new): `splitFrontMatter`, `lineEndingOf`, `topLevelBlocks` (remark + GFM with offsets and a normalised fingerprint), `spliceBlocks` (LCS over fingerprints; unchanged blocks and the gaps between them copied from the original, changed/new blocks from the edited text in the original's line ending, deleted blocks cut with their blank line), `spliceDocument` (front matter verbatim), `stringifyOptions` (predominant bullet, emphasis, strong and fence).
- The fingerprint normalises line endings and pads table rows to the header width: Milkdown pads short rows (spike S5), which must not count as a change.
- `packages/ui/test/fixtures/imported-story.md` (new): pmd-style story (CRLF, `*` bullets, German headings, blocker section, wide count table with a short row, HTML comment, `~~~` fence) — the checked-in stand-in for the local pmd import.
- Dependencies: `unified`, `remark-parse`, `remark-stringify`, `@types/mdast` (dev) in `@specforge/ui`.

## Test Coverage
- `packages/ui/test/block-splice.test.ts`: 12 tests (AC-1 6, AC-2 1 fidelity test over every `.md` of `spec/`, `.claude/skills/`, `packages/skills/skills/` and the fixture against itself and its normalised re-serialisation, AC-3 1 fast-check property with 300 runs over LF/CRLF, `*`/`-`/`+` bullets, task lists, aligned tables, fenced code with `#` lines and quotes, AC-4 2, edge cases 2).
- Coverage of `block-splice.ts`: 98.9 % statements, 92.5 % branches, 100 % functions.
