---
id: US-243
title: Collapsible assistance panel in Specifications and Intent
status: done
size: M
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Quality check, refinement and trace stay at hand without permanently taking 22 rem from the document.

## Description
As a **spec author**, I want to **collapse the assistance panel to a narrow rail and open it when I need it** so that **the document is wide while help stays one click away**.

## Acceptance Criteria
- [x] AC-1: In Specifications and Intent the assistance panel is collapsed by default to a 48 px rail with icon buttons *Quality check*, *Refine with AI*, *Trace*, each with tooltip and count (open findings, trace links).
- [x] AC-2: A toggle *Show / Hide assistance* in the editor header and each rail icon open the panel; a rail icon opens it scrolled to its section.
- [x] AC-3: The open/closed state is stored per user (`specforge.assistPanel`), not per project, and survives a restart.
- [x] AC-4: Starting a quality check or refinement from elsewhere (next-step card, dashboard) opens the panel at that section.
- [x] AC-5: The rail and toggle are keyboard operable (Tab, Enter/Space) with visible focus; axe-core reports no violations in light and dark.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.11
- Related requirements: FR-196, NFR-044
- Intent decision: D53
- `ArtifactAiPanel` keeps its content; the intent layout `.intent-layout` gets the same rail component (`AssistRail`).

## Dependencies
- US-241

## Implementation Details
- `packages/ui/src/components/AssistRail.tsx` (new): 48 px rail with icon buttons *Quality check*, *Refine with AI*, *Trace* (tooltips, counts drawn with CSS `attr(data-count)` so the accessible name equals the visible label), header toggle *Show / Hide assistance*, `useAssistPanel()` stored per user in `specforge.assistPanel`.
- `SpecificationsArea.tsx`, `packages/ui/src/intent/IntentArea.tsx`: the assistance panel (`ArtifactAiPanel`, trace) collapsed by default, stays mounted for the counts; a rail icon opens it scrolled to its section; quality results for the open file (next-step card, dashboard) open it at the quality section.
- `packages/ui/src/styles/areas/specs.css`: rail and collapsed layout.

## Test Coverage
- Focused coverage: `AssistRail.tsx` 96 % statements.
- `packages/ui/test/assist-rail.test.tsx` — 5 tests (AC-1 – AC-4, Intent area); `intent-area.test.tsx` adapted.
- AC-5 axe light/dark: `tabbed-layouts.e2e.test.ts`.
