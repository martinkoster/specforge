---
id: US-120
title: Import Claude skills
status: done
size: S
epic: Artifact skills (Release 3)
---

## Business Value
Teams that already maintain Claude skills reuse them instead of rewriting their standards.

## Description
As a **product owner**, I want to **import existing Claude skills from `.claude/skills/` as project skills** so that **I can reuse standards my team already wrote**.

## Acceptance Criteria
- [x] AC-1: *Import Claude skills* lists `.claude/skills/*/SKILL.md` with a preview.
- [x] AC-2: Per skill the user chooses artifact type and mode; *Import selected* copies it to `.specforge/skills/<name>/SKILL.md` with the SpecForge fields added.
- [x] AC-3: Originals are unchanged; an artifact type that already has a project skill asks before replacing it.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md#UC-051, spec/03_design/functional_design/user_flows.md#UF-21
- Related requirements: FR-127
- Release: R3
- Reading `.claude/**` happens only in this explicit import (NFR-034).

## Dependencies
- US-119 Manage skills in the settings

## Implementation Details
- `packages/application/src/skills/skill-service.ts`: `importCandidates` (name and description from the front-matter, folder name as fallback, body as preview) and `import(projectId, items, replace)`: copies each `.claude/skills/<name>/SKILL.md` to `.specforge/skills/<name>/SKILL.md`, keeps the Claude front-matter, sets `artifact` and `mode`, adds a description if missing and drops `allowed-tools` (skills never grant permissions, NFR-034); the result is validated with `parseSkill` before anything is written. Artifact types that already have a project skill (or an occupied target folder) are returned as `conflicts` without writing; with `replace` the existing project skill files are deleted first. One skill per artifact type per import. New dep `claudeSkillFiles`.
- `packages/core/src/execution.ts`: `claudeSkillFiles(root)` lists `.claude/skills/*/SKILL.md` — wired only into the SkillService import (`composition.ts`), the agent adapter keeps `settingSources: []`.
- `packages/ipc-contract/src/contract.ts`: query `skills.importCandidates`, command `skills.import` (emits `skills.changed`).
- `packages/ui/src/settings/SkillsSettings.tsx`: header action *Import Claude skills* → dialog with preview, checkbox, artifact type and mode per skill, *Import selected*; on conflicts a warning and *Replace and import*.
- Originals in `.claude/skills/` are never written.

## Test Coverage
- Lines: `skill-service.ts` 95.8 %, `SkillsSettings.tsx` 92.6 % (targeted run).
- Tests: `packages/application/test/skill-import.test.ts` (4), `packages/core/test/skills-settings-ipc.test.ts` (+1), `packages/ui/test/skills-settings.test.tsx` (+2) — 7 new.
