---
id: US-231
title: Table tools in the toolbar
status: done
size: S
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
Tables (requirements lists, traceability, status tables) are tedious in Markdown; inserting and reshaping them with buttons removes most of that effort.

## Description
As a **SpecForge user**, I want **to insert a table of a chosen size and change rows, columns and column alignment with icon buttons** so that **I can maintain tables without editing pipes by hand**.

## Acceptance Criteria
- [x] AC-1: *Table* in the toolbar opens a 6 × 6 size grid (mouse hover / arrow keys + Enter) and inserts a GFM table with a header row at the cursor.
- [x] AC-2: With the cursor in a table the existing table toolbar becomes an icon toolbar with tooltips: insert row above / below, insert column left / right, delete row, delete column, align column left / centre / right (pressed state for the column's current alignment), delete table.
- [x] AC-3: Alignment is offered only here (Markdown aligns table columns only); the saved table has the alignment row `:---`, `:---:`, `---:` for that column only.
- [x] AC-4: axe-core finds no violation in the table toolbar and the size grid (light and dark).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.9; c4_architecture.md ADR-040; use_cases.md UC-062 (2d – 2h); user_flows.md UF-30 (2a)
- Related requirements: FR-190
- Extends `rendered-tools.ts` (`addRowBefore/After`, `addColumnBefore/After`, `deleteRow`, `deleteColumn`, `deleteTable` from `@milkdown/prose/tables`).

## Dependencies
- US-228 Formatting toolbar with text formats

## Implementation Details
- *Table* opens a 6 × 6 size grid (`TableGrid`: hover / arrows, Enter; header row counted, at least 2 rows); `rendered-commands.ts` `insertTable` builds the table in one transaction without column alignment (Milkdown's own command wrote `:-` under every column) and puts the cursor into the first cell.
- `packages/ui/src/markdown/TableToolbar.tsx` (new) rendered by `tableToolbarPlugin` (`rendered-tools.ts`) into its own React root: insert row above/below, insert column left/right, delete row/column, align column left/centre/right (`aria-pressed` = `columnAlignment`), delete table — icons with tooltips.
- Row insertion is SpecForge's own (`insertRow`: prosemirror-tables copied header cells into the row under the header, which Milkdown wrote as a second delimiter row); new columns get no alignment in the same transaction.
- `block-splice.ts`: each original gap is copied at most once (a row inserted right after the header repeated the delimiter row).

## Test Coverage
- `packages/ui/test/markdown-document-editor.test.tsx` (table toolbar: names, icons, pressed alignment, rows above/below, columns left/right, delete table; new column without alignment), `packages/ui/test/block-splice.test.ts` (row after the header), `format-toolbar.test.tsx` (size grid by keys and mouse, no default alignment, one undo step), E2E (3 × 2 table, column added and centred, only that column aligned; axe light/dark on the grid and the table toolbar).
