---
id: US-142
title: Two-column dashboard layout
status: ready for development
size: M
epic: Dashboard and chat (Release 3)
---

## Business Value
Progress and context are grouped, so the dashboard reads as an overview rather than a long stack of blocks.

## Description
As a **product owner**, I want **the dashboard widgets arranged in a progress column and a context column** so that **I can see the project's state at a glance**.

## Acceptance Criteria
- [ ] AC-1: Windows of at least 1280 px width show the following below the focus zone:
  - a progress column (about 2/3 of the width): *Stories* with *Open Kanban* and *View plan*, *Active features*, *Epics*, *Runs*;
  - a context column (about 1/3): *Project chat* card, *Idea inbox*, *Usage*, *Spec baselines*.
- [ ] AC-2: *Artifacts* and *Recent activity* follow below the columns, side by side.
- [ ] AC-3: Below 1280 px (minimum window 1024 px) the zones stack in the order focus → progress → context → artifacts → activity, without horizontal scrolling.
- [ ] AC-4: Every widget is a card with a title and at most one header action. An empty widget shrinks to one line (e.g. *No epics yet*, *No ideas yet*) instead of disappearing or taking full height.
- [ ] AC-5: The E2E test at 1280 × 800 shows the focus zone and the *Stories* widget without scrolling. The axe colour-contrast check passes in light and dark mode, and the dashboard performance test (NFR-003 interactive mark) stays green.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-12, spec/03_design/functional_design/ui_design_concept.md §4.2
- Related requirements: FR-135, FR-085, FR-087, FR-088, FR-090
- Release: R3 (refinement, D34)
- CSS grid in `styles/areas/dashboard.css` with tokens only. A widget never spans both columns. Keep the existing widget components and only change their placement and empty states.

## Dependencies
- US-140 Chat card on the dashboard
- US-141 Focus zone for what needs the user

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
