---
id: US-110
title: Environment status and re-run setup
status: done
size: S
epic: Transparency & environment
---

## Business Value
Users can check and repair their environment at any time instead of only at first start (FR-075).

## Description
As a **SpecForge user**, I want to **see the environment status and re-open the setup wizard from Settings** so that **I can fix problems with the runtime, credentials or Git myself**.

## Acceptance Criteria
- [x] AC-1: Settings → *Environment* shows runtime (path, version, verified), provider credentials (configured / not configured — never the value), Git (version, capability) and default rules.
- [x] AC-2: *Re-run health check* refreshes the status and the capabilities (limited mode updates immediately).
- [x] AC-3: *Open setup wizard* re-opens the wizard with current values.
- [x] AC-4: FR-075 acceptance passes (missing runtime → status missing, limited mode).

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-028; service_design.md SetupService
- Related requirements: FR-075
- Release: R2

## Dependencies
- None

## Implementation Details
Files created / modified:
- `packages/application/src/setup/setup-service.ts` — `environment()`: runtime (path, version, verified; *missing* when a verified executable was removed), provider (kind, label, connection state, its agent variables with secret values replaced by "stored in the OS credential store", non-secret form fields), Git (version and capability: merge-tree ≥ 2.38, scratch worktree ≥ 2.30, too old below), default rule count; `saveProvider` keeps the stored key when the configured provider is saved again with an empty key field
- `packages/core/src/composition.ts` — `setup.environment`; a verified Claude Code executable that no longer exists counts as missing for the health check and the adapter (limited mode, FR-075)
- `packages/ipc-contract/src/contract.ts` — query `setup.environment`
- UI: `settings/EnvironmentStatus.tsx` (new: Settings → *Environment* with status badges, *Change…* per entry opening the wizard at that step, *Re-run health check*, *Open setup wizard*), `settings/SettingsArea.tsx` (first section *Environment*), `setup/SetupWizard.tsx` (`initialStep`, `onClose` → *Back to Settings* instead of *Skip setup*; runtime path and provider kind/fields pre-filled, hint that a stored key may stay empty), `App.tsx` (wizard opened from Settings returns to Settings), `styles/areas/settings.css`

Decisions / deviations:
- Each environment entry has a *Change…* button that opens the setup wizard directly at the matching step (in addition to *Open setup wizard*), so the agent configuration is easy to find after the first start.
- Re-opened from Settings, the wizard shows *Back to Settings* instead of *Skip setup* (leaving does not mark the setup as skipped) and returns to Settings when finished.

## Test Coverage
- Coverage (lines): `setup-service.ts` 100 %, `EnvironmentStatus.tsx` 96 %, `SetupWizard.tsx` 91 %, `SettingsArea.tsx` 92 %, `composition.ts` 91 %
- Test files: `packages/application/test/setup-service.test.ts` (+4), `packages/core/test/capabilities-ipc.test.ts` (+1, FR-075 acceptance: verified runtime OK → executable removed → status missing and limited mode; the API key never appears in the status), `packages/ui/test/environment-status.test.tsx` (5)
- 10 new tests
