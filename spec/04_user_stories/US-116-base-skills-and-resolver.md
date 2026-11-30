---
id: US-116
title: Base skills and skill resolver
status: done
size: M
epic: Artifact skills (Release 3)
---

## Business Value
All artifact standards move out of hard-coded prompts into skills that can be read, versioned and adapted — the foundation of every other Release 3 skill feature.

## Description
As a **developer of SpecForge**, I want to **have the artifact conventions shipped as base skills and resolved together with project skills** so that **every run uses one explicit, adaptable set of standards**.

## Acceptance Criteria
- [x] AC-1: A package `@specforge/skills` ships one base `SKILL.md` per artifact type (intent, requirements, design, epics, stories, test_concepts, implementation, quality_check, analyze); their content covers at least the conventions currently in `targetGuidance`, `analyzeGuidance` and the implementation system append (no convention is lost — checked by a test comparing the old guidance lines).
- [x] AC-2: Project skills in `.specforge/skills/<name>/SKILL.md` are parsed and validated with a zod schema (`name`, `description`, `artifact`, `mode`, `requiredSections`, `requiredFields`, `keyPoints`, `dod`, `checks`); unique `dod`/`checks` ids.
- [x] AC-3: `resolve(projectId, artifact)` returns the effective skill: base only; base + project body under "Project rules" with unioned list fields (`extend`, default); project only (`replace`).
- [x] AC-4: An invalid project skill or two project skills for the same artifact are reported as issues and the base skill is used.
- [x] AC-5: The effective skill carries `uses` (artifact, source, mode, SHA-256 of the effective text, base version); identical inputs give identical hashes (property test).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-027, spec/03_design/technical_design/service_design.md#SkillService, spec/03_design/technical_design/data_model.md §1.7
- Related requirements: FR-123, FR-124
- Release: R3
- Application layer `SkillResolver` + SkillService; base skills as package resources (bundled into the core by esbuild for the installers).
- Spec paths only via `specLayout(root)`; never a `spec/` literal.

## Dependencies
- US-078 Per-project specification root

## Implementation Details
Files created / modified:
- `packages/skills/` (new package `@specforge/skills`): `skills/<artifact>/SKILL.md` for intent, requirements, design, epics, stories, test_concepts, implementation, quality_check, analyze (Claude skill format + SpecForge fields; placeholders `{{specRoot}}`, `{{intentPath}}`, `{{folders.<name>}}`); `src/base-skills.generated.ts` (generated), `src/index.ts` (`BASE_SKILLS`, `BASE_SKILLS_VERSION`)
- `tooling/src/base-skills.ts`, `tooling/src/cli/generate-base-skills.ts`, root script `pnpm gen:skills` — embeds the SKILL.md files into the generated module (no Markdown loader needed in tsc, Vitest or esbuild); `.prettierignore` excludes the generated file
- `packages/application/src/skills/skills.ts` — `SKILL_ARTIFACTS`, `parseSkill` (zod schema: `name`, `description`, `artifact`, `mode`, `requiredSections`, `requiredFields`, `keyPoints`, `dod`, `checks` with unique ids and pass conditions), `renderSkill` (layout placeholders), `resolveSkills` (extend: base body + "## Project rules" + project body, list fields merged by id/value with project entries winning; replace: project only; invalid or duplicate project skills → issues + base skill), `RunSkillUse` with SHA-256 content hash
- `packages/application/src/skills/skill-service.ts` — `SkillService` (`all`, `resolve`, `list`) over a `skillFiles(projectId)` port
- `packages/application/src/specs/spec-run-service.ts` — `targetGuidance` / `analyzeGuidance` exported for the coverage test (removed by US-117 when runs use the skills)
- `packages/application/{package.json,tsconfig.json}`, root `tsconfig.json`, `pnpm-lock.yaml` — new package wired in

Decisions / deviations:
- `baseVersion` is the content version of the base skills (`BASE_SKILLS_VERSION`, first 12 hex digits of a SHA-256 over all base files) instead of the SpecForge version: it changes exactly when a base skill changes, which is what a run record needs (ADR-027 "base version").
- Base implementation skill carries two default DoD items (acceptance criteria implemented, tests exist and pass); no base check commands (project-specific).
- The intent base skill carries the eight key points of D28; the quality-check skill holds the criteria of `qualityCriteria`.
- The core adapter for the `skillFiles` port is wired in US-117, where runs first use the skills.

## Test Coverage
- `packages/application/test/skills.test.ts` — 23 tests (AC-1: base skills valid, every guidance line, implementation rules and quality criteria kept, intent key points; AC-2: all fields, defaults, 7 rejection cases; AC-3: base, extend, replace, DoD/check merge, placeholders; AC-4: invalid, duplicate, non-skill files; AC-5: fast-check hash property; SkillService)
- `tooling/test/base-skills.test.ts` — 2 tests (generated module in sync with the SKILL.md files; escaping and content version)
- Coverage: `skills.ts` 97.6 % lines / 100 % functions, `skill-service.ts` 100 %; full suite 1525 tests green, overall 93.0 % lines
