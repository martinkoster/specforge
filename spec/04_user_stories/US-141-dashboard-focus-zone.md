---
id: US-141
title: Focus zone for what needs the user
status: done
size: S
epic: Dashboard and chat (Release 3)
---

## Business Value
The user sees at once what to do next and what is waiting for them, instead of searching through separate full-width blocks.

## Description
As a **product owner**, I want to **see the next step and everything waiting for me in one place at the top of the dashboard** so that **I can act without scrolling**.

## Acceptance Criteria
- [x] AC-1: Directly below the header and phase stepper, one *focus zone* card shows the next step with its primary action and chips for items that exist:
  - pending decisions (*2 decisions* → decision review);
  - open intent workshop (*Workshop paused 4/7* → resume);
  - draft features (one chip each up to three, then *+n more* → resume);
  - open setup checklist items (*Setup: 2 open*, which expands the checklist inside the zone).
- [x] AC-2: Chips appear only for existing items. Without a next step and items, the zone shows *Nothing is waiting for you*.
- [x] AC-3: The separate full-width blocks for the workshop resume, the draft feature list, the decisions entry and the setup checklist card are removed from the dashboard. Each action stays reachable through its chip.
- [x] AC-4: The chips are buttons with accessible names that include the count, are reachable with the keyboard, and pass the axe colour-contrast check in light and dark mode.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-12, spec/03_design/functional_design/ui_design_concept.md §4.2
- Related requirements: FR-135, FR-086, FR-033, FR-120, FR-110, FR-123
- Release: R3 (refinement, D34)
- Reuse `SetupChecklist`, `ReviewDecisionsButton` and the workshop / draft data the dashboard already loads. No new IPC is expected.

## Dependencies
- None

## Implementation Details
- `packages/ui/src/dashboard/FocusZone.tsx` (new): the region *Waiting for you* directly below the header and phase stepper.
  - It shows the *Next step* callout and the list *Items waiting for you* with these chips:
    - pending decisions (*n pending decisions* → pending panel);
    - *Review decisions (n open)* → decision review;
    - open workshop (*Workshop paused · n/m*, named *Resume the paused workshop (n of m key points)*);
    - draft features (*Draft: <title>*, named *Resume <title>*; up to three, then *+n more*);
    - *Setup: n open*, which expands the setup checklist inside the zone (`aria-expanded`).
  - Without a next step and items it shows *Nothing is waiting for you*.
- `packages/ui/src/dashboard/DashboardArea.tsx`: these blocks are replaced by the zone:
  - the draft feature list, the workshop callout, the separate next-step callout and the *Review decisions* entry;
  - the setup checklist card;
  - the pending-decisions button of the *Runs* widget.
- `packages/ui/src/decisions/ReviewDecisionsButton.tsx`: optional `className` and `onCount`.
- `packages/ui/src/dashboard/SetupChecklist.tsx`: optional `hidden` (loads but does not show the card) and `onSummary` (open items, dismissed).
- Styles: the `.focus-zone` card, `.focus-chips` / `.focus-chip` pills (`--radius-full`) and the expanded state in `styles/areas/dashboard.css`. The obsolete rules `.feature-drafts`, `.decisions-entry` and `.workshop-resume` are removed.
- Deviation: FR-135 names "pending decisions (FR-033)" and the story's AC-1 names "decision review". Both are waiting for the user, so the zone shows both chips: pending permission decisions and decision items to review.

## Test Coverage
- Tests:
  - `packages/ui/test/dashboard-focus.test.tsx` (new, 6: next step and all chips with their actions and the expanding setup checklist; three drafts then *+n more*; nothing waiting; dismissed checklist without chip; no separate blocks; chip names with counts and keyboard order).
  - `packages/ui/test/dashboard.test.tsx` (draft and workshop tests moved to the chips).
  - E2E `packages/main/test/dashboard-layout.e2e.test.ts` (new: next step, setup chip expanded with the keyboard, contrast in light and dark).
  - Updated E2E: `feature-wizard.e2e.test.ts`, `workshop.e2e.test.ts` and `r3-journeys.e2e.test.ts` (chips instead of the removed blocks).
  - 7 new tests in total.
- Coverage (lines): `FocusZone.tsx` 100 %.
