---
id: US-220
title: Skill text edited in the rendered view
status: done
size: XS
epic: Rendered Markdown editing (Release 4)
---

## Business Value
Skill instructions are written like documents, not in a plain text box.

## Description
As a **user**, I want **the skill text in Settings → Skills to use the rendered editor** so that **writing skill instructions feels like editing a document**.

## Acceptance Criteria
- [x] AC-1: The *Skill text* textarea of the skill form is replaced by `MarkdownDocumentEditor` (rendered default, *Source* tab); placeholders such as `{{intentPath}}` appear as protected blocks or inline source and are saved unchanged.
- [x] AC-2: Saving a project skill after editing one paragraph changes only that paragraph in `SKILL.md` (test).

## Technical Notes
- Related design document: ui_design_concept.md §8.9
- Related requirements: FR-183, FR-187
- Intent decision: D49 (1)
- Release: R4

## Dependencies
- US-217 Protected source blocks

## Implementation Details
- `packages/ui/src/settings/SkillsSettings.tsx`: the *Skill text* textarea is replaced by `MarkdownDocumentEditor` (label *Skill text*, `.field.skill-body`); placeholders such as `{{intentPath}}` are protected source blocks and saved unchanged; only edited blocks change in the form body sent to `skills.save`.

## Test Coverage
- `packages/ui/test/skills-settings.test.tsx` (17 tests; new: placeholder protected, editing one paragraph changes only it; existing tests edit the text in the *Source* tab). Coverage: SkillsSettings.tsx 86 % statements.
