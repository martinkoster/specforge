---
id: US-160
title: Questions in specification and analysis runs
status: done
size: S
epic: Questions from the AI (Release 4)
---

## Business Value
Spec, analysis and quality-check runs can ask instead of filling gaps with guesses.

## Description
As a **product owner**, I want to **answer questions of specification, analysis and quality-check runs the same way** so that **generated specifications rest on my answers**.

## Acceptance Criteria
- [x] AC-1: Spec runs, codebase analysis, quality checks, impact and feature-review runs can raise questions; a blocking question shows the run as *awaiting answer* in the executions view and the phase/feature page.
- [x] AC-2: The same `QuestionCard` and pending item are used; the chat never raises question cards (it asks in the conversation).
- [x] AC-3: Workshop runs keep their own question card (FR-118) and do not use the broker.
- [x] AC-4: Open questions of a spec run that ended block its *Keep* only until answered or explicitly skipped (*Keep without answers*).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-034, spec/03_design/functional_design/use_cases.md#UC-057
- Related requirements: FR-146, FR-147
- Release: R4

## Dependencies
- US-158 Batched question cards

## Implementation Details
- Application:
  - `packages/application/src/specs/agent-run.ts`: `runAgent` has an opt-in `questions: true` and a dep `questions` (`AgentRunQuestions`: `ask`, `cancelRun`).
    - Opted-in runs get `onQuestion`: the question is redacted, logged, timers pause while waiting, `storyId: null`.
    - Adapters without a question tool get `QUESTION_BLOCK_INSTRUCTION` as `systemAppend`. A turn ending with a `specforge-question` block waits for the answers and resumes the session with `questionAnswersPrompt`, as in implementation runs.
    - Cancelling cancels the run's open questions. Closing SpecForge while waiting ends the run, and its questions stay `open`.
  - Opted in: `SpecRunService` (generate, refine, analyze, fix), `QualityService`, `ImpactService` and `FeatureReviewService`.
    - Not opted in: `ChatService` (AC-2: it asks in the conversation; without a hook the Claude Code adapter denies its question tool), `WorkshopService` (AC-3) and `ClarificationService` (own question cards).
  - `SpecRunService` (AC-4):
    - New `openQuestions(runId)` and `keep(runId, {withoutAnswers})`. Keep is refused while questions are open (*n questions of this run are still open. Answer them or keep without answers.*). `withoutAnswers` cancels them.
    - Discard cancels open questions too.
    - New dep `questions.openCount`.
  - `ImpactService`: the view has `runId` while analysing.
  - `QuestionBroker.restore(records)`: after a restart, open questions of ended runs without a story are pending again with no waiting agent; an answer is only recorded. Story runs keep the US-159 path: *Resume* asks them again.
- IPC contract:
  - `SpecReview.openQuestions` (default 0).
  - `specs.keep` input `withoutAnswers?`.
  - `ImpactView.runId` (nullable, default null).
- Core (`packages/core/src/composition.ts`):
  - The broker is passed to spec runs (with `openCount` from `QuestionRepository.forRun`), quality checks, impact runs and feature reviews.
  - `withQuestions` adds `openQuestions` to `specs.review`, `specs.openAnalysis` and `specs.openReview`.
  - At start, open questions of storyless runs are restored into the broker.
  - The run status *awaiting answer* comes from the broker (`setAwaitingAnswer`), so the executions view shows it for these runs too.
- UI:
  - `RunQuestionsChip` in `packages/ui/src/questions/QuestionChips.tsx`: *Awaiting answer · n*, which opens the run's batch in the same `QuestionCard` (AC-2).
    - Shown in the running state of the generate panel, the analysis panel, the artifact AI panel (quality check and refine), the feature review panel and the impact panel (feature page).
  - `ReviewChangesDialog`: while the run has open questions, an *Open questions* callout with the run chip, *Keep* disabled, and *Keep without answers*.
    - `onKeep` takes `{withoutAnswers}`; the generate, analysis, artifact AI and clarification panels forward it to `specs.keep`.

## Test Coverage
- Full suite with coverage: 1986 passed, 5 skipped (live tests), 0 failed; overall lines 95.29 %, statements 92.91 %; `agent-run.ts` 91.3 % lines.
- New tests: 27.
  - `packages/application/test/agent-run-questions.test.ts` (6): tool relay (redacted, no story), block instruction and resume, cancel, close, paused timers, no hook without opt-in.
  - `packages/application/test/spec-run-service.test.ts` (+6): relay, Keep refused, Keep after answers, Keep without answers, Discard cancels, open count.
  - Opt-in checks (+1 each): `quality-service.test.ts`, `feature-review.test.ts` and `impact-analysis.test.ts` (with the view's `runId`). Opt-out checks (+1 each): `chat-service.test.ts`, `clarification-service.test.ts` and `workshop-service.test.ts`.
  - `packages/application/test/question-broker.test.ts` (+2): restore and answer without a waiter; only open blocking questions are restored.
  - `packages/core/test/questions-ipc.test.ts` (+3): over IPC, a generate run asks (awaiting answer, pending item, answer continues it, Keep); after a restart Keep is refused, then *Keep without answers*; answering the restored question unblocks Keep.
  - `packages/ui/test/spec-run-questions.test.tsx` (6): run chip opens the card, no chip without questions, generate panel chip, Keep gate, Keep after answers, generate panel forwards `withoutAnswers`.
