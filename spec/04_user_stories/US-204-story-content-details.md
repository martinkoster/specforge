---
id: US-204
title: Story content in the Details tab
status: done
size: M
epic: Story details on the board (Release 4)
---

## Business Value
The developer sees the description, acceptance criteria and notes of a story without leaving the board.

## Description
As a **developer**, I want **the drawer's Details tab to show the story's content rendered from its sections** so that **I know exactly what a story asks for while planning the board**.

## Acceptance Criteria
- [x] AC-1: Pure domain `storySections(markdown)` returns the body's sections in file order (`id`, `heading`, `level`, `body`); ids are stable when other sections change; front matter and the blockers section handling (FR-161) are unaffected; property tests cover CRLF, missing headings, nested headings and code fences containing `#`.
- [x] AC-2: Core query `stories.details {projectId, storyId}` returns path, file hash, title, sections, properties (size, epic or epic name, requirements/design links, dependencies, Blocked marker), `supersededBy`, `splitFrom`, `editable` (null or the reason) and per AI action null or the reason it is unavailable.
- [x] AC-3: *Details* renders the properties as a definition list and each section with its own heading (imported stories keep their headings, e.g. *Akzeptanzkriterien*); acceptance-criteria lists render as read-only checklists with their check state.
- [x] AC-4: The tab reloads when the story file changes (watcher event) and shows a skeleton while loading.
- [x] AC-5: A story file that cannot be read shows an error callout with *Open in Specifications*.

## Technical Notes
- Related design document: ADR-038 (1), service_design.md#BoardService (Story details), data_model.md §1.3
- Related requirements: FR-176, NFR-042
- Reuse `MarkdownPreview` for section bodies.
- Intent decision: D48 (1)/(2)
- Release: R4

## Dependencies
- US-203 Resizable story drawer with header and tabs

## Implementation Details
- `packages/domain/src/story/sections.ts`: `storySections` (flat heading list, fenced code ignored, intro section `intro`, slug ids with `-2` suffixes).
- `packages/application/src/stories/story-details.ts`: `StoryDetailsService.details()` — path, hash, title, status, approval, sections, properties (size, epic or epic name, requirements, design, depends on, related, blocked), split links, editability, AI action reasons, `readError` for an unreadable file.
- `packages/ipc-contract/src/contract.ts`: `StoryDetails`, query `stories.details`; `packages/core/src/composition.ts` wires the service.
- `packages/ui/src/board/StoryDetailsTab.tsx`: properties as a definition list, each section under its own heading rendered with `MarkdownPreview` (read-only checklists), skeleton while loading, error callout with *Open in Specifications*; the drawer reloads the details with every board reload (watcher changes, AC-4); renderer measure `specforge:story-drawer:details` (`DETAILS_READY_MEASURE`).

## Test Coverage
- Coverage (lines): `sections.ts` 100 %, `story-details.ts` 95 %, `StoryDetailsTab.tsx` 100 %.
- Tests: `packages/domain/test/story-sections.test.ts` (3 for `storySections`, incl. a property test), `packages/application/test/story-details.test.ts` (4), `packages/core/test/story-details-ipc.test.ts` (1, shared with US-205/206), `packages/ui/test/story-drawer.test.tsx` (2).
