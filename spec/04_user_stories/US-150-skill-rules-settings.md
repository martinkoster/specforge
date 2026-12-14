---
id: US-150
title: Edit skill rules in the settings
status: done
size: S
epic: Skill rules and decision log (Release 4)
---

## Business Value
Teams adapt the rules of their skills without editing YAML by hand.

## Description
As a **developer**, I want to **view and edit the rules of a skill in Settings → Skills** so that **I can tailor the rules my agents must follow**.

## Acceptance Criteria
- [x] AC-1: The front-matter form of Settings → Skills lists the rules (id, text) with add, edit, remove and reorder; ids are validated live (unique, pattern `[A-Z]+-\d+`).
- [x] AC-2: The *Effective* view shows base and project rules with their source; a project rule overriding a base rule is marked *overrides base*.
- [x] AC-3: Saving writes the `rules` list into the project skill file; the diff to base shows rule changes.
- [x] AC-4: All controls are keyboard-operable and styled (no unstyled controls, `cleanupChecked`).

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md#UC-051, spec/03_design/functional_design/ui_design_concept.md §8
- Related requirements: FR-149, FR-126
- Release: R4
- Reuse the skill front-matter form of US-119.

## Dependencies
- US-149 Skill rules in skill files and prompts
- US-119 Manage skills in the settings

## Implementation Details
- `packages/application/src/skills/skill-service.ts`: `SkillForm.rules` (the project skill's own rules, file order); `SkillDetail.rules` (effective rules, texts rendered, with `source` base/project and `overridesBase` for a project rule replacing a base rule of the same id; replace mode has no overrides); `SkillDetail.effectiveText` (text without rules for the Effective view); `base` / `effective` are now the full prompts via `skillPrompt` (text + `## Rules`), so the diff to base shows rule changes; `save` writes `rules` (key removed when empty; duplicate ids refused by the skill schema); optional dep `baseSkills` (default `BASE_SKILLS`) so rule merging can be tested before base skills ship rules (US-153).
- `packages/ipc-contract/src/contract.ts`: `SkillRule`; `SkillForm.rules`; `skills.get` output `effectiveText` and `rules` with source/overridesBase.
- `packages/ui/src/settings/SkillsSettings.tsx`: `RulesEditor` in the front-matter form for every artifact type — table *Rules* with id/text inputs, *Up* / *Down* (disabled at the ends), *Remove*, *Add rule* (focuses the new id field); live validation `ruleErrors` (pattern `[A-Z]+-\d+`, unique ids, text required; blank rows ignored) via `aria-invalid` + `aria-describedby`; saving with errors shows *Fix the rules before saving.* and does not call `skills.save`. `EffectiveRulesTable` (*Effective rules*: id, rule, source badge *Base* / *Project*, *overrides base* badge) above the effective text; hidden without rules.
- `packages/ui/src/styles/areas/settings.css`: `.skill-rules-table`, `.skill-rule-id`, `.skill-rule-actions` (tokens only).
- Tests adjusted to the form shape: `packages/application/test/skill-management.test.ts` (`rules: []`), `packages/ui/test/skills-settings.test.tsx` (backend fixture with `effectiveText` / `rules`); `packages/core/test/skills-settings-ipc.test.ts` saves a rule through the real IPC stack.
- Deviation: the rule-id pattern is enforced by the settings form only; skill files written by hand keep the US-149 schema (non-empty, unique ids), so existing files stay valid.

## Test Coverage
- `skill-service.ts` 96.1 % lines, `SkillsSettings.tsx` 94.1 % lines.
- Tests: `packages/application/test/skill-rules-settings.test.ts` (5 new), `packages/ui/test/skills-settings.test.tsx` (5 new: AC-1 ×2, AC-2 ×2, AC-4), `packages/core/test/skills-settings-ipc.test.ts` (extended) — 10 new tests.
- AC-4: all rule controls are native buttons/inputs with styled classes (`cleanupChecked` in every UI test); keyboard-only add/reorder/remove covered.
