---
id: US-122
title: Definition of done in prompt and structured result
status: ready for development
size: M
epic: Definition of done (Release 3)
---

## Business Value
Every implementation run states explicitly how it meets the project's definition of done.

## Description
As a **product owner**, I want to **have implementation runs report every definition-of-done item** so that **I see per item whether the agent considers it met**.

## Acceptance Criteria
- [ ] AC-1: The DoD items of the effective implementation skill are part of the implementation and correction prompt.
- [ ] AC-2: The result schema (ADR-008) accepts `dod: [{id, status: met|not_met|not_applicable, note}]`; results are stored in `run_result.dod_items`.
- [ ] AC-3: Items without a report are stored as `not_reported`; unknown ids are ignored with a log entry.
- [ ] AC-4: The scripted test agent and MockAdapter can emit DoD reports (for E2E).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-028, spec/03_design/functional_design/use_cases.md#UC-052
- Related requirements: FR-129, FR-036
- Release: R3
- Extend `result-parser.ts` zod schema backwards compatibly.

## Dependencies
- US-117 Runs use the effective skill and record it

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
