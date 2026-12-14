---
id: US-154
title: Build skill: implementation base skill with TDD rules
status: done
size: S
epic: Shipped skills (Release 4)
---

## Business Value
Implementation runs work test-first by default and report coverage — the same discipline SpecForge uses.

## Description
As a **developer**, I want to **have the base implementation skill enforce strict TDD with a coverage target** so that **implemented stories are tested by default**.

## Acceptance Criteria
- [x] AC-1: The base `implementation` skill adopts `implement-userstories` for one story: red (one failing test per acceptance criterion) → green → refactor, regression run, coverage ≥ 75 % for changed code, each as a rule with an id.
- [x] AC-2: Its DoD contains at least acceptance, tests, coverage, no regressions and no placeholders; it declares no check commands (projects add their own).
- [x] AC-3: It contains no instruction to write the specification root or `.specforge/**`, to set a story status or to update story files (built-in deny, FR-025).
- [x] AC-4: Existing projects with an *extend* implementation skill keep their own DoD items and rules on top.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-036
- Related requirements: FR-152, FR-129
- Release: R4
- Base skill file `packages/skills/skills/implementation/SKILL.md`.

## Dependencies
- US-149 Skill rules in skill files and prompts

## Implementation Details
- `packages/skills/skills/implementation/SKILL.md` rewritten from `.claude/skills/implement-userstories` for one story: rules IMP-1 (failing test per acceptance criterion first), IMP-2 (minimum code to green), IMP-3 (refactor with green tests), IMP-4 (full suite, no regressions), IMP-5 (≥ 75 % coverage of new/changed code), IMP-6 (existing stack), IMP-7 (no TODO/FIXME/stubs), IMP-8 (only this story; report unclear criteria/dependencies); method steps and final-message content.
- DoD: `acceptance`, `tests`, `coverage`, `regressions`, `placeholders`; no check commands — a commented `checks` template in the front matter shows how projects add theirs.
- The three pre-R3 lines are kept verbatim (incl. "Do not modify files in {{specRoot}}/ or .specforge/"); no instruction to update story files or set a status.
- The longer skill counts towards the context budget (never cut): budget tests now compute their budget from the base skill's own size (`context-assembler.test.ts`, `run-skills.test.ts`, `skill-rules.test.ts`); DoD expectations updated in `dod.test.ts`, `core/test/execution-ipc.test.ts`, `core/test/skills-runs-ipc.test.ts`.

## Test Coverage
- Content-only story; no production code changed.
- Tests: `packages/application/test/base-skills-edition.test.ts` (4 for US-154: TDD/regression/coverage rules with IMP ids, DoD items without checks, no spec/settings/story writes, extend merges DoD items and rules) — 4 new tests; 6 existing tests adjusted.
- Full suite: 1859 passed (the intermittent `app.test.tsx` failure as in US-153).
