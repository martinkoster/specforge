---
id: US-104
title: Epic review
status: done
size: M
epic: Epics & planning
---

## Business Value
A final look at an epic as a whole catches gaps that per-story reviews miss (FR-100).

## Description
As a **SpecForge user**, I want to **review a completed epic with its combined changes and acceptance criteria** so that **I confirm the epic really delivers what it promised**.

## Acceptance Criteria
- [x] AC-1: When all stories of an epic are Done, the epic shows *Ready for epic review* (pending decision) and a highlighted lane header with *Review epic*.
- [x] AC-2: The review shows the stories with review outcomes and run summaries, the union of changed files (expandable to per-story diffs) and the epic acceptance criteria as a checklist.
- [x] AC-3: *Confirm epic Done*, *Add follow-up story* (created in the epic as Backlog/Draft; epic back to In progress) and *Skip review*; the outcome is stored in the epic file, and adding a story later clears it.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-042; user_flows.md UF-16
- Related requirements: FR-100, FR-033, FR-095
- Release: R2

## Dependencies
- None

## Implementation Details
Files created / modified:
- `packages/application/src/specs/epic-review.ts` (new) — `EpicReviewService`: `awaitingReview` (epics whose stories are all Done and whose review is open), `get` (stories with their latest run, run count, corrections and run summary; union of changed files with the per-story changes; epic acceptance criteria parsed by `epicCriteria` from the "acceptance criteria" section, `EAC-n` IDs or positional `AC-n`; stored outcome), `confirm` / `skip` (only when *Ready for epic review*; outcome + `decided_at` written as `epic_review` in the epic file), `addFollowUp` (new story `status: backlog`, `approval: draft`, `epic: EP-x`; a stored outcome is cleared)
- `packages/application/src/pending/pending-decisions.ts` — epic groups with item `epic_review` "Ready for epic review"
- `packages/adapters/sqlite/src/schema.ts` — migration 32 `epic_review_state` (checklist + AI check, DB-only); `feature-event-repository.ts` — `EpicReviewRepository`
- `packages/ipc-contract/src/contract.ts` — `epicReview.get`, `epicReview.confirm`, `epicReview.skip`, `epicReview.addFollowUp`, event `epicReview.changed`; pending groups carry `epicId`
- `packages/core/src/composition.ts` — wiring; the next step "Review epic EP-x" and the pending decisions now use the derived epic status
- UI: `board/EpicReviewDialog.tsx` (new: Stories · Changes (expand a file → per-story diffs in the diff view) · Epic acceptance criteria checklist · *Confirm epic Done* / *Add follow-up story* / *Skip review*), `board/KanbanBoard.tsx` (highlighted lane header with *Review epic*; reviewed epics keep an *Epic review* button), `board/KanbanArea.tsx`, `pending/PendingDecisionsPanel.tsx` (*Review epic*), `App.tsx`, `styles/areas/kanban.css`
- `spec/03_design/technical_design/data_model.md` — `epic_review_state`

Decisions / deviations:
- The review shows, per story, the changes of its latest run with a result (corrections reuse the branch, so that run holds the story's whole change); "review outcome" = Approved plus the number of correction rounds.
- *Add follow-up story* is also available outside the *Ready for epic review* state (e.g. after confirming); confirm and skip are only possible while the epic is ready for review.

## Test Coverage
- Coverage (lines): `epic-review.ts` 100 %, `EpicReviewDialog.tsx` 95 %, `pending-decisions.ts` 100 %, `KanbanBoard.tsx` 91 %, `KanbanArea.tsx` 84 %
- Test files: `packages/application/test/epic-review.test.ts` (6 for US-104), `packages/application/test/pending-decisions.test.ts` (+1), `packages/core/test/epic-review-ipc.test.ts` (FR-100 acceptance over IPC: lane, pending decision, next step, review data, confirm, follow-up story reopens the epic), `packages/ui/test/epic-review.test.tsx` (6 for US-104)
- 14 new tests
