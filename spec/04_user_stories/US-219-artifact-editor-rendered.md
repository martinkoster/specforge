---
id: US-219
title: Intent and specifications edited in the rendered view
status: done
size: S
epic: Rendered Markdown editing (Release 4)
---

## Business Value
The Intent and Specifications areas get the full width for documents instead of a split view.

## Description
As a **user**, I want **the artifact editor to use the rendered editor instead of source and preview side by side** so that **I have more room to read and edit specifications**.

## Acceptance Criteria
- [x] AC-1: `ArtifactEditor` replaces its `.split` layout with `MarkdownDocumentEditor` (reading width max 860 px, centred); save, conflict dialog, approval, *History*, *Compare with baseline*, the FR-114 scope hint and quality-finding jumps work as before.
- [x] AC-2: The Intent area and the Specifications area use it, and the intent workshop's *Edit* replaces its textarea with `MarkdownDocumentEditor`; existing UI and E2E tests are updated to the rendered view (source assertions switch to the *Source* tab).
- [x] AC-3: Editing one acceptance criterion of a story in the Specifications area and saving changes only that line on disk (E2E).

## Technical Notes
- Related design document: ui_design_concept.md §8.9, use_cases.md#UC-062
- Related requirements: FR-183, FR-184, FR-012
- Intent decision: D49 (1)
- Release: R4

## Dependencies
- US-216 Markdown document editor with Rendered and Source tabs
- US-218 Properties bar for front matter

## Implementation Details
- `packages/ui/src/specs/ArtifactEditor.tsx`: the `.split` editor/preview layout is replaced by `MarkdownDocumentEditor` inside `.artifact-document` (max 860 px, centred; `styles/areas/specs.css`); save, Ctrl+S, conflict dialog, approval, *History*, *Compare with baseline*, FR-114 scope hint and finding jumps unchanged; new props `onOpenElement`, `onRenderedReady`.
- `packages/ui/src/intent/IntentWorkshop.tsx`: the draft's *Edit* uses `MarkdownDocumentEditor` (label *Intent draft*) instead of a textarea.
- Splice refinement for AC-3 (`block-splice.ts`): changed blocks between the same unchanged neighbours are paired in order; a changed table or list is spliced row by row / item by item (`spliceInside`; same column count, alignment, list kind) — editing one cell or ticking one task changes only that line.
- Tests updated to the rendered view: `artifact-editor.test.tsx`, `approval.test.tsx`, `app.test.tsx`, `intent-workshop.test.tsx`, E2E `setup-and-specs.e2e.test.ts` and `direct-edit-scope.e2e.test.ts` (source assertions switch to the *Source* tab).

## Test Coverage
- `packages/ui/test/artifact-editor.test.tsx` (13 tests incl. rendered view and a rendered edit that changes only its line), `packages/ui/test/block-splice.test.ts` (5 new tests for row/item splicing), AC-3 in E2E `packages/main/test/rendered-editing.e2e.test.ts` (`git diff` shows exactly the edited paragraph and table row). Coverage: ArtifactEditor.tsx 80.6 %, block-splice.ts 96 % statements.
