---
id: US-151
title: Decision log in the structured result
status: done
size: M
epic: Skill rules and decision log (Release 4)
---

## Business Value
Every skill-driven run reports what it decided and which rule it followed, so decisions become traceable.

## Description
As a **product owner**, I want to **have runs report their decisions with the rules they followed** so that **I can check that the AI worked by the skill**.

## Acceptance Criteria
- [x] AC-1: The result schema (ADR-008) accepts `decisions: [{text, rules, rationale, deviation?, deviationReason?}]` backwards compatibly; decisions are stored in `run_decision` (migration per data model).
- [x] AC-2: Rule ids are validated against the rule snapshot of the run's skill version; unknown ids are stored as `unknownRuleIds` and logged as a run output line.
- [x] AC-3: A result without decisions stores none and is reported as *no decisions reported* (FR-150).
- [x] AC-4: The result instruction asks for decisions in every skill-driven run kind (implementation, correction, spec, analyze, quality check).
- [x] AC-5: MockAdapter and the scripted test agent can emit decisions (one citing an unknown rule when the story title contains `unknownrule`).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-035, spec/03_design/technical_design/service_design.md (ResultParser), spec/03_design/technical_design/data_model.md (`run_decision`)
- Related requirements: FR-150, FR-036, NFR-040
- Release: R4
- Extend `result-parser.ts`; IPC `runs.decisions {runId}`.

## Dependencies
- US-149 Skill rules in skill files and prompts

## Implementation Details
- `packages/application/src/execution/result-parser.ts`: `decisions: [{text, rules, rationale, deviation?, deviationReason?}]` in the result schema (optional, defaults `rules: []`, `rationale: ''`, `deviation: false`); `DECISIONS_RESULT_FIELD` / `DECISIONS_INSTRUCTION` (also part of `RESULT_INSTRUCTION`); `decisionRecords(decisions, rules)` validates the cited ids against the rule snapshot (`unknownRuleIds` per decision, de-duplicated ids, log lines "Decision n cites unknown rule X."); `parseDecisions(finalText)` reads only the `decisions` of the last `specforge-result` block for run kinds with another result shape (an invalid list is dropped and logged).
- `packages/application/src/execution/execution-service.ts`: `RunPromptBuilder.build` returns `rules` (snapshot of the run's skills); after a completed run the decisions are validated, redacted and stored via the optional `saveDecisions` (an empty list for results without decisions or without a result); unknown ids share the run output line with the ignored DoD reports.
- `packages/application/src/specs/agent-run.ts`: runs with skills (specification, analyze, quality check; workshop runs too) parse, validate (rules of all used skills), redact and store their decisions; unknown ids / invalid lists become a run output line.
- Prompts (AC-4): `spec-run-service.ts` (`specPrompt` ends with a `specforge-result` block for the decisions), `quality-service.ts` (decisions next to the findings), implementation/correction via `RESULT_INSTRUCTION`.
- `packages/adapters/sqlite`: migration 43 `run_decision` (PK `(run_id, seq)`, JSON `rule_ids` / `unknown_rule_ids`, `deviation` 0/1, `deviation_reason`); `saveDecisions` (replaces the run's rows) / `runDecisions`.
- `packages/ipc-contract` + `packages/core/src/composition.ts`: query `runs.decisions {runId}` → `{decisions, rules}` (rules with artifact from `run_skill.rules_json`, so the texts stay those of the version used, NFR-040). `packages/core/src/execution.ts`: the prompt builder returns the rule snapshot.
- `packages/adapters/agent-mock/src/decision-report.ts`: `ruleIds(request)` (from the `## Rules` section of the system appendix or prompt), `decisionReport(request, {deviate, unknownRule})` (`UNKNOWN_RULE_ID = 'ZZ-404'`). `packages/core/src/test-agent.ts`: implementation/correction results report one decision citing the first rule; story titles with `deviate` declare a deviation, with `unknownrule` add a decision citing `ZZ-404`.
- Deviation: decisions are stored for every skill-driven run through `runAgent`, including workshop turns (the workshop prompt does not ask for them, so they normally store none).

## Test Coverage
- Lines: `result-parser.ts` 97.7 %, `execution-service.ts` 96.6 %, `agent-run.ts` 94.3 %, `execution-store.ts` 77.1 %; `decision-report.ts` fully exercised by its tests.
- Tests: `packages/application/test/decision-log.test.ts` (8: schema, `parseDecisions`, `decisionRecords`, implementation run storage + log line, no decisions, prompts and storage of spec runs and quality checks), `packages/adapters/sqlite/test/execution-store.test.ts` (+1), `packages/adapters/agent-mock/test/decision-report.test.ts` (2), `packages/core/test/test-agent.test.ts` (+1), `packages/core/test/skills-runs-ipc.test.ts` (+2 over IPC: stored log with rule snapshot after a skill edit, unknown-id log line; spec run asked for decisions, none stored) — 14 new tests.
- Full suite: 1834 passed; the only failure (`styles.test.ts`) was a stylesheet of US-152 created during the run before its import was added — passes now.
