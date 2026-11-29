---
id: US-124
title: Confirm check commands
status: ready for development
size: S
epic: Definition of done (Release 3)
---

## Business Value
Commands that arrive with a cloned repository never run without the user having seen them.

## Description
As a **product owner**, I want to **confirm the exact check commands of a project before SpecForge runs them** so that **no repository can make SpecForge execute commands I have not approved**.

## Acceptance Criteria
- [ ] AC-1: Unconfirmed or changed commands are listed with their exact argument lists in the review callout and in Settings → Skills (implementation).
- [ ] AC-2: *Confirm* stores the fingerprint machine-locally; the next run executes the checks.
- [ ] AC-3: In Review, *Confirm and run checks* runs them in the same execution space (`attempt` + 1) and refreshes the results.
- [ ] AC-4: Changing one command in the skill makes the set unconfirmed again.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-22, spec/03_design/technical_design/c4_architecture.md#ADR-028
- Related requirements: FR-131
- Release: R3
- IPC `checks.confirm`, `checks.pending`, `run.checks.runNow`.

## Dependencies
- US-123 Run check commands after implementation runs

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
