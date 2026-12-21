---
id: US-242
title: File chips and a searchable file picker within a tab
status: done
size: M
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Files of a type are one click away without a list taking width; long story lists stay usable by typing.

## Description
As a **spec author**, I want to **pick a file of the current type from chips or a search picker** so that **I switch files quickly without a side list**.

## Acceptance Criteria
- [x] AC-1: A tab with up to 8 files shows them as a second `role="tablist"` row of chips (title, status dot filled approved / outlined draft with the text in the tooltip); the open file is selected.
- [x] AC-2: A tab with more than 8 files shows a picker button *ID · title ▾*; it opens a popover with a search field and a `listbox` of ID, title and status filtered as the user types; ↑/↓ move, Enter opens, Esc closes and returns focus to the button.
- [x] AC-3: The list is virtualised beyond 200 entries; opening and filtering the picker over 500 stories stays under 100 ms per keystroke (unit test with a timing bound in the perf suite).
- [x] AC-4: With unsaved changes in the open file, choosing another chip or picker entry asks *Discard changes?* first (as the old list did).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.11
- Related requirements: FR-195, NFR-044
- Intent decision: D53
- Reuse the drawer search patterns (`role="combobox"` + `aria-activedescendant`); threshold 8 as a constant.

## Dependencies
- US-241

## Implementation Details
- `packages/ui/src/specs/FileChoice.tsx` (new): ≤ 8 files → second `role="tablist"` row of chips (status dot, status in the description/tooltip); more → picker button *ID · title ▾* with a popover (search `combobox`, `listbox`, ↑/↓/Enter/Esc, focus back to the button).
- `SpecificationsArea.tsx`: choosing a chip or picker entry goes through the existing `guarded` *Discard changes?* confirmation.
- Deviation: instead of a virtualised list the picker renders at most 200 matching rows (with a *refine the search* hint); the timing bound (500 files, < 100 ms per keystroke) is a unit test in the normal suite rather than the perf suite.

## Test Coverage
- Focused coverage: `FileChoice.tsx` 93 % statements.
- `packages/ui/test/specifications-tabs.test.tsx` (US-242 block, 4 tests incl. the 500-file timing bound).
