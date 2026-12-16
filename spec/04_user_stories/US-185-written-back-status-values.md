---
id: US-185
title: Written-back status values asked at import
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
An imported project keeps its own status words when SpecForge moves stories, so its skills and tables keep working.

## Description
As a **developer**, I want **see and confirm the status value SpecForge writes for each board column, pre-filled with my project's own words** so that **moving a story never introduces a status word my project does not use**.

## Acceptance Criteria
- [x] AC-1: The import dialog shows per board column *Value written for <column>*, pre-filled from a file value mapped to that column, else from a value the project declares (backticked/quoted words in a *status* line of `.claude/skills/*/SKILL.md` or of a supporting file of the specification), else SpecForge's own word with the hint *not used by the project*.
- [x] AC-2: Declared values that no file uses are added to the status mapping (so they read back); the preview counts stay unchanged.
- [x] AC-3: A written value that reads back into another column (or into the Blocked marker for Backlog) shows the issue at the field (e.g. *"done" reads back as Done*) and disables *Import*; the mapping validation refuses it in Settings as well.
- [x] AC-4: After an import with *Ready → ready for development*, moving a story to Ready writes exactly `status: ready for development`.
- [x] AC-5: Settings → Specification mapping shows the same pre-fill hints for columns without a value.

## Technical Notes
- Related design document: ADR-037 (7a), use_cases.md#UC-060 step 2, 3b
- Related requirements: FR-160, FR-157
- Intent decision: D44
- Release: R4

## Dependencies
- US-179 Import an existing specification in the adopt dialog
- US-180 Write back in the file's own format
- US-182 Edit the specification mapping in the settings

## Implementation Details
- `packages/domain/src/project/status-vocabulary.ts` (new): `declaredStatusValues(texts)` — backticked/quoted words on lines mentioning *status* that map to a column (`suggestStatusTarget`); `withWrittenValue(mapping, column, value)` — clears, keeps SpecForge's own word or adds an unknown word to `storyStatus`.
- `packages/domain/src/project/spec-mapping.ts`: `COLUMN_LABELS`, `writeIssues(mapping)` (*"x" reads back as Done.*, *… Backlog + Blocked.*, *"x" is no known status value.*); `mappingFromDocument` refuses such a mapping.
- `packages/application/src/projects/spec-import.ts`: `ImportFiles.declarations?()`, declared values from supporting files and the repository's Claude skills; `suggestImportMapping` adds them after the file values; `ImportPreview.declaredStatusValues`.
- `packages/core/src/composition.ts`: `importFiles(root, specRoot)` (declarations = `claudeSkillFiles` contents) for `projects.import`, `mapping.previewProject`, `mapping.preview`.
- `packages/ipc-contract/src/contract.ts`: `ImportPreviewValue.declaredStatusValues`.
- `packages/ui/src/projects/WrittenValues.tsx` (new): fieldset *Status values SpecForge writes* — one field per column, issue at the field (`aria-invalid`), hint *not used by the project*; `writtenValuesValid`.
- `packages/ui/src/projects/import-format.ts`: `WRITE_COLUMNS`, `withWrittenInput`, `writtenIssues`, `writtenValue`, `usedStatusValues`.
- `packages/ui/src/projects/AdoptProjectDialog.tsx` (Import disabled while a value is refused), `packages/ui/src/settings/MappingEditor.tsx` (same fields replace the old *write* selects), `styles/areas/projects.css`, `styles/areas/settings.css`.

## Test Coverage
- Coverage: status-vocabulary.ts 100 %, spec-mapping.ts 96.4 %, spec-import.ts 100 %, WrittenValues.tsx 100 %, import-format.ts 100 %, AdoptProjectDialog.tsx 93.3 %, MappingEditor.tsx 86.5 % lines (overall 95.2 % lines, 92.7 % statements)
- `packages/domain/test/status-vocabulary.test.ts` (5), `packages/application/test/spec-import.test.ts` (+2), `packages/core/test/spec-import-ipc.test.ts` (+1: clear blocked → Ready writes `status: ready for development`), `packages/ui/test/import-specification.test.tsx` (+3), `packages/ui/test/mapping-editor.test.tsx` (+1); E2E in US-191.
- 12 tests.
