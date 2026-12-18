---
id: US-157
title: Relay Claude Code questions and the question block
status: done
size: M
epic: Questions from the AI (Release 4)
---

## Business Value
Questions the agent asks through Claude Code's own question tool reach the user and the answer reaches the agent.

## Description
As a **developer**, I want to **have Claude Code's question tool answered by me instead of a permission prompt** so that **mid-run questions no longer dead-end**.

## Acceptance Criteria
- [x] AC-1: The Claude Code adapter intercepts `AskUserQuestion` in `canUseTool`, maps its questions and options to `onQuestion` and returns the answers as `updatedInput` — no permission prompt is shown for it.
- [x] AC-2: Adapters without a question tool use a fenced `specforge-question` block: the turn ends, SpecForge asks, and resumes the session with the answer (turn-based).
- [x] AC-3: Question texts and answers are redacted like logs before they are stored or shown.
- [x] AC-4: MockAdapter and the scripted test agent raise questions (story titles with `ask` raise one blocking question, `ask3` three in one batch, `assume` two non-blocking ones) for E2E tests.
- [x] AC-5: The live adapter contract suite covers one question round trip (skipped without credentials).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-034, spec/03_design/technical_design/service_design.md (ClaudeCodeAdapter, MockAdapter)
- Related requirements: FR-146
- Release: R4
- `packages/adapters/agent-claude-code/src/adapter.ts` `canUseTool` today returns `updatedInput: input` unchanged — the gap this story closes.

## Dependencies
- US-156 Question broker and the awaiting-answer state

## Implementation Details
- `packages/adapters/agent-claude-code/src/adapter.ts`:
  - `canUseTool` sends `AskUserQuestion` (`QUESTION_TOOL`) to `hooks.onQuestion`, never to `onPermission`. The call waits without a timeout and returns `{behavior: 'allow', updatedInput: withAnswers(input, answers)}`, where `answers` maps each original question text to the option label or the user's own text.
  - A missing hook, a rejected answer (for example SpecForge closing) or an aborted run denies the tool call with a message.
  - `questionAskFromTool` maps the tool input:
    - Option ids are their position (`1`, `2`, …); the description becomes `tradeoffs`.
    - The option labelled `(Recommended)` is the recommendation (the suffix is removed from the label); otherwise the first option is.
    - A `Why: … [IMP-3, IMP-5]` line is taken out of the question text and parsed into `why` and `ruleIds`, best effort.
    - Own answers are always allowed (the tool offers *Other*).
  - The capabilities include `questionTool: true`.
- `packages/application/src/ports/agent-adapter.ts`: new optional capability `AgentCapabilities.questionTool`.
- `packages/application/src/execution/result-parser.ts`:
  - `parseQuestionBlock(finalText)` reads the last ```` ```specforge-question ```` block (zod: `questions[{text, why?, rules[], options[{id?, label, tradeoffs?}], recommended?, allowOwn = true}]`, at least one question). It returns `{ask}`, `{invalid}` or null.
  - `questionAnswersPrompt(ask, answers)` builds the prompt that resumes the session.
  - `QUESTION_BLOCK_INSTRUCTION` documents the block for agents.
- `packages/application/src/execution/execution-service.ts`:
  - The shared `askUser(ask, transport)` helper backs both the `onQuestion` hook (`tool`) and the fallback (`block`). It redacts the question, pauses the timers, sets the sub-state *awaiting answer* and logs the question and the answer.
  - An agent turn is a `startTurn(prompt, session)` (each turn re-registers its process).
  - After a completed turn whose result has a valid block, the run is held (slot kept, run status `awaiting_answer` set by the broker), the user is asked, and the session is resumed with the answers. Only the last turn's result is parsed and stored, and the story moves to Review only once.
  - An invalid block is logged and the run ends as usual; so is a block from an adapter without resume.
  - Cancelling while waiting ends the run as *Cancelled* without resuming it. A rejection without a cancel (SpecForge closing) leaves it *Interrupted* with its questions open (US-159).
  - With a question broker, adapters without `questionTool` get `QUESTION_BLOCK_INSTRUCTION` appended to the system prompt.
- `packages/application/src/questions/question-broker.ts`: `QuestionRunContext.redact` (the run's redactor). Own answers are stored redacted; the agent still gets the user's words. Question texts were already redacted by ExecutionService (US-156), and the log lines go through the redactor too.
- `packages/adapters/agent-mock/src/mock-adapter.ts`: capability `questionTool: true`; the `ask` step (US-156) raises questions through `onQuestion`.
- `packages/core/src/test-agent.ts`: implementation stories whose title contains:
  - `ask` raise one blocking question (`scriptedQuestion`: two options, the first recommended, own answers allowed);
  - `ask3` raise three questions in one `onQuestion` call, so they form one batch;
  - `assume` report two `assumptions` (`{question, chosen, rationale, rules}`, the US-161 shape) in the structured result.
- `packages/adapters/agent-claude-code/test/contract.live.test.ts`: a live question round trip. The agent is asked to use `AskUserQuestion`; `onQuestion` answers *Blue*, and the result must name it. It runs only with `SPECFORGE_LIVE_CLAUDE=1`.
- Deviation: the design names the MockAdapter as a user of the fallback block. The MockAdapter has its own `ask` step through `onQuestion`, so it declares `questionTool: true`; the block path is covered with scripted adapters in the application and core tests.

## Test Coverage
- Line coverage of the changed files:
  - `adapter.ts` (Claude Code): 94.1 %
  - `execution-service.ts`: 96.3 %
  - `result-parser.ts`: 85.5 %
  - `question-broker.ts`: 100 %
- Tests written for this story: 18
  - `packages/adapters/agent-claude-code/test/adapter.test.ts`: 3 for AC-1; the capabilities test was extended.
  - `packages/application/test/result-parser.test.ts`: 3 for AC-2.
  - `packages/application/test/execution-service.test.ts`: 6 for AC-2 and AC-3; the US-156 context assertion was extended.
  - `packages/application/test/question-broker.test.ts`: 1 for AC-3.
  - `packages/core/test/test-agent.test.ts`: 1 for AC-4.
  - `packages/core/test/questions-ipc.test.ts`: 2 over IPC — the block round trip and the `ask3` batch with the scripted test agent.
  - `packages/adapters/agent-claude-code/test/contract.live.test.ts`: 1 for AC-5, skipped without credentials.
