---
id: US-136
title: Release 3 end-to-end scenarios and workshop effort check
status: ready for development
size: M
epic: Quality & release readiness (Release 3)
---

## Business Value
The Release 3 journeys are protected on all three OSes.

## Description
As a **product owner**, I want to **have the Release 3 journeys covered end to end with the scripted agent** so that **regressions in skills, definition of done, workshop and setup are caught in CI**.

## Acceptance Criteria
- [ ] AC-1: E2E: customise the stories skill (extend, required section) → generate stories → validation flags the missing section → fix run passes.
- [ ] AC-2: E2E: implementation skill with DoD and a check command → unconfirmed on first run → confirm and run checks → review shows the checklist; corrections pre-filled with a failed item.
- [ ] AC-3: E2E: workshop develop → undo → pause → restart → resume → finish → Draft intent.
- [ ] AC-4: E2E: guided API key step with the scripted test agent (verified and `no_credit` paths).
- [ ] AC-5: NFR-035: draft/coverage update within 1 s after a turn is applied (measured); all scenarios run in CI on Windows, macOS and Linux.

## Technical Notes
- Related design document: spec/03_design/technical_design/technical_decisions.md §5
- Related requirements: NFR-035, FR-118, FR-125, FR-132, FR-133
- Release: R3
- Reuse `packages/main/test/e2e-support.ts` helpers.

## Dependencies
- US-118 Validate skill-declared sections and fields
- US-125 Definition-of-done checklist in the review
- US-129 Pause and resume the workshop
- US-133 Guided API key setup

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
