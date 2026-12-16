---
id: US-195
title: Next step respects later phases
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
An imported project is guided to what matters now instead of generating documents it never had.

## Description
As a **developer**, I want to **not be told to generate an earlier phase when later phases already exist** so that **the dashboard's next step fits my imported project**.

## Acceptance Criteria
- [x] AC-1: The next step and the stepper skip an earlier specification phase without artifacts when a later specification phase has artifacts.
- [x] AC-2: An imported project with approved intent, draft design and stories but no requirements recommends *Review and approve the design*; the stepper recommends Design.
- [x] AC-3: A new project without artifacts still starts with *Write the intent*, and a project whose latest phase is empty still gets *Generate …* for it.

## Technical Notes
- Related design document: ADR-037 (8d), domain_model.md NextStep
- Related requirements: FR-168, FR-086, FR-080
- Intent decision: D45
- Release: R4

## Dependencies
- US-060 Rule-based phase status and next-step engine

## Implementation Details
- `packages/domain/src/project/phase.ts`: `skippedPhase(inputs, phase, state)` — a not-started phase is skipped when a later specification phase has artifacts; `currentPhase` (and so the stepper's recommended phase) skips it.
- `packages/domain/src/project/next-step.ts`: `phaseAction` skips it too (no *Generate …* step).

## Test Coverage
- `packages/domain/test/next-step.test.ts` (+2), `packages/domain/test/project-phase.test.ts` (+1).
- Coverage: phase.ts 100 %, next-step.ts 95.8 % lines.
- 3 tests.
