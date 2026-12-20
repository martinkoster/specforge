---
id: US-209
title: Split a story: proposal run and Keep
status: done
size: M
epic: Story details on the board (Release 4)
---

## Business Value
Large stories become implementable pieces while ids, trace links and dependencies stay correct.

## Description
As a **developer**, I want **SpecForge to propose a split of a story and to write the parts safely when I keep it** so that **oversized stories become INVEST stories without manual bookkeeping**.

## Acceptance Criteria
- [x] AC-1: `specs.split {projectId, storyId, instruction?}` (Backlog/Ready only) starts a spec run with write scope *none*; the structured result field `split` (2–4 parts: title, size, body, dependencies among parts) is validated and stored in `run_result.split_proposal` (migration 52 `story_details`); fewer than 2 or more than 4 parts fail the run with the reason.
- [x] AC-2: `specs.keepSplit(runId)` assigns the next free story ids (never reused), writes one file per part (`approval: draft`, Backlog status in the project's vocabulary, the original's epic, the original's dependencies plus those among the parts, `split_from`), adds `superseded_by: [ids]` to the original and replaces the original by all parts in every dependent's `depends_on` — all in one change; any failure leaves no file changed.
- [x] AC-3: The indexer reads `superseded_by` / `split_from` (`story.superseded_by`, `story.split_from`); superseded stories are left out of `board.get` and `graph.get`, cannot be moved or started and are no target for new dependencies.
- [x] AC-4: Imported stories: the parts use the file layout of the original (front-matter keys and section headings of the project); keys are written with the minimal front-matter editor.
- [x] AC-5: The MockAdapter and the scripted test agent return a two-part split for story titles containing `split`.

## Technical Notes
- Related design document: ADR-038 (4), domain_model.md#Story (Split), data_model.md §1.3 / migration 52
- Related requirements: FR-180
- Intent decision: D48 (6)
- Release: R4

## Dependencies
- US-180 Write back in the file's own format (done)

## Implementation Details
- `packages/application/src/stories/story-split.ts` (new): `StorySplitService` — `split` (Backlog/Ready only, read-only `split` run, prompt with the story and the result shape), `parseSplitResult` (2–4 parts, sizes XS–L, dependencies only on earlier parts), proposal in `run_result.split_proposal`, `keepSplit` (next free ids, part files in the original's layout — own format or the imported keys/headings/dependency section and Backlog value —, `superseded_by` on the original, dependents rewired in `depends_on` or the dependencies section; all writes rolled back on a failure), `discardSplit`, `dependents`, `cancel`.
- `packages/application/src/stories/front-matter.ts`: `setFrontMatterKeys` writes lists as flow sequences.
- Migration 52 `story_details` (`story.superseded_by` / `split_from`, `run_result.split_proposal`, `chat_thread.context_paths`); `ExecutionStore.saveSplitProposal` / `splitProposal`; the indexer reads `superseded_by` / `split_from` (`ParsedStory`, `IndexRepository`).
- AC-3: `BoardService.board` leaves superseded stories out (the dependency graph is built from the board), `move` refuses them (`supersededReason`), `StoryDependencyService.add` refuses a superseded target.
- Run kind `split`; IPC `specs.split`, `specs.keepSplit`, `specs.discardSplit`, query `specs.splitProposal`.
- AC-5: `splitReport` / `splitTitle` in `@specforge/agent-mock`; the scripted test agent returns two parts for titles containing `split` (one part otherwise, which fails the run).

## Test Coverage
- Coverage (lines): `story-split.ts` 94 %, `split-report.ts` 100 %.
- Tests: `packages/application/test/story-split.test.ts` (8), `packages/application/test/board-service.test.ts` (1), `packages/application/test/dependency-service.test.ts` (1), `packages/application/test/parse-artifact.test.ts` (1), `packages/adapters/agent-mock/test/split-report.test.ts` (2), `packages/core/test/story-details-ipc.test.ts` (1, scripted agent + real core).
