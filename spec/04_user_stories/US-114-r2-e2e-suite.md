---
id: US-114
title: Release 2 end-to-end scenarios and capture-effort checks
status: done
size: M
epic: Quality & release readiness
---

## Business Value
The main Release 2 journeys are protected by end-to-end tests on all three OSes (NFR-032).

## Description
As a **product owner**, I want to **have the Release 2 journeys covered end to end with the scripted agent** so that **regressions in adoption, features and chat changes are caught in CI**.

## Acceptance Criteria
- [x] AC-1: E2E: adopt a sample repository with an RSpec-style `spec/` folder into `docs/spec`, analyse it, keep the drafts; no source file changed.
- [x] AC-2: E2E: add a feature through the wizard (AI review, clarify, save & approve) → impact → delta requirements accepted → epic & stories → stories on the board, with one in-flight decision.
- [x] AC-3: E2E: chat edits a file after a permission prompt, the thread shows the diff, *Revert* restores it.
- [x] AC-4: NFR-032 checks: capturing an idea takes ≤ 2 interactions from any screen; the trace part of the impact analysis is shown in < 2 s on the reference project.
- [x] AC-5: All scenarios run in CI on Windows, macOS and Linux.

## Technical Notes
- Related design document: spec/03_design/technical_design/technical_decisions.md §5
- Related requirements: NFR-032, NFR-031, FR-079, FR-103, FR-091
- Release: R2

## Dependencies
- US-080 Analyse an adopted codebase into draft specifications
- US-094 Feature completion and withdrawal
- US-099 Revert chat changes
- US-095 Idea inbox

## Implementation Details
Files created / modified:
- `packages/main/test/r2-journeys.e2e.test.ts` (new) — AC-2: feature FI-001 → *Approve impact* → *Generate delta* (requirements), *Accept all*, *Apply accepted changes* with the in-flight decision *Continue unchanged* for US-012 (Review) → epic choice *Task comments* → *Generate stories* → *Accept all* → *Apply* → *Open on Kanban* (stories in Backlog, card notice "FI-001: Continue unchanged"); AC-3: chat "fix the typo" → permission prompt → README changed → *Diff* → *Revert* restores it; AC-4 (NFR-032): idea captured with the shortcut + Enter from the Kanban screen, the trace impact of FI-001 visible in < 2 s
- AC-1 is covered by the existing `packages/main/test/adopt.e2e.test.ts` (Rails folder with an RSpec-style `spec/` adopted below `docs/spec`, analysed, drafts kept, source files unchanged)
- `packages/main/test/e2e-support.ts` — `allowPending` clicks the header counter (the dashboard's runs widget has a button with the same name)

- `packages/main/test/e2e-support.ts` — `dismissToasts` dismisses warning/error toasts (they stay until dismissed); AC-2 calls it after answering the permission prompts, because on macOS a permission toast covered *Apply accepted changes*

Status: done (2026-11-28). AC-1–AC-4 pass locally (Windows); AC-5: CI run 46142220622 on PR #3 green on Windows, macOS and Linux (E2E steps incl. Linux under a virtual display, plus installers).

## Test Coverage
- E2E only (no production code): 3 new scenarios in `packages/main/test/r2-journeys.e2e.test.ts`; full local E2E run 24/26 green — `cold-start` and `workflow` timed out once in the sequential run directly after the coverage suite and pass when run alone
