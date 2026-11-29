---
id: US-135
title: Spike S4: Claude Console OAuth for third-party apps
status: ready for development
size: S
epic: Guided setup (Release 3)
---

## Business Value
The product owner can decide on a key-less login based on facts, not assumptions.

## Description
As a **product owner**, I want to **know whether a Claude Console OAuth login is permitted and feasible for SpecForge** so that **I can decide whether to offer it**.

## Acceptance Criteria
- [ ] AC-1: Written answer with sources (Anthropic terms and docs) on whether third-party desktop apps may use a Console OAuth login (API billing, not a subscription).
- [ ] AC-2: If permitted: minimal proof of concept showing the agent runtime using the credential while SpecForge keeps tokens only in the OS credential store; if not: documented reasons.
- [ ] AC-3: Result presented to the product owner as a decision (options, trade-offs, recommendation); no production code.

## Technical Notes
- Related design document: spec/03_design/technical_design/technical_decisions.md §9 (S4), spec/03_design/technical_design/c4_architecture.md#ADR-030
- Related requirements: CON-016
- Release: R3
- Outcome recorded as a new intent decision if adopted.

## Dependencies
- None

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
