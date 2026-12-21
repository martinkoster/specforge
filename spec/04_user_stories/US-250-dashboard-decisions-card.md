---
id: US-250
title: Dashboard card Architecture decisions
status: done
size: S
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Proposed decisions that wait for the user and the latest decisions are visible right on the dashboard.

## Description
As an **architect**, I want to **see the state of the architecture decisions on the dashboard** so that **I notice proposed decisions and recent changes**.

## Acceptance Criteria
- [x] AC-1: From the design phase on, the dashboard context column shows *Architecture decisions*: counts per status, the proposed ADRs (highlighted as waiting, with *Review* → decision review) and the three latest ADRs (*Open* → register at the entry).
- [x] AC-2: *Open register* opens the *Decisions* tab; before the design phase the card is hidden.
- [x] AC-3: `dashboard.get` returns `decisions: {byStatus, proposed, latest} | null` from the index (core test).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.12, §8.10
- Related requirements: FR-202
- Intent decision: D53
- Dashboard layout rules: widgets never span both columns.

## Dependencies
- US-247

## Implementation Details
- Domain `decisionSummary(entries, designPhase)` → `{byStatus, proposed, latest} | null`.
- `dashboard.get` returns `decisions` (contract: shared `DecisionStatusSchema` / `DecisionEntrySchema`); `packages/core/src/composition.ts` passes whether design artifacts exist.
- `packages/ui/src/dashboard/DecisionsCard.tsx` (new, lazy in `DashboardArea`): counts per status, proposed ADRs as waiting with *Review*, the three latest with *Open*, *Open register*; `App.tsx` routes the request (`DecisionsRequest`) to the Specifications *Decisions* tab or the decision review.

## Test Coverage
- Focused coverage: `DecisionsCard.tsx` covered by its tests; `decision-register.ts` 98 % statements.
- `packages/domain/test/decision-register.test.ts` (1), `packages/core/test/decision-register-ipc.test.ts` (1), `packages/ui/test/decisions-card.test.tsx` (2), `packages/ui/test/specifications-tabs.test.tsx` (3).
