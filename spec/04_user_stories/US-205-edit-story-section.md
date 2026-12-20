---
id: US-205
title: Edit a story section in the drawer
status: done
size: M
epic: Story details on the board (Release 4)
---

## Business Value
Small corrections to a story are made in place, one section at a time, with diffs that stay one section wide.

## Description
As a **developer**, I want **to edit a single section or the title of a Backlog or Ready story inline in the drawer** so that **I can correct a story without opening the whole file**.

## Acceptance Criteria
- [x] AC-1: Pure domain `replaceSection(markdown, sectionId, body)` and `replaceTitle` change only the lines of that section's body (or the `title` key / `#` title line) and keep line endings and every other byte; property tests over generated stories.
- [x] AC-2: Core command `stories.saveSection {projectId, storyId, sectionId | 'title', body, expectedHash}` writes atomically, returns `{ok, hash}`, or the conflict of FR-012 when the file changed; it is refused with the reason unless the story is in Backlog or Ready.
- [x] AC-3: In *Details*, hover/focus on a section shows a pencil button; click or Enter opens the inline `MarkdownDocumentEditor` (rendered by default, *Source* tab; D49) with *Save* (Ctrl/Cmd+Enter) and *Cancel* (Esc); the title in the header is edited the same way; a conflict opens the conflict dialog.
- [x] AC-4: A manual save keeps the approval and board status; for an approved story that gains new scope the FR-114 suggestion (*Create feature* / *Save anyway* / *Cancel*) appears.
- [x] AC-5: `git diff` after editing AC-2 of an imported Ready story shows only lines of its acceptance-criteria section (NFR-041 style fidelity).

## Technical Notes
- Related design document: ADR-038 (1)/(2), use_cases.md#UC-061 steps 3–4, ui_design_concept.md §8.8 Sections
- Related requirements: FR-177, FR-012, FR-114, FR-183
- Reuse `MarkdownDocumentEditor` (US-216; D49 rendered editing with the block-level splice) and `ConflictDialog`; `addedScope` from `@specforge/domain` for the scope hint.
- Intent decision: D48 (2)/(4)
- Release: R4

## Dependencies
- US-204 Story content in the Details tab
- US-216 Markdown document editor with Rendered and Source tabs

## Implementation Details
- `packages/domain/src/story/sections.ts`: `replaceSection` (keeps the blank-line framing, file line endings, every other byte) and `replaceTitle` (front-matter `title:` and the `#` title line).
- `packages/application/src/stories/story-details.ts`: `saveSection(projectId, storyId, sectionId | 'title', body, expectedHash)` — refused for non-editable stories and unknown sections, conflicts passed through (`ConflictDialog`), history recorded before/after the write.
- IPC command `stories.saveSection` (ok + hash | conflict | reason).
- `packages/ui/src/board/StoryDetailsTab.tsx` `SectionEditor`: the pencil opens the rendered Markdown editor (D49) with Save / Cancel, Ctrl/Cmd+Enter saves; unsaved dot; the title is edited inline. An approved story whose edit adds scope asks *Create feature / Save anyway / Cancel* (FR-114, `addedScope`).
- `packages/ui/src/markdown/MarkdownDocumentEditor.tsx`: `controller` prop with `flush()` — a save right after typing takes the edits Milkdown's debounce still holds (found by the US-213 E2E: Ctrl+Enter directly after typing saved the old text).

## Test Coverage
- Coverage (lines): `sections.ts` 100 %, `story-details.ts` 95 %, `StoryDrawer.tsx` 81 %.
- Tests: `packages/domain/test/story-sections.test.ts` (4 incl. a property test), `packages/application/test/story-details.test.ts` (3), `packages/core/test/story-details-ipc.test.ts` (1), `packages/ui/test/story-drawer.test.tsx` (3), `packages/ui/test/markdown-document-editor.test.tsx` (1, `flush()`), E2E `story-drawer.e2e.test.ts` (section edit by keyboard, `git diff`).
