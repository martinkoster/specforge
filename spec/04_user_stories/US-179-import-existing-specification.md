---
id: US-179
title: Import an existing specification in the adopt dialog
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
A team can bring a repository with an existing specification under SpecForge in one step, without rewriting a file.

## Description
As a **developer**, I want to **adopt a folder whose specification already exists and import it as it is** so that **I can start working with SpecForge on my running project immediately**.

## Acceptance Criteria
- [x] AC-1: The adopt dialog pre-fills a detected specification folder (holding `01_intent/` or `04_user_stories/`); a non-empty folder with Markdown files switches to import mode instead of the refusal (UC-030 1b); a folder without Markdown files still gets the old message.
- [x] AC-2: Import mode shows the live preview (`mapping.preview`): files per kind, unmatched and supporting files, foreign status values with their target column (editable, incl. *Backlog + Blocked*), stories per column and blocked stories; *Analyse the codebase now* is off.
- [x] AC-3: The dialog asks *Treat the existing specification as approved?* per artifact kind with the defaults of FR-156; the answers go into `approvalDefaults`.
- [x] AC-4: *Import* writes only `.specforge/project.yaml` (with `specRoot`) and `.specforge/mapping.yaml`, registers the project and opens the import summary (artifacts per kind, stories per column, blocked stories, issues, epic names without files); every other file is byte-identical (hash check in the test).
- [x] AC-5: Keyboard operable; the dialog passes the contrast check in light and dark.

## Technical Notes
- Related design document: use_cases.md#UC-060, use_cases.md#UC-030, ADR-037 (3)
- Related requirements: FR-153, FR-156, FR-079, NFR-041
- Intent decision: D43
- Release: R4

## Dependencies
- US-178 Index specification files through the mapping
- US-079 Adopt an existing code folder

## Implementation Details
- `packages/application/src/projects/spec-import.ts` — `suggestImportMapping(files, specRoot)` (standard layout + `suggestStatusTarget` for each foreign status value found + approval defaults of FR-156: `story`/`intent` approved when a story maps beyond Backlog) and `previewImport(files, specRoot, mapping)` (files per kind, unmatched, supporting, status values with targets, stories per column, blocked stories, epic names, issues) — both read through `parseArtifact` with the mapping, never write.
- `packages/application/src/projects/project-service.ts` — `STANDARD_IMPORT_ROOTS` (`spec`, `docs/spec`, `specs`, `docs/specs`, `specification`, `docs`); `inspectFolder` reports `detectedSpecRoot` (a root holding `01_intent/` or `04_user_stories/`) and suggests it; `checkSpecRoot` → `{problem, importable}` (non-empty folder with Markdown); `importProject` writes only `project.yaml` + `mapping.yaml` (`ProjectWorkspace.writeImport`), Git init commits only `.specforge`, a failed registration removes both files (`removeImport`). Error code `INVALID_MAPPING`.
- `packages/adapters/workspace-fs/src/project-folders.ts` — `hasMarkdown`, `writeImport` (`wx`, never overwrites), `removeImport` (keeps other files in `.specforge/`).
- `packages/ipc-contract/src/contract.ts` — `SpecMappingValue`, `ImportPreviewValue`; query `mapping.preview {path, specRoot, mapping?}`; command `projects.import` (output with `summary`); `inspectFolder.detectedSpecRoot`, `checkSpecRoot.importable`.
- `packages/core/src/composition.ts` — handlers; the mapping is validated by `mappingFromDocument` before anything is written.
- `packages/ui/src/projects/AdoptProjectDialog.tsx` — import mode (`importer` prop): title *Import existing specification*, `ImportPreviewPanel` (kinds line, supporting/unmatched files, a column select per foreign status value incl. *Backlog + Blocked* and *Not mapped*, stories per column, approval fieldset per kind found), *Analyse the codebase now* off, button *Import*; `import-format.ts` (shared lines), `ImportSummaryDialog.tsx` (*Open the board* / *Close*); `App.tsx` wires preview/import and shows the summary; styles in `projects.css`.
- AC-5 contrast (light/dark) is checked in the US-184 E2E journey.

## Test Coverage
- `packages/application/test/spec-import.test.ts` (4) — AC-2, AC-3
- `packages/application/test/project-service.test.ts` (+5) — AC-1, AC-4
- `packages/adapters/workspace-fs/test/project-folders.test.ts` (+3) — AC-4
- `packages/core/test/spec-import-ipc.test.ts` (2, real core; SHA-256 of every file before/after) — AC-1, AC-2, AC-4
- `packages/ui/test/import-specification.test.tsx` (6, keyboard import) — AC-1–AC-5
- Coverage: spec-import.ts 100 %, project-service.ts 100 %, AdoptProjectDialog.tsx 93 %, import-format.ts 100 % lines.
