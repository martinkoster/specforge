---
id: US-155
title: Stage skills: artifact type `stage`, design-story and test
status: done
size: M
epic: Shipped skills (Release 4)
---

## Business Value
Pipeline transitions can each run their own skill; the default pipeline has shipped skills for Design and Test.

## Description
As a **developer**, I want to **have skills of the type `stage`, resolved by name** so that **each pipeline transition can execute a different skill**.

## Acceptance Criteria
- [x] AC-1: `stage` is a skill artifact type; stage skills are resolved by name (`resolveStage(name)`), so a project can hold several (base `design-story`, `test`, `implementation` and any project stage skill).
- [x] AC-2: Base `design-story`: plans one story (components, files, tests, risks) without writing files, raises questions for unclear acceptance criteria, returns the plan in the result's `plan` field; rules with ids.
- [x] AC-3: Base `test`: verifies every acceptance criterion by a test, runs the regression suite and coverage, may change tests and fix defects; rules and DoD with ids.
- [x] AC-4: Stage skills may declare `questions: blocking (default) | non_blocking` and a `writeScope` hint; Settings → Skills lists stage skills with *Create stage skill* from a template.
- [x] AC-5: Spec runs keep resolving their artifact skill as before (no behaviour change for R3 projects).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-036, spec/03_design/technical_design/service_design.md (SkillService), spec/03_design/technical_design/data_model.md (skill front matter)
- Related requirements: FR-140, FR-152
- Release: R4
- `resolveSkills` today keeps exactly one project skill per artifact type; add lookup by name for `stage` (service design note).

## Dependencies
- US-149 Skill rules in skill files and prompts

## Implementation Details
- `packages/application/src/skills/skills.ts`:
  - Skill type `stage` (`SKILL_TYPES`, `SkillType`), with front matter `questions` (`QUESTION_MODES`; default **blocking**, as the product owner decided on 2026-12-09) and an optional `writeScope` hint (`code` / `spec` / `none`). Both are part of the content hash only when they differ from the default, so the hashes of R3 skills do not change.
  - `EffectiveSkill` gains `name`, `questions` and `writeScope`.
  - `ResolvedSkills.stages` holds the stage skills by name. `resolveStage(resolved, name)` resolves one stage, and `implementation` resolves to the implementation skill.
  - Project stage skills extend or replace a base stage skill of the same name, or stand alone. Two project files with the same stage name are reported as an issue, and neither is used.
- `packages/skills/skills/design-story/SKILL.md` (rules DS-1–6: no file writes, a `plan` result field, questions for unclear criteria) and `packages/skills/skills/test/SKILL.md` (rules TST-1–6, DoD `criteria-verified`, `regressions`, `coverage`, `defects`); regenerated `base-skills.generated.ts`.
- `packages/application/src/skills/skill-service.ts`:
  - `list` shows the artifact skills, then the stage skills by name, with `name`.
  - `detail` / `customize` / `save` / `reset` take a stage name.
  - `createStage(projectId, name)` writes `.specforge/skills/<name>/SKILL.md` from a template (mode replace, `questions: blocking`, `writeScope: code`, rule STG-1). It refuses invalid names, artifact names and taken names.
  - `resolveStage(projectId, name)`.
- `packages/ipc-contract/src/contract.ts`: `SkillType`, an optional `name` on `skills.get/customize/save/reset`, `name` in `skills.list`/`skills.get`, the command `skills.createStage`. `runs.skills`/`runs.decisions` accept the stage type.
- `packages/core/src/composition.ts`: wiring. In `runs.skills`, stage rows report `changed: false` until stage runs record their skill (US-166).
- `packages/ui/src/settings/SkillsSettings.tsx`:
  - A *Stage skills* table beside the artifact skills (shared `SkillTable`).
  - *Create stage skill* dialog (name field, Enter submits, error as an alert); on success it opens the new skill on its *Project skill* tab.
  - The heading reads "*name* stage skill". A stage skill without a base offers *Delete stage skill* instead of *Reset to base* and has no *Diff to base*.
  - The DoD and check-command fields are shown for stage skills.
  - The Claude-skill import only targets artifact types.
- AC-5: the artifact skills resolve exactly as before. `resolveSkills` keeps one skill per artifact type, and stage files never take an artifact slot (test).

## Test Coverage
- `skills.ts` 100 % lines, `skill-service.ts` 96.3 %, `SkillsSettings.tsx` 94.4 %.
- New tests (13):
  - `packages/application/test/stage-skills.test.ts` (9)
  - `packages/ui/test/stage-skills-settings.test.tsx` (2)
  - `packages/core/test/skills-settings-ipc.test.ts` (+1, US-155 over IPC)
  - `packages/application/test/skills.test.ts` (+1 base keys)
- Adjusted tests: `skill-management.test.ts` and `skills-settings.test.tsx` (stage rows and names), `skills-settings-ipc.test.ts` (counts only the artifact skills).
- Full suite: 1870 passed. 3 timing-dependent cases in `packages/ui/test/app.test.tsx` failed under parallel load and pass on their own (31/31), the known flake.
