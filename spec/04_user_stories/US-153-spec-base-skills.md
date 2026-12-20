---
id: US-153
title: SpecForge-edition base skills for requirements, design and stories
status: done
size: M
epic: Shipped skills (Release 4)
---

## Business Value
New projects get the proven spec-driven method SpecForge itself is built with, without configuration.

## Description
As a **product owner**, I want to **have the shipped requirements, design and stories skills follow SpecForge's own spec-driven method** so that **generated specifications have the quality of SpecForge's own**.

## Acceptance Criteria
- [x] AC-1: The base skills `requirements`, `design` and `stories` adopt the method of `.claude/skills/generate-requirements`, `generate-design` and `generate-userstories` (structure, ID conventions, quality checks, INVEST and size rules) with rule ids (FR-152, D41).
- [x] AC-2: They use only layout placeholders (`{{specRoot}}`, `{{folders.*}}`); `tooling/test/base-skills.test.ts` fails on a literal `spec/` path.
- [x] AC-3: They contain no instruction to ask the user interactively, to change approval or story status, or to write backlog/index files SpecForge maintains; open points go to the question channel or *Open questions*.
- [x] AC-4: Required sections and fields stay compatible with spec validation (US-118) and the story front matter (`kind`, `id`, `title`, `depends_on`, …).
- [x] AC-5: The base skill version is raised; *extend* project skills pick up the new content.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-036, spec/03_design/functional_design/use_cases.md#UC-051
- Related requirements: FR-152, FR-123
- Release: R4
- Edit `packages/skills/skills/<artifact>/SKILL.md`, run `pnpm gen:skills`.
- Keep prompts concise: the skill counts towards the context budget.

## Dependencies
- US-149 Skill rules in skill files and prompts

## Implementation Details
- `packages/skills/skills/requirements/SKILL.md`, `design/SKILL.md`, `stories/SKILL.md` rewritten from `.claude/skills/generate-requirements`, `generate-design` and `generate-userstories` (SpecForge edition): role, inputs via `{{intentPath}}` / `{{folders.*}}`, structure and field lists per document (FR/NFR/CON with Category/Measure/Impact; use cases, processes, domain model, user flows, C4, service design, data model, API design, technical decisions; INVEST, sizes XS–L with XL split, story template), update rules ([DEPRECATED], next free ID), quality/consistency checks, final summary. Rules with ids: REQ-1–REQ-6, DES-1–DES-7, ST-1–ST-7 (texts single-quoted in the flow mappings).
- No interactive questions (open points go to "## Open questions" of the affected file, or a question when SpecForge offers one), no status/approval changes (new stories start backlog/draft), no README/backlog/summary files — SpecForge keeps the board and the index. `requirements_summary.md` of the original method is left out for the same reason.
- Every line of the pre-R3 built-in conventions is kept verbatim (`packages/application/test/legacy-guidance.ts`); required sections/fields unchanged (`kind`; stories `Acceptance criteria`, `kind, id, title`).
- `pnpm gen:skills` regenerated `packages/skills/src/base-skills.generated.ts`; `BASE_SKILLS_VERSION` changes with the content (was `0cd199e22a36`), extend project skills pick up the new text and rules.
- `tooling/test/base-skills.test.ts`: fails on a literal `spec/` path in any base skill (`.specforge/` and placeholders allowed).
- Tests adjusted to the base stories skill now having rules: `run-skills.test.ts` (snapshot contains ST-1), `skill-rules.test.ts` (R3-hash test uses the epics skill), `skill-management.test.ts` (effective/base are full prompts with rules), `decision-log.test.ts` (unknown id ST-404).

## Test Coverage
- Content-only story (skill files + generated module); no production code changed.
- Tests: `packages/application/test/base-skills-edition.test.ts` (9 for US-153: rules with prefixed ids, method content, placeholder guard incl. self-test, no interactive/status/index instructions, required sections/fields, the story template passes `validateSpecFiles`, version raised, extend keeps base rules), `tooling/test/base-skills.test.ts` (+1) — 10 new tests.
- Full suite: 1859 passed; 1 failure in `packages/ui/test/app.test.tsx` (*test-mode diagnostics*) is intermittent (fails about 1 in 3 runs alone, `App.tsx` unchanged) and unrelated.
