---
id: US-111
title: Collect open decision items
status: done
size: M
epic: Decision review
---

## Business Value
Open questions, assumptions and proposed ADRs are scattered across documents; collecting them makes decision-making systematic (FR-083).

## Description
As a **SpecForge user**, I want to **see all open decisions of my project in one list** so that **no open question is forgotten**.

## Acceptance Criteria
- [x] AC-1: The indexer extracts open items: entries under "Open questions" and "Assumptions" sections, ADRs with `Status: Proposed` and open agent recommendations; each with source artifact and context.
- [x] AC-2: Items are stored as `decision_item` and shown with a counter (*Review decisions (n open)*) on the dashboard, the phase screens and pending decisions.
- [x] AC-3: For items without options, a `decision_options` run proposes options with a recommended one and trade-offs; results are stored on the item.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-033; service_design.md DecisionService
- Related requirements: FR-083
- Release: R2

## Dependencies
- US-078 Per-project specification root

## Implementation Details
Files created / modified:
- `packages/domain/src/project/decision-items.ts` (new) — `extractDecisionItems`: entries under "Open questions" and "Assumptions" headings and ADRs whose section says `Status: Proposed`, each with a stable source reference and context
- `packages/application/src/specs/decision-service.ts` (new) — `DecisionService.open` (synchronises the stored items with intent/requirements/design artifacts and open agent recommendations; items edited away disappear while undecided), `count`, `proposeOptions` (read-only `decision_options` run, options recommended first); default options for ADRs (Accept/Reject), assumptions (Confirm/Reject) and recommendations (Accept/Dismiss)
- `packages/adapters/sqlite/src/schema.ts` — migration 34 `decision_item`; `feature-event-repository.ts` — `DecisionItemRepository`
- `packages/ipc-contract/src/contract.ts` — `decisions.list`, `decisions.proposeOptions`, event `decisions.changed`; `packages/core/src/composition.ts` — wiring, next step "Decide n open items"; `packages/core/src/test-agent.ts` — options for `decision_options` runs
- UI: `decisions/ReviewDecisionsButton.tsx` (new: *Review decisions (n open)*) on the dashboard (`dashboard/DashboardArea.tsx`), the Specifications screen (`specs/SpecificationsArea.tsx`) and in the pending decisions (`pending/PendingDecisionsPanel.tsx`, `App.tsx`)
- `spec/03_design/technical_design/data_model.md` — `decision_item` columns (`title`, `options_run_id`, state `applied`)

Decisions / deviations:
- Items without options are questions; ADRs, assumptions and recommendations start with default options, so the agent is only asked where options are really missing.

## Test Coverage
- Coverage (lines): `decision-items.ts` 100 %, `decision-service.ts` 98 %, `ReviewDecisionsButton.tsx` 75 %, `feature-event-repository.ts` 97 %, `SpecificationsArea.tsx` 67 (whole file; was 64 — the changed header line is covered, older child-panel callbacks are not) %
- Test files: `packages/domain/test/decision-items.test.ts` (1), `packages/application/test/decision-service.test.ts` (4 for US-111), `packages/core/test/decisions-ipc.test.ts` (collection and options run over IPC), `packages/ui/test/decision-review.test.tsx` (counter), `packages/ui/test/specifications-area.test.tsx` (1)
- 8 new tests
