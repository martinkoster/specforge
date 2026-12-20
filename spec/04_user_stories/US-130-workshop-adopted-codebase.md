---
id: US-130
title: Workshop on an adopted codebase
status: done
size: S
epic: Intent workshop (Release 3)
---

## Business Value
Brownfield projects get help with the most important part — the desired change.

## Description
As a **product owner of an existing codebase**, I want to **start the workshop from the as-is intent of the analysis** so that **I only have to work out the change I want**.

## Acceptance Criteria
- [x] AC-1: For an intent with an as-is part from the codebase analysis, the draft opens with it labelled *from codebase analysis*.
- [x] AC-2: The first question concerns *Desired change*.
- [x] AC-3: The as-is section is unchanged after the session unless the user edited it.

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md#UC-050 (2a)
- Related requirements: FR-121
- Release: R3
- Intent skill section hint for adopted projects.

## Dependencies
- US-127 Intent workshop sessions in the core
- US-080 Analyse an adopted codebase into draft specifications

## Implementation Details
- `packages/application/src/specs/workshop-service.ts`: `adoptedIntentParts(content)` recognises the current-state intent of the codebase analysis (front-matter, an as-is part with content, then `## Desired change`). For such an intent the session starts with the key point `desired_change` (*Desired change*) ahead of the skill's key points, so the first question concerns it (AC-2), and the opening prompt says that the as-is part must stay unchanged. AC-3: before each turn the as-is part of the file is taken as it is then (so edits the user made between turns count); if the agent changed it during the turn, SpecForge writes it back and keeps the agent's other changes. No new persistence — the session is recognised by its first key point.
- `packages/skills/skills/intent/SKILL.md` (+ regenerated `base-skills.generated.ts`): hint for adopted codebases (keep the as-is part, develop the desired change first).
- `packages/ui/src/intent/IntentWorkshop.tsx` (+ `specs.css`): in a workshop on an adopted codebase the draft sections before *Desired change* carry the label *from codebase analysis* (`workshop-section-asis`, greyed origin line).
- `packages/core/src/test-agent.ts`: on an adopted intent the opening turn writes nothing; the answer about the desired change replaces the analysis placeholder.
- The user edits the as-is part by editing the draft (*Edit*) — not through the agent. An as-is change the user asks the agent for is reverted as well; this keeps FR-121's rule simple and is noted for the product owner.

## Test Coverage
- Tests: `packages/application/test/workshop-service.test.ts` (+3: Desired change first, as-is restored / user edit kept, regular intent unchanged), `packages/core/test/workshop-ipc.test.ts` (+1 with the scripted test agent), `packages/ui/test/intent-workshop.test.tsx` (+1 label) — 5 new; `tooling/test/base-skills.test.ts` green after `pnpm gen:skills`.
