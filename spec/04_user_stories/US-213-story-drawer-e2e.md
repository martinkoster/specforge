---
id: US-213
title: Story drawer end to end and accessibility
status: done
size: S
epic: Story details on the board (Release 4)
---

## Business Value
The story drawer works as one journey on all three operating systems, fast and without a mouse.

## Description
As a **product owner**, I want **the story-drawer journeys covered end to end with timing and accessibility checks** so that **D48 ships reliably**.

## Acceptance Criteria
- [x] AC-1: E2E `packages/main/test/story-drawer.e2e.test.ts` (scripted test agent): open a Ready story, edit an acceptance criterion (only that section changes on disk), refine with AI → *Keep* → confirmation → story Draft in Backlog, AI review → *Apply fix*, split a `split` story → parts in Backlog and dependents rewired, *Ask in chat* opens a thread with the story attached, maximize/restore.
- [x] AC-2: Keyboard only: resize with ←/→, switch tabs, edit/save/cancel a section, open the AI menu and *Maximize* without the mouse.
- [x] AC-3: On the NFR-013 project (200 stories) the drawer shows the rendered Details within 300 ms after the click (95th percentile of 20 opens, `performance` marks in the renderer).
- [x] AC-4: axe-core reports no violations in the drawer and the full view, light and dark (`color-contrast` included).

## Technical Notes
- Related design document: technical_decisions.md NFR-042 row
- Related requirements: NFR-042, FR-176 – FR-182
- Use `launch()` / `createProject` from `e2e-support.ts`.
- Intent decision: D48
- Release: R4

## Dependencies
- US-205 Edit a story section in the drawer
- US-206 Read-only states and unsaved edits in the drawer
- US-207 Refine a story with AI from the drawer
- US-208 AI review of a story from the drawer
- US-210 Split a story in the drawer
- US-211 Ask the chat about a story
- US-212 Full view of a story

## Implementation Details
- `packages/main/test/story-drawer.e2e.test.ts` (new): 200-story git project opened with the scripted test agent; 20 drawer opens (p95 of `specforge:story-drawer:details` measured 74 ms, budget 300 ms); keyboard-only resize, tab switch, section edit + Ctrl+Enter (`git diff` shows only the edited line); Refine with AI → *Keep* → *Back to Backlog* → story Draft in Backlog; AI review → *Apply fix* → *Fix applied*; Split → US-201/US-202 in Backlog, US-003 off the board, dependent rewired; axe-core (WCAG A/AA incl. contrast) in the drawer and the full view, light and dark; *Maximize* / Esc restore; *Ask in chat* → thread with the story attached and the message field focused.
- Fixes found by it: section saves flush the rendered editor first (`MarkdownDocumentController.flush`), read-only task checkboxes in `MarkdownPreview` are named *Open task* / *Completed task*, the run row offers *Awaiting permission — review*.

## Test Coverage
- E2E `packages/main/test/story-drawer.e2e.test.ts` (1 journey test; NFR-042 measured p95 74 ms for 20 opens on 200 stories), plus `packages/ui/test/story-drawer.test.tsx` (1, named task checkboxes) and `packages/ui/test/markdown-document-editor.test.tsx` (1, flush).
