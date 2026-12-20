---
id: US-159
title: Open questions survive a restart
status: done
size: S
epic: Questions from the AI (Release 4)
---

## Business Value
A question left open when SpecForge closes is not lost.

## Description
As a **developer**, I want to **find my unanswered questions again after a restart** so that **I can answer them and continue the run**.

## Acceptance Criteria
- [x] AC-1: At core start, runs waiting for an answer are marked *interrupted* with their open questions kept (`open`).
- [x] AC-2: *Resume* starts the resumed session and asks the stored questions again with their context before the agent continues.
- [x] AC-3: *Retry* (fresh session) and *Discard* set the stored questions to `cancelled`.
- [x] AC-4: The close handshake warns about runs awaiting an answer like about running runs.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-034, spec/03_design/technical_design/service_design.md (QuestionBroker recovery)
- Related requirements: FR-146
- Release: R4
- Extend the crash recovery of the execution service.

## Dependencies
- US-156 Question broker and the awaiting-answer state
- US-055 Retry, resume or discard failed and interrupted runs

## Implementation Details
- AC-1: no change was needed. Startup recovery (`ExecutionStore.interruptActiveRuns`) already marks `awaiting_answer` runs *interrupted*, and `QuestionBroker.shutdown` (US-156) keeps their questions `open`. New tests cover both the close path and a crash.
- Application:
  - `packages/application/src/questions/question-broker.ts`:
    - New store port method `moveOpen(fromRunId, toRunId)`.
    - `reask(fromRunId, run)` moves the open blocking questions of the interrupted run to the resumed run as one new batch. It registers them as pending, sets *awaiting answer*, fires `onUpdated`/`onAsked` and returns `{ask, answers}` with the stored context (text, why, rule ids, options, recommendation, own answer allowed). It returns null when nothing is open.
    - After `shutdown`, a question is still stored `open` but rejected at once, and `reask` returns null. Before, such a question waited forever.
  - `packages/application/src/execution/execution-service.ts`:
    - A `resume` start with a `parentRunId` first calls `questions.reask`. It waits for the answers through the shared `awaitAnswers` helper (sub-state `awaiting_answer`, timers paused, question and answer log lines).
    - The first agent turn then gets `questionAnswersPrompt(...)`. With a resumable session the answers are the whole prompt; without one they follow the run prompt.
    - Cancelling while waiting ends the run *cancelled* without starting the agent. Closing SpecForge while waiting interrupts the run again, and the questions stay open.
    - A run still preparing when SpecForge begins to close no longer starts its agent; it is marked *interrupted*. This fixes a hang in `core.close()` found while writing the AC-3 tests.
- SQLite: `packages/adapters/sqlite/src/question-repository.ts`: `moveOpen` in one transaction. It renumbers `seq` after the target run's questions and sets `batch_id` to the first moved question.
- Core (`packages/core/src/composition.ts`):
  - AC-3: `board.runAction` with `retry` (always a fresh session) or `discard` calls `questions.cancelRun(lastRunId)`, so the stored open questions become `cancelled`. *Resume* keeps them.
  - AC-4: `runs.active` has the new field `awaitingAnswer`.
- IPC contract: `runs.active` output has `awaitingAnswer: boolean`.
- UI (`packages/ui/src/shell/CloseGuard.tsx`): the close dialog lists runs awaiting an answer like running runs, marked *· awaiting your answer*. When any is listed, it adds the hint *Their open questions are kept: Resume asks them again after the restart.*

## Test Coverage
- Full suite with coverage: 1957 passed, 5 skipped (live tests), 0 failed; overall lines 95.32 %, statements 92.91 %. `question-broker.ts` 98.6 % statements / 100 % lines, `CloseGuard.tsx` 94.4 % lines.
- New tests: 15.
  - `packages/adapters/sqlite/test/question-repository.test.ts` (+1): `moveOpen`.
  - `packages/application/test/question-broker.test.ts` (+4): re-ask with context and answers, none open, cancel of the resumed run, questions asked after shutdown.
  - `packages/application/test/execution-service.test.ts` (+6): answers as the resumed session's prompt, no resumable session, cancel while waiting, close while waiting, no re-ask on retry, no agent start while closing.
  - `packages/core/test/questions-ipc.test.ts` (+3): restart → interrupted with the question open → *Resume* asks it again (same id, new run) → answer → completed (AC-1/AC-2/AC-4); *Retry* and *Discard* cancel (AC-3).
  - `packages/ui/test/close-guard.test.tsx` (+2): awaiting-answer marking and hint; no hint otherwise.
- Updated: `packages/core/test/cancel-recovery-ipc.test.ts` (the `runs.active` shape).
