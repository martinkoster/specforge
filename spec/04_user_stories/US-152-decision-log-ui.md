---
id: US-152
title: Decision log in the review and run panel
status: done
size: M
epic: Skill rules and decision log (Release 4)
---

## Business Value
The user sees at a glance which rule drove which decision and where the AI deviated.

## Description
As a **reviewer**, I want to **see a run's decisions grouped by skill rule** so that **I can understand and challenge the AI's decisions quickly**.

## Acceptance Criteria
- [x] AC-1: The review and the run panel show a `DecisionLog`: groups per cited rule (id and rule text of the version used) with the count, then *no rule cited*.
- [x] AC-2: Deviations, unknown rules and decisions without a rule are highlighted with icon and text (not colour alone) and sorted first within their group.
- [x] AC-3: Each decision shows text and rationale; a deviation shows its reason; *no decisions reported* is shown for results without decisions.
- [x] AC-4: Collapsed by default when all decisions cite known rules without deviation; expanded otherwise.
- [x] AC-5: Keyboard-operable; contrast passes in light and dark (axe).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8 (DecisionLog), spec/03_design/functional_design/use_cases.md#UC-058, spec/03_design/functional_design/user_flows.md#UF-28
- Related requirements: FR-150, NFR-040
- Release: R4
- New shared component in `packages/ui/src/components`; styles in a cascade layer with tokens only.

## Dependencies
- US-151 Decision log in the structured result
- US-125 Definition-of-done checklist in the review

## Implementation Details
- `packages/ui/src/components/DecisionLog.tsx` (new shared component, exported from `components/index.ts`): pure `groupDecisions(log)` — one group per cited rule in the order of the run's rule snapshot (id + rule text of the version used), then one group per unknown rule id (*Unknown rule*), then *No rule cited*; a decision citing several rules appears in each of their groups; within a group attention rows (deviation, unknown rule, no rule) come first, otherwise report order. `DecisionLog({log})`: toggle button *Decision log · n decisions · k need attention* (`aria-expanded`, `aria-controls`; collapsed when every decision cites known rules without deviation, expanded otherwise), groups as `role="group"` with a heading and `CountPill` (*n decisions*); rows with text, rationale (muted), *Deviation: <reason>* inset, and flags with icon **and** text (*Deviation* `TriangleAlert`, *Unknown rule X* `CircleX`, *No rule cited* `CircleHelp`) plus a left border; `EmptyState` *No decisions reported* for an empty log. `RunDecisionLog({session, runId})` loads `runs.decisions`.
- Wired into the review summary below the DoD checklist (`packages/ui/src/review/ReviewPanel.tsx`) and the run panel's *Result* tab (`packages/ui/src/executions/ExecutionsArea.tsx`).
- `packages/ui/src/styles/components/decision-log.css` (components layer, tokens only), imported in `styles/index.css`.
- Deviation from `ui_design_concept.md` §8.5 (which orders attention groups first and collapses at ≥ 6 decisions): the story's acceptance criteria are followed — groups in rule order with attention rows sorted first within each group, collapsed only when nothing needs attention. Rule texts are shown as stored in the snapshot (layout placeholders unrendered).

## Test Coverage
- Lines: `DecisionLog.tsx` 97.5 %.
- Tests: `packages/ui/test/decision-log.test.tsx` (11: AC-1 grouping/order/counts and multi-rule decisions, AC-2 highlighting with icon + text and sort order, unknown/no-rule marks, AC-3 rationale/deviation reason/empty state, AC-4 collapsed vs expanded, keyboard toggle, loading via `runs.decisions`, review and run panel integration), `packages/main/test/decision-log.e2e.test.ts` (1: scripted *deviate unknownrule* story → review shows the IMP-1 group with the deviation and the ZZ-404 unknown rule, Enter/Space toggle, axe `color-contrast` in light and dark) — 12 new tests; `cleanupChecked` in every UI test (all controls styled).
- UI suite 547 passed; build, lint, token check green.
