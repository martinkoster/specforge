---
id: US-123
title: Run check commands after implementation runs
status: ready for development
size: M
epic: Definition of done (Release 3)
---

## Business Value
The review gets deterministic evidence (tests, lint, coverage) produced by SpecForge rather than the agent's claims.

## Description
As a **product owner**, I want to **have SpecForge run the declared check commands after an implementation run** so that **I can rely on real results when I review**.

## Acceptance Criteria
- [ ] AC-1: After an implementation/correction run completes, the story shows sub-state *Checking… (n/m)* and the run slot stays occupied until all checks finished.
- [ ] AC-2: Checks run sequentially with `spawn` and an argument array (no shell) in the run's worktree / snapshot workspace, with the agent environment minus provider secrets.
- [ ] AC-3: Each check has a timeout (default 600 s); on timeout the process tree is killed and the status is `timed_out`; a check that cannot start is `error`.
- [ ] AC-4: Status `passed` requires exit code 0 and, if declared, the pass condition (regex with one numeric group compared with `min`/`max`, measured value stored).
- [ ] AC-5: Output is redacted and stored in the run log store; results in `check_result`.
- [ ] AC-6: Checks run only if the project's confirmed fingerprint equals the declared list's fingerprint; otherwise every check is stored as `awaiting_confirmation` and nothing is executed.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-028, spec/03_design/technical_design/service_design.md#CheckRunner, spec/03_design/technical_design/data_model.md §2.6
- Related requirements: FR-130, FR-131, NFR-034
- Release: R3
- Use ProcessRegistry for tree kill; never run in the main workspace.
- Migration: `check_confirmation`, `check_result`.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
