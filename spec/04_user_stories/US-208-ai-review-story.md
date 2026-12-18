---
id: US-208
title: AI review of a story from the drawer
status: done
size: S
epic: Story details on the board (Release 4)
---

## Business Value
Weak stories (untestable criteria, too large, missing links) are found before they reach Ready.

## Description
As a **developer**, I want **an AI review of a story in the drawer with findings I can apply or dismiss** so that **stories meet INVEST before an agent implements them**.

## Acceptance Criteria
- [x] AC-1: *AI ▾ → AI review* runs `quality.check` on the story file; findings appear in a warning callout above the sections, ordered by severity, with location, explanation, *Apply fix* and *Dismiss*.
- [x] AC-2: The location link scrolls to the section and outlines it for 2 s; the *Details* tab shows the number of open findings.
- [x] AC-3: *Apply fix* opens the proposal in the *Review changes* dialog with the Ready guard of US-207; a kept fix marks the finding applied.
- [x] AC-4: Findings stay until dismissed or applied; a changed story file marks remaining findings *outdated*.

## Technical Notes
- Related design document: use_cases.md#UC-061 5a, ui_design_concept.md §8.8 Findings
- Related requirements: FR-179, FR-082
- Reuse the findings list of `ArtifactAiPanel`.
- Intent decision: D48 (5)
- Release: R4

## Dependencies
- US-207 Refine a story with AI from the drawer

## Implementation Details
- `packages/ui/src/board/StoryAi.tsx`: *AI ▾ → AI review* runs `quality.check` on the story file; findings (sorted, `sortFindings`) in the warning callout *AI review findings* above the sections, reusing `FindingItem` from `ArtifactAiPanel` (location link, *Apply fix*, *Dismiss*); the location outlines the section for 2 s (`OUTLINE_MS`, matched by heading or an `AC-n` line); the *Details* tab shows the open count; *Apply fix* opens the proposal in *Review changes* with the Ready guard of US-207.
- AC-4: the file hash at the end of the check is stored per machine (`specforge.storyReview.<project>.<path>`); a different current hash marks open findings *Outdated*.
- `packages/ui/src/specs/ArtifactAiPanel.tsx`: exports `FindingItem` (props `outdated`, `fixDisabled`) and `sortFindings`.
- Scripted test agent: the quality check of a story file named `…review…` reports one finding on AC-1.

## Test Coverage
- Coverage (lines): `StoryAi.tsx` 92 %.
- Tests: `packages/ui/test/story-ai.test.tsx` (3: findings and outline, Apply fix, outdated), `packages/ui/test/artifact-ai.test.tsx` (unchanged findings list), E2E `story-drawer.e2e.test.ts` (AI review → Apply fix).
