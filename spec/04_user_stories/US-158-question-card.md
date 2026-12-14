---
id: US-158
title: Batched question cards
status: done
size: M
epic: Questions from the AI (Release 4)
---

## Business Value
Answering the AI costs a few seconds: one card per run, recommendations pre-selected, one key to accept all.

## Description
As a **developer**, I want to **answer the questions of a run in one batched, keyboard-friendly card** so that **waiting runs continue quickly without me hunting for them**.

## Acceptance Criteria
- [x] AC-1: Questions of one run raised within 3 s or before the card is opened form one batch; the pending-decisions queue (FR-033) shows one item per batch, grouped by story/run.
- [x] AC-2: `QuestionCard` shows *question n of m*, context, why (cited rule as a chip linking to the rule), options with trade-offs and the recommended one pre-selected, own answer, *Answer*, *Answer all recommended*, *Later*.
- [x] AC-3: Keys: 1–4 select, Enter answers, Ctrl/Cmd+Enter answers all remaining with the recommended options, L defers; the run continues within 2 s after the last answer (NFR-038).
- [x] AC-4: The card opens from the pending drawer, the board card, the run panel and the dashboard focus chip *n questions waiting*; a batch raises one OS notification when the window is not focused (within 1 s).
- [x] AC-5: Answered questions are listed in the run panel history; contrast and keyboard checks pass in light and dark.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8 (QuestionCard), spec/03_design/functional_design/user_flows.md#UF-27, spec/03_design/functional_design/use_cases.md#UC-057
- Related requirements: FR-147, FR-033, NFR-038
- Release: R4
- Shared component in `packages/ui/src/components`; event `questions.updated`.

## Dependencies
- US-157 Relay Claude Code questions and the question block
- US-053 Permission prompts, pending decisions and notifications

## Implementation Details
- Application:
  - `packages/application/src/questions/question-broker.ts`:
    - `pendingBatches(projectId)` returns one entry per open batch (`batchId`, `runId`, `storyId`, `count`, first question).
    - The new `onAsked` dep fires once per new batch. Later questions that join the batch, within 3 s and before it is opened (`openBatch`, already in US-156), do not fire it again.
  - `packages/application/src/pending/pending-decisions.ts`: new item `{kind: 'questions', batchId, runId, count, detail}` with the same urgency as permission prompts, grouped by story or run like other items.
- IPC contract (`packages/ipc-contract/src/contract.ts`):
  - `PendingItem` gains the `questions` variant.
  - Command `questions.openBatch {batchId}`.
  - Query `questions.history {runId}`: id, batch, seq, text, status, answer (option label or own answer, redacted), `ownAnswer`, asked/answered times.
  - Event `questions.asked {projectId, runId, storyId, batchId, count, notify}`; `notify` follows the notification setting.
- Core (`packages/core/src/composition.ts`): `pendingOf` includes `questions.pendingBatches`; `onAsked` emits `questions.asked`; handlers for `questions.openBatch` and `questions.history` (from `QuestionRepository.forRun`).
- UI:
  - `packages/ui/src/components/QuestionCard.tsx` (exported from the components index) with `question-card.css`, tokens only:
    - Header: title, *Blocking* badge with icon, *Question n of m*, progress dots (back to earlier questions).
    - Body: question text, *Why* line or *No reason given*, rule chips (buttons that open the rule), options as radio cards with trade-offs, a *Recommended* badge and number hints, and *Own answer* when allowed.
    - Footer: *Later*, *Answer all recommended (n)*, *Answer*.
    - Keyboard: `1`–`4`, `Enter`, `Ctrl/Cmd+Enter` and `L`. While typing an own answer or with a focused button the keys keep their usual meaning; Ctrl/Cmd+Enter works everywhere.
    - Focus starts on the recommended option. Earlier answers stay editable, and everything is sent together after the last question.
    - A question without options needs an own answer. A refused answer is shown as an alert.
    - The success state *Answers sent — the run continues* closes the card after 2 s (`ANSWERED_NOTICE_MS`).
  - `packages/ui/src/questions/QuestionsHost.tsx`: `QuestionsProvider` and `useQuestions`.
    - Keeps the project's pending questions, re-read on `questions.updated`.
    - Opens a `Dialog` (class `question-dialog`) with the card for a batch and calls `questions.openBatch`.
    - Sends the answers through `questions.answer`.
    - Relays `questions.asked` to `onAsked`; `apiRef` serves the shell.
  - `packages/ui/src/questions/QuestionChips.tsx`: `AwaitingAnswerChip` (board card *Awaiting answer · n*) and `QuestionsWaitingChip` (dashboard *n questions waiting*).
  - `packages/ui/src/executions/RunQuestions.tsx`: the run panel's new *Questions* tab lists question, status, answer (*own answer* marked) and times, with *Answer questions* while a batch is open.
  - Wiring:
    - `App.tsx` wraps the shell in the provider. A rule chip opens Settings → Skills. Each new batch raises one warning toast with an *Answer* action and, when the window is not focused, one OS notification.
    - The pending drawer's *Answer questions* closes the drawer and opens the card (`PendingDecisionsPanel.onAnswerQuestions`).
    - `StoryCard.tsx` shows the chip instead of the plain *Awaiting answer* text, `FocusZone.tsx` shows the dashboard chip, and `ExecutionsArea.tsx` has the *Questions* tab.
- Deviation: `questions.answerAllRecommended` (ADR-034 §5) is not a separate command. The card works out the recommended answers itself and sends them through `questions.answer`, so answers changed on earlier questions of the batch are kept.
- Deviation: Ctrl/Cmd+Enter keeps the user's choice on the current question (pre-selected: the recommendation, or a typed own answer); the questions after it take their recommendations.
- Deviation: a rule chip opens Settings → Skills; it does not yet jump to the rule within its skill.
- NFR-038's "run continues within 2 s": the broker resolves the waiting agent call when the last answer arrives. The E2E journey reaches Review right after the answers.

## Test Coverage
- Line coverage of the changed files:
  - `QuestionCard.tsx`: 98.9 %
  - `QuestionsHost.tsx`: 90 %
  - `QuestionChips.tsx`: 100 %
  - `RunQuestions.tsx`: 78.3 %
  - `PendingDecisionsPanel.tsx`: 92.3 %
  - `question-broker.ts`: 100 %
  - `pending-decisions.ts`: 100 %
- Tests written for this story: 19
  - `packages/ui/test/question-card.test.tsx` (13): card content (AC-2); keyboard: number keys, Enter, back to an earlier question, own answer, Ctrl+Enter, L, refused answer, own answer required (AC-3); host, pending drawer item, board and dashboard chips (AC-1/AC-4); run panel history and empty state (AC-5).
  - `packages/ui/test/app-notifications.test.tsx` (1): one toast and one OS notification per batch; *Answer* opens the card.
  - `packages/application/test/question-broker.test.ts` (2): one announcement per batch; `pendingBatches`.
  - `packages/application/test/pending-decisions.test.ts` (1): one pending item per batch.
  - `packages/core/test/questions-ipc.test.ts` (1): the `ask3` batch over IPC — one pending item, one `questions.asked`, `questions.openBatch`, `questions.history` with option and own answers.
  - `packages/main/test/question-card.e2e.test.ts` (1, E2E): board chip → card; axe contrast in light and dark; keyboard answers (2, Ctrl+Enter); Review; run panel history.
