---
id: US-224
title: Blue emphasis on what waits for the user
status: done
size: S
epic: Light theme colour refresh (Release 4, D50)
---

## Business Value
The user's attention goes first to what only a human can do — approvals, answers, permissions; filled blue entry points make them impossible to miss.

## Description
As a **product owner**, I want **everything that waits for me shown in blue** so that **I see at a glance where I am needed**.

## Acceptance Criteria
- [x] AC-1: The dashboard focus zone *Waiting for you* has an `--accent-subtle` background, a 4 px `--accent` left edge and an `--accent-text` title; its chips (approvals, decisions, questions waiting, drafts) are filled `--accent` with `--on-accent` text.
- [x] AC-2: The pending-decisions counter in the top bar is a filled `--accent` pill with the count while decisions wait, and a neutral bell without them.
- [x] AC-3: The board card's *Awaiting answer · n* chip and the story drawer's *Awaiting permission — review* button are `--accent` outline buttons with an icon; the story's status badge keeps its own status colour.
- [x] AC-4: Keyboard focus on these elements shows the focus ring with ≥ 3:1 against the tinted background; axe-core finds no violation (light and dark).

## Technical Notes
- Related design document: ui_design_concept.md §8.10 (group *What waits for you*)
- Related requirements: FR-188, FR-135 (focus zone), FR-147 (question chips)
- Styles in `styles/areas/dashboard.css` (`.focus-zone`), `shell.css` (`.pending-decisions`), `kanban.css` (card chips, `.story-run-row`).

## Dependencies
- US-222 Blue accent palette and teal info status in the tokens

## Implementation Details
- `packages/ui/src/styles/areas/dashboard.css`: `.focus-zone` `--accent-subtle` with a 4 px `--accent` left edge, `.focus-zone-title` `--accent-text`, `.focus-chip:not(.btn-ghost)` filled accent; `packages/ui/src/dashboard/FocusZone.tsx` title as heading *Waiting for you*.
- Top bar pending-decisions counter: filled `.pill` (accent) with the count, neutral bell without decisions (`AppShell`).
- `packages/ui/src/styles/components/button.css`: new `.btn-attention` (surface, `--accent-text`, `--accent` border) used by `QuestionChips` (*Awaiting answer · n*) and the story drawer's *Awaiting permission — review* (`StoryAi.tsx`, `ShieldQuestion` icon).

## Test Coverage
- `packages/ui/test/colour-emphasis.test.tsx`, E2E `visual-refresh.e2e.test.ts` (focus-zone chips accent, contrast) and `accessibility.e2e.test.ts` (dashboard light/dark).
