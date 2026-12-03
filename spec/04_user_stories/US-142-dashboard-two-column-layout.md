---
id: US-142
title: Two-column dashboard layout
status: done
size: M
epic: Dashboard and chat (Release 3)
---

## Business Value
Progress and context are grouped, so the dashboard reads as an overview rather than a long stack of blocks.

## Description
As a **product owner**, I want **the dashboard widgets arranged in a progress column and a context column** so that **I can see the project's state at a glance**.

## Acceptance Criteria
- [x] AC-1: Windows of at least 1280 px width show the following below the focus zone:
  - a progress column (about 2/3 of the width): *Stories* with *Open Kanban* and *View plan*, *Active features*, *Epics*, *Runs*;
  - a context column (about 1/3): *Project chat* card, *Idea inbox*, *Usage*, *Spec baselines*.
- [x] AC-2: *Artifacts* and *Recent activity* follow below the columns, side by side.
- [x] AC-3: Below 1280 px (minimum window 1024 px) the zones stack in the order focus → progress → context → artifacts → activity, without horizontal scrolling.
- [x] AC-4: Every widget is a card with a title and at most one header action. An empty widget shrinks to one line (e.g. *No epics yet*, *No ideas yet*) instead of disappearing or taking full height.
- [x] AC-5: The E2E test at 1280 × 800 shows the focus zone and the *Stories* widget without scrolling. The axe colour-contrast check passes in light and dark mode, and the dashboard performance test (NFR-003 interactive mark) stays green.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-12, spec/03_design/functional_design/ui_design_concept.md §4.2
- Related requirements: FR-135, FR-085, FR-087, FR-088, FR-090
- Release: R3 (refinement, D34)
- CSS grid in `styles/areas/dashboard.css` with tokens only. A widget never spans both columns. Keep the existing widget components and only change their placement and empty states.

## Dependencies
- US-140 Chat card on the dashboard
- US-141 Focus zone for what needs the user

## Implementation Details
- `packages/ui/src/dashboard/DashboardArea.tsx`: below the focus zone, the `dashboard-columns` grid holds two groups:
  - *Progress*: Stories with *Open Kanban* and *View plan* (new: opens the board on its plan view via `KanbanArea.initialView`, only while stories exist), Active features, Epics and Runs.
  - *Context*: Project chat card, Idea inbox, Usage and Spec history (baselines).

  The group *Artifacts and activity* (`dashboard-bottom`) follows below with Artifacts and Recent activity side by side.
- Active features, Idea inbox and Spec history used to be full-width blocks above the stepper; they are now widgets in the columns.
- Widgets that load their own data appear at once. The ones fed by `dashboard.get` wait for it, with a skeleton in the progress column.
- Every widget is a `dashboard-widget` card with a `widget-header` title and at most one header action. Empty widgets shrink to one line:
  - *No active features yet.* and *No epics yet.* are new (the widgets used to be hidden when empty);
  - the *No stories yet* empty state lost its description; *Go to User stories* stays in the footer;
  - `.dashboard-widget .empty-state-compact` sets icon and title side by side.
- Active features render once the feature list has loaded, so the empty state does not flash.
- `packages/ui/src/styles/areas/dashboard.css`: `.dashboard-columns` (`minmax(0, 2fr) minmax(0, 1fr)`), `.dashboard-column` and `.dashboard-bottom` (two equal columns). Below 1280 px (`@media (max-width: 1279px)`) everything is one column in the order focus → progress → context → artifacts → activity. The old auto-fill `.dashboard-grid` is removed.
- `packages/main/src/main.ts`: the window is created hidden, its content size is set to 1280 × 800 (`setContentSize`) and then it is shown. Before, the frame took about 16 px, so the default window would have fallen below the breakpoint; the minimum size of US-072 (1024 × 640, outer) is unchanged.
- NFR-003 cold start stays green: 8.3 s in total minus 4.8 s bare-Electron baseline = 3.5 s (< 5 s) on the development machine.

## Test Coverage
- Tests:
  - `packages/ui/test/dashboard-layout.test.tsx` (new, 4: *View plan* opens the plan; widgets per column in order and the group below; stylesheet with two columns and one column below 1280 px; cards with a title, at most one header action and one-line empty states).
  - E2E `packages/main/test/dashboard-layout.e2e.test.ts` (+1: at 1280 × 800 the focus zone and *Stories* are above the fold, progress ≈ 2/3 left of context; at 1100 px one column without horizontal scrolling). Contrast in both themes is covered by the US-141 test in the same file.
  - The NFR-003 cold-start test is green.
  - `packages/ui/test/plan-view.test.tsx` (+1: the board starts on the plan view).
  - 6 new tests in total.
- Coverage (lines): `DashboardArea.tsx` 87.0 %. Full unit suite 1748 passed; the only failure was the lint check on a formatting issue in the E2E file, now fixed.
