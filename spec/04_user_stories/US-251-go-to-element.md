---
id: US-251
title: Go to element with Ctrl/Cmd+P
status: done
size: M
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Any requirement, use case, decision or story is one shortcut away, wherever the user is.

## Description
As a **SpecForge user**, I want to **jump to any element by typing its ID or title** so that **I navigate the specification without browsing files**.

## Acceptance Criteria
- [x] AC-1: Ctrl/Cmd+P (and a top-bar search button with tooltip *Go to element (Ctrl+P)*) opens a dialog with a search field; inside Markdown editors Ctrl/Cmd+K stays *Link*.
- [x] AC-2: Results show ID, title, kind and file from `elements.search` (up to 20); ↑/↓ move, Enter opens; with an empty query the last 8 opened elements of the project are listed.
- [x] AC-3: Opening an artifact element shows its Specifications tab (or the Intent area) with the file scrolled to the heading; a story opens in the board's story drawer; Esc closes and restores the previous focus.
- [x] AC-4: With unsaved changes in the open document the usual *Discard changes?* confirmation appears first.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.12
- Related requirements: FR-203, NFR-044
- Intent decision: D53
- Global shortcut in the app shell next to the existing area shortcuts (Ctrl+1…8); shared `openElement` route from US-248.

## Dependencies
- US-241
- US-247

## Implementation Details
- `packages/ui/src/shell/GoToElement.tsx` (new, lazy): dialog *Go to element* with `combobox` and `listbox` (`elements.search`, 20 results; empty query → *Recently opened*, 8 per project in `specforge.recentElements.<projectId>`), ↑/↓/Enter, Esc restores focus.
- `packages/ui/src/shell/AppShell.tsx`: Ctrl/Cmd+P and a top-bar button with tooltip *Go to element (Ctrl+P)*; editors keep Ctrl/Cmd+K.
- `packages/ui/src/App.tsx` `openElement`: stories → board drawer, intent paths → Intent area (`IntentArea.focusElement`), others → Specifications (`elementRequest`, through the *Discard changes?* guard).

## Test Coverage
- Focused coverage: `GoToElement.tsx` 94.8 % statements.
- `packages/ui/test/go-to-element.test.tsx` (4), `packages/ui/test/app.test.tsx` (2), `packages/ui/test/intent-area.test.tsx` (1), `packages/ui/test/specifications-tabs.test.tsx` (1).
- E2E: Ctrl+P journey with axe in `tabbed-layouts.e2e.test.ts`.
