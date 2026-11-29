---
id: US-116
title: Base skills and skill resolver
status: ready for development
size: M
epic: Artifact skills (Release 3)
---

## Business Value
All artifact standards move out of hard-coded prompts into skills that can be read, versioned and adapted — the foundation of every other Release 3 skill feature.

## Description
As a **developer of SpecForge**, I want to **have the artifact conventions shipped as base skills and resolved together with project skills** so that **every run uses one explicit, adaptable set of standards**.

## Acceptance Criteria
- [ ] AC-1: A package `@specforge/skills` ships one base `SKILL.md` per artifact type (intent, requirements, design, epics, stories, test_concepts, implementation, quality_check, analyze); their content covers at least the conventions currently in `targetGuidance`, `analyzeGuidance` and the implementation system append (no convention is lost — checked by a test comparing the old guidance lines).
- [ ] AC-2: Project skills in `.specforge/skills/<name>/SKILL.md` are parsed and validated with a zod schema (`name`, `description`, `artifact`, `mode`, `requiredSections`, `requiredFields`, `keyPoints`, `dod`, `checks`); unique `dod`/`checks` ids.
- [ ] AC-3: `resolve(projectId, artifact)` returns the effective skill: base only; base + project body under "Project rules" with unioned list fields (`extend`, default); project only (`replace`).
- [ ] AC-4: An invalid project skill or two project skills for the same artifact are reported as issues and the base skill is used.
- [ ] AC-5: The effective skill carries `uses` (artifact, source, mode, SHA-256 of the effective text, base version); identical inputs give identical hashes (property test).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-027, spec/03_design/technical_design/service_design.md#SkillService, spec/03_design/technical_design/data_model.md §1.7
- Related requirements: FR-123, FR-124
- Release: R3
- Application layer `SkillResolver` + SkillService; base skills as package resources (bundled into the core by esbuild for the installers).
- Spec paths only via `specLayout(root)`; never a `spec/` literal.

## Dependencies
- US-078 Per-project specification root

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
