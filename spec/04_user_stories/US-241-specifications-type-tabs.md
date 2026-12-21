---
id: US-241
title: Specifications: one tab per specification type
status: done
size: M
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
The Markdown editor gets the full width of the page because the 16 rem artifact list goes away (D53).

## Description
As a **spec author**, I want to **choose the specification type with tabs above the document** so that **the editor has room for the document**.

## Acceptance Criteria
- [x] AC-1: The Specifications area shows tabs *Requirements* · *Design* · *Epics & Stories* · *Test concepts* · *Decisions* · *Supporting files* (the last only when the project has supporting files) with file counts and a draft marker; `ArtifactList` on the left is removed.
- [x] AC-2: A type without files is greyed out with the reason in its tooltip and, where one exists, the creating action in the tab panel (e.g. *No test concepts yet — Generate test concepts*).
- [x] AC-3: The *Generate* panel renders in the tab of the phase it produces and the *Epics* panel in *Epics & Stories*; both no longer sit above the whole area.
- [x] AC-4: The chosen tab and file are remembered per project; links from the dashboard, phase stepper, trace panel and search (`SpecificationsArea` props / navigation target `{path, line?}`) open the matching tab and file.
- [x] AC-5: The document column uses the content width with the 860 px reading width centred (`.specifications-layout` without the list column).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.11; functional_design/user_flows.md UF-31
- Related requirements: FR-194, NFR-044
- Intent decision: D53
- `SpecificationsArea.tsx` today: grid `16rem minmax(0,1fr) 22rem`; group files by kind with the existing `ArtifactList` grouping logic (move it into a pure helper `groupArtifacts`). The *Decisions* tab content comes from US-248 — until then it shows the ADR files of the design group.

## Dependencies
- US-240

## Implementation Details
- `packages/ui/src/specs/spec-tabs.ts` (new): pure grouping of the artifact list into the types *Requirements*, *Design*, *Epics & Stories*, *Test concepts*, *Decisions*, *Supporting files* plus *Intent & other* (files outside these groups), counts, draft flags, the tab of a path.
- `packages/ui/src/specs/SpecificationsArea.tsx` (rewritten): `AreaTabs` per type with counts and draft markers, the remembered tab + file per project (`specforge.specTab.<projectId>`), the *Generate* panel in the tab of its phase (collapsed when the tab has files), the *Epics* panel only in *Epics & Stories*, requests `{path, line?}` open the matching tab.
- `packages/ui/src/specs/ArtifactList.tsx` removed; `specs.css` without the list column (`.specifications-layout` centres the 860 px reading width).
- Deviation: an additional *Intent & other* tab collects files that belong to no type, so nothing becomes unreachable after the list was removed.

## Test Coverage
- Focused coverage: `SpecificationsArea.tsx` 85 %, `spec-tabs.ts` 96 % statements.
- `packages/ui/test/specifications-tabs.test.tsx` (US-241 block, 5 tests), `packages/ui/test/spec-tabs.test.ts` (5 tests); existing Specifications tests adapted (`specifications-area`, `specs-design`, `spec-root`).
- E2E: `tabbed-layouts.e2e.test.ts` AC-1 (≥ 860 px), plus the adapted journeys using `openSpecTab` / `openSpecFile` / `generateSpec` in `packages/main/test/e2e-support.ts`.
