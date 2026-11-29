---
id: US-129
title: Pause and resume the workshop
status: ready for development
size: S
epic: Intent workshop (Release 3)
---

## Business Value
A workshop can span several sittings without losing the conversation.

## Description
As a **product owner**, I want to **pause a workshop and resume it later, also after a restart** so that **I can think between sessions**.

## Acceptance Criteria
- [ ] AC-1: *Pause* (or closing the view/app) keeps the session; the intent phase card shows *Workshop paused — Resume (n/m key points)*.
- [ ] AC-2: Resuming shows the previous dialogue and coverage and continues with agent session resume.
- [ ] AC-3: If the agent session cannot be resumed, a new session starts with the stored summary and the current file; the next question continues the open key points.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-029, spec/03_design/functional_design/use_cases.md#UC-050
- Related requirements: FR-120
- Release: R3
- Rolling summary stored after each turn.

## Dependencies
- US-127 Intent workshop sessions in the core

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
