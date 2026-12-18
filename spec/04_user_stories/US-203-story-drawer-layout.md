---
id: US-203
title: Resizable story drawer with header and tabs
status: done
size: M
epic: Story details on the board (Release 4)
---

## Business Value
Stories become readable where they are planned: a wider, resizable drawer with a clear header and tabs gives room for the story's content without losing the board.

## Description
As a **developer**, I want **a JIRA-style story drawer that slides in wider, can be resized and groups its content in tabs** so that **I can read and work on a story next to the board**.

## Acceptance Criteria
- [x] AC-1: Clicking a card (or Enter on it) slides the drawer in from the right at 640 px by default; the board stays usable and clicking another card switches the drawer to that story.
- [x] AC-2: The left edge is a focusable resize handle (`role="separator"` with `aria-valuenow`): dragging or ←/→ (16 px steps), Home/End resize between 480 px and 75 % of the window; the width is stored in `localStorage` (`specforge.storyDrawer.width`) and used again after a restart.
- [x] AC-3: The sticky header shows the story id, title, status badge (with stage and sub-state), approval badge and an action bar (*AI ▾* placeholder, *Close*); Esc closes the drawer.
- [x] AC-4: The body has the tabs *Details*, *Activity* and *Trace*: today's content moves into them — properties, dependency editor and Blocked marker → *Details*; queue position, stage timeline and review → *Activity*; trace panel and rejected branches → *Trace*.
- [x] AC-5: Stories in Review open on *Activity*, all others on *Details*; the slide-in has no animation under reduced motion.

## Technical Notes
- Related design document: ui_design_concept.md §8.8, user_flows.md#UF-29 steps 1/9, ADR-038 (6)
- Related requirements: FR-176, FR-019, NFR-042
- Reuse `components/Drawer` (non-modal Radix dialog) with a width prop; extract the drawer content into a `StoryView` component that US-212 also renders full-page.
- Intent decision: D48 (1)
- Release: R4

## Dependencies
- None (extends the existing story drawer of US-038, US-034, US-043 and US-171, all done)

## Implementation Details
- `packages/ui/src/board/StoryDrawer.tsx` (rewritten): JIRA-style drawer at 640 px (`DRAWER_DEFAULT_WIDTH`), resize separator (`role="separator"`, ←/→ 16 px, Home/End, pointer drag, min 480 px, max 75 % of the window, stored per machine in `localStorage` `specforge.storyDrawer.width`), header badges (column · stage · sub-state, approval), *Maximize*/*Restore* (`aria-pressed`), tabs *Details* / *Activity* / *Trace* (arrow keys; a story in Review opens on *Activity*); the width is set via CSSOM on a callback ref (Radix mounts the portal content after the first layout effect, CSP forbids inline styles).
- `packages/ui/src/components/Drawer.tsx`: new props `headerActions`, `onEscapeKeyDown`, `onCloseClick`, `contentRef`, `edge`.
- `packages/ui/src/board/KanbanBoard.tsx`, `KanbanArea.tsx`, `App.tsx`: the board passes the core session, project, *Open in Specifications*, the feature wizard and (US-211) *Ask in chat* / pending decisions to the drawer.
- `packages/ui/src/styles/areas/kanban.css`: story drawer block (`.story-drawer`, `.story-full`, `.drawer-resize`, `.story-view`, `.story-header`, `.story-tabs`, `.story-panel`).
- Existing board tests switch tabs explicitly (`kanban-board`, `kanban-dependencies`, `kanban-pipeline`).

## Test Coverage
- Coverage (lines): `StoryDrawer.tsx` 81 %, `Drawer.tsx` 100 %.
- Tests: `packages/ui/test/story-drawer.test.tsx` (US-203: 3 tests), board tests adapted to the tabs (`kanban-board`, `kanban-dependencies`, `kanban-pipeline`, `board-design`, `plan-view`); E2E `packages/main/test/story-drawer.e2e.test.ts` (resize and tabs by keyboard).
