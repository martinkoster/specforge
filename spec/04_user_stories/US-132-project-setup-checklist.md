---
id: US-132
title: Project setup checklist
status: done
size: M
epic: Intent workshop (Release 3)
---

## Business Value
New and adopted projects get a clear path to a good configuration instead of hidden settings.

## Description
As a **product owner**, I want to **see a setup checklist for my project with status and links** so that **I configure everything that matters before the first runs**.

## Acceptance Criteria
- [x] AC-1: Rule-based items: specification root, intent, skills, definition of done, check confirmation, approval rules, AI provider — each *done / recommended / missing* with a link to the setting.
- [x] AC-2: The dashboard shows the card after create/adopt while items are open; statuses update after changes without reload.
- [x] AC-3: *Dismiss* hides the card (`setup_checklist_dismissed`); the project overview keeps a *Setup checklist* entry.
- [x] AC-4: Unit tests for every item rule.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-24, spec/03_design/functional_design/use_cases.md#UC-054, spec/03_design/technical_design/service_design.md#DashboardService
- Related requirements: FR-122
- Release: R3
- Computed like the next step (ADR-017).

## Dependencies
- US-119 Manage skills in the settings
- US-124 Confirm check commands

## Implementation Details
- `packages/domain/src/project/setup-checklist.ts`: `setupChecklist(input)` — pure rules, like the next step (ADR-017): *Specification folder* (folder exists → done, else missing), *Intent* (approved → done, Draft → recommended, none → missing), *Skills* (project skills → done, base skills → recommended *Customize*), *Definition of done* (implementation skill's DoD differs from the base items → done, else recommended *Define*), *Check commands* (confirmed → done, unconfirmed / changed → missing *Review*, none declared → recommended), *Approval rules* (any active effective rule → done, else recommended), *AI provider* (AI available → done, else missing *Set up*). Each item has a detail line, an action label and a target (intent area, setup wizard, Settings section project / skills / rules).
- `packages/core/src/composition.ts`: inputs from the index (intent approval), the spec folder on disk, `SkillService` (project skills, effective implementation skill vs. `baseSkill`), `CheckService.pending`, the effective rules and the capabilities; IPC query `setupChecklist.get` (items + dismissed) and command `setupChecklist.dismiss {dismissed}` (emits `project.changed`). Migration 39 adds `project_settings.setup_checklist_dismissed`; `SettingsRepository.setupChecklistDismissed` / `setSetupChecklistDismissed`.
- `packages/ui/src/dashboard/SetupChecklist.tsx` (+ `dashboard.css`): card *Set up this project* on the dashboard while items are open and not dismissed (*Dismiss*), each item with status badge (Done / Recommended / Missing), detail and link; reloads on `skills.changed`, `project.changed`, `capabilities.changed` and shell-state changes (AC-2). Mode `overview` in the Projects area (*Setup checklist* for the current project, *Show on the dashboard* after dismissing).
- `packages/ui/src/App.tsx`: links open the intent area, the setup wizard or the settings; `SettingsArea` got `initialSection` / `onSectionShown` and scrolls to the section once rendered.
- Deviation: the card is shown for every open project with open items (not only right after create/adopt) — an existing project gets it too (FR-122 "for new and existing projects").

## Test Coverage
- Tests: `packages/domain/test/setup-checklist.test.ts` (8: order/targets and one test per item rule, AC-4), `packages/core/test/setup-checklist-ipc.test.ts` (1: derived from the project, follows skill and confirmation changes, dismiss), `packages/adapters/sqlite/test/settings.test.ts` (+1), `packages/ui/test/setup-checklist.test.tsx` (3), `packages/ui/test/settings-section.test.tsx` (1) — 14 new.
