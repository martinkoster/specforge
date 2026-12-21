---
id: US-223
title: Light-blue tinted application shell
status: done
size: S
epic: Light theme colour refresh (Release 4, D50)
---

## Business Value
Colour in the shell lifts the content: white cards, dialogs and drawers stand out from a light-blue canvas, which makes screens easier to scan.

## Description
As a **SpecForge user**, I want **the top bar, sidebar, canvas and board columns tinted light blue with white cards on top** so that **the content I work with stands out from the frame around it**.

## Acceptance Criteria
- [x] AC-1: The top bar uses `--chrome-top`, the sidebar and board columns `--bg-subtle`, the content canvas `--bg`; cards, dialogs, popovers and drawers stay `--surface` (white) with their border and shadow.
- [x] AC-2: The active sidebar area is shown as a white item (`--surface`) with a 3 px `--accent` marker and `--accent-text` semibold label; hover uses `--surface-hover`; the collapsed (icons-only) sidebar shows the same marker.
- [x] AC-3: The dark theme keeps its neutral shell (top bar `--chrome-top` = today's `--bg`), only the accent changes.
- [x] AC-4: axe-core finds no colour-contrast violation in the shell and the dashboard, light and dark (E2E).

## Technical Notes
- Related design document: ui_design_concept.md §4.1 (sidebar, top bar), §4.2 (cards), §8.10
- Related requirements: FR-188, NFR-033
- Styles in `packages/ui/src/styles/areas/shell.css` (`.top-bar`, `.sidebar`, `.nav-item`) and the card components; tokens only (`pnpm check:tokens`).

## Dependencies
- US-222 Blue accent palette and teal info status in the tokens

## Implementation Details
- `packages/ui/src/styles/areas/shell.css`: top bar `--chrome-top`; sidebar `--bg-subtle`; active `.nav-item[aria-current='page']` white (`--surface`) with `--accent-text` semibold label, `--shadow-sm` and a 3 px `--accent` marker (also in the collapsed sidebar).
- Board columns `--bg-subtle`, canvas `--bg`; cards, dialogs, popovers and drawers stay `--surface`.
- Dark theme: neutral shell, `--chrome-top` = the former dark `--bg`.

## Test Coverage
- `packages/ui/test/colour-emphasis.test.tsx` (stylesheet rules), E2E `packages/main/test/visual-refresh.e2e.test.ts` (computed colours of shell, sidebar item, board columns, cards in the light theme) and `packages/main/test/accessibility.e2e.test.ts` (contrast light/dark).
