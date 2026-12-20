---
id: US-191
title: Import refinements end to end
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
The refinements are proven on the pmd-like repository and cannot regress.

## Description
As a **developer**, I want **end-to-end coverage of the D44 import refinements** so that **the pmd-style import keeps working as decided**.

## Acceptance Criteria
- [x] AC-1: E2E (keyboard): the pmd-like fixture with a story skill declaring `ready for development` pre-fills *Ready → ready for development*; the import is Classic by default; a story whose blockers only name stories has no Blocked marker.
- [x] AC-2: *Clear blocked* with *Also remove the Blockers section* removes the section; moving the story to Ready writes `status: ready for development` — `git diff` shows exactly these changes.
- [x] AC-3: Contrast checks of the new dialog parts in light and dark.

## Technical Notes
- Related design document: use_cases.md#UC-060
- Related requirements: FR-160, FR-161, FR-162, FR-163, FR-164, NFR-041
- Intent decision: D44
- Release: R4

## Dependencies
- US-185 Written-back status values asked at import
- US-186 Blocker lines that only wait for stories
- US-187 Remove the Blockers section with Clear blocked
- US-188 Board workflow chosen at import
- US-189 Readable blocked reasons and blocked count
- US-190 Supporting files apart and import actions in view

## Implementation Details
- `packages/main/test/spec-import.e2e.test.ts` extended: the fixture is pmd-like — stories use only `to do` / `blocked` / `done`, the story skill declares `ready for development`, US-017's blockers only name US-016. The test checks the pre-filled *Value written for Ready*, Classic as default (`.specforge/pipeline.yaml`, one *In Progress* column, no Design), the dependency-wait line and no Blocked marker on US-017, the footer inside 1280 × 800, *Clear blocked* through the dialog (only `+status: to do`, removed `status`, `## Blockers` and its line in `git diff`), Backlog → Ready writes `status: ready for development`, contrast of the import and clear-blocked dialogs in light and dark.

## Test Coverage
- Coverage: end-to-end journey (not instrumented); the unit coverage of US-185 – US-190 applies
- `packages/main/test/spec-import.e2e.test.ts` (1 journey, extended); passes locally (≈ 30 s).
