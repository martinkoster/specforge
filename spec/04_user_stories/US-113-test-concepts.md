---
id: US-113
title: Generate test concepts
status: done
size: M
epic: Specification phases
---

## Business Value
Test concepts describe how requirements and stories will be validated, before implementation starts (FR-011).

## Description
As a **SpecForge user**, I want to **generate test concepts linked to requirements and stories** so that **validation is planned together with the specification**.

## Acceptance Criteria
- [x] AC-1: The Specifications area offers *Generate test concepts* (target `test_concepts`), writing `05_test_concepts/*.md` with `TC-xxx` scenarios and expected outcomes.
- [x] AC-2: Validation rejects scenarios without a reference to at least one requirement or story ID; references become trace links.
- [x] AC-3: Test concepts follow the normal Keep/Discard review, quality check and approval.
- [x] AC-4: FR-011 acceptance passes with the scripted agent.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-006; technical_design/data_model.md §1.1
- Related requirements: FR-011
- Release: R2

## Dependencies
- US-078 Per-project specification root

## Implementation Details
Files created / modified:
- `packages/application/src/specs/spec-validation.ts` — a `TC-xxx` scenario without a reference to an FR/NFR/CON or story ID is reported (`incomplete`); references are trace links (indexer)
- `packages/application/src/specs/spec-run-service.ts` — generation guidance for `test_concepts` (files in `05_test_concepts/`, "### TC-001" with **Covers**, **Steps**, **Expected**)
- `packages/application/src/specs/quality-service.ts` — quality criteria for test concepts
- `packages/core/src/test-agent.ts` — the scripted agent writes two scenarios referencing FR-001 and US-001
- UI: the target *Test concepts* of the generate panel (`specs/GeneratePanel.tsx`, existing) with the normal Keep/Discard review, quality check and approval

Decisions / deviations:
- None.

## Test Coverage
- Coverage (lines): `spec-validation.ts` 100 %, `quality-service.ts` 98 %
- Test files: `packages/application/test/spec-validation.test.ts` (+1), `packages/application/test/quality-service.test.ts` (+1), `packages/core/test/test-concepts-ipc.test.ts` (FR-011 acceptance: generate → review without issues → keep → TC-001 traces to FR-001 and US-001), `packages/ui/test/generate-panel.test.tsx` (+1)
- 4 new tests
