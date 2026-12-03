---
id: US-123
title: Run check commands after implementation runs
status: done
size: M
epic: Definition of done (Release 3)
---

## Business Value
The review gets deterministic evidence (tests, lint, coverage) produced by SpecForge rather than the agent's claims.

## Description
As a **product owner**, I want to **have SpecForge run the declared check commands after an implementation run** so that **I can rely on real results when I review**.

## Acceptance Criteria
- [x] AC-1: After an implementation/correction run completes, the story shows sub-state *Checking… (n/m)* and the run slot stays occupied until all checks finished.
- [x] AC-2: Checks run sequentially with `spawn` and an argument array (no shell) in the run's worktree / snapshot workspace, with the agent environment minus provider secrets.
- [x] AC-3: Each check has a timeout (default 600 s); on timeout the process tree is killed and the status is `timed_out`; a check that cannot start is `error`.
- [x] AC-4: Status `passed` requires exit code 0 and, if declared, the pass condition (regex with one numeric group compared with `min`/`max`, measured value stored).
- [x] AC-5: Output is redacted and stored in the run log store; results in `check_result`.
- [x] AC-6: Checks run only if the project's confirmed fingerprint equals the declared list's fingerprint; otherwise every check is stored as `awaiting_confirmation` and nothing is executed.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-028, spec/03_design/technical_design/service_design.md#CheckRunner, spec/03_design/technical_design/data_model.md §2.6
- Related requirements: FR-130, FR-131, NFR-034
- Release: R3
- Use ProcessRegistry for tree kill; never run in the main workspace.
- Migration: `check_confirmation`, `check_result`.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
- `packages/domain/src/story/state-machine.ts`: execution sub-state `checking`; `startChecks` (running / awaiting permission → checking), `completeRun` also from `checking`; fail / interrupt / cancel treat `checking` as an active run.
- `packages/application/src/execution/check-runner.ts`: `checkFingerprint` (SHA-256 of the normalised list — id, argv, timeout, pass condition; order matters), `evaluateCheck` (passed = exit code 0 and, if declared, the first numeric capture group of `pattern` within `min`/`max`; the measured value is kept), `CheckRunner.run` (no matching confirmation → every check `awaiting_confirmation`, nothing executed; otherwise sequential runs with timeout `timeoutSec` or 600 s, a redacted log line per check `[check <id>] <command> — <status>` with up to 64 KB of output tail, `output_ref = run_event:<seq>`, results saved per attempt). Port `CheckProcesses`.
- `packages/application/src/execution/execution-service.ts`: `RunPromptBuilder.build` returns the skill's `checks`; after the result is saved and before the story moves to Review, the sub-state is `checking` with the notice *Checking… (n/m)*; the run (and its slot) ends only after the checks. The environment is the agent environment without the secret values.
- `packages/adapters/process/src/run-command.ts`: `runCommand(argv, {cwd, env, timeoutMs})` — `spawn` with `shell: false` (POSIX process group), combined stdout/stderr, `killTree` on timeout → `timed_out`; spawn failures → `error`. On Windows `.cmd`/`.bat` scripts are refused with an explanation (they can only be started through a shell).
- `packages/adapters/sqlite`: migration 37 `check_confirmation` (project, fingerprint, commands, confirmed_at) and `check_result` (PK run_id, attempt, check_id); `ExecutionStore.checkConfirmation` / `confirmChecks` / `saveCheckResults` / `checkResults`.
- `packages/core`: `ContextPromptBuilder` returns the effective skill's checks; `composition.ts` wires `CheckRunner` with `runCommand` and the execution store. `ipc-contract` / UI: sub-state `checking` (*Checking…* on the card).
- Deviations: in non-git mode the execution space is the snapshot workspace (the project folder), as for the agent itself. Confirming commands in the UI and *Run checks now* follow in US-124; showing the results in the review in US-125. Cancelling a run while its checks run is not handled specially (the current check finishes).

## Test Coverage
- Lines: `check-runner.ts` 97.9 %, `run-command.ts` 96.4 %; full suite 1598 passed (overall 95.4 % lines).
- Tests: `packages/application/test/check-runner.test.ts` (5), `execution-service.test.ts` (+2), `packages/adapters/process/test/run-command.test.ts` (3, real processes incl. tree kill), `packages/adapters/sqlite/test/execution-store.test.ts` (+1), `packages/domain/test/story-state-machine.test.ts` (transition table extended), `packages/core/test/skills-runs-ipc.test.ts` (+1 end to end: unconfirmed → awaiting confirmation, confirmed → passed with measured value, no provider key in the check environment) — 12 new.
