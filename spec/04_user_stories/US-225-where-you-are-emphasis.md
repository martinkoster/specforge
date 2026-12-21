---
id: US-225
title: Blue emphasis on where the user is
status: done
size: XS
epic: Light theme colour refresh (Release 4, D50)
---

## Business Value
A clear "you are here" across navigation, phases and tabs reduces orientation effort, especially when switching between areas and drawers.

## Description
As a **SpecForge user**, I want **the current area, phase step and tab marked in blue** so that **I always know where I am**.

## Acceptance Criteria
- [x] AC-1: The phase stepper shows the current step filled `--accent` with `--on-accent` text, done steps with the success icon and later steps neutral.
- [x] AC-2: Every tab list (story drawer, review, run panel, settings sections, the editor's *Rendered / Source* bar) marks the active tab with a 2 px `--accent` underline and `--accent-text`; inactive tabs stay `--text-muted`.
- [x] AC-3: Each page header shows at most one primary (`--accent`) action; the gallery lists the stepper and tab states, and axe-core passes there in both themes.

## Technical Notes
- Related design document: ui_design_concept.md §8.10 (group *Where you are*)
- Related requirements: FR-188, FR-080 (phase stepper)
- Styles in `shell.css` (`.phase-stepper`) and the shared tab styles; the active sidebar item is part of US-223.

## Dependencies
- US-222 Blue accent palette and teal info status in the tokens

## Implementation Details
- `shell.css`: current phase step `.phase-current` filled `--accent` with `--on-accent` text and icon.
- `packages/ui/src/styles/areas/executions.css`: `.tabs` / `.tab` are underline tabs (2 px `--accent` bottom border and `--accent-text` when selected); the review (`ReviewPanel.tsx`) and the feature page (`FeaturePage.tsx`) tab lists use them; `editor-tab` / `stage-section-tab` selected colour `--accent-text`.
- Decisions: the *Rendered / Source* tab bar sits at the bottom of the editor and keeps its top-edge marker (now `--accent-text`); "settings sections" are the skill-view tabs (the settings navigation has no tab state).
- Gallery region *Emphasis* (`ComponentGallery.tsx`) lists stepper and tab states.

## Test Coverage
- `packages/ui/test/colour-emphasis.test.tsx`, E2E `visual-refresh.e2e.test.ts` (current phase step accent, gallery axe light/dark) and `gallery.e2e.test.ts`.
