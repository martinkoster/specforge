---
id: US-108
title: Show execution boundaries and model per run
status: done
size: S
epic: Transparency & environment
---

## Business Value
Users understand what leaves their machine and which model did the work (FR-057).

## Description
As a **SpecForge user**, I want to **see what the agent runtime sends to its provider and which model each run used** so that **I can judge privacy and cost implications**.

## Acceptance Criteria
- [x] AC-1: The Claude Code settings show the external-provider notice ("Claude Code sends prompts and code to its configured AI provider") and the configured provider.
- [x] AC-2: Every run record shows provider and model as reported by the adapter, or "n/a".
- [x] AC-3: FR-057 acceptance passes.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-025 (4); service_design.md AgentAdapter
- Related requirements: FR-057
- Release: R2

## Dependencies
- None

## Implementation Details
Files created / modified:
- `packages/application/src/ports/agent-adapter.ts` — adapter event `model` (provider, model)
- `packages/adapters/agent-claude-code/src/adapter.ts` — `providerOf(env)` (Amazon Bedrock / Google Vertex AI / Microsoft Foundry / Anthropic API); the SDK init message yields `session` and `model` events
- `packages/adapters/agent-mock/src/mock-adapter.ts` — `model` step; `packages/core/src/test-agent.ts` — the scripted agent reports "Scripted test agent" / `test-model`
- `packages/adapters/sqlite/src/execution-store.ts` — provider/model per run from the run's latest `model` event (runs overview and `runUsage`)
- `packages/ipc-contract/src/contract.ts` — `provider` / `model` on `runs.overview` and `runs.list`; `packages/core/src/composition.ts`
- UI: `settings/EnvironmentStatus.tsx` (execution-boundary notice with the configured provider), `executions/ExecutionsArea.tsx` (column *Model*, "n/a" when not reported), `executions/RunLog.tsx` (log line "Model … via …"), `executions/usage-format.ts`

Decisions / deviations:
- Provider and model are read from the run events instead of new `run` columns, so every run kind (implementation, specification, chat) gets them without changes to the run paths.

## Test Coverage
- Coverage (lines): `adapter.ts` (Claude Code) 92 %, `mock-adapter.ts` 95 %, `EnvironmentStatus.tsx` 96 %, `ExecutionsArea.tsx` 94 %, `RunLog.tsx` 94 %
- Test files: `packages/adapters/agent-claude-code/test/adapter.test.ts` (+1, existing event test extended), `packages/core/test/usage-ipc.test.ts` (FR-057 acceptance: implementation and chat runs show provider and model), `packages/ui/test/usage.test.tsx` (boundary notice, model column, formatting)
- 4 new tests
