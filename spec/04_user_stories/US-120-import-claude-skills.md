---
id: US-120
title: Import Claude skills
status: ready for development
size: S
epic: Artifact skills (Release 3)
---

## Business Value
Teams that already maintain Claude skills reuse them instead of rewriting their standards.

## Description
As a **product owner**, I want to **import existing Claude skills from `.claude/skills/` as project skills** so that **I can reuse standards my team already wrote**.

## Acceptance Criteria
- [ ] AC-1: *Import Claude skills* lists `.claude/skills/*/SKILL.md` with a preview.
- [ ] AC-2: Per skill the user chooses artifact type and mode; *Import selected* copies it to `.specforge/skills/<name>/SKILL.md` with the SpecForge fields added.
- [ ] AC-3: Originals are unchanged; an artifact type that already has a project skill asks before replacing it.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md#UC-051, spec/03_design/functional_design/user_flows.md#UF-21
- Related requirements: FR-127
- Release: R3
- Reading `.claude/**` happens only in this explicit import (NFR-034).

## Dependencies
- US-119 Manage skills in the settings

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
