---
id: US-202
title: Count rows in wide tables
status: done
size: XS
epic: Import an existing specification (Release 4)
---

## Business Value
Combined size/status count tables (like pmd's README) keep adding up while a story passes through columns the project has no word for.

## Description
As a **developer**, I want **wide Status / Count tables to get and lose rows like two-column ones** so that **the totals in my index files stay correct at every moment**.

## Acceptance Criteria
- [x] AC-1: A missing value gets a row in which only Status and Count are filled, inserted before the row holding the total.
- [x] AC-2: Such a row (all other cells empty, value not the project's) is removed when its count drops to 0; rows with other cells filled are only counted.

## Technical Notes
- Related design document: ADR-037 (10d), use_cases.md#UC-060 6c
- Related requirements: FR-175, FR-167, FR-171
- Intent decision: D47
- Release: R4

## Dependencies
- US-198 No empty count rows of SpecForge's words

## Implementation Details
- `packages/application/src/stories/index-tables.ts`: the inserted row is a copy of the first row with every non-empty cell blanked except Status and Count; removal at 0 applies to rows whose other cells are empty (`onlyCount`), with the vocabulary check of US-198.

## Test Coverage
- `packages/application/test/index-tables.test.ts` (+2).
- 2 tests.
