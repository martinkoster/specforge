---
id: US-138
title: Open project skills in their editor
status: done
size: XS
epic: Artifact skills (Release 3)
---

## Business Value
Users who customize a skill find the editor immediately instead of thinking skills cannot be edited (feedback after US-119: the form was only on the *Project skill* tab, while the view stayed on the read-only *Effective* tab).

## Description
As a **product owner**, I want to **land in the skill editor after *Customize* and when I open a project skill** so that **I can edit the project's standards without searching for the editor**.

## Acceptance Criteria
- [x] AC-1: *Customize* switches to the *Project skill* tab with the front-matter form.
- [x] AC-2: Opening a skill that has a project skill shows the *Project skill* tab first; *Effective* and *Diff to base* stay available.
- [x] AC-3: The *Effective* tab of a base skill says *Base skills are read-only. Choose Customize to edit this skill for the project.*

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-21
- Related requirements: FR-126
- Release: R3
- Refinement of US-119 AC-2/AC-3; no change to the skill service or IPC.

## Dependencies
- US-119 Manage skills in the settings

## Implementation Details
- `packages/ui/src/settings/SkillsSettings.tsx`:
  - `load()` returns the loaded skill detail.
  - Opening a skill switches to the *Project skill* tab when the detail has a project skill. This includes an invalid project skill, whose tab shows the validation error and the file content.
  - A successful *Customize* switches to the *Project skill* tab.
  - The *Effective* tab of a base skill shows the read-only hint.
- The US-119 AC-3 test now selects the *Effective* tab explicitly.

## Test Coverage
- Tests: `packages/ui/test/skills-settings.test.tsx` (+3, one per AC). The E2E `packages/main/test/r3-journeys.e2e.test.ts` AC-1 (Customize → Project skill → save) is still green.
- Coverage (lines): `SkillsSettings.tsx` 92 %.
