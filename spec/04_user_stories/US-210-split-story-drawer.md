---
id: US-210
title: Split a story in the drawer
status: done
size: S
epic: Story details on the board (Release 4)
---

## Business Value
The split is started, reviewed and followed where the story is planned.

## Description
As a **developer**, I want **to split a story from the drawer and see the result on the board** so that **I can break up a story in one place**.

## Acceptance Criteria
- [x] AC-1: *AI ▾ → Split story* asks for an optional instruction and starts `specs.split`; progress shows in the drawer's run row.
- [x] AC-2: The review dialog lists the proposed parts (title, size, acceptance criteria, dependencies among them), the change to the original (*superseded by*) and the dependents that will depend on all parts; *Keep* calls `specs.keepSplit`, *Discard* changes nothing.
- [x] AC-3: After *Keep* the parts appear in Backlog and the drawer shows the original read-only with "Split into US-0xx, US-0yy" linking to the parts; a part's *Details* shows *Split from US-0nn*.
- [x] AC-4: Search and the trace panel show superseded stories with *Split into …*.

## Technical Notes
- Related design document: user_flows.md#UF-29 step 7, use_cases.md#UC-061 5b
- Related requirements: FR-180
- Intent decision: D48 (5)/(6)
- Release: R4

## Dependencies
- US-209 Split a story: proposal run and Keep
- US-207 Refine a story with AI from the drawer

## Implementation Details
- `packages/ui/src/board/StoryAi.tsx`: *AI ▾ → Split story…* asks for an optional instruction, starts `specs.split`, shows *Splitting the story…* in the run row and opens the proposal when the run ends.
- `packages/ui/src/board/SplitReviewDialog.tsx` (new): parts (title, size, rendered body with the acceptance criteria, *Depends on part n*), *Changes on Keep* (superseded original, dependents that will depend on all parts), *Keep* → `specs.keepSplit`, *Discard* → `specs.discardSplit`; a failed/cancelled run shows the reason with *Discard* only.
- AC-3: the drawer shows the original read-only with *Split into …* links (`StoryDetailsTab`); a part shows *Split from …*.
- AC-4: `parseArtifact` labels a superseded story's element `<title> (split into US-x, US-y)`, so search and the trace panel show it.
- `packages/ui/src/styles/areas/kanban.css`: `.split-parts`, `.split-part`.

## Test Coverage
- Coverage (lines): `SplitReviewDialog.tsx` 93 %, `StoryAi.tsx` 92 %.
- Tests: `packages/ui/test/story-ai.test.tsx` (3), `packages/application/test/parse-artifact.test.ts` (AC-4 label), E2E `story-drawer.e2e.test.ts` (split → parts in Backlog).
