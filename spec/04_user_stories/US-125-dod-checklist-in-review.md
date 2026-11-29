---
id: US-125
title: Definition-of-done checklist in the review
status: ready for development
size: M
epic: Definition of done (Release 3)
---

## Business Value
The human decides with one combined view of what the agent claims and what SpecForge measured.

## Description
As a **reviewer**, I want to **see a definition-of-done checklist in the review** so that **I can approve or request corrections with clear evidence**.

## Acceptance Criteria
- [ ] AC-1: The review screen shows a *Definition of done* panel: agent items (status, note) and check results (status, exit code / measured value, *Show output*), each with a source chip (*Agent* / *SpecForge*).
- [ ] AC-2: Failed, timed-out or unreported items are highlighted; *Approve* stays enabled and its confirmation lists them.
- [ ] AC-3: *Request corrections* pre-fills the failed items into the feedback.
- [ ] AC-4: Without DoD items and checks the panel is hidden.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-22, spec/03_design/functional_design/use_cases.md#UC-052
- Related requirements: FR-132, FR-047
- Release: R3
- Shared components and status badges (D25).

## Dependencies
- US-122 Definition of done in prompt and structured result
- US-123 Run check commands after implementation runs

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
