---
id: US-121
title: Show used skills per run
status: ready for development
size: S
epic: Artifact skills (Release 3)
---

## Business Value
When results differ, users can see which standards a run used and whether they changed since.

## Description
As a **product owner**, I want to **see in the run panel which skills a run used** so that **I can explain differences between runs**.

## Acceptance Criteria
- [ ] AC-1: The run panel lists each used skill as *artifact (source, mode) · short hash*.
- [ ] AC-2: If the current effective skill hash differs, the entry shows *changed since this run*.
- [ ] AC-3: Runs from before Release 3 show *built-in conventions*.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-21
- Related requirements: FR-128
- Release: R3
- Reads `run_skill`.

## Dependencies
- US-117 Runs use the effective skill and record it

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
