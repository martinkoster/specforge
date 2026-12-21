---
id: US-247
title: Index decision status, intent decisions and heading lines
status: done
size: M
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
The register, dashboard, Go to element and story drawer read decisions from the index quickly, without parsing large design files on every render.

## Description
As a **SpecForge user**, I want to **have ADRs and intent decisions indexed with their status and position** so that **decisions can be listed, counted and opened at their heading**.

## Acceptance Criteria
- [x] AC-1: Migration 53 adds `element.decision_status` and `element.line`; the index is rebuilt once after the upgrade.
- [x] AC-2: The indexer stores for every element its 1-based heading line; for `ADR-n` headings the status from the `**Status**` line (`proposed` / `accepted` / `deprecated` / `superseded`, else `unknown`) and a date when present.
- [x] AC-3: Rows of the intent's decisions table (`| Dn | Title (date) | … |`) become elements of type `decision` with title, date, line and status (`superseded` when the row says it is replaced, else `accepted`).
- [x] AC-4: `decisions.register({projectId})` returns `{entries, files, nextAdrId}` sorted by number (ADR then intent), reading only the index; `elements.search` returns `line` and accepts `kinds`.
- [x] AC-5: Indexing SpecForge's own `spec/` yields ADR-001 – ADR-041 with their statuses and D1 – D53 (unit test against a fixture copy).

## Technical Notes
- Related design document: spec/03_design/technical_design/data_model.md (element), service_design.md (Decision register), c4_architecture.md ADR-041
- Related requirements: FR-200, FR-202, FR-203, FR-204
- Intent decision: D53
- Pure parsing in `@specforge/domain` (`parseDecisionElements`), reusing `ADR_HEADING` / status parsing of `decision-items.ts`; the IPC contract adds `decisions.register`.

## Dependencies
- None

## Implementation Details
- `packages/domain/src/project/decision-register.ts` (new): ADR status/date parsing from the `**Status**` line, intent decision rows (`| Dn | Title (date) | … |`, superseded when replaced), register order (ADR then intent, by number), `nextAdrId`.
- `packages/application/src/indexing/parse-artifact.ts`: heading line per element, decision status/date for ADRs, intent decision rows as `decision` elements.
- `packages/adapters/sqlite/src/schema.ts` migration 53 (`element.decision_status`, `decision_date`, `line`; index rebuilt once), `index-repository.ts` `decisionElements`, `elements.search` with `line` and `kinds`.
- IPC query `decisions.register` (`packages/ipc-contract/src/contract.ts`, `packages/core/src/handlers/editor-tool-handlers.ts`).

## Test Coverage
- Focused coverage: `decision-register.ts` 98 %, `parse-artifact.ts` 92.7 %, `editor-tool-handlers.ts` 92 % statements.
- `packages/domain/test/decision-register.test.ts` (4), `packages/application/test/parse-artifact.test.ts` (2), `packages/adapters/sqlite/test/decision-index.test.ts` (3), `packages/application/test/decision-own-spec.test.ts` (1, AC-5 against `spec/`), `packages/core/test/decision-register-ipc.test.ts` (1).
