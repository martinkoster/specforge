---
id: US-237
title: Formatting toolbar end to end and accessibility
status: done
size: S
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
The toolbar ships reliably on all three operating systems and stays keyboard- and screen-reader-accessible.

## Description
As a **product owner**, I want **the formatting journeys covered by an end-to-end test** so that **D51 cannot regress silently**.

## Acceptance Criteria
- [x] AC-1: E2E `packages/main/test/formatting-toolbar.e2e.test.ts`: open a requirements file, bold a word, make a heading, add a bullet list, insert a 3 × 2 table, add a column and centre it, insert an image from a file, insert a missing section in a story, insert the next FR ID and a reference, switch to *Source* and bold another word — save → `git diff` shows only the changed blocks.
- [x] AC-2: Keyboard only: Alt+F10, arrows, Enter run the same journey for the text and list groups.
- [x] AC-3: axe-core: no violation in the toolbar, the table toolbar, the size grid, the image dialog and the reference popover, light and dark.
- [x] AC-4: Hovering *Bold* shows the tooltip *Bold (Ctrl+B)* (⌘B on macOS).

## Technical Notes
- Related design document: ui_design_concept.md §8.9; UF-30 (2a)
- Related requirements: FR-189 – FR-193, NFR-020
- Use `KEYS` from `e2e-support.ts` for caret movement on macOS; the native file chooser is stubbed (`stubFolderPicker`-style) or the file is set on the `input[type=file]`.

## Dependencies
- US-230 The toolbar in the Source view
- US-233 Insert images from the toolbar, clipboard and drag and drop
- US-234 Section tools: insert required sections, move and delete
- US-235 Next element ID and element references
- US-236 Toolbar in every Markdown editor, also when narrow

## Implementation Details
- `packages/main/test/formatting-toolbar.e2e.test.ts` (new): keyboard (Alt+F10, arrows, Enter) for Bold and Bullet list, heading via the block select, 3 × 2 table with a column added and centred, image from a file, next FR ID and a reference, Bold in Source, save → `git diff` removes only the five changed blocks; story gets its missing section; axe light/dark on toolbar, size grid, table toolbar, image dialog and reference popover; *Bold (Ctrl+B)* / ⌘B tooltip.
- Fixes found by it: toolbar layout shift (idle toolbar keeps its place), Ctrl+S right after an edit, table insertion without default alignment, delimiter row repeated by a row inserted after the header.

## Test Coverage
- E2E `formatting-toolbar.e2e.test.ts` (1 journey, green three times in a row).
