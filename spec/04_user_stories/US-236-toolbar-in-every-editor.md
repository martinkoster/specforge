---
id: US-236
title: Toolbar in every Markdown editor, also when narrow
status: done
size: S
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
The toolbar is available wherever Markdown is edited — artifacts, the intent workshop draft, story sections and skill texts — without crowding small editors.

## Description
As a **SpecForge user**, I want **the same toolbar in every Markdown editor, compact where space is small** so that **formatting works the same everywhere**.

## Acceptance Criteria
- [x] AC-1: The artifact editor (intent, specifications), the intent workshop draft editor, the story drawer's section editor and the skill text in Settings all show the toolbar when focused.
- [x] AC-2: Below 560 px editor width the groups after *Lists* move into a *More* (⋯) menu with the same labels, icons and disabled reasons; the menu is keyboard-operable.
- [x] AC-3: The story drawer's section editor offers only the groups that make sense inside one section (no *Section +*, no move section).
- [x] AC-4: Opening the drawer's section editor still meets NFR-042 (story drawer responsiveness) and the start chunk stays within the US-147 budget (toolbar code lives in the lazy Markdown chunk).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.9; c4_architecture.md ADR-040; use_cases.md UC-062 (2d – 2h); user_flows.md UF-30 (2a)
- Related requirements: FR-189, NFR-042
- `ResizeObserver` on the editor frame decides the compact layout.

## Dependencies
- US-228 Formatting toolbar with text formats

## Implementation Details
- The toolbar is part of `MarkdownDocumentEditor`; the hosts pass `path` (and kind): `ArtifactEditor`, `IntentWorkshop`, `SkillsSettings`, and the story drawer's `SectionEditor` (`toolbar="section" kind="story"`, no section tools).
- Below `COMPACT_TOOLBAR_WIDTH` (560 px, ResizeObserver) the groups after *Lists* move into *More formatting* (Radix menu, same labels/icons, disabled reasons as hints).
- `EditorToolsProvider` (`editor-tools.tsx`) in `App.tsx`; all toolbar code lives in the lazy Markdown chunk.

## Test Coverage
- `packages/ui/test/format-toolbar.test.tsx` (compact menu incl. a popover action, section variant), `bundle-split.test.ts` (start chunk within budget), E2E `formatting-toolbar.e2e.test.ts` (Specifications editor in the compact layout) and `story-drawer.e2e.test.ts` (NFR-042).
