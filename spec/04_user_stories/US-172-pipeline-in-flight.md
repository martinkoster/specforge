---
id: US-172
title: Pipeline changes with stories in flight
status: done
size: S
epic: Story pipeline (Release 4)
---

## Business Value
Changing the pipeline never strands or silently re-routes running work.

## Description
As a **developer**, I want to **change the pipeline while stories are in progress without breaking them** so that **I can evolve the workflow at any time**.

## Acceptance Criteria
- [x] AC-1: Saving a pipeline that removes or reorders stages holding stories is refused with those stories listed.
- [x] AC-2: Renaming a stage or changing a transition's skill, gate or write scope is allowed and applies from that transition's next run.
- [x] AC-3: Switching the template is refused while any story is between Ready and Review.
- [x] AC-4: Stories keep the stage list pinned in their pass until Review or Ready; corrections continue that pass.

## Technical Notes
- Related design document: spec/03_design/technical_design/service_design.md (PipelineService), spec/03_design/functional_design/use_cases.md#UC-055
- Related requirements: FR-145
- Release: R4

## Dependencies
- US-165 Load, watch and save the project pipeline
- US-166 Stage runs on a shared story branch with handover

## Implementation Details
- `packages/domain/src/pipeline/in-flight.ts` (new, exported) — pure `inFlightConflicts(next, passes)`: per open pass the pinned stages the new pipeline removes and those whose position among the kept stages changes; renames, gates, skills, write scopes, durations and added stages never conflict.
- `packages/application/src/pipeline/pipeline-service.ts` — `PipelineStore.openPasses(projectId)`; `save` refuses with `{ok: false, kind: 'in_flight', message, stories: [{storyId, removed, reordered}]}` (stage names from the pinned pass) before writing; `applyTemplate` refuses a template switch while any pass is open (applying the template in force is no switch).
- `packages/adapters/sqlite/src/pipeline-repository.ts` — `openPasses` (passes without `ended_at`).
- `packages/ipc-contract/src/contract.ts` — `PipelineSaveResult` variant `in_flight` (for `pipeline.save` / `pipeline.applyTemplate`).
- Decision: a stage *holds* a story when it is in the story's open pass, not only the stage the story is in — FR-145's acceptance refuses removing *Test* while the story is in *Build*. Stories between Ready and Review are those with an open pass (leaving Ready starts it, Review / Ready end it; a correction reopens it, US-170), so the Classic pipeline's in-progress stories are covered as well.
- AC-2 and AC-4 were already provided by US-166 / US-170 (stage settings read at launch by id, the pass's pinned ids and order); their tests now guard them together with the refusals. An external edit of `.specforge/pipeline.yaml` cannot be refused; a pinned stage it drops keeps its name and cannot be launched (US-166).

## Test Coverage
- Lines: `domain/pipeline/in-flight.ts` 100 %, `application/pipeline/pipeline-service.ts` 98.8 %; the new repository method is covered by `stage-runs-store.test.ts`.
- Tests (10): `packages/domain/test/pipeline-in-flight.test.ts` (3), `packages/application/test/pipeline-service.test.ts` (4 new, 1 adapted: the pinned-stage case now comes from an external file edit), `packages/adapters/sqlite/test/stage-runs-store.test.ts` (1), `packages/core/test/pipeline-in-flight-ipc.test.ts` (1, real core + Git: refusals while the story waits after Plan, renamed Build used by its Build run).
