---
id: US-182
title: Edit the specification mapping in the settings
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
The mapping can be corrected after the import when the team's layout or vocabulary changes.

## Description
As a **developer**, I want to **edit the specification mapping of an open project with a live preview** so that **I can fix how SpecForge reads my files without editing YAML by hand**.

## Acceptance Criteria
- [x] AC-1: Settings → Project → *Specification mapping* lists the artifact patterns (ordered, add / remove / reorder), supporting-file patterns, the status mapping (foreign value → column, Blocked option, optional write-back value), the section headings and the approval defaults.
- [x] AC-2: A live preview (`mapping.preview`) shows files per kind, unmatched files and stories per column for the unsaved draft; validation issues appear at the fields.
- [x] AC-3: *Save* writes `.specforge/mapping.yaml` with optimistic concurrency (conflict → *Reload*), re-indexes the project and emits `mapping.changed`; the board and Specifications reload.
- [x] AC-4: *Reset to standard layout* removes the file after confirmation; an external edit of the file is picked up by the watcher.
- [x] AC-5: Keyboard operable; contrast check in light and dark.

## Technical Notes
- Related design document: service_design.md#SpecificationMappingService, use_cases.md#UC-060 step 7
- Related requirements: FR-154, FR-155, FR-156
- Intent decision: D43
- Release: R4

## Dependencies
- US-178 Index specification files through the mapping
- US-016 Configure project settings

## Implementation Details
- `packages/application/src/indexing/mapping-settings.ts` — `MappingSettingsService`: `get` (file mapping or null, `source` file/none, hash, validity, issues, `standard`), `save` (validated by `mappingFromDocument`, `writeAtomic` with `expectedHash`, conflict → `kind: 'conflict'`), `reset` (removes the file after the same hash check); both re-index the whole project and notify.
- `packages/ipc-contract/src/contract.ts` — queries `mapping.get`, `mapping.previewProject {projectId, mapping}` (live preview of a draft, or its issues); commands `mapping.save`, `mapping.reset`; event `mapping.changed`.
- `packages/core/src/composition.ts` — the service (re-index through the open project's indexer), handlers, `mapping.changed` also after a watcher change of the file (the watcher re-indexes since US-178); `projectChanged` makes the board and Specifications reload.
- `packages/ui/src/settings/MappingEditor.tsx` — section *Specification mapping* (`#settings-mapping`): ordered patterns with kind, ↑/↓ and Remove, supporting patterns, status values with column (incl. *Backlog + Blocked*) and *Value written for <column>*, section headings, approval defaults per kind, debounced live preview (shared lines from `projects/import-format.ts`), issues next to their fields (`aria-invalid`) or as a list, *Save* (conflict → *Reload*), *Reset to standard layout* with confirmation, reload on `mapping.changed` without unsaved edits; `SettingsArea.tsx`, `settings.css`.
- Deviation (also in FR-154 / data model): without a mapping file SpecForge reads front matter only, as before Release 4; the standard layout is the starting point of a new mapping, so *Reset* removes the file.
- `packages/ui/src/App.tsx` — the adopt and import-summary dialogs are lazy chunks (keeps the start chunk within the US-147 budget).

## Test Coverage
- `packages/application/test/mapping-settings.test.ts` (5) — AC-2–AC-4
- `packages/core/test/mapping-settings-ipc.test.ts` (1, real core: preview, save → re-index + event, stale save, reset) — AC-2–AC-4
- `packages/ui/test/mapping-editor.test.tsx` (7, keyboard reorder) — AC-1–AC-5; contrast in light/dark in the US-184 E2E
- Coverage: mapping-settings.ts 96 %, MappingEditor.tsx 88 % lines.
