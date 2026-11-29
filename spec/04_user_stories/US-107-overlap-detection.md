---
id: US-107
title: Overlap warnings between parallel runs
status: done
size: S
epic: Change awareness
---

## Business Value
Parallel stories that change the same files are spotted early, before merge conflicts surprise the user (FR-070).

## Description
As a **SpecForge user**, I want to **see when two active or unmerged stories change the same file** so that **I can resolve or sequence overlapping work in time**.

## Acceptance Criteria
- [x] AC-1: When two active or unmerged story branches have the same path in `file_touch`, both cards and both reviews show an *Overlap* warning naming the other story and the file(s).
- [x] AC-2: The overlap is included in the context of later correction rounds (FR-045).
- [x] AC-3: The warning offers *Add dependency* (pre-filled related/blocking dependency, subject to normal validation).
- [x] AC-4: FR-070 acceptance passes.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-017 (6a); technical_design/data_model.md file_touch
- Related requirements: FR-070, FR-045
- Release: R2

## Dependencies
- None

## Implementation Details
Files created / modified:
- `packages/adapters/sqlite/src/execution-store.ts` — `allOverlaps(projectId)`: overlaps of every story from `file_touch` (active and unmerged stories; touches are cleared on merge or reject)
- `packages/application/src/board/board-service.ts` — cards carry `overlaps` (`{storyId, files}`); `packages/ipc-contract/src/contract.ts` — card `overlaps`
- `packages/application/src/execution/context-assembler.ts` — section "## Overlapping changes" in the prompt; `packages/core/src/execution.ts` — correction rounds get the overlaps of the story (FR-045)
- `packages/core/src/composition.ts` — board wiring; `packages/core/src/test-agent.ts` — stories about the session all edit `src/auth/session.ts`
- UI: `board/OverlapWarning.tsx` (new: *Overlap* with the other story and the files; *Add dependency* with type related/blocking, pre-filled rationale, validation errors shown), `board/StoryCard.tsx`, `board/KanbanBoard.tsx`, `review/ReviewPanel.tsx` (warning with *Add dependency* via `stories.addDependency`), `styles/areas/kanban.css`

Decisions / deviations:
- The overlap context is added to correction runs only (FR-045 "later correction rounds"); first runs already list the concurrently running stories with their files.

## Test Coverage
- Coverage (lines): `board-service.ts` 99 %, `context-assembler.ts` 100 %, `OverlapWarning.tsx` 100 %, `StoryCard.tsx` 100 %, `ReviewPanel.tsx` 92 %, `execution-store.ts` 99 %
- Test files: `packages/application/test/board-service.test.ts` (+1), `packages/application/test/context-assembler.test.ts` (+1), `packages/core/test/overlap-ipc.test.ts` (FR-070 acceptance: US-003 and US-004 both edit `src/auth/session.ts` → both cards and the review warn; the correction run's context names the overlap), `packages/ui/test/overlap.test.tsx` (4)
- 7 new tests
