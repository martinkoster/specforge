---
id: US-227
title: Colour refresh end to end in both themes
status: done
size: S
epic: Light theme colour refresh (Release 4, D50)
---

## Business Value
The refresh ships without readability regressions in either theme, and the acceptance run (US-066) checks the final look.

## Description
As a **product owner**, I want **the colour refresh verified across all primary areas in both themes** so that **it cannot silently break contrast or emphasis later**.

## Acceptance Criteria
- [x] AC-1: `accessibility.e2e.test.ts` runs the contrast check over every primary area (dashboard, intent, specifications, Kanban with drawer, executions, chat, settings) light and dark with no violation.
- [x] AC-2: An E2E check in the light theme reads computed styles: sidebar and board columns use the tinted background, cards are white, the active sidebar item, the current phase step, the column counts and the *Waiting for you* chips use the accent colour, and a running story's badge is teal.
- [x] AC-3: The component gallery shows every emphasised state of §8.10 (focus zone, chips, pending pill, stepper, tabs, counts, selected card, drop target) for a visual review; the acceptance checklist's step B12 (`docs/acceptance/mvp.md`) names the light-theme colours to check.
- [x] AC-4: `ui_design_concept.md` §2.1 and the token file agree (a test compares the light and dark values of the documented tokens).

## Technical Notes
- Related design document: ui_design_concept.md §2.1, §8.10
- Related requirements: FR-188, NFR-020, NFR-033
- E2E helpers: `contrastViolations` / `axeViolations` in `packages/main/test/e2e-support.ts`; wait 300 ms after a theme switch (colour transitions).

## Dependencies
- US-223 Light-blue tinted application shell
- US-224 Blue emphasis on what waits for the user
- US-225 Blue emphasis on where the user is
- US-226 Blue emphasis in the board structure

## Implementation Details
- `packages/main/test/accessibility.e2e.test.ts`: contrast over dashboard, intent, specifications, Kanban with the drawer, executions, chat and settings in light and dark.
- `packages/main/test/visual-refresh.e2e.test.ts` (new): computed styles of the light theme (tinted shell and columns, white cards, accent sidebar item / phase step / counts / focus chips, teal running badge).
- `ComponentGallery.tsx` region *Emphasis* (focus zone, chips, pending pill, stepper, tabs, counts, open card, drop target, gate, `btn-attention`); `docs/acceptance/mvp.md` step B12 names the light/dark colours and square corners.
- `colour-refresh.test.ts` compares `ui_design_concept.md` §2.1 with `tokens.css`.

## Test Coverage
- E2E `accessibility.e2e.test.ts`, `visual-refresh.e2e.test.ts`, `gallery.e2e.test.ts`, `theme.e2e.test.ts`; unit `colour-refresh.test.ts`.
