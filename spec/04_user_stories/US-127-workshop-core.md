---
id: US-127
title: Intent workshop sessions in the core
status: done
size: M
epic: Intent workshop (Release 3)
---

## Business Value
The intent can be developed turn by turn with the AI, with every change recorded and undoable.

## Description
As a **product owner**, I want to **have workshop sessions with structured turns and per-turn baselines** so that **the AI can guide me through the key points and I can undo every update**.

## Acceptance Criteria
- [x] AC-1: `workshop.start` opens (or returns) the single non-finished session for the intent file, with the key points from the effective intent skill.
- [x] AC-2: Each answer starts a `workshop` run resuming the agent session; writes are limited to the intent file and go through the relay (offer *Always allow for this workshop*).
- [x] AC-3: Before each turn a baseline of the intent file is stored (git temporary-index blob / snapshot blob); `workshop.undo` restores it (3-way if edited since) and marks the turn reverted.
- [x] AC-4: The fenced `specforge-workshop` block is validated (question, suggestions, key point, coverage, changed sections, propose finish); an invalid block keeps the previous coverage and stores the raw answer.
- [x] AC-5: `workshop.finish` writes open key points under *Open questions*, sets the intent to Draft and finishes the session.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-029, spec/03_design/technical_design/service_design.md#WorkshopService, spec/03_design/technical_design/data_model.md §2.6
- Related requirements: FR-118, FR-119
- Release: R3
- Reuse ADR-026 baseline code; workshop runs are spec runs (outside the concurrency limit, non-git writer rule).
- Scripted test agent learns `specforge-workshop` blocks.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
- `packages/application/src/specs/workshop-service.ts`: `WorkshopService` — `start(projectId, intentPath?)` returns the non-finished session of the intent file or creates one (key points of the effective intent skill, all `open`, skill hash) and starts the opening turn; `answer(sessionId, {answer} | {skip} | {focusKeyPointId})` stores the answer on the current turn and starts the next one; `undo`, `finish`, `get`, `idle`. Each turn is a `workshop` run via `runAgent` with `writeScope` = intent file (built-in deny for everything else, shell commands denied), resuming `agent_session_id` when the adapter can resume — otherwise a new session with skill, key points, current file and the rolling summary. `parseWorkshopBlock` validates the fenced `specforge-workshop` block (zod); an invalid or missing block keeps the coverage and stores the raw answer.
- Baselines: before each turn the intent file is stored as a blob (`baselineRef`), after it again (`afterRef`, unchanged file = same ref). Undo targets the last completed, not reverted turn that changed the file: unchanged since → baseline restored (or the file removed); edited since → the reverse patch of the turn is applied to the current content (`diff`, one line of context); overlapping edits → `{ ok: false, conflict: true }`. The coverage before the turn is restored too (`coverageBefore`, an addition to the data model).
- Finish: open/partial key points as `- <label>: not covered / partly covered in the intent workshop.` under `## Open questions` (section created if missing), front-matter `approval: draft` (approved_at removed), session `finished`.
- `packages/domain/src/permissions/policy.ts`: `workshop` is a spec run kind (rules `appliesTo: spec`, outside the story concurrency limit). `always-allow.ts` / `PendingPermission.writeScope`: *Always allow* in a workshop run creates a project rule `*` with pattern `**/<intent path>` (any file tool on that file only).
- `packages/adapters/git/src/workspace-trees.ts`: `writeBlob` (`git hash-object -w`, index and working tree untouched); non-git: `SnapshotStore.putObject` / `readObject`.
- `packages/adapters/sqlite`: migration 38 (`workshop_session` with a partial unique index for non-finished sessions per intent file, `workshop_turn`), `WorkshopRepository`.
- `packages/ipc-contract`: commands `workshop.start`, `workshop.answer`, `workshop.undo`, `workshop.finish`; query `workshop.get`; event `workshop.updated`. `packages/core/src/composition.ts` wires the service (AI changes to the intent mark it Draft and re-index it).
- `packages/core/src/test-agent.ts`: the scripted test agent writes the intent skeleton on the opening turn, one section per answer (first open key point → covered), skip → partial, and ends every turn with a `specforge-workshop` block.
- Not in this story: pause/resume UI (US-129), the workshop view and the *Always allow for this workshop* label in the permission prompt (US-128).

## Test Coverage
- Tests: `packages/application/test/workshop-service.test.ts` (9), `packages/core/test/workshop-ipc.test.ts` (2: git and non-git end to end with the scripted test agent), `packages/adapters/sqlite/test/workshop-repository.test.ts` (1), `packages/adapters/git/test/workspace-trees.test.ts` (+1 `writeBlob`), `packages/application/test/always-allow.test.ts` (+1) — 14 new.
