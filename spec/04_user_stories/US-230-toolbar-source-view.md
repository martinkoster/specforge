---
id: US-230
title: The toolbar in the Source view
status: done
size: M
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
Users who switch to *Source* keep the same controls, so the toolbar is reliable whichever view is open.

## Description
As a **SpecForge user**, I want **the toolbar buttons to work in the Source view by inserting Markdown syntax** so that **I format the same way in both views**.

## Acceptance Criteria
- [x] AC-1: In *Source* every text, list, block and link action of US-228 / US-229 has a pure text transform applied as one CodeMirror transaction: wrap the selection (`**`, `*`, `~~`, `` ` ``), prefix or toggle line starts (`## `, `- `, `1. `, `- [ ] `, `> `), insert fences and `---`, `[text](url)`; with no selection the transform applies to the word at the cursor or inserts a placeholder that is selected.
- [x] AC-2: Active-state detection in *Source* (e.g. cursor inside `**…**` shows *Bold* active; a `## ` line shows *Heading 2*).
- [x] AC-3: *Table* in *Source* inserts a GFM table skeleton of the chosen size; the table context toolbar, image upload and section tools stay *Rendered*-only and are disabled in *Source* with the reason *Switch to Rendered*.
- [x] AC-4: Property tests (fast-check) for the transforms: applying a toggle twice restores the original text; transforms never change text outside the selected lines.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.9; c4_architecture.md ADR-040; use_cases.md UC-062 (2d – 2h); user_flows.md UF-30 (2a)
- Related requirements: FR-189, FR-184
- Pure functions in `format-commands.ts` (no DOM); CodeMirror `EditorView.dispatch` with `changes` + `selection`.

## Dependencies
- US-229 Lists, blocks and links in the toolbar
- US-231 Table tools in the toolbar

## Implementation Details
- `format-commands.ts`: `sourceCommand` (wrap / unwrap the selection or the word at the cursor, line prefixes, fences, `---`, `[text](url)`, GFM table skeleton `tableMarkdown`), `sourceState` (active formats and block at the cursor), `minimalChange`.
- `packages/ui/src/markdown/source-target.ts` (new): `sourceToolbarState`, `runSourceCommand` (one CodeMirror transaction, `isolateHistory`), `sourceTarget`; `MarkdownEditor.tsx` gained `onView` / `onUpdate`; Ctrl+B/I/E in Source.
- Section tools disabled in Source with *Switch to Rendered*; the table context toolbar exists only in the rendered view. Deviation from AC-3 for images: *Image* also works in Source (US-233 AC-4 asks for it), pasting/dropping works in both views.

## Test Coverage
- `packages/ui/test/format-commands.test.ts` (transforms, fast-check: toggling twice restores the text, nothing outside the selected lines changes), `packages/ui/test/format-toolbar.test.tsx` (Source: one transaction + undo, active state, Ctrl+I, table skeleton, *Switch to Rendered*), E2E Source step. `source-target.ts` 82 % lines.
