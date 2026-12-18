---
id: US-137
title: Suggest a feature intent for scope-adding direct edits
status: done
size: S
epic: Feature workflow (Release 3)
---

## Business Value
Users who add new scope by editing approved specs are reminded of the feature workflow without being forced into it.

## Description
As a **product owner**, I want to **get a suggestion to create a feature intent when a direct edit adds new scope** so that **new scope goes through impact analysis when it should**.

## Acceptance Criteria
- [x] AC-1: Saving an approved specification that adds a new element-ID heading or a new top-level section shows the suggestion *This adds new scope — create a feature intent?*
- [x] AC-2: *Create feature* opens the feature wizard pre-filled with the added text; *Save anyway* saves normally (Draft + impact flags as today).
- [x] AC-3: Corrections without new IDs or sections show no suggestion.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md#UC-004
- Related requirements: FR-114
- Release: R3
- Could Have — implement last in R3.

## Dependencies
- US-082 Add feature: entry points and wizard (describe, save, resume)

## Implementation Details
- `packages/domain/src/feature/added-scope.ts` (new, exported from `@specforge/domain`): `addedScope(before, after, { mainIntent })` returns the added text or `null`.
  - New scope is a new element-ID heading (`FR-`, `NFR-`, `CON-`, `UC-`, `BP-`, `UF-`, `ADR-`, `EP-`, `US-`, `FI-`, `TC-`).
  - Or more top-level sections (`#` / `##`) than before; a renamed section is a correction. The added text is the new section with its subsections, in document order.
  - Or, for the main intent, more than 30 % changed lines (FR-114).
  - Front matter and fenced code blocks are ignored.
- `packages/ui/src/specs/ArtifactEditor.tsx`: with `onCreateFeature`, saving an approved artifact (button or Ctrl/Cmd+S) that adds new scope opens the alert dialog *This adds new scope — create a feature intent?* with the added text (`.new-scope-text` in `styles/areas/specs.css`).
  - *Create feature* passes the added text and does not save (the edit stays in the editor).
  - *Save anyway* saves normally; *Cancel* keeps editing.
  - Corrections and Draft artifacts save at once.
- `SpecificationsArea` / `IntentArea` take `onCreateFeature`. `App.tsx` opens the feature wizard with `initialText` = the added text.
- Deviation: the AC says *Save anyway* saves "as today (Draft + impact flags)". A direct human save today keeps the approval; Draft is only set after AI changes (FR-012), and the impact flags work as before (US-086). *Save anyway* uses exactly that save, so it does not set Draft.
- The dialog uses the story's wording rather than FR-114's ("This looks like a new feature — create a feature intent instead?").

## Test Coverage
- Tests: `packages/domain/test/added-scope.test.ts` (6: new element heading, new section with subsections, several additions, main intent > 30 %, corrections, front matter / code blocks), `packages/ui/test/artifact-editor.test.tsx` (+4: suggestion with *Create feature*, *Save anyway* with Ctrl+S, corrections / Draft / no workflow save at once, main intent) and the E2E `packages/main/test/direct-edit-scope.e2e.test.ts` (1: requirements file → suggestion → pre-filled wizard → *Save anyway*) — 11 new.
- Coverage (lines): `added-scope.ts` 100 %, `ArtifactEditor.tsx` 79 %; full unit suite 1725 passed.
