---
id: US-122
title: Definition of done in prompt and structured result
status: done
size: M
epic: Definition of done (Release 3)
---

## Business Value
Every implementation run states explicitly how it meets the project's definition of done.

## Description
As a **product owner**, I want to **have implementation runs report every definition-of-done item** so that **I see per item whether the agent considers it met**.

## Acceptance Criteria
- [x] AC-1: The DoD items of the effective implementation skill are part of the implementation and correction prompt.
- [x] AC-2: The result schema (ADR-008) accepts `dod: [{id, status: met|not_met|not_applicable, note}]`; results are stored in `run_result.dod_items`.
- [x] AC-3: Items without a report are stored as `not_reported`; unknown ids are ignored with a log entry.
- [x] AC-4: The scripted test agent and MockAdapter can emit DoD reports (for E2E).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-028, spec/03_design/functional_design/use_cases.md#UC-052
- Related requirements: FR-129, FR-036
- Release: R3
- Extend `result-parser.ts` zod schema backwards compatibly.

## Dependencies
- US-117 Runs use the effective skill and record it

## Implementation Details
- `packages/application/src/execution/context-assembler.ts`: when the effective implementation skill has DoD items, the system appendix gets a "## Definition of done" section (`- <id>: <text>` per item and the request to report each in the result's `dod` list) before the result instruction; it applies to every start kind (implement, correct, resume, retry) and counts towards the context budget. `AssembledContext.dod` returns the items. The base implementation skill brings two items (`acceptance`, `tests`).
- `packages/application/src/execution/result-parser.ts`: optional `dod: [{id, status: met|not_met|not_applicable, note?}]` in the result schema (backwards compatible); `dodReports(items, reported)` → one `DodItemReport {itemId, status, note}` per item in skill order, `not_reported` for missing ones, unknown ids returned separately.
- `packages/application/src/execution/execution-service.ts`: `RunPromptBuilder.build` may return `dod`; on completion the reports are saved with the result (also when the result is unavailable: all `not_reported`), unknown ids are logged as an output event ("Ignored the definition-of-done report for unknown item …").
- `packages/adapters/sqlite`: migration 36 adds `run_result.dod_items` (JSON, default `[]`); `saveResult` / `runResult` read and write it. `packages/ipc-contract`: `runs.result` returns `dodItems` (default `[]`). `packages/core/src/execution.ts`: `ContextPromptBuilder` passes the items on.
- `packages/adapters/agent-mock/src/dod-report.ts`: `dodItemIds(request)`, `dodReport(request, overrides)`, `structuredResult(result)` for scripted runs; `packages/core/src/test-agent.ts` reports every DoD item of implementation and correction runs (a story title containing "unmet" reports the first item as not met) for the E2E suite.
- Showing the reports in the review is US-125.

## Test Coverage
- Lines: `result-parser.ts` 100 %, `context-assembler.ts` 100 %, `execution-service.ts` 97.6 %, `execution-store.ts` 75.1 % (sqlite tests only).
- Tests: `packages/application/test/dod.test.ts` (5), `execution-service.test.ts` (+2), `packages/adapters/sqlite/test/execution-store.test.ts` (+1), `packages/adapters/agent-mock/test/dod-report.test.ts` (2), `packages/core/test/test-agent.test.ts` (+1), `packages/core/test/skills-runs-ipc.test.ts` (+1, end to end over IPC) — 12 new; `execution-ipc.test.ts` expects the base DoD reports.
