---
id: US-112
title: Decision review walkthrough and write-back
status: done
size: M
epic: Decision review
---

## Business Value
Walking through decisions one by one, with a recommendation, makes them fast and well-founded (FR-083, D18).

## Description
As a **SpecForge user**, I want to **decide open items one at a time and write the decisions back to the specifications** so that **decisions are recorded where they belong, with a date**.

## Acceptance Criteria
- [x] AC-1: *Review decisions* shows one item per screen ("Decision 2 of 5") with context and options as radio cards (recommended first), *Enter own answer* and *Defer*; a progress bar shows decided / deferred / remaining.
- [x] AC-2: The summary lists all decisions and a diff of the artifact updates (ADR status → Accepted with today's date, assumptions → decision table, answered questions); *Apply* writes them, affected artifacts become Draft.
- [x] AC-3: Stopping midway keeps decided items; deferred items are listed again next time.
- [x] AC-4: FR-083 acceptance passes (three proposed ADRs).

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-033; user_flows.md UF-11
- Related requirements: FR-083
- Release: R2

## Dependencies
- US-111 Collect open decision items

## Implementation Details
Files created / modified:
- `packages/application/src/specs/decision-service.ts` — `decide` (option, own answer or defer), `preview` (decided items and before/after per artifact), `apply` (writes the decisions, marks changed artifacts Draft, resolves recommendations), `applyDecisionsToContent` (ADR status → `Accepted (date)` / `Rejected (date)`, answered questions and assumptions leave their list and become rows of a `## Decisions` table)
- `packages/adapters/sqlite/src/execution-store.ts` — `resolveRecommendation`
- `packages/ipc-contract/src/contract.ts` — `decisions.decide`, `decisions.preview`, `decisions.apply`; `packages/core/src/composition.ts`
- UI: `decisions/DecisionReview.tsx` (new: "Decision 2 of 5", context, options as radio cards with *Recommended* first, *Propose options*, *Enter own answer*, *Defer*, progress bar decided / deferred / remaining, summary with the decisions and unified diffs, *Apply*), `App.tsx` (next step "Decide n open items" opens it), `styles/areas/overlays.css`

Decisions / deviations:
- An own answer for an ADR accepts it and records the answer in the decision table.

## Test Coverage
- Coverage (lines): `decision-service.ts` 98 %, `DecisionReview.tsx` 96 %, `App.tsx` 75 %
- Test files: `packages/application/test/decision-service.test.ts` (3 for US-112), `packages/core/test/decisions-ipc.test.ts` (FR-083 acceptance: three proposed ADRs one at a time; accepted ones Accepted with today's date, the deferred one stays Proposed and is listed again), `packages/ui/test/decision-review.test.tsx` (3)
- 7 new tests
