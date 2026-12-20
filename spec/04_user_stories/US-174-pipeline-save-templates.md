---
id: US-174
title: Save the pipeline with diff preview and templates
status: done
size: S
epic: Pipeline editor and default (Release 4)
---

## Business Value
Every pipeline change is visible as a file change before it takes effect.

## Description
As a **developer**, I want to **preview the file diff, save, apply a template or reset** so that **I know exactly what changes in the repository**.

## Acceptance Criteria
- [x] AC-1: *Save* shows the diff of `.specforge/pipeline.yaml` and writes on confirmation; a stale hash reports a conflict with *Reload*.
- [x] AC-2: *Templates* offers *Design / Build / Test* and *Classic*; *Reset to template* restores one after a preview.
- [x] AC-3: Refusals of FR-145 (stages holding stories, template switch in flight) are shown with the stories listed and links to them.
- [x] AC-4: The project setup checklist (FR-122) gets the item *Pipeline* (done when valid; recommended *review once* for new projects) linking to the editor.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-26, spec/03_design/functional_design/use_cases.md#UC-055
- Related requirements: FR-139, FR-138, FR-145, FR-122
- Release: R4

## Dependencies
- US-173 Pipeline editor in the settings
- US-172 Pipeline changes with stories in flight
- US-132 Project setup checklist

## Implementation Details
- `packages/application/src/pipeline/pipeline-service.ts`: `preview(projectId, {pipeline} | {template})` → `{path, before (null: no file), after}` — the YAML that saving or the template writes; nothing is written.
- `packages/ipc-contract/src/contract.ts`: query `pipeline.preview`; setup checklist item id `pipeline` and target section `pipeline`. `packages/core/src/composition.ts`: handler, checklist input from `pipelines.get`.
- `packages/domain/src/project/setup-checklist.ts`: item *Pipeline* after *Check commands* — missing while the file is invalid (*n problems — new stage starts are blocked*, *Fix*), recommended for a project on the built-in Default pipeline without a file (*Design / Build / Test (built in) — review it once*, *Review*), otherwise done (template name); links to Settings → Pipeline.
- `packages/ui/src/settings/PipelineEditor.tsx`: *Save…* opens the dialog *Save the pipeline* with the unified diff of `.specforge/pipeline.yaml` (`DiffView`, *new file* / *no change*) and writes on *Save*; *Templates* menu (*Design / Build / Test*, *Classic (In Progress)*) opens *Reset to …* with the diff and *Reset to template* (`pipeline.applyTemplate` with the current hash). A conflict shows the message with *Reload* (discards the edits, reads the file again); refusals of stories in flight list each story as a link (*US-001 — removes Test*) via `onOpenStory`.
- Story links: `SettingsArea.onOpenStory` → `App` opens the board with `KanbanArea.initialStory` → `KanbanBoard.initialOpenStory` (drawer, `onStoryShown`).
- `packages/ui/src/styles/areas/pipeline.css`: refusal and preview styles.

## Test Coverage
- `packages/application/test/pipeline-service.test.ts` (+3), `packages/domain/test/setup-checklist.test.ts` (+3, item order updated), `packages/core/test/setup-checklist-ipc.test.ts` (pipeline item + preview through the real core), `packages/ui/test/pipeline-editor.test.tsx` (+4, save tests go through the preview), `packages/ui/test/kanban-board.test.tsx` (+1); E2E `packages/main/test/pipeline-editor.e2e.test.ts` saves through the preview with the keyboard and checks the dialog's contrast in light and dark.
- Coverage (lines): `pipeline-service.ts` 98.8 %, `PipelineEditor.tsx` 88.7 %, `setup-checklist.ts` 100 %.
