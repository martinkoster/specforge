---
id: US-239
title: Square corners in third-party views and end to end
status: done
size: S
epic: Square corners (Release 4, D52)
---

## Business Value
Editors, the graph and Radix pop-ups must follow the same rule, otherwise rounded leftovers make the change look unfinished.

## Description
As a **product owner**, I want **the square-corner rule verified in every view, including the editors and the dependency graph** so that **no rounded boxes remain**.

## Acceptance Criteria
- [x] AC-1: CodeMirror (tooltips, autocomplete, search panel, merge view), Milkdown (code blocks, tables, images), React Flow (nodes, controls, minimap) and the Radix pop-ups (Dialog, Menu, Popover, Tooltip) render square boxes; their own default radii are overridden with the tokens.
- [x] AC-2: An E2E check reads computed styles in the light and dark theme: a card, a board column, a dialog, a menu, a tooltip, a toast, the story drawer and a graph node have `border-radius: 0px`; a button, an input and a badge have `2px`; a status dot is round.
- [x] AC-3: axe-core and the contrast checks of the existing E2E suite still pass (no change expected; corners do not affect contrast).

## Technical Notes
- Related design document: ui_design_concept.md §2.3, §3 (third-party views use the same tokens)
- Related requirements: NFR-033
- E2E helpers in `packages/main/test/e2e-support.ts`; the gallery page is a convenient place to read computed styles of every pop-up.

## Dependencies
- US-238 Square boxes and pop-ups through three radius tokens

## Implementation Details
- `editor-theme.ts`: CodeMirror tooltips, autocomplete, panels, collapsed lines (box) and buttons, text fields, fold placeholders (control); `markdown-editor.css` / `specs.css`: Milkdown tables, code blocks and images square; `graph.css`: React Flow nodes, controls, minimap (box), control buttons (control).
- `packages/main/test/visual-refresh.e2e.test.ts`: computed radii in the gallery in light and dark (card, column, dialog, menu, tooltip, toast, drawer, graph node 0 px; button, input, badge 2 px; status dot round) and the app's drawer.

## Test Coverage
- E2E `visual-refresh.e2e.test.ts`, `accessibility.e2e.test.ts` (unchanged results), unit `square-corners.test.ts`.
