---
id: US-244
title: Settings as tabs
status: done
size: M
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Settings shows one section at a time instead of a long page, so each section is easier to find and read.

## Description
As a **SpecForge user**, I want to **see Settings as tabs with one section at a time** so that **I find a setting without scrolling a long page**.

## Acceptance Criteria
- [x] AC-1: Settings shows `AreaTabs` with the existing sections (Environment, Appearance, Agent, Approval rules, Project, Skills, Pipeline, Specification mapping … — only those that exist) and one visible panel; `SettingsNav` and the anchor scrolling are removed.
- [x] AC-2: Deep links keep working: the fragment `#settings-<section>`, `SettingsArea.initialSection`, the setup checklist and the Skills editor's *Open skill* request open the matching tab; switching a tab updates the fragment.
- [x] AC-3: A section with unsaved changes (Pipeline editor, Mapping editor, skill editor) asks before another tab opens.
- [x] AC-4: Existing Settings E2E tests (pipeline editor, mapping, skills) pass with the tab navigation.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.11; functional_design/user_flows.md UF-31
- Related requirements: FR-197
- Intent decision: D53
- `SettingsArea.tsx` / `SettingsNav` (`scrollToSection`); keep the section ids as tab ids.

## Dependencies
- US-240

## Implementation Details
- `packages/ui/src/settings/SettingsArea.tsx` (rewritten): `AreaTabs` *Settings sections* (Environment, Appearance, Agent, Project, Specification mapping, Skills, Pipeline, Execution, Approval rules); containers `settings-<id>` always rendered, one visible; `SettingsNav` and the anchor scrolling removed; `initialSection`, the fragment `#settings-<id>` and the Skills *Open skill* request open the tab; switching updates the fragment via `history.replaceState`.
- Dirty guard: `PipelineEditor` and `MappingEditor` report `onDirtyChange`; switching away asks *Discard changes?* (*Keep editing* / *Discard*).
- `packages/ui/src/styles/areas/settings.css`: navigation rules removed.
- Deviation: the skill editor saves explicitly per skill and does not report a dirty state yet, so the guard covers the Pipeline and Mapping editors.

## Test Coverage
- Focused coverage: `SettingsArea.tsx` 86 % statements.
- `packages/ui/test/settings-tabs.test.tsx` — 3 tests (AC-1 – AC-3); adapted: `settings-section`, `settings-pipeline`, `executions-design`, `app.test.tsx`.
- AC-4: `pipeline-editor.e2e.test.ts` (tablist + ArrowRight), `spec-import.e2e.test.ts` (mapping), `r3-journeys.e2e.test.ts` (skills) pass.
