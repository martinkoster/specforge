---
id: US-118
title: Validate skill-declared sections and fields
status: done
size: S
epic: Artifact skills (Release 3)
---

## Business Value
Standards that matter are enforced automatically, not just requested in the prompt.

## Description
As a **product owner**, I want to **have required sections and fields from my skills checked after a specification run** so that **non-conforming artifacts are caught and fixed before I review them**.

## Acceptance Criteria
- [x] AC-1: Spec validation checks the effective skill's `requiredSections` (headings) and `requiredFields` (front-matter) for every produced file of that artifact type.
- [x] AC-2: A missing section yields an issue of kind `skill_requirement` naming file, element and section; it can be passed to the existing fix run.
- [x] AC-3: Base skills declare the sections that are checked today (epic/story sections), so existing behaviour is unchanged without project skills.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-027, spec/03_design/functional_design/use_cases.md#UC-051
- Related requirements: FR-125
- Release: R3
- Extend `spec-validation.ts`; keep issue kinds stable for the review UI.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
- `packages/application/src/specs/spec-validation.ts`: `validateSpecFiles(files, index, skillOf = baseSkill)` checks, per produced file, the `requiredSections` (headings of any level, case-insensitive) and `requiredFields` (present and not blank / not an empty list) of the effective skill of its artifact type; new issue kind `skill_requirement` with the message `<element> has no "## <section>" section (<artifact> skill).` / `<element> has no front-matter field "<field>" (<artifact> skill).` (element = story/epic ID, otherwise the file name). The artifact type comes from the front-matter `kind` (`intent`, `requirements`, `design`, `epic`, `story`, `test_concepts`); files without one of these kinds (index READMEs, notes) are not checked. The hard-coded epic/story section list was removed; "has no linked requirements" stays an `incomplete` issue. `CHECKED_SKILL_ARTIFACTS` lists the consulted artifact types.
- `packages/application/src/specs/spec-run-service.ts`: after a specification run the effective skills of those artifact types are resolved (`deps.skills`, base skill on error) and passed to the validation; the issues reach the review and the existing fix run unchanged.
- `packages/application/src/indexing/parse-artifact.ts`: `splitFrontMatter` exported (raw front-matter for the field check).
- `packages/ipc-contract/src/contract.ts`: issue kind `skill_requirement`.
- Base skills (`packages/skills/skills/*/SKILL.md`, regenerated with `pnpm gen:skills`): stories require only `Acceptance criteria` (as checked before), epics `Goal`, `Value`, `Acceptance criteria`; `requiredFields` reduced to what was enforced before (`kind`, `id`, `title` for epics/stories, `kind` elsewhere). The prompt text still asks for all fields and sections.
- Deviation: missing epic/story sections from the base skills are now reported as `skill_requirement` (previously `incomplete`) with the skill named in the message; both kinds are non-blocking for stories change sets (`BLOCKING_STORY_ISSUES` unchanged). Delta change sets keep validating with the base skills.

## Test Coverage
- Lines: `spec-validation.ts` 100 %, `spec-run-service.ts` 98.4 %, `parse-artifact.ts` 98.2 %.
- Tests: `packages/application/test/skill-checks.test.ts` (7 new: AC-1 ×4, AC-2 ×1 fix run over `SpecRunService`, AC-3 ×2); updated `spec-validation.test.ts` (section issues now `skill_requirement`) and `skills.test.ts` (union with the reduced base sections).
