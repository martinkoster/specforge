---
id: US-252
title: Decisions that apply to a story in the drawer
status: done
size: S
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Implementers see the decisions that constrain a story without searching the design.

## Description
As a **developer**, I want to **see in the story drawer which decisions apply to the story** so that **I respect them when refining or implementing it**.

## Acceptance Criteria
- [x] AC-1: `decisions.forStory` (and `stories.details.decisions`) lists ADRs and intent decisions referenced in the story, its epic, or the requirement/design elements it links (one trace hop), with *via*.
- [x] AC-2: The drawer's Details tab shows a *Decisions* section with chips *ID · status* and the *via* text when any apply; a proposed decision is marked.
- [x] AC-3: Clicking a chip opens the decision at its heading (`openElement`).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.12
- Related requirements: FR-204
- Intent decision: D53
- Reuse the trace index (`trace_link`) for the hop; references found in the text via the element-ID scanner.

## Dependencies
- US-247

## Implementation Details
- `packages/application/src/stories/story-decisions.ts` (new): `storyDecisions` — decisions referenced by the story, its epic, or one hop over linked FR/NFR/CON/UC/BP/UF elements, with *via*.
- IPC query `decisions.forStory`; `stories.details` carries `decisions` (`StoryDecisionSchema`).
- `packages/ui/src/board/StoryDetailsTab.tsx`: *Decisions* section with chips *ID · status* and *via*, proposed ones marked (`.decision-chip-proposed`, `kanban.css`); a chip calls `onOpenElement`, threaded through `KanbanBoard`, `StoryDrawer`, `KanbanArea` to `App.openElement`.

## Test Coverage
- Focused coverage: `StoryDetailsTab.tsx` 95 % statements.
- `packages/application/test/story-decisions.test.ts` (2), `packages/core/test/decision-register-ipc.test.ts` (1), `packages/ui/test/story-drawer.test.tsx` (2).
