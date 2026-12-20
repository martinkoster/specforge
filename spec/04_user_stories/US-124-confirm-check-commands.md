---
id: US-124
title: Confirm check commands
status: done
size: S
epic: Definition of done (Release 3)
---

## Business Value
Commands that arrive with a cloned repository never run without the user having seen them.

## Description
As a **product owner**, I want to **confirm the exact check commands of a project before SpecForge runs them** so that **no repository can make SpecForge execute commands I have not approved**.

## Acceptance Criteria
- [x] AC-1: Unconfirmed or changed commands are listed with their exact argument lists in the review callout and in Settings → Skills (implementation).
- [x] AC-2: *Confirm* stores the fingerprint machine-locally; the next run executes the checks.
- [x] AC-3: In Review, *Confirm and run checks* runs them in the same execution space (`attempt` + 1) and refreshes the results.
- [x] AC-4: Changing one command in the skill makes the set unconfirmed again.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-22, spec/03_design/technical_design/c4_architecture.md#ADR-028
- Related requirements: FR-131
- Release: R3
- IPC `checks.confirm`, `checks.pending`, `run.checks.runNow`.

## Dependencies
- US-123 Run check commands after implementation runs

## Implementation Details
- `packages/application/src/execution/check-service.ts`: `CheckService.pending(projectId)` (declared checks of the effective implementation skill, fingerprint, state `none` / `unconfirmed` / `changed` / `confirmed`, confirmation date), `confirm(projectId, fingerprint)` (only the fingerprint of the list currently declared — a list that changed since it was shown is refused), `runNow(runId)` (implementation/correction runs whose story is in Review, confirmed list, existing execution space; attempt = highest + 1, log sequence continues after the run's last event, agent environment without secrets, redacted output). `withoutSecrets` moved to `check-runner.ts` and shared with the ExecutionService.
- `packages/ipc-contract`: queries `checks.pending`, `runs.checks`; commands `checks.confirm` (emits `skills.changed`), `checks.runNow` (emits `project.changed`).
- `packages/core/src/composition.ts`: one `CheckRunner` for runs and *Run now*; the execution space of a run is its worktree (`execution_space.worktree_path`) or, in non-git mode, the project folder — only while it exists.
- `packages/ui/src/review/CheckConfirmation.tsx` (+ `styles/areas/review.css`): warning callout *Check commands await confirmation* / *…changed since they were confirmed* listing every command as its exact JSON argument list with timeout and pass condition; in the review (`ReviewPanel`, below the summary) *Confirm and run checks* plus the latest attempt's results; in Settings → Skills → Implementation *Confirm* and, once confirmed, the confirmation date. Reloads on `skills.changed`.
- The confirmation is stored only in the local database (`check_confirmation`), so clones never arrive confirmed. The full DoD checklist in the review is US-125.

## Test Coverage
- Lines: `check-service.ts` 100 %, `CheckConfirmation.tsx` 94.1 %; full suite 1607 passed.
- Tests: `packages/application/test/check-service.test.ts` (4), `packages/ui/test/check-confirmation.test.tsx` (4), `packages/core/test/skills-runs-ipc.test.ts` (US-123 test extended with confirm + run now over IPC, +1 AC-4) — 9 new.
