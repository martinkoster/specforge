---
id: US-249
title: New ADR from the register
status: done
size: S
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Recording a new architecture decision starts from a consistent template with the right number.

## Description
As an **architect**, I want to **start a new ADR from the register with the next number and a template** so that **I record decisions consistently without looking up the last number**.

## Acceptance Criteria
- [x] AC-1: *New ADR* asks for a title (and, with several design files containing ADRs, the file — default the one with the most ADRs) and previews *Will be ADR-n in <file>*.
- [x] AC-2: `decisions.newAdr` returns the file text with `### ADR-<next>: <title>`, `**Status**: Proposed (<date>)`, *Context*, *Decision*, *Alternatives*, *Consequences* inserted after the file's last ADR, and a decision-log row when the file has an ADR log table; the next number counts deprecated ADRs (pure domain `insertAdr`, unit tests).
- [x] AC-3: The editor opens at the new heading with the change unsaved; *Save* writes it with the normal conflict check, discarding leaves the file unchanged.
- [x] AC-4: Nothing is written without the user saving (core test: the file is unchanged after `decisions.newAdr`).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.12; technical_design/c4_architecture.md ADR-041
- Related requirements: FR-201
- Intent decision: D53
- The ArtifactEditor needs an entry point to open with given unsaved text (`initialText` / dirty state).

## Dependencies
- US-248

## Implementation Details
- Domain `insertAdr(text, {id, title, date})` → `{text, line}` in `decision-register.ts`: template after the last ADR section at its heading level (else `###` at the end), decision-log row `| id | title | Proposed |` when the file has a log table, CRLF kept.
- IPC query `decisions.newAdr {projectId, title, path?}` → `{ok, id, path, line, text, hash}` / `{ok: false, reason}`; reads the file, writes nothing.
- `packages/ui/src/specs/NewAdrDialog.tsx` (new): title, file choice (default the file with most ADRs; design files when none has one), preview *Will be ADR-n in <file>*; the editor opens with the text unsaved (`ArtifactEditor` prop `initialText`), saving uses the normal hash check.
- `packages/domain/src/feature/added-scope.ts`: new `ADR-` headings are no new scope (Ctrl+S on a new ADR asked to create a feature).

## Test Coverage
- Focused coverage: `NewAdrDialog.tsx` 92 %, `decision-register.ts` 98 % statements.
- `packages/domain/test/decision-register.test.ts` (2), `packages/core/test/decision-register-ipc.test.ts` (2, incl. AC-4 file unchanged), `packages/ui/test/specifications-tabs.test.tsx` (4), `packages/domain/test/added-scope.test.ts` (1).
- E2E: New ADR + Ctrl+S in `tabbed-layouts.e2e.test.ts`.
