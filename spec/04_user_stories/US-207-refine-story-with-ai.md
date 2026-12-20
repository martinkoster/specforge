---
id: US-207
title: Refine a story with AI from the drawer
status: done
size: M
epic: Story details on the board (Release 4)
---

## Business Value
Stories get sharper acceptance criteria and missing cases with one instruction, reviewed before anything is written — and the approval rule for Ready stories holds.

## Description
As a **developer**, I want **to refine a whole story or one section with AI from the drawer and review the proposal** so that **I improve stories quickly without giving up control**.

## Acceptance Criteria
- [x] AC-1: *AI ▾ → Refine with AI* (and a section's `⋯` menu) opens a popover with scope (*Whole story* / a section) and instruction; it starts `specs.refine {path, section?, instruction}` limited to the story file.
- [x] AC-2: While the run is active the drawer shows a compact run row (progress, *Cancel*, questions chip opening the question card); the proposal opens in the *Review changes* dialog with *Keep* / *Discard*.
- [x] AC-3: *Keep* of a change to a Ready story returns `confirm: 'back_to_backlog'`; the dialog asks "US-xxx goes back to Backlog until you approve it again" and keeping with `backToBacklog: true` writes `approval: draft` and the Backlog status (own vocabulary for imported stories) in one front-matter write; no Draft story is ever in Ready.
- [x] AC-4: *Keep* of a Backlog story sets Draft (FR-014); *Discard* leaves the file unchanged.
- [x] AC-5: Not offered in limited mode (capability explanation) or for stories that are not editable (reason as tooltip).

## Technical Notes
- Related design document: ADR-038 (3), service_design.md#SpecService (Release 4), use_cases.md#UC-061 steps 5–6 / 6a
- Related requirements: FR-178, FR-014, FR-147
- Reuse the refine part of `ArtifactAiPanel`, `ReviewChangesDialog` and `RunQuestionsChip`; the Ready guard lives in `specs.keep` so every proposal path shares it.
- Intent decision: D48 (4)/(5)
- Release: R4

## Dependencies
- US-204 Story content in the Details tab

## Implementation Details
- `packages/ui/src/board/StoryAi.tsx` (new, `useStoryAi`): *AI ▾* menu in the drawer header (Radix `Menu`; disabled items show their reason — limited mode, not editable, an action already running), *Refine with AI* popover (scope *Whole story* / a section, instruction) → `specs.refine {path, section?, instruction}`; a section's `⋯` menu opens it for that section; compact run row (label, questions chip, *Cancel* → `runs.cancel`, *Awaiting permission — review* opening the pending decisions — the drawer covers the header counter); the proposal opens in `ReviewChangesDialog`.
- `packages/application/src/specs/spec-run-service.ts`: `keep(runId, {backToBacklog})` — a change to a Ready story returns `{ok: false, confirm: 'back_to_backlog', stories, reason}`; `cancel(runId)` for active spec runs; dep `readyStories`.
- `packages/application/src/specs/approval-service.ts`: `markDraftAfterAiChange(..., {backToBacklog})` writes `approval: draft` and the Backlog status (own vocabulary via `reverseStatus` for imported stories) in one front-matter write.
- `packages/ui/src/specs/ReviewChangesDialog.tsx`: `keepError` / `BackToBacklogConfirmation` — every keep path (Specifications, generation, analysis, clarification, drawer) asks *Back to Backlog* → *Keep and move to Backlog*.
- IPC: `specs.keep {backToBacklog}` with the confirm result; `runs.cancel` also cancels specification runs.
- Scripted test agent: refining one story file adds *Refined with AI.* below its description.

## Test Coverage
- Coverage (lines): `StoryAi.tsx` 92 %, `ReviewChangesDialog.tsx` 93 %, `spec-run-service.ts` 99 %, `approval-service.ts` 97 %.
- Tests: `packages/ui/test/story-ai.test.tsx` (6), `packages/ui/test/artifact-ai.test.tsx` (1, the confirmation in the shared dialog), `packages/application/test/spec-run-service.test.ts` (4 incl. cancel), `packages/application/test/approval-service.test.ts` (2), `packages/core/test/story-details-ipc.test.ts` (1, real core), E2E `story-drawer.e2e.test.ts`.
