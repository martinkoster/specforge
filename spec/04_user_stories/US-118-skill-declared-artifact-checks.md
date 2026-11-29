---
id: US-118
title: Validate skill-declared sections and fields
status: ready for development
size: S
epic: Artifact skills (Release 3)
---

## Business Value
Standards that matter are enforced automatically, not just requested in the prompt.

## Description
As a **product owner**, I want to **have required sections and fields from my skills checked after a specification run** so that **non-conforming artifacts are caught and fixed before I review them**.

## Acceptance Criteria
- [ ] AC-1: Spec validation checks the effective skill's `requiredSections` (headings) and `requiredFields` (front-matter) for every produced file of that artifact type.
- [ ] AC-2: A missing section yields an issue of kind `skill_requirement` naming file, element and section; it can be passed to the existing fix run.
- [ ] AC-3: Base skills declare the sections that are checked today (epic/story sections), so existing behaviour is unchanged without project skills.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-027, spec/03_design/functional_design/use_cases.md#UC-051
- Related requirements: FR-125
- Release: R3
- Extend `spec-validation.ts`; keep issue kinds stable for the review UI.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
