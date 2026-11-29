---
id: US-133
title: Guided API key setup
status: ready for development
size: M
epic: Guided setup (Release 3)
---

## Business Value
New users get from zero to a working provider without leaving the setup confused.

## Description
As a **new user**, I want to **be guided through creating and verifying an Anthropic API key** so that **I can start using SpecForge without searching for instructions**.

## Acceptance Criteria
- [ ] AC-1: The provider step (setup wizard and Settings → Environment) shows numbered steps; *Open Claude Console* opens the API key page via main from a constant https allow-list.
- [ ] AC-2: The suggested key name `specforge-<machine>` has a copy button; spend-limit advice is shown.
- [ ] AC-3: *Verify & save* stores the key only in the OS credential store and runs the connection test.
- [ ] AC-4: Errors are classified (`invalid_key`, `no_credit`, `rate_limited`, `network`, `runtime_error`) with explanation and next step; unknown errors show the redacted message.
- [ ] AC-5: A note states that SpecForge cannot create keys (CON-016); no claude.ai login is offered.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-23, spec/03_design/functional_design/use_cases.md#UC-053, spec/03_design/technical_design/c4_architecture.md#ADR-030
- Related requirements: FR-133, FR-073, FR-075
- Release: R3
- No new network code in SpecForge (NFR-009).

## Dependencies
- US-110 Environment status and re-run setup

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
