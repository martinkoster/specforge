---
id: US-109
title: Usage and cost overview
status: done
size: M
epic: Transparency & environment
---

## Business Value
Token usage and cost are visible per run, phase and project, so users can control spending (FR-090).

## Description
As a **SpecForge user**, I want to **see token usage and cost per run, per phase and per project** so that **I know what the AI work costs**.

## Acceptance Criteria
- [x] AC-1: Every run (incl. chat and specification runs) shows its usage from `run_result.usage` labelled "as reported by <runtime>", or "n/a".
- [x] AC-2: The view `v_usage_by_phase` maps runs to phases (intent, requirements, design, stories, implementation, chat); the dashboard usage widget shows the project total and per-phase totals with a time filter.
- [x] AC-3: The execution view shows usage per run and the filtered total.
- [x] AC-4: FR-090 acceptance passes ($0.42 + $0.31 → Implementation $0.73).

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-037; user_flows.md UF-12 (6); technical_design/data_model.md §2.4
- Related requirements: FR-090
- Release: R2
- Usage is already captured by the adapters and stored in `run_result.usage` (Release 1).

## Dependencies
- None

## Implementation Details
Files created / modified:
- `packages/domain/src/execution/usage.ts` (new) — `runPhase` (implementation and chat by kind; specification runs by the phase folder in their trigger, any specification root; feature review / impact / analysis → intent; epic check → stories) and `usageTotals` (project and per-phase totals, runs without reported usage counted as "without usage", time filter)
- `packages/adapters/sqlite/src/execution-store.ts` — `runUsage(projectId)` and usage per run in the runs overview, from the run's latest `usage` event
- `packages/ipc-contract/src/contract.ts` — `usage.summary` (runtime name, total, phases), `usage` on runs; `packages/core/src/composition.ts` — runtime names ("Claude Code", "the test agent")
- `packages/core/src/test-agent.ts` — a story title "… costs $0.42" makes the run report that cost
- UI: `dashboard/UsageWidget.tsx` (new: total and per-phase costs, period filter All time / 30 days / 7 days / Today, "As reported by …"), `dashboard/DashboardArea.tsx`, `executions/ExecutionsArea.tsx` (column *Usage*, run-kind filter and the total of the shown runs "as reported by …"), `styles/areas/dashboard.css`, `styles/areas/executions.css`
- `spec/03_design/technical_design/data_model.md` — usage from run events, `runPhase`

Decisions / deviations:
- `run_result.usage` was never filled in Release 1; usage is read from the `usage` run events every adapter emits (all run kinds). The phase mapping is the domain function `runPhase` instead of the SQL view `v_usage_by_phase`, because the phase of a specification run follows from its trigger text.

## Test Coverage
- Coverage (lines): `usage.ts` 100 %, `usage-format.ts` 100 %, `UsageWidget.tsx` 100 %, `ExecutionsArea.tsx` 94 %, `DashboardArea.tsx` 94 %
- Test files: `packages/domain/test/usage.test.ts` (3), `packages/core/test/usage-ipc.test.ts` (FR-090 acceptance: $0.42 + $0.31 → Implementation $0.73; chat run without usage; time filter), `packages/ui/test/usage.test.tsx` (usage column, filtered total, widget with period filter)
- 9 new tests
