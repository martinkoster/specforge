---
id: US-128
title: Intent workshop view
status: ready for development
size: M
epic: Intent workshop (Release 3)
---

## Business Value
Users brainstorm their intent in a guided dialogue and watch the draft grow.

## Description
As a **product owner**, I want to **develop my intent in a dialogue with a live draft and a coverage indicator** so that **I get a complete intent without writing it alone**.

## Acceptance Criteria
- [ ] AC-1: Two-pane view: question card (question, why, suggestion chips, free text, *Skip*) with collapsed earlier turns; live rendered draft with *Edit* toggle.
- [ ] AC-2: Sections changed in the last turn are highlighted; *Undo last update* restores the previous draft.
- [ ] AC-3: The coverage bar shows one chip per key point (open / partial / covered); clicking a chip asks the AI to focus on it.
- [ ] AC-4: When all key points are covered a callout offers *Finish*; the summary screen offers *Run quality check*, *Approve intent*, *Back to dashboard*.
- [ ] AC-5: Keyboard-accessible; axe contrast check passes in light and dark theme.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-20, spec/03_design/functional_design/use_cases.md#UC-050
- Related requirements: FR-118, FR-119, NFR-035
- Release: R3
- Design tokens + shared components (D25).

## Dependencies
- US-127 Intent workshop sessions in the core

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
