---
id: US-126
title: Security tests: skills and check commands cannot weaken permissions
status: ready for development
size: S
epic: Definition of done (Release 3)
---

## Business Value
The new extension points are proven not to open a path around the permission relay.

## Description
As a **product owner**, I want to **have automated security tests for skills and check commands** so that **the deny-by-default promise holds in Release 3**.

## Acceptance Criteria
- [ ] AC-1: A project skill and a `.claude/settings.json` that ask to allow all tools do not change any permission decision of a run.
- [ ] AC-2: An unconfirmed or changed check command is never executed (spy on spawn).
- [ ] AC-3: A check command containing shell operators (`&&`, `;`, `|`) is executed as a plain argument list.
- [ ] AC-4: A secret echoed by a check command appears as `***` in stored output.
- [ ] AC-5: Agents cannot write `.specforge/skills/**` (built-in deny).

## Technical Notes
- Related design document: spec/03_design/technical_design/technical_decisions.md §4, §8
- Related requirements: NFR-034
- Release: R3
- Runs in the regular test suite on all three OSes.

## Dependencies
- US-117 Runs use the effective skill and record it
- US-124 Confirm check commands

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
