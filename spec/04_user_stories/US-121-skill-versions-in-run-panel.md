---
id: US-121
title: Show used skills per run
status: done
size: S
epic: Artifact skills (Release 3)
---

## Business Value
When results differ, users can see which standards a run used and whether they changed since.

## Description
As a **product owner**, I want to **see in the run panel which skills a run used** so that **I can explain differences between runs**.

## Acceptance Criteria
- [x] AC-1: The run panel lists each used skill as *artifact (source, mode) · short hash*.
- [x] AC-2: If the current effective skill hash differs, the entry shows *changed since this run*.
- [x] AC-3: Runs from before Release 3 show *built-in conventions*.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-21
- Related requirements: FR-128
- Release: R3
- Reads `run_skill`.

## Dependencies
- US-117 Runs use the effective skill and record it

## Implementation Details
- `packages/ipc-contract/src/contract.ts`: query `runs.skills` (artifact, source, mode, content hash, base version, `changed`).
- `packages/core/src/composition.ts`: reads `run_skill` (`ExecutionStore.runSkills`) and compares each hash with the current effective skill of the run's project (`SkillService.all`); `changed` is false if the skills cannot be resolved.
- `packages/ui/src/executions/ExecutionsArea.tsx` (`RunSkills`, `styles/areas/executions.css`): above the context in the run panel's *Context* tab, one line per skill *Label (source, mode) · first 8 hash characters* with a *changed since this run* badge; runs without recorded skills (before Release 3) show *Skills: built-in conventions*. Labels shared with the settings (`SKILL_LABELS`).
- Deviation: the line sits in the *Context* tab (next to the assembled prompt it explains) rather than in the panel header, so the run list does not query skills for every tile.

## Test Coverage
- Tests: `packages/ui/test/executions.test.tsx` (+2: AC-1/AC-2, AC-3), `packages/core/test/skills-runs-ipc.test.ts` (extended: AC-1/AC-2 over IPC with a real project skill change) — 2 new tests, 1 extended; `RunSkills` is fully covered by the UI tests.
