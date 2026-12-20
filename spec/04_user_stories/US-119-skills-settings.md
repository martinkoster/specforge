---
id: US-119
title: Manage skills in the settings
status: done
size: M
epic: Artifact skills (Release 3)
---

## Business Value
Users adapt the standards per project without editing files by hand or knowing the format.

## Description
As a **product owner**, I want to **list, customise, edit, compare and reset skills in the settings** so that **I can adapt the standards for this project safely**.

## Acceptance Criteria
- [x] AC-1: Settings → Project → Skills lists every artifact type with effective source (Base / Extended / Replaced), validation status and last change.
- [x] AC-2: *Customize* creates `.specforge/skills/<artifact>/SKILL.md` from a template (`mode: extend`) and opens an editor with a front-matter form (mode, required sections/fields; for implementation: DoD items and check commands).
- [x] AC-3: Tabs *Effective* (resolved text, read-only) and *Diff to base* (CodeMirror merge view).
- [x] AC-4: *Reset to base* deletes the project skill after confirmation; the list shows *Base* again.
- [x] AC-5: External edits of skill files refresh the list (file watcher, `SkillsChanged`); invalid files show the validation error.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-21, spec/03_design/technical_design/service_design.md#SkillService
- Related requirements: FR-126
- Release: R3
- Design tokens and shared components only (D25); styled controls checked by `cleanupChecked`.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
- `packages/application/src/skills/skill-service.ts`: `SkillService` gains `list` (source, mode, path, hash, status `ok`/`invalid` with the error, `modifiedAt`), `detail` (base and effective text rendered with the project layout, effective lists, project file with hash, raw content and parsed form — `null` while invalid), `customize` (template `.specforge/skills/<artifact>/SKILL.md`, `mode: extend`, empty lists; `dod`/`checks` for implementation; refused if a project skill exists), `save` (form → front-matter; name, description, key points and unknown keys kept; validated with `parseSkill` before an atomic write with the expected hash) and `reset` (deletes every project skill file meant for the artifact, also invalid ones). Invalid files are assigned to an artifact by their `artifact:` line or folder name. New deps `files` (read / writeAtomic / remove) and `layout`.
- `packages/application/src/skills/skills.ts`: `SKILL_FRONT_MATTER` exported.
- `packages/ipc-contract/src/contract.ts`: queries `skills.list`, `skills.get`; commands `skills.customize`, `skills.save`, `skills.reset`; event `skills.changed`.
- `packages/core/src/composition.ts`: handlers; `skills.changed` after successful settings writes and when the watcher reports paths below `.specforge/skills/` (`ProjectContexts.onIndexed(projectId, paths)` in `project-context.ts`). `execution.ts`: `projectSkillFiles` adds `modifiedAt`; `packages/adapters/workspace-fs/src/index.ts`: `WorkspaceFiles.modifiedAt(path)`.
- `packages/ui/src/settings/SkillsSettings.tsx` (+ `SettingsArea.tsx` section *Skills*, `styles/areas/settings.css`): table *Artifact · Effective skill (Base / Extended / Replaced) · Status · Last changed*, issue callout, detail with *Customize* / *Reset to base* (danger confirmation), tabs *Effective* (read-only text), *Project skill* (mode segmented control, required sections/fields one per line, for implementation DoD lines `id: text` and a check-command table — command split into argv with double quotes grouping words, timeout, pass pattern, min/max — and the skill text) and *Diff to base* (`DiffView`, base vs. effective text). Invalid project skills show the error and the raw file instead of the form.
- Deviation: the diff compares the base text with the effective text (for *extend* the project file only holds the additions). The Claude-skill import (header action in UF-21) belongs to US-120.

## Test Coverage
- Lines: `skill-service.ts` 98.6 %, `SkillsSettings.tsx` 93.8 %, `composition.ts` 91.7 %, `execution.ts` 94.1 %; full suite 1562 passed (overall 95.4 % lines).
- Tests: `packages/application/test/skill-management.test.ts` (8), `packages/core/test/skills-settings-ipc.test.ts` (2, incl. the watcher), `packages/ui/test/skills-settings.test.tsx` (6) — 16 new.
