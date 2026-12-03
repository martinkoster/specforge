---
id: US-131
title: Workshop entry points in start wizard and intent phase
status: done
size: S
epic: Intent workshop (Release 3)
---

## Business Value
Users find the guided path exactly where they start their intent, while direct writing stays one click away.

## Description
As a **product owner**, I want to **choose between writing the intent myself and developing it with AI** so that **I can pick the way that suits me**.

## Acceptance Criteria
- [x] AC-1: The start wizard intent step and the intent phase show two cards: *Write intent myself* (editor, unchanged) and *Develop with AI*.
- [x] AC-2: In limited mode *Develop with AI* is disabled with the standard capability explanation.
- [x] AC-3: An open session shows *Resume workshop* instead of *Develop with AI*.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-20
- Related requirements: FR-118, FR-005
- Release: R3

## Dependencies
- US-128 Intent workshop view

## Implementation Details
- The start wizard has no intent step of its own: *Create new project* / *Adopt existing code* lead straight into the intent area (D24, US-068), which is the "intent step" of UF-20. Without an intent it now shows two cards — *Write intent myself* (template in the editor, unchanged) and *Develop with AI* — rendered with the start wizard's card component (`packages/ui/src/components/StartCard.tsx`, moved from `StartWizard.tsx` and given an optional `disabledReason`).
- AC-2: in limited mode *Develop with AI* is disabled with the standard capability explanation (`AI functions are disabled: … Complete the setup to enable them.`) as tooltip and as a note below the cards; the header action of a Draft intent is disabled the same way (previously both were hidden, US-128).
- AC-3: an open or paused session shows *Resume workshop (n/m key points)* instead of *Develop with AI* — on the card and in the header (US-128), and on the dashboard (US-129).
- Files: `packages/ui/src/intent/IntentArea.tsx`, `packages/ui/src/components/StartCard.tsx`, `packages/ui/src/components/index.ts`, `packages/ui/src/projects/StartWizard.tsx`.

## Test Coverage
- Tests: `packages/ui/test/intent-workshop.test.tsx` (+2: cards and disabled card with explanation, disabled header action; the US-128 test for the hidden button replaced), existing resume test (AC-3); E2E `workshop.e2e.test.ts`, `accessibility.e2e.test.ts`, `workflow.e2e.test.ts`, `spec-root.e2e.test.ts` green with the cards — 2 new.
