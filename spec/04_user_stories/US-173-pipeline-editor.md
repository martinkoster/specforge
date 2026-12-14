---
id: US-173
title: Pipeline editor in the settings
status: done
size: M
epic: Pipeline editor and default (Release 4)
---

## Business Value
Users shape their workflow visually instead of editing YAML.

## Description
As a **developer**, I want to **edit the project's stages and transitions in a visual editor** so that **the pipeline fits how my team works**.

## Acceptance Criteria
- [x] AC-1: Settings → Project → Pipeline shows the flow: fixed states muted, stage cards, arrows labelled with gate and skill; selecting a stage or arrow opens its side panel.
- [x] AC-2: Add, rename, describe, reorder (drag and keyboard) and remove stages; per transition choose skill (effective stage skills with source, *Open skill*, *Create skill*), gate, write scope and optional max duration.
- [x] AC-3: Validation runs live and shows issues at the affected stage; the first stage offers no *automatic* gate.
- [x] AC-4: Fully keyboard-operable (UF-26 without a mouse); contrast passes in light and dark.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8 (pipeline editor), spec/03_design/functional_design/user_flows.md#UF-26, spec/03_design/functional_design/use_cases.md#UC-055
- Related requirements: FR-139
- Release: R4
- `SettingsArea.initialSection = 'pipeline'`.

## Dependencies
- US-165 Load, watch and save the project pipeline
- US-155 Stage skills: artifact type `stage`, design-story and test

## Implementation Details
- `packages/ui/src/settings/PipelineEditor.tsx` (new): section *Pipeline* in Settings (own nav entry after *Skills*, `#settings-pipeline`, so `SettingsArea.initialSection = 'pipeline'` scrolls to it). Header with the template tag (*Design / Build / Test*, *Classic*, *Custom*), *Valid* / *n problems*, *Discard changes* and *Save* (disabled while unchanged or invalid). A callout names the built-in pipeline while no file exists. Flow `ol` *Pipeline flow*: muted fixed states Backlog, Ready, Review, Done; stage cards (dnd-kit `useSortable`, number, name, skill · source, *Read only* / *Code*, *Invalid* marker); arrows labelled with gate and skill (first stage *You start it*), each with a *+* (*Add stage before X* / *after X*). Keyboard: Alt+←/→ moves the focused stage (focus kept), Delete removes it, both announced in a live region. Side panel *Stage X*: name, description, *Transition into X* with skill select (stage + implementation skills with source and description), *Open skill* (jumps to Settings → Skills and opens it), *Create skill…* (`skills.createStage`), rules/DoD/checks summary (`skills.get`), gate (the first stage has no automatic gate, with the reason), write scope (with the skill's hint) and an optional max duration in minutes (stored as `maxDurationS`), *Remove stage*.
- `packages/ui/src/settings/pipeline-model.ts` (new): pure draft operations — `addStage`, `renameStage` (unsaved stages take their id from the name, unique), `moveStage`, `reorderOnDrop`, `removeStage` (a new first stage gets the human gate), `stageIssues` (validation issues per stage index and field).
- Live validation: `pipeline.validate` on every draft change (latest request wins); issues are shown at the stage card and the side-panel fields. The editor reloads on `pipeline.changed` while there are no unsaved edits and reloads the skill list on `skills.changed`.
- `packages/ui/src/settings/SettingsArea.tsx`, `SkillsSettings.tsx` (`openRequest` prop for *Open skill*), `packages/ui/src/styles/areas/pipeline.css` (new), `styles/index.css`.
- `packages/application/src/skills/skills.ts` (`EffectiveSkill.description`, not part of the content hash), `skill-service.ts` (`SkillSummary.description` / `writeScope`), `packages/ipc-contract/src/contract.ts` (`skills.list` rows).
- Deviations: the editor is its own settings section *Pipeline* rather than a sub-page of *Project*. *Save* writes the file directly with `pipeline.save` and shows refusals (invalid, conflict, stories in flight) as messages — the diff preview and template switch belong to US-174. Drag reorder uses the pointer sensor only; the keyboard path is Alt+←/→.

## Test Coverage
- `packages/ui/test/pipeline-model.test.ts` (6), `packages/ui/test/pipeline-editor.test.tsx` (10), `packages/ui/test/settings-pipeline.test.tsx` (1), `packages/ui/test/stage-skills-settings.test.tsx` (+1), `packages/application/test/stage-skills.test.ts` (+1), E2E `packages/main/test/pipeline-editor.e2e.test.ts` (keyboard-only UF-26: add *Security review* between Build and Test, skill *test*, automatic gate, save, the board shows the column; axe contrast light and dark on `.pipeline-editor`); `accessibility.e2e.test.ts` still passes.
- Coverage (lines): `pipeline-model.ts` 100 %, `PipelineEditor.tsx` 87.3 %.
