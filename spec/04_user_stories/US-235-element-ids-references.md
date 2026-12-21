---
id: US-235
title: Next element ID and element references
status: done
size: M
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
IDs must never be reused and references must point to real elements; the editor can guarantee both instead of the user searching files.

## Description
As a **SpecForge user**, I want **to insert the next free element ID and to search for an element to reference** so that **IDs stay unique and traceability links stay valid**.

## Acceptance Criteria
- [x] AC-1: `elements.nextId({projectId, prefix})` returns the highest number of the prefix across all indexed artifacts (deprecated elements included) plus one, zero-padded like the existing IDs (unit tests: FR-188 → FR-189; gaps are not reused).
- [x] AC-2: *Next ID* derives the prefix from the context at the cursor (the nearest ID-bearing heading or list item above, or the document kind: requirements → FR, use cases → UC, …) and inserts the ID; inside a story's acceptance criteria it inserts the next `AC-n` of that story.
- [x] AC-3: `elements.search({projectId, query, limit})` finds elements by id or title (FTS5); *Reference* opens a search popover (keyboard: type, ↑/↓, Enter) and inserts the chosen ID at the cursor.
- [x] AC-4: Both buttons are disabled with the reason when no prefix can be derived or the project has no index yet.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.9; c4_architecture.md ADR-040; use_cases.md UC-062 (2d – 2h); user_flows.md UF-30 (2a)
- Related requirements: FR-193
- Index element table from the indexer (`IndexRepository`); no new migration expected — add an FTS5 table only if the existing search cannot cover titles.

## Dependencies
- US-228 Formatting toolbar with text formats

## Implementation Details
- `nextElementId` / `searchElements` in `application/src/specs/editor-tools.ts`; queries `elements.nextId` (highest number of the prefix across the index, deprecated included, zero-padded) and `elements.search` (id or title).
- `packages/ui/src/markdown/element-ids.ts` (new): `idPrefixAt` (nearest ID-bearing block above, else file name or kind), `nextLocalId` for `AC-n` inside a story; *Next ID* and the *Reference* popover (combobox/listbox, ↑/↓, Enter) in `FormatToolbar.tsx`.
- Deviation from AC-3: the search runs over the element table in memory instead of FTS5 (no migration; the element index is small and already loaded per query).

## Test Coverage
- `packages/application/test/editor-tools.test.ts` (FR-188 → FR-189, gaps not reused), `packages/ui/test/element-ids.test.ts` (4), `packages/ui/test/format-toolbar.test.tsx` (Next ID project + local, Reference keyboard, reasons), `editor-tools-ipc.test.ts`, E2E (FR-003 and a reference to FR-002).
