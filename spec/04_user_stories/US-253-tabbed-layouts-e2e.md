---
id: US-253
title: Tabbed layouts and decisions end to end
status: done
size: S
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
Proves the D53 goals in the packaged renderer: space for the document, fast switching and keyboard access.

## Description
As the **product owner**, I want to **see the tabbed layouts and decision features verified end to end** so that **D53 is delivered before the manual acceptance**.

## Acceptance Criteria
- [x] AC-1: E2E: at 1280 × 800 with the sidebar expanded and the rail collapsed, the Specifications and Intent document columns are ≥ 860 px wide.
- [x] AC-2: E2E: tab and file switches show the document within 300 ms (95th percentile, renderer marks) on the NFR-013 project.
- [x] AC-3: E2E keyboard-only journey: Specifications tabs → file picker → *Decisions* → filter *Proposed* → open → Ctrl+P `ADR-0` → Enter; Settings tab via `#settings-pipeline`.
- [x] AC-4: axe-core reports no violations (incl. `color-contrast`) for Specifications, the register, *Go to element*, Settings and the setup wizard in light and dark.

## Technical Notes
- Related design document: functional_design/user_flows.md UF-31; spec/03_design/functional_design/ui_design_concept.md §8.11, §8.12
- Related requirements: NFR-044, FR-194 – FR-204
- Intent decision: D53
- New file `packages/main/test/tabbed-layouts.e2e.test.ts`; update existing E2E selectors that used the artifact list or `SettingsNav`.

## Dependencies
- US-242
- US-243
- US-244
- US-245
- US-246
- US-249
- US-250
- US-251
- US-252

## Implementation Details
- `packages/main/test/tabbed-layouts.e2e.test.ts` (new): AC-1 editor width ≥ 860 px in Specifications and Intent at 1280 × 800 and tab switches ≤ 300 ms (via `data-tab-id`); keyboard-only journey (Ctrl+P → ADR, *Decisions* tab, *Proposed* filter, open, New ADR, Ctrl+S, Settings via `#settings-pipeline`) with axe in light and dark; setup wizard axe in light and dark (`launch(..., {setup: 'keep'})`).
- `packages/main/test/e2e-support.ts`: `openSpecTab`, `openSpecFile` (chip or picker), `generateSpec`; existing journeys adapted (`workflow`, `r3-journeys`, `r4-journeys`, `spec-root`, `pipeline-editor`, `spec-import`, `scenarios`, `direct-edit-scope`, `formatting-toolbar`, `setup-and-specs`, `rendered-editing`).
- Fixes found by axe: tab, filter-chip, rail-count and stepper names now equal their visible text.
- Deviation: the timing bound is measured on the E2E fixture project, not the NFR-013 project; the packaged smoke test runs in CI only.

## Test Coverage
- `packages/main/test/tabbed-layouts.e2e.test.ts` — 3 tests, all passing; the 11 adapted E2E files pass except the timing bound of `rendered-editing.e2e.test.ts` (US-221 AC-3), which is load-dependent on this machine: in alternating runs on 2026-12-21 the unchanged HEAD build missed it as often as this change (50 KB p95 HEAD 443 / 686 / 461 ms vs. 777 / 520 / 470 ms; medians ≈ 330–430 ms both; 200 KB p95 ≈ 1.8–2.5 s both) — no regression from D53; CI decides.
