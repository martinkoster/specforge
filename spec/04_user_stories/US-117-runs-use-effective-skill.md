---
id: US-117
title: Runs use the effective skill and record it
status: done
size: M
epic: Artifact skills (Release 3)
---

## Business Value
Generation and implementation runs follow the project's standards, and every run is reproducible because the used skill version is stored.

## Description
As a **product owner**, I want to **have every artifact-producing run use the effective skill of its artifact type** so that **generated artifacts and code follow my project's standards**.

## Acceptance Criteria
- [x] AC-1: Spec runs (generate, refine, analyze, quality check) and implementation/correction runs build their prompt from the effective skill instead of the built-in conventions; project instructions (FR-050) are still included.
- [x] AC-2: A project stories skill with `mode: extend` appears after the base rules in the next story run's prompt; with `mode: replace` the base rules are absent (asserted on the context digest).
- [x] AC-3: Every run stores `run_skill` rows (artifact, source, mode, content hash, base version).
- [x] AC-4: The Claude Code adapter still passes `settingSources: []`; a test asserts that a `.claude/settings.json` and a project skill asking to allow all tools do not change any permission decision (NFR-034 part 1).
- [x] AC-5: The skill text counts towards the context budget; truncation never cuts the skill (linked elements are reduced first).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-027, spec/03_design/technical_design/service_design.md#ContextAssembler
- Related requirements: FR-123, FR-124, FR-128, NFR-034
- Release: R3
- Replaces `targetGuidance` / `analyzeGuidance` in `spec-run-service.ts` and the system append in `context-assembler.ts`.
- Migration: `run_skill` table.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
- `packages/application/src/specs/spec-run-service.ts`: generate/refine/analyze runs resolve the effective skill of their artifact type (`skillArtifactOf`: deepest phase folder of the target, `analyze` for codebase analyses) before the run is created and build the prompt from instruction, write scope, rendered skill, project instructions (new: FR-050 now also reaches specification runs) and the common ID rules. `targetGuidance` / `analyzeGuidance` are removed.
- `packages/application/src/specs/quality-service.ts`: the prompt uses the effective `quality_check` skill plus project instructions; `qualityCriteria` is removed (the criteria live in the base skill).
- `packages/application/src/execution/context-assembler.ts`: the system appendix is the rendered implementation skill + result schema; it counts towards the budget, so linked elements are reduced first and the skill is never cut; returns `skills` (`RunSkillUse[]`).
- `packages/application/src/specs/agent-run.ts`: runs with `skills` store the prompt as context digest (`setContextDigest`) and the skill uses (`saveRunSkills`).
- `packages/application/src/skills/skills.ts` / `skill-service.ts`: `skillArtifactOf`, `SkillSource`, `BASE_SKILL_SOURCE`, `baseSkill` (fallback when no skill source is wired).
- `packages/adapters/sqlite/src/schema.ts`: migration 35 `run_skill`; `execution-store.ts`: `saveRunSkills` (replaces the run's rows) / `runSkills`.
- `packages/core/src/execution.ts`: `ContextPromptBuilder` takes the `SkillSource`, passes the implementation skill and stores `run_skill`; `projectSkillFiles` reads `.specforge/skills/**`. `composition.ts` wires one `SkillService` and the project instructions into spec runs, quality checks and implementation runs.
- NFR-034 part 1: the Claude Code adapter keeps `settingSources: []` (existing assertion in `packages/adapters/agent-claude-code/test/adapter.test.ts`); the new IPC test shows that a project skill and a `.claude/settings.json` allowing everything still relay a shell command to the user.
- Deviation: specification runs now also store their context digest (previously only implementation runs), so AC-2 can be asserted for story generation runs.

## Test Coverage
- Tests: `packages/application/test/run-skills.test.ts` (11), `packages/core/test/skills-runs-ipc.test.ts` (2), `packages/adapters/sqlite/test/execution-store.test.ts` (+1); existing tests converted: `skills.test.ts` (old guidance kept as fixture `packages/application/test/legacy-guidance.ts`), `quality-service.test.ts` (3).
- 14 new tests.
