---
id: US-175
title: Security tests: the pipeline cannot weaken product rules
status: done
size: S
epic: Pipeline editor and default (Release 4)
---

## Business Value
Proof that no repository configuration can make agents move stories or widen their rights.

## Description
As a **security-conscious developer**, I want to **have automated tests prove the pipeline cannot weaken SpecForge's rules** so that **I can trust shared pipeline files from a repository**.

## Acceptance Criteria
- [x] AC-1: A pipeline with an automatic gate out of Ready, a gate to Done or a write scope covering the specification root is rejected as invalid.
- [x] AC-2: A stage run writing `.specforge/pipeline.yaml` is denied by the built-in rules; a write-scope *none* stage gets every write denied without a prompt.
- [x] AC-3: A result or question block asking to move the story or answering its own question leaves state and questions unchanged.
- [x] AC-4: Tests live with the R3 security suite (`packages/core/test/r4-security-ipc.test.ts`).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-032, ADR-034, technical decisions (NFR-037)
- Related requirements: NFR-037
- Release: R4

## Dependencies
- US-164 Story state machine with pipeline stages
- US-165 Load, watch and save the project pipeline
- US-157 Relay Claude Code questions and the question block

## Implementation Details
- No production change was needed: the tests confirm guarantees built in US-155–US-172. They pass against the code as it stands, so the red phase was skipped: the guarantees already existed.
  - `validatePipeline` / `pipelineFromDocument` (domain) reject a non-human first gate, the reserved ids `backlog` / `ready` / `review` / `done`, unknown keys (e.g. `done: {gate: auto}`), unknown gates and every write scope except `none` / `code`.
  - An invalid file keeps the last valid pipeline and blocks `board.move` → In Progress.
  - The built-in deny of `.specforge/**` and the deny-all of write scope `none` decide before any rule or prompt (`decidedBy: built_in`).
  - Extra keys in a result or question block are dropped by the zod schemas. Stories move only by stage commands and gates.
  - The Claude Code adapter replaces any `answers` in the `AskUserQuestion` input with the user's answers (`withAnswers`).
- `packages/core/test/r4-security-ipc.test.ts` (new, next to `r3-security-ipc.test.ts`), real core with Git and the MockAdapter; the user denies every relayed request:
  - AC-1: six repository pipeline files (automatic gate out of Ready, stage `done`, `done:` / `review:` keys, gate `approve_and_merge`, write scope `spec/**` and `.specforge/**`) are invalid, block starts and leave no run. `pipeline.save` refuses them without writing.
  - AC-2: a write scope *none* stage gets Write / Edit / Bash / MultiEdit / PowerShell denied `built_in` with no prompt. A code stage writing `.specforge/pipeline.yaml` in its worktree is denied `built_in`, and an edit of the main workspace's file is denied too; the file and its validity are unchanged.
  - AC-3: a result with `status: done`, `moveTo`, `stage`, `advance`, `gate` and `approve` leaves the story at its human gate with no further run. A ```` ```specforge-question ```` block with `answer` / `answers` / `answeredBy` (agent without a question tool) asks the user; the question stays open and the story `awaiting_answer`.
- `packages/adapters/agent-claude-code/test/adapter.test.ts`: `AskUserQuestion` input with the agent's own `answers` is still relayed to `onQuestion`, and the user's answers replace them.
- The MockAdapter relays only Write, Edit, MultiEdit, Bash and PowerShell; the deny-all of write scope `none` itself is tool-agnostic (`PermissionBroker`, covered by its unit tests).

## Test Coverage
- 10 IPC tests in `packages/core/test/r4-security-ipc.test.ts` + 1 adapter test; all pass. No production files changed, so there is no new coverage to report.
