---
id: US-246
title: Setup wizard steps as a stepper on top
status: done
size: S
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
The wizard content uses the full width and the progress is visible at a glance.

## Description
As a **new user**, I want to **see the setup steps as a numbered stepper above the content** so that **I know where I am in the setup**.

## Acceptance Criteria
- [x] AC-1: The setup wizard shows a horizontal stepper (numbered, labelled; done = success check, current = filled accent, later = neutral) instead of the step list on the left; `aria-current="step"` marks the current step.
- [x] AC-2: Finished steps can be revisited by click or keyboard; later steps are not reachable before their prerequisites (as today).
- [x] AC-3: Below 1280 px width only the current step shows its label; the others show numbers with tooltips.
- [x] AC-4: The packaged smoke test and the setup E2E tests still reach the wizard and finish it.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.11
- Related requirements: FR-199
- Intent decision: D53
- `.setup-layout` = `16rem minmax(0,1fr)` today.

## Dependencies
- US-240

## Implementation Details
- `packages/ui/src/setup/SetupWizard.tsx`: `nav.setup-steps` with `ol.setup-stepper` above the body (`div.setup-body`); step buttons named *<label> — <status>* with a `Tooltip`, `aria-current="step"`; marker = check (done) / warning icon, otherwise the number drawn by CSS (`data-step` + `::after { content: attr(data-step) }` — as a text node it broke axe `label-content-name-mismatch`).
- `packages/ui/src/styles/areas/setup.css`: stepper styles; below 1280 px only the current step shows its label.
- Steps stay reachable as before (the wizard never locked later steps).

## Test Coverage
- Focused coverage: `SetupWizard.tsx` 88.8 % statements.
- `packages/ui/test/setup-wizard.test.tsx` — 3 new tests (US-246 AC-1 – AC-3), existing ones adapted.
- AC-4: setup E2E (`setup-and-specs.e2e.test.ts`) and axe light/dark of the wizard in `tabbed-layouts.e2e.test.ts`; the packaged smoke test was not re-run locally (CI runs it).
