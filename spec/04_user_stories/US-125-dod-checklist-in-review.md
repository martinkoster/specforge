---
id: US-125
title: Definition-of-done checklist in the review
status: done
size: M
epic: Definition of done (Release 3)
---

## Business Value
The human decides with one combined view of what the agent claims and what SpecForge measured.

## Description
As a **reviewer**, I want to **see a definition-of-done checklist in the review** so that **I can approve or request corrections with clear evidence**.

## Acceptance Criteria
- [x] AC-1: The review screen shows a *Definition of done* panel: agent items (status, note) and check results (status, exit code / measured value, *Show output*), each with a source chip (*Agent* / *SpecForge*).
- [x] AC-2: Failed, timed-out or unreported items are highlighted; *Approve* stays enabled and its confirmation lists them.
- [x] AC-3: *Request corrections* pre-fills the failed items into the feedback.
- [x] AC-4: Without DoD items and checks the panel is hidden.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-22, spec/03_design/functional_design/use_cases.md#UC-052
- Related requirements: FR-132, FR-047
- Release: R3
- Shared components and status badges (D25).

## Dependencies
- US-122 Definition of done in prompt and structured result
- US-123 Run check commands after implementation runs

## Implementation Details
- `packages/application/src/execution/result-parser.ts`: `DodItemReport` carries the item `text` as the skill stated it at run start (stored in `run_result.dod_items`; IPC `runs.result` defaults it to `''` for older rows, the UI then shows the id).
- `packages/ui/src/review/DodChecklist.tsx` (+ `styles/areas/review.css`): *Definition of done* section — agent rows (source chip *Agent*, text, status badge, note) and check rows of the latest attempt (chip *SpecForge*, id + argument list, status, exit code, measured value, *Show output* reading the `run_event:<seq>` log line via `runs.events`); `not_met` / `not_reported` / `failed` / `timed_out` / `error` rows get `dod-row-attention` and are counted (*n items need attention*). Hidden when there are neither items nor check results. Helpers `dodIssues`, `correctionFeedback`, `latestAttempt`.
- `packages/ui/src/review/ReviewPanel.tsx`: loads `runs.checks` with the review; checklist and check confirmation sit above the changed files (UF-22). *Approve* stays enabled; with open items it asks in an alert dialog listing them (*Approve anyway*). *Request corrections* pre-fills the failed items (in-flight feedback from US-091 is kept in front of them).
- `packages/ui/src/review/CheckConfirmation.tsx`: the review no longer lists results itself — after *Confirm and run checks* it calls `onRan`, and the review reloads the checklist.
- Deviation: UF-22's *Not now* button on the confirmation callout was not added — the callout simply stays until confirmed.

## Test Coverage
- Tests: `packages/ui/test/dod-checklist.test.tsx` (6: AC-1 rows + Show output, AC-2 highlighting + approval dialog and direct approval, AC-3 pre-fill with and without in-flight feedback, AC-4 hidden); `packages/application/test/dod.test.ts`, `packages/core/test/execution-ipc.test.ts`, `packages/core/test/skills-runs-ipc.test.ts` (item text), `packages/ui/test/check-confirmation.test.tsx` (`onRan`) updated — 6 new.
