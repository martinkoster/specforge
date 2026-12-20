---
id: US-221
title: Rendered editing end to end, fidelity and speed
status: done
size: S
epic: Rendered Markdown editing (Release 4)
---

## Business Value
Rendered editing ships reliably on all three operating systems, without changing what users did not edit.

## Description
As a **product owner**, I want **the rendered editing journeys and the fidelity and speed budgets covered by automated tests** so that **D49 cannot regress silently**.

## Acceptance Criteria
- [x] AC-1: E2E `packages/main/test/rendered-editing.e2e.test.ts`: open a requirements file rendered, edit a table cell and a paragraph, toggle a checkbox in a story, switch to *Source* and back with unsaved edits, save → `git diff` shows only the changed lines; an imported CRLF story keeps CRLF and its bullets.
- [x] AC-2: Keyboard only: switch tabs with Ctrl/Cmd+/ and the tab bar, edit a table cell, toggle a checkbox with Space.
- [x] AC-3: Opening a specification of up to 50 KB in the rendered view is editable within 500 ms and one of 200 KB within 2 s (95th percentile of 10 opens, renderer marks; NFR-043 budget split on 2026-12-17); the start chunk stays within the US-147 budget.
- [x] AC-4: axe-core: no violations in the rendered editor, the properties bar and the tab bar, light and dark.

## Technical Notes
- Related design document: technical_decisions.md NFR-043 row
- Related requirements: NFR-043, FR-183 – FR-187
- Intent decision: D49
- Release: R4

## Dependencies
- US-219 Intent and specifications edited in the rendered view
- US-220 Skill text edited in the rendered view

## Implementation Details
- `packages/main/test/rendered-editing.e2e.test.ts` (new): keyboard-only journey — requirements file rendered, paragraph and table-cell edit, Source ↔ Rendered with unsaved edits (Ctrl/Cmd+/ and the tab bar), save → `git diff` only the changed lines; imported CRLF story ticked with Space keeps CRLF and `*` bullets; open-time budget over 10 opens per size; axe-core light and dark.
- `packages/ui/src/markdown/MarkdownDocumentEditor.tsx`: renderer mark from mounting to an editable editor (read by the E2E); serialisation only for pending edits.
- `packages/ui/test/markdown-fidelity.test.ts`: every `.md` of `spec/` and `.claude/skills/` and the pmd fixture opens and returns byte-identical.
- Deviation (PO decision 2026-12-17): NFR-043's open-time budget was split — up to 50 KB within 500 ms, up to 200 KB within 2 s (measured p95 ≈ 0.27 s / ≈ 1.5 s); NFR-043, requirements_summary changelog and AC-3 updated.

## Test Coverage
- E2E `packages/main/test/rendered-editing.e2e.test.ts` (1 journey test covering AC-1 – AC-4), `packages/ui/test/markdown-fidelity.test.ts` (fidelity), start-chunk budget `packages/ui/test/bundle-split.test.ts` (unchanged, green); coverage of the editor files from US-214 – US-220 (≥ 75 %).
