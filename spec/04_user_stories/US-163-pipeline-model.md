---
id: US-163
title: Pipeline model, templates and validation
status: done
size: M
epic: Story pipeline (Release 4)
---

## Business Value
A pure, tested model of the configurable pipeline that cannot express rule-breaking workflows.

## Description
As a **developer**, I want to **have a validated pipeline model with the Default and Classic templates** so that **every later feature builds on one correct definition**.

## Acceptance Criteria
- [x] AC-1: `@specforge/domain` exports `Pipeline`/`Stage` (id, name, description, skill, gate, writeScope, maxDurationS), the templates `defaultPipeline` (design → build → test) and `classicPipeline` (in_progress) and `pipelineTransitions(pipeline)`.
- [x] AC-2: `validatePipeline(pipeline, stageSkillNames)` rejects: 0 or > 8 stages, duplicate or reserved ids, unknown skills, an `auto` gate on the first stage, unknown gates or write scopes (NFR-037).
- [x] AC-3: The YAML schema of `.specforge/pipeline.yaml` (version 1) parses and serialises losslessly (round-trip property test).
- [x] AC-4: Domain coverage ≥ 90 %; fast-check properties for transitions (every stage reachable, Review only from the last stage).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-032, spec/03_design/technical_design/data_model.md §1.8, domain model (Pipeline, Stage)
- Related requirements: FR-137, FR-138, NFR-037
- Release: R4
- Pure TS, no I/O; layering enforced by dependency-cruiser.

## Dependencies
- US-155 Stage skills: artifact type `stage`, design-story and test

## Implementation Details
- `packages/domain/src/pipeline/pipeline.ts` (new, exported from `@specforge/domain`): `Stage` / `Pipeline` (version 1), `STAGE_GATES` / `STAGE_WRITE_SCOPES`, `MAX_PIPELINE_STAGES` (8), `RESERVED_STAGE_IDS`; templates `defaultPipeline` (design `design-story` human/none → build `implementation` auto/code → test `test` auto/code) and `classicPipeline` (`in_progress`, implementation, human, code); `pipelineTemplate` (default / classic / custom); `pipelineTransitions` (kinds `start` Ready → first stage by the user, `advance` by the target's gate — human = user, auto = system —, `complete` last stage → Review by the system, `return` Review → each stage by the user, `back_to_ready`; Done is never a target).
- `validatePipeline(pipeline, stageSkillNames)` returns `{path, message}` issues: version ≠ 1, 0 or > 8 stages, reserved / malformed (kebab- or snake_case) / duplicate ids, empty name, unknown skill, unknown gate, an `auto` (non-human) first gate, unknown write scope, non-positive or fractional `maxDurationS`.
- `pipelineFromDocument` / `pipelineToDocument`: plain-data mapping of the parsed file; wrong types and unknown keys (e.g. a `paths` list) are structural issues and yield no pipeline, so a write path can never be expressed (NFR-037).
- `packages/application/src/pipeline/pipeline-yaml.ts` (new, exported): `parsePipelineYaml` (YAML syntax errors become an issue) and `serializePipelineYaml` (`yaml`, version first, one block per stage). The domain stays dependency-free; the YAML text lives in the application layer, which already depends on `yaml`.

## Test Coverage
- `packages/domain/test/pipeline.test.ts` (15 tests, including fast-check properties: document round-trip; every stage reachable from Ready, Review only from the last stage, the first stage only from Ready by the user, the actor of a move follows the gate).
- `packages/application/test/pipeline-yaml.test.ts` (5 tests, including the YAML text round-trip property).
- Domain coverage 98.7 % statements (`pipeline.ts` 98.2 % statements, 100 % lines).
