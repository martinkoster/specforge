---
id: US-238
title: Square boxes and pop-ups through three radius tokens
status: done
size: M
epic: Square corners (Release 4, D52)
---

## Business Value
A crisp, technical look the product owner asked for (D52), applied everywhere at once because every rounding comes from one token set.

## Description
As a **SpecForge user**, I want **boxes and pop-ups with square corners and controls only slightly rounded** so that **the interface looks crisp and consistent**.

## Acceptance Criteria
- [x] AC-1: `tokens.css` defines exactly three radius tokens — `--radius-box: 0`, `--radius-control: 2px`, `--radius-round: 50%` — and no longer `--radius-sm|md|lg|xl|full`.
- [x] AC-2: Every stylesheet uses them by element role (`ui_design_concept.md` §2.3): cards, board columns and cards, panels, callouts, the focus zone, tables, code / protected blocks, images, dialogs, drawers, menus, popovers, tooltips, toasts and the splash card use `--radius-box`; buttons, inputs, selects, textareas, checkboxes, tabs, badges, chips, counts and nav items `--radius-control`; radio buttons, status dots, spinners and switches `--radius-round`.
- [x] AC-3: `pnpm check:tokens` rejects any `border-radius` (and `border-*-radius`) value that is not one of the three tokens or `0`, and any use of a removed radius token (unit test of the check with a failing fixture).
- [x] AC-4: The component gallery (`?test=1#gallery`) shows every component with the new corners in light and dark; UI component tests still pass with `cleanupChecked`.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §2.3 (radius roles), §4.2, §5
- Related requirements: NFR-033
- Intent decision: D52
- About 130 `var(--radius-*)` uses in 16 stylesheets (`packages/ui/src/styles/**`); `--radius-md` is used for both boxes and controls today — decide per selector by role, not by a blanket rename.
- Independent of D50 (US-222 – US-227); if both are in progress, D50 owns colour tokens and this story owns radius tokens in `tokens.css`.

## Dependencies
- None

## Implementation Details
- `tokens.css`: `--radius-box: 0`, `--radius-control: 2px`, `--radius-round: 50%` (the five old radius tokens removed); every stylesheet maps its radii by role (§2.3): controls (`.btn`, inputs, `.tab`, `.badge`, `.pill`, chips, `.nav-item`, `.menu-item`), round (stage/question/unsaved dots, switch, spinner), everything else box.
- `tooling/src/tokens.ts`: `check:tokens` rejects any `border-*radius` value that is not `0` or one of the three tokens and any removed radius token.
- Gallery region *Boxes and pop-ups* (`.gallery-boxes`): static card, column, dialog, drawer, menu, tooltip, toast, React Flow node and stage dot.

## Test Coverage
- `tooling/test/tokens.test.ts` (failing fixtures), `packages/ui/test/square-corners.test.ts`, `packages/ui/test/styles.test.ts`, `specs-design.test.tsx`; UI suite green with `cleanupChecked`.
