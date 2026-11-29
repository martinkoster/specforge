---
id: US-137
title: Suggest a feature intent for scope-adding direct edits
status: ready for development
size: S
epic: Feature workflow (Release 3)
---

## Business Value
Users who add new scope by editing approved specs are reminded of the feature workflow without being forced into it.

## Description
As a **product owner**, I want to **get a suggestion to create a feature intent when a direct edit adds new scope** so that **new scope goes through impact analysis when it should**.

## Acceptance Criteria
- [ ] AC-1: Saving an approved specification that adds a new element-ID heading or a new top-level section shows the suggestion *This adds new scope — create a feature intent?*
- [ ] AC-2: *Create feature* opens the feature wizard pre-filled with the added text; *Save anyway* saves normally (Draft + impact flags as today).
- [ ] AC-3: Corrections without new IDs or sections show no suggestion.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md#UC-004
- Related requirements: FR-114
- Release: R3
- Could Have — implement last in R3.

## Dependencies
- US-082 Add feature: entry points and wizard (describe, save, resume)

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
