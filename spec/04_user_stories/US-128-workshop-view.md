---
id: US-128
title: Intent workshop view
status: done
size: M
epic: Intent workshop (Release 3)
---

## Business Value
Users brainstorm their intent in a guided dialogue and watch the draft grow.

## Description
As a **product owner**, I want to **develop my intent in a dialogue with a live draft and a coverage indicator** so that **I get a complete intent without writing it alone**.

## Acceptance Criteria
- [x] AC-1: Two-pane view: question card (question, why, suggestion chips, free text, *Skip*) with collapsed earlier turns; live rendered draft with *Edit* toggle.
- [x] AC-2: Sections changed in the last turn are highlighted; *Undo last update* restores the previous draft.
- [x] AC-3: The coverage bar shows one chip per key point (open / partial / covered); clicking a chip asks the AI to focus on it.
- [x] AC-4: When all key points are covered a callout offers *Finish*; the summary screen offers *Run quality check*, *Approve intent*, *Back to dashboard*.
- [x] AC-5: Keyboard-accessible; axe contrast check passes in light and dark theme.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-20, spec/03_design/functional_design/use_cases.md#UC-050
- Related requirements: FR-118, FR-119, NFR-035
- Release: R3
- Design tokens + shared components (D25).

## Dependencies
- US-127 Intent workshop sessions in the core

## Implementation Details
- `packages/ui/src/intent/IntentWorkshop.tsx` (+ `styles/areas/specs.css`): header with *Finish workshop* (finishing is possible at any time, FR-119) and *Back to intent*; coverage bar (`nav` *Key point coverage*, one chip per key point ○ / ◐ / ●, `aria-label` "<label>: open / partly covered / covered", click → `workshop.answer {focusKeyPointId}`); left pane *Dialogue* — earlier questions in a collapsed `<details>`, the current question card (question, why), suggestion chips that fill the answer field, *Your answer*, *Send*, *Skip*, "Updating the draft…" while a turn runs, the raw answer when the block was invalid, a danger callout for a failed turn; right pane *Draft* — the intent rendered per `##` section (`draftSections`), sections named in the last turn's `changedSections` highlighted (`workshop-section-changed`), *Edit* (text field, *Save draft* via `artifact.save` with the expected hash), *Undo last update* (conflicts shown as alert). When every key point is covered a success callout offers *Finish* / *Keep refining*. After finishing: summary *Workshop finished* with the added open questions, *Run quality check* (starts it and returns to the intent area, where the findings appear), *Approve intent*, *Back to dashboard*. Reloads on `workshop.updated`.
- `packages/ui/src/intent/IntentArea.tsx`: without an intent two options *Write intent myself* (renamed from *Start from the template*; the E2E tests were updated) and *Develop with AI*; with a Draft intent a header action *Develop with AI* or *Resume workshop (n/m key points)*; not offered in limited mode. `App.tsx` passes *Back to dashboard*.
- `packages/ui/src/pending/PermissionPrompt.tsx`: workshop runs are shown as "The intent workshop" with *Always allow for this workshop*.
- Core: query `workshop.current` (`WorkshopService.current`) for the resume entry.
- Not in this story: the start wizard entry (UF-20 entry) and *Pause* (US-129).

## Test Coverage
- Tests: `packages/ui/test/intent-workshop.test.tsx` (11: AC-1 question card, draft/Edit, running/raw answer; AC-2 highlight + undo, conflict; AC-3 chips; AC-4 finish callout + summary, finish from the header; entry, limited mode, permission label), `packages/main/test/workshop.e2e.test.ts` (1, AC-5: keyboard only, axe contrast light and dark), `packages/application/test/workshop-service.test.ts` (`current`) — 12 new.
