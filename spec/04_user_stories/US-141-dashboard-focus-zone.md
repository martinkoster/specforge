---
id: US-141
title: Focus zone for what needs the user
status: ready for development
size: S
epic: Dashboard and chat (Release 3)
---

## Business Value
The user sees at once what to do next and what is waiting for them, instead of searching through separate full-width blocks.

## Description
As a **product owner**, I want to **see the next step and everything waiting for me in one place at the top of the dashboard** so that **I can act without scrolling**.

## Acceptance Criteria
- [ ] AC-1: Directly below the header and phase stepper, one *focus zone* card shows the next step with its primary action and chips for items that exist:
  - pending decisions (*2 decisions* → decision review);
  - open intent workshop (*Workshop paused 4/7* → resume);
  - draft features (one chip each up to three, then *+n more* → resume);
  - open setup checklist items (*Setup: 2 open*, which expands the checklist inside the zone).
- [ ] AC-2: Chips appear only for existing items. Without a next step and items, the zone shows *Nothing is waiting for you*.
- [ ] AC-3: The separate full-width blocks for the workshop resume, the draft feature list, the decisions entry and the setup checklist card are removed from the dashboard. Each action stays reachable through its chip.
- [ ] AC-4: The chips are buttons with accessible names that include the count, are reachable with the keyboard, and pass the axe colour-contrast check in light and dark mode.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-12, spec/03_design/functional_design/ui_design_concept.md §4.2
- Related requirements: FR-135, FR-086, FR-033, FR-120, FR-110, FR-123
- Release: R3 (refinement, D34)
- Reuse `SetupChecklist`, `ReviewDecisionsButton` and the workshop / draft data the dashboard already loads. No new IPC is expected.

## Dependencies
- None

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
