---
id: US-162
title: Confirm or override assumptions in the review
status: done
size: S
epic: Questions from the AI (Release 4)
---

## Business Value
Wrong guesses are corrected with one action instead of a long feedback text.

## Description
As a **reviewer**, I want to **confirm all assumptions at once or override single ones** so that **the next correction run knows exactly what to change**.

## Acceptance Criteria
- [x] AC-1: The review shows the `AssumptionList` with *Confirm all*, per-item confirm and *Override* (another option or own text).
- [x] AC-2: An override marks the result *needs correction* and pre-fills the *Request corrections* feedback with the overridden assumptions.
- [x] AC-3: Approving the story confirms the remaining assumptions; confirmed ones are stored with who and when.
- [x] AC-4: IPC `assumptions.confirm` / `assumptions.override`; keyboard-operable, contrast passes.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8 (AssumptionList), spec/03_design/functional_design/use_cases.md#UC-058, spec/03_design/functional_design/user_flows.md#UF-28
- Related requirements: FR-148
- Release: R4

## Dependencies
- US-161 Non-blocking questions recorded as assumptions
- US-125 Definition-of-done checklist in the review

## Implementation Details
- `packages/application/src/questions/assumption-service.ts` (new, exported): `AssumptionService` over the `AssumptionStore` port — `list(runId)` (question, chosen, rationale, rule ids, options, status, override, decided at), `confirm({runId, questionIds?})` (all open ones or the given ones), `override(questionId, {optionId} | {text})` (validates the option, refuses an empty text or the agent's own choice, marks the run result *needs correction*), `correctionFeedback(runId)` (`These assumptions were overridden:` + one line per override).
- `packages/adapters/sqlite/src/schema.ts`: migration 45 `assumption_review` — `agent_question.override_json` and `run_result.needs_correction`.
- `packages/adapters/sqlite/src/question-repository.ts`: implements `AssumptionStore` (`assumptionsForRun`, `assumption`, `confirm`, `override`); only non-blocking rows in `assumed` / `confirmed` / `overridden` are changed; `answered_by = 'user'` and `answered_at` record who and when.
- `packages/adapters/sqlite/src/execution-store.ts`: `setNeedsCorrection(runId)` / `needsCorrection(runId)`.
- `packages/ipc-contract/src/contract.ts`: query `assumptions.list {runId}` → `{assumptions, needsCorrection, feedback}`; commands `assumptions.confirm` and `assumptions.override` (strict union of option / own text).
- `packages/core/src/composition.ts`: the service (changes emit `questions.updated` and a project change so the card count follows); `review.approve` confirms the remaining assumptions of the reviewed run after the move (AC-3).
- `packages/ui/src/review/AssumptionList.tsx` (new) + `styles/areas/review.css`: region *Assumptions* with the heading *n assumptions made by the AI — please confirm*, *Confirm all*, rows with question, *Assumed: …*, rationale, rule tags, status badge, *Confirm* / *Override…*; the override form offers the question's other options as radios and an *Own answer* field, *Save override* / *Cancel*, refusals as an alert; *Needs correction* badge. Reloads on `questions.updated`.
- `packages/ui/src/review/ReviewPanel.tsx`: the list above the DoD checklist; the *Request corrections* prefill joins the DoD items and the overrides; *Approve* with open assumptions asks *Approve and confirm the assumptions?*.
- Deviation: the data model had no place for the override without losing the agent's choice; `agent_question.override_json` was added (data_model.md updated).

## Test Coverage
- `packages/application/test/assumption-service.test.ts` (7), `packages/adapters/sqlite/test/question-repository.test.ts` (+3), `packages/core/test/questions-ipc.test.ts` (+2, *US-162 over IPC*), `packages/ui/test/assumption-list.test.tsx` (7), `packages/ui/test/review-panel.test.tsx` (+2), `packages/main/test/assumptions.e2e.test.ts` (1, keyboard + contrast light/dark).
- 22 tests for this story; coverage of the changed files see the final coverage run (overall ≥ 75 %).
