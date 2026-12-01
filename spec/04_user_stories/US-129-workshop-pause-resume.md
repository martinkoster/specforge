---
id: US-129
title: Pause and resume the workshop
status: done
size: S
epic: Intent workshop (Release 3)
---

## Business Value
A workshop can span several sittings without losing the conversation.

## Description
As a **product owner**, I want to **pause a workshop and resume it later, also after a restart** so that **I can think between sessions**.

## Acceptance Criteria
- [x] AC-1: *Pause* (or closing the view/app) keeps the session; the intent phase card shows *Workshop paused — Resume (n/m key points)*.
- [x] AC-2: Resuming shows the previous dialogue and coverage and continues with agent session resume.
- [x] AC-3: If the agent session cannot be resumed, a new session starts with the stored summary and the current file; the next question continues the open key points.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-029, spec/03_design/functional_design/use_cases.md#UC-050
- Related requirements: FR-120
- Release: R3
- Rolling summary stored after each turn.

## Dependencies
- US-127 Intent workshop sessions in the core

## Implementation Details
- `packages/application/src/specs/workshop-service.ts`: `pause(sessionId)` (state `paused`; dialogue, coverage, agent session and summary stay); an answer opens the session again. `recover()` — called once by the core at start-up — pauses sessions that were open and marks turns that were still running as failed ("SpecForge was closed during this turn; answer again to continue."). AC-3: when a resumed turn fails (the agent session is gone or cannot be resumed), the turn is retried once in a new agent session whose prompt has the intent skill, the coverage, the current intent file and the rolling summary (stored on every answer); the failed run is kept in the run list, the turn points to the new run. Adapters without resume start a new session directly (US-127).
- `packages/adapters/sqlite/src/workshop-repository.ts`: `recover(reason)` in one transaction.
- `packages/ipc-contract` / `packages/core`: command `workshop.pause`; `workshop.recover()` after wiring.
- `packages/ui/src/intent/IntentWorkshop.tsx`: header button *Pause* (replaces *Back to intent*); unmounting the view pauses the session unless it is finished; after a failed/interrupted turn the reason is shown with the last question, answering continues.
- `packages/ui/src/dashboard/DashboardArea.tsx` (+ `dashboard.css`): card *Intent workshop* — *Workshop paused* / *Workshop in progress* with *Resume (n/m key points)*; `App.tsx` opens the intent area with `resumeWorkshop`, which opens the session right away (`IntentArea` props `resumeWorkshop` / `onResumed`). The intent area keeps *Resume workshop (n/m key points)* (US-128).
- Deviation: the "intent phase card" of the story is the dashboard card below the phase stepper (the stepper itself has no per-phase cards).

## Test Coverage
- Tests: `packages/application/test/workshop-service.test.ts` (+2: pause/recover, new session after a failed resume), `packages/adapters/sqlite/test/workshop-repository.test.ts` (recover), `packages/core/test/workshop-ipc.test.ts` (+1: pause, restart of the core on the same app data, resume with the same agent session), `packages/ui/test/intent-workshop.test.tsx` (+3: Pause / unmount, interrupted turn, resume from the dashboard), `packages/ui/test/dashboard.test.tsx` (+1), `packages/main/test/workshop.e2e.test.ts` (extended: Pause → dashboard card → Resume) — 7 new.
