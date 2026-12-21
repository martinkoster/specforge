---
id: US-248
title: Decisions tab: register with filters, search and open at heading
status: done
size: M
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Architecture and product decisions are visible in one place and reachable in one click (D53).

## Description
As an **architect**, I want to **browse all ADRs and intent decisions with filters and open one at its heading** so that **I can check what was decided and why**.

## Acceptance Criteria
- [x] AC-1: The *Decisions* tab of Specifications shows the register: ID (mono), title, status badge (icon + text), date and file, with filter chips for type (*ADR*, *Intent*) and status (*Proposed*, *Accepted*, *Deprecated*, *Superseded*) including counts, and a search over ID and title.
- [x] AC-2: Choosing an entry opens its file in the editor below the register scrolled to the heading (or table row) with a short highlight (static with reduced motion).
- [x] AC-3: A proposed ADR shows *Review in decision review*, which opens the decision review at that item; the register never changes a status itself.
- [x] AC-4: Without decisions the tab shows the empty state *No decisions recorded yet — New ADR*; the register reloads when the index changes (external edits).
- [x] AC-5: The register is operable by keyboard only (chips with `aria-pressed`, rows with Enter) and passes axe-core in light and dark.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.12; functional_design/use_cases.md UC-063
- Related requirements: FR-200, NFR-044
- Intent decision: D53
- Open at heading via a shared route `openElement({id, path, line})` used by US-251 too; rendered view scrolls to the block of the line (existing *go to line*).

## Dependencies
- US-241
- US-247

## Implementation Details
- `packages/ui/src/specs/DecisionRegister.tsx` (new): table of ID (mono), title, status badge (icon + text), date, file; filter chips type/status with `aria-pressed` and counts (`ADR (2)`), search over ID and title; rows open on click/Enter; *Review in decision review* for proposed ADRs.
- `SpecificationsArea.tsx`: *Decisions* tab shows the register above the editor; opening scrolls to the heading line with a short highlight (static with reduced motion); empty state *No decisions recorded yet — New ADR*; reloads on `project.changed`.

## Test Coverage
- Focused coverage: `DecisionRegister.tsx` 100 % statements.
- `packages/ui/test/specifications-tabs.test.tsx` (US-248 blocks, 5 tests).
- AC-5 axe light/dark: `tabbed-layouts.e2e.test.ts`.
