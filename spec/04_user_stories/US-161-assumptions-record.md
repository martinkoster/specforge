---
id: US-161
title: Non-blocking questions recorded as assumptions
status: done
size: M
epic: Questions from the AI (Release 4)
---

## Business Value
Runs keep moving while their guesses stay visible and reversible.

## Description
As a **developer**, I want to **let the agent continue with its recommendation on non-blocking questions and see the assumptions it made** so that **runs do not wait for minor decisions**.

## Acceptance Criteria
- [x] AC-1: A non-blocking question is stored with status `assumed` and the agent's chosen option and rationale; the run does not pause.
- [x] AC-2: The result schema accepts `assumptions: [{question, chosen, rationale, rules}]`; reported assumptions not raised as questions are stored the same way.
- [x] AC-3: The run panel shows assumptions live; the board card counts unconfirmed assumptions.
- [x] AC-4: Unconfirmed assumptions do not block an automatic gate (FR-142).

## Technical Notes
- Related design document: spec/03_design/functional_design/business_processes.md#BP-11, spec/03_design/technical_design/data_model.md (`agent_question`), spec/03_design/technical_design/service_design.md (ResultParser)
- Related requirements: FR-148, FR-036
- Release: R4

## Dependencies
- US-156 Question broker and the awaiting-answer state

## Implementation Details
- Application:
  - `packages/application/src/execution/result-parser.ts`:
    - The result schema accepts `assumptions: [{question, chosen, rationale, rules}]`; rationale and rules are optional.
    - `ASSUMPTIONS_RESULT_FIELD` and `ASSUMPTIONS_INSTRUCTION` are added to `RESULT_INSTRUCTION`: for a minor question, take the recommended option, continue, report it in `assumptions`, and print it live.
    - Live line format: `ASSUMPTION_LINE_PREFIX` = `specforge-assumption: {json}`, parsed by `parseAssumptionLines`. The design left the format of these "progress lines" open (ADR-034 point 4); this one-line JSON form mirrors the fenced `specforge-*` blocks.
  - `packages/application/src/questions/question-broker.ts`:
    - `recordAssumptions(run, assumptions)` stores `agent_question` rows: `blocking: false`, status `assumed`, `answer: {text: chosen}`, rationale, rule ids, transport `result`, redacted with the run's redactor.
    - An assumption is stored once per run (a live line and the result may both report it).
    - It fires `onUpdated` (so `questions.updated` reaches the run panel live). It never sets *awaiting answer* or adds a pending item.
    - New port method `QuestionStore.forRun`.
  - `packages/application/src/execution/execution-service.ts`:
    - Live output lines with the prefix are recorded at once; the result's `assumptions` are recorded after the result is stored.
    - Neither holds the run or its transition to Review (AC-4; the stage gates of FR-142 will not count assumptions, US-166).
  - `packages/application/src/board/board-service.ts`: cards have `assumptions` (count), from the new dep `assumptions(projectId)`.
- SQLite: `QuestionRepository.assumedByStory(projectId)` counts `assumed` rows of each story's runs.
- IPC contract:
  - Board card `assumptions?`.
  - `questions.history` items `assumption` and `rationale`. `ownAnswer` stays false for assumptions.
- Core:
  - `composition.ts` wires the board dep and the new history fields.
  - The scripted test agent (`core/src/test-agent.ts`) also prints its first `assume` assumption as a live line.
- UI:
  - `StoryCard` shows *n assumptions to confirm*.
  - `RunQuestions` (run panel *Questions* tab, updated on `questions.updated`) shows the status *Assumed*, the chosen option, *Decided by the agent* and the rationale (`question-history-rationale`).

## Test Coverage
- Full suite with coverage: see the US-161 run in the report.
- New tests: 16.
  - `packages/application/test/result-parser.test.ts` (+4): result field with defaults, invalid assumption, instruction, live lines.
  - `packages/application/test/question-broker.test.ts` (+3): assumed record, once per run with redaction, nothing announced for an empty list.
  - `packages/application/test/execution-service.test.ts` (+2): live line recorded while running (redacted); result assumptions recorded, story still moves to Review.
  - `packages/application/test/board-service.test.ts` (+1, plus the card shape).
  - `packages/adapters/sqlite/test/question-repository.test.ts` (+1): counts per story.
  - `packages/core/test/questions-ipc.test.ts` (+1): scripted `assume` story — two assumed rows with rationale, live line in the log, card count 2, story in Review, nothing pending.
  - `packages/ui/test/question-card.test.tsx` (+1): assumption row shown live.
  - `packages/ui/test/board-design.test.tsx` (+2): card count, singular wording.
