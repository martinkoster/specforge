---
id: US-105
title: AI completeness check in the epic review
status: done
size: S
epic: Epics & planning
---

## Business Value
The agent compares the combined changes with the epic acceptance criteria and points out gaps (FR-100).

## Description
As a **SpecForge user**, I want to **let the agent check whether an epic's changes cover its acceptance criteria** so that **gaps become follow-up stories before I close the epic**.

## Acceptance Criteria
- [x] AC-1: *AI completeness check* starts a read-only `quality_check` run (target: epic) with the epic criteria and the combined changes.
- [x] AC-2: Results list each criterion as covered ✓ or gap ⚠ with an explanation; each gap offers *Create follow-up story* (pre-filled).
- [x] AC-3: FR-100 acceptance passes with the scripted agent ("Password reset email not covered" → follow-up story in the epic).

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-042; user_flows.md UF-16
- Related requirements: FR-100
- Release: R2

## Dependencies
- US-104 Epic review

## Implementation Details
Files created / modified:
- `packages/application/src/specs/epic-review.ts` — `aiCheck`: read-only `quality_check` run (trigger `EpicCheck EP-x`) whose prompt lists the epic criteria, the stories with their run summaries and the changed files; `parseCompleteness` reads `{"criteria":[{"id","covered","explanation","followUp"?}]}`; the result (or the failure reason) is stored in `epic_review_state.ai_check`
- `packages/ipc-contract/src/contract.ts` — `epicReview.aiCheck`; `epicReview.get` returns the AI check with the criterion texts
- `packages/core/src/test-agent.ts` — the scripted agent reports criteria mentioning the password reset email as a gap with a follow-up proposal
- UI: `board/EpicReviewDialog.tsx` — *AI completeness check* section: running state, covered ✓ / gap ⚠ with explanation, *Create follow-up story* pre-fills title and description (editable) and creates the story via `epicReview.addFollowUp`

Decisions / deviations:
- The check result is kept with the review (DB-only), so reopening the review shows the last check; *Run the check again* replaces it.

## Test Coverage
- Coverage (lines): `epic-review.ts` 100 %, `EpicReviewDialog.tsx` 95 %
- Test files: `packages/application/test/epic-review.test.ts` (3: parsing, run with prompt and stored result, missing adapter / no result block / failed run), `packages/core/test/epic-review-ipc.test.ts` (FR-100 acceptance: "Password reset email not covered" → follow-up story US-003 in EP-001, epic back to In progress), `packages/ui/test/epic-review.test.tsx` (2)
- 6 new tests
