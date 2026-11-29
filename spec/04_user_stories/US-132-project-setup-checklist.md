---
id: US-132
title: Project setup checklist
status: ready for development
size: M
epic: Intent workshop (Release 3)
---

## Business Value
New and adopted projects get a clear path to a good configuration instead of hidden settings.

## Description
As a **product owner**, I want to **see a setup checklist for my project with status and links** so that **I configure everything that matters before the first runs**.

## Acceptance Criteria
- [ ] AC-1: Rule-based items: specification root, intent, skills, definition of done, check confirmation, approval rules, AI provider — each *done / recommended / missing* with a link to the setting.
- [ ] AC-2: The dashboard shows the card after create/adopt while items are open; statuses update after changes without reload.
- [ ] AC-3: *Dismiss* hides the card (`setup_checklist_dismissed`); the project overview keeps a *Setup checklist* entry.
- [ ] AC-4: Unit tests for every item rule.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-24, spec/03_design/functional_design/use_cases.md#UC-054, spec/03_design/technical_design/service_design.md#DashboardService
- Related requirements: FR-122
- Release: R3
- Computed like the next step (ADR-017).

## Dependencies
- US-119 Manage skills in the settings
- US-124 Confirm check commands

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
