---
id: US-119
title: Manage skills in the settings
status: ready for development
size: M
epic: Artifact skills (Release 3)
---

## Business Value
Users adapt the standards per project without editing files by hand or knowing the format.

## Description
As a **product owner**, I want to **list, customise, edit, compare and reset skills in the settings** so that **I can adapt the standards for this project safely**.

## Acceptance Criteria
- [ ] AC-1: Settings → Project → Skills lists every artifact type with effective source (Base / Extended / Replaced), validation status and last change.
- [ ] AC-2: *Customize* creates `.specforge/skills/<artifact>/SKILL.md` from a template (`mode: extend`) and opens an editor with a front-matter form (mode, required sections/fields; for implementation: DoD items and check commands).
- [ ] AC-3: Tabs *Effective* (resolved text, read-only) and *Diff to base* (CodeMirror merge view).
- [ ] AC-4: *Reset to base* deletes the project skill after confirmation; the list shows *Base* again.
- [ ] AC-5: External edits of skill files refresh the list (file watcher, `SkillsChanged`); invalid files show the validation error.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-21, spec/03_design/technical_design/service_design.md#SkillService
- Related requirements: FR-126
- Release: R3
- Design tokens and shared components only (D25); styled controls checked by `cleanupChecked`.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
