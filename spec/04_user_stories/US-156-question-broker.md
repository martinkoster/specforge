---
id: US-156
title: Question broker and the awaiting-answer state
status: done
size: M
epic: Questions from the AI (Release 4)
---

## Business Value
Agents can ask the user and wait for the answer, instead of guessing or failing.

## Description
As a **developer**, I want to **have a run pause on a blocking question and continue with my answer** so that **the agent gets the information it needs mid-run**.

## Acceptance Criteria
- [x] AC-1: `QuestionBroker` (application) stores questions (`agent_question`, migration per data model) with text, why, rule ids, options, recommended option, own-answer flag, blocking, batch id, status.
- [x] AC-2: A blocking question moves the story to the sub-state *awaiting answer* (other run kinds: run status awaiting answer), keeps the slot and pauses idle and duration timers like a permission wait (FR-042).
- [x] AC-3: `questions.answer` returns the answer (option or own text) to the waiting adapter hook; the run continues and the log shows the answer received.
- [x] AC-4: Cancelling or discarding a waiting run sets its open questions to `cancelled`.
- [x] AC-5: Answers can only come from the renderer via IPC; nothing in an agent result or tool call can answer a question (NFR-037).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-034, spec/03_design/technical_design/service_design.md (QuestionBroker), spec/03_design/functional_design/business_processes.md#BP-11, spec/03_design/technical_design/data_model.md (`agent_question`)
- Related requirements: FR-146, FR-042, NFR-037
- Release: R4
- Sibling of `PermissionBroker`; reuse its wait/timer mechanics. State machine: `awaiting_answer` exits like `awaiting_permission`.

## Dependencies
- US-052 Permission broker and policy evaluation
- US-037 Implement story state machine and transition rules

## Implementation Details
- `packages/application/src/ports/agent-adapter.ts`: `QuestionAsk` / `QuestionAskItem` / `QuestionOption` / `QuestionAnswer` (`{optionId | null, text}`). The optional hook `RunHooks.onQuestion(ask) → Promise<QuestionAnswer[]>` sits beside `onPermission` (ADR-034).
- `packages/application/src/questions/question-broker.ts` — `QuestionBroker`:
  - `ask(run, ask, transport)` stores every question (`QuestionStore`), always as blocking.
  - The recommendation falls back to the first option, and a question without options allows an own answer.
  - Batching: a run's questions within 3 s share one batch, named after its first question, until `openBatch` is called (US-158).
  - It sets the run to *awaiting answer* and returns the answers in question order once all questions of the ask are answered.
  - `answer(questionId, {optionId} | {text})` checks the option, the own-answer flag and empty text, and records `answeredBy: 'user'`. There is no agent-facing answer path (NFR-037).
  - `cancelRun(runId)` cancels the open questions (stored ones too, for discarded runs) and rejects the waiting call.
  - `shutdown()` releases the waiting calls but keeps the questions `open` (restart recovery, US-159).
- `packages/domain/src/story/state-machine.ts`: sub-state `awaiting_answer` with `requestAnswer` / `resolveAnswer`. It counts as an active run, and `startChecks` / `completeRun` may also start from it.
- `packages/application/src/execution/execution-service.ts`: `onQuestion` hook.
  - The question is redacted, the story sub-state becomes `awaiting_answer`, and both timers pause (as for a permission wait). The slot stays held.
  - The log gets *Question from the agent: …* and *Answer received: …*.
  - `cancel` calls `questions.cancelRun`. Without a broker the hook rejects instead of hanging.
- Run status `awaiting_answer` (`RunStatus`, `ACTIVE_RUN_STATUSES`, the active lists of the SQLite store, dashboard and executions view; labels *Awaiting answer* in StoryCard / ExecutionsArea, warning tone in StatusBadge; IPC `ExecSubState`).
- `packages/adapters/sqlite`: migration 44 `agent_question` (data model §2.7, with check constraints on status, transport and `answered_by = 'user'`, plus indexes `(run_id, seq)` and the partial pending index) and `QuestionRepository` (`resolve` only changes open questions, `open()` for the queue after a restart).
- `packages/ipc-contract/src/contract.ts`: command `questions.answer` (exactly one of `optionId` / `text`, strict), query `questions.pending {projectId}`, event `questions.updated {projectId, runId}`.
- `packages/core/src/composition.ts`: wires the broker (run status via `setRunStatus`, emits `questions.updated` + `pending.changed`). `discardRun` cancels the questions of the story's last run, and `close` calls `questions.shutdown()`.
- `packages/adapters/agent-mock`: MockAdapter step `{type: 'ask', questions}` (calls `onQuestion` and echoes *Answers: …*). The scripted test agent's `ask` / `ask3` / `assume` titles follow in US-157.
- Not in this story: the question card UI and the pending-queue item (US-158), recovery after a restart (US-159), questions from other run kinds (US-160), the Claude Code `AskUserQuestion` relay (US-157).

## Test Coverage
- `question-broker.ts` 100 % lines (85.7 % branches), `question-repository.ts` 100 %, `execution-service.ts` 97.4 %. Full suite: 1904 passed; one timing-dependent watcher test (`workspace-fs/test/watcher.test.ts`) failed under parallel load and passes alone.
- New tests (27):
  - `packages/application/test/question-broker.test.ts` (13)
  - `packages/application/test/execution-service.test.ts` (+4)
  - `packages/adapters/sqlite/test/question-repository.test.ts` (4)
  - `packages/adapters/agent-mock/test/mock-adapter.test.ts` (+2)
  - `packages/core/test/questions-ipc.test.ts` (3, AC-1–AC-5 over IPC)
  - `packages/domain/test/story-state-machine.test.ts` (+1 transition pair, in the specification table)
