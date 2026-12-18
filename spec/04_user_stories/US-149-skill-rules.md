---
id: US-149
title: Skill rules in skill files and prompts
status: done
size: M
epic: Skill rules and decision log (Release 4)
---

## Business Value
Skills get numbered rules the agent can cite, the basis for understanding every AI decision as following the skill.

## Description
As a **product owner**, I want to **declare numbered rules in a skill** so that **runs see them with their ids and later reports can cite them**.

## Acceptance Criteria
- [x] AC-1: Skill front matter accepts `rules: [{id, text}]` (ids unique within a skill); duplicates or empty texts are reported as skill issues (FR-149).
- [x] AC-2: The effective skill of an *extend* project skill contains the base rules plus the project rules; a project rule with the id of a base rule replaces it; a *replace* skill contains only its own rules.
- [x] AC-3: Every skill-driven run prompt renders the rules with their ids and asks the agent to cite them for decisions and questions; the rules count towards the context budget and are never cut.
- [x] AC-4: `run_skill` stores a snapshot of the rule ids and texts of the version used (`rules_json`), readable after the skill changes (NFR-040).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-035, spec/03_design/technical_design/data_model.md (skill front matter, `run_skill.rules_json`), spec/03_design/functional_design/use_cases.md#UC-051
- Related requirements: FR-149, NFR-040
- Release: R4
- Extend the zod schema in `packages/application/src/skills/skills.ts` backwards compatibly; merge in `resolveSkills`.
- Migration adds `run_skill.rules_json` (see data model, Release 4 migrations).

## Dependencies
- US-116 Base skills and skill resolver
- US-117 Runs use the effective skill and record it

## Implementation Details
- `packages/application/src/skills/skills.ts`: front-matter schema accepts `rules: [{id, text}]` (text trimmed, non-empty; duplicate ids → issue "duplicate rule id"; an invalid project skill falls back to the base skill as before). `EffectiveSkill.rules` is merged by id like DoD items (extend: base rules plus project rules, a project rule with a base id replaces it in place; replace: own rules only). New `SkillRule` type and `skillPrompt(skill, layout)` — the rendered skill text followed by a `## Rules` section (request to cite rule ids for decisions and questions and to state deviations, then `- <id>: <text>` with placeholders rendered); no section for skills without rules. `RunSkillUse.rules` is the snapshot of the effective rules (texts unrendered).
- Content hash: rules enter the hashed content only when present, so skills without rules keep their R3 hash and earlier runs do not show *changed since this run* after the upgrade.
- Prompts: `context-assembler.ts` (implementation/correction system appendix — counted in the budget, never cut), `spec-run-service.ts`, `quality-service.ts` and `workshop-service.ts` use `skillPrompt` instead of `renderSkill(skill.text, …)`.
- `packages/adapters/sqlite`: migration 42 `run_skill_rules` adds `run_skill.rules_json` (JSON, default `[]`); `saveRunSkills` / `runSkills` write and read it. `packages/ipc-contract`: `runs.skills` returns `rules` (default `[]`).
- Design deviation: the data model numbered `run_skill.rules_json` into migration 44; R4 migrations are now numbered in the delivery order of D42 (42 rules, 43 `run_decision`, 44 `agent_question` incl. the `awaiting_answer` checks, 45 pipeline) — `data_model.md` updated.
- Editing rules in Settings → Skills is US-150; citing rules in results is US-151.

## Test Coverage
- Lines: `skills.ts` 100 %, `context-assembler.ts` 100 %, `quality-service.ts` 98.2 %, `spec-run-service.ts` 98.4 %, `workshop-service.ts` 95.4 %, `execution-store.ts` 76.3 % (application and sqlite tests).
- Tests: `packages/application/test/skill-rules.test.ts` (12: parsing, issues, merge, R3 hash stability, prompts of spec / quality / implementation runs incl. budget, snapshot), `packages/adapters/sqlite/test/execution-store.test.ts` (+1, `rules_json` incl. rows without a snapshot), `packages/core/test/skills-runs-ipc.test.ts` (extended: rule in the run context and snapshot kept over IPC after the skill changed) — 13 new; US-117/US-121 fixtures gained `rules`.
- Full suite: 1807 passed; 3 tests in `packages/ui/test/app.test.tsx` failed only under the parallel full run and pass alone (31/31) — timing, unrelated to this story.
