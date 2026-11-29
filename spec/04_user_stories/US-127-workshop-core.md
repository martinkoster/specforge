---
id: US-127
title: Intent workshop sessions in the core
status: ready for development
size: M
epic: Intent workshop (Release 3)
---

## Business Value
The intent can be developed turn by turn with the AI, with every change recorded and undoable.

## Description
As a **product owner**, I want to **have workshop sessions with structured turns and per-turn baselines** so that **the AI can guide me through the key points and I can undo every update**.

## Acceptance Criteria
- [ ] AC-1: `workshop.start` opens (or returns) the single non-finished session for the intent file, with the key points from the effective intent skill.
- [ ] AC-2: Each answer starts a `workshop` run resuming the agent session; writes are limited to the intent file and go through the relay (offer *Always allow for this workshop*).
- [ ] AC-3: Before each turn a baseline of the intent file is stored (git temporary-index blob / snapshot blob); `workshop.undo` restores it (3-way if edited since) and marks the turn reverted.
- [ ] AC-4: The fenced `specforge-workshop` block is validated (question, suggestions, key point, coverage, changed sections, propose finish); an invalid block keeps the previous coverage and stores the raw answer.
- [ ] AC-5: `workshop.finish` writes open key points under *Open questions*, sets the intent to Draft and finishes the session.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-029, spec/03_design/technical_design/service_design.md#WorkshopService, spec/03_design/technical_design/data_model.md §2.6
- Related requirements: FR-118, FR-119
- Release: R3
- Reuse ADR-026 baseline code; workshop runs are spec runs (outside the concurrency limit, non-git writer rule).
- Scripted test agent learns `specforge-workshop` blocks.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
