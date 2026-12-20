---
id: US-136
title: Release 3 end-to-end scenarios and workshop effort check
status: done
size: M
epic: Quality & release readiness (Release 3)
---

## Business Value
The Release 3 journeys are protected on all three OSes.

## Description
As a **product owner**, I want to **have the Release 3 journeys covered end to end with the scripted agent** so that **regressions in skills, definition of done, workshop and setup are caught in CI**.

## Acceptance Criteria
- [x] AC-1: E2E: customise the stories skill (extend, required section) → generate stories → validation flags the missing section → fix run passes.
- [x] AC-2: E2E: implementation skill with DoD and a check command → unconfirmed on first run → confirm and run checks → review shows the checklist; corrections pre-filled with a failed item.
- [x] AC-3: E2E: workshop develop → undo → pause → restart → resume → finish → Draft intent.
- [x] AC-4: E2E: guided API key step with the scripted test agent (verified and `no_credit` paths).
- [x] AC-5: NFR-035: draft/coverage update within 1 s after a turn is applied (measured); all scenarios run in CI on Windows, macOS and Linux.

## Technical Notes
- Related design document: spec/03_design/technical_design/technical_decisions.md §5
- Related requirements: NFR-035, FR-118, FR-125, FR-132, FR-133
- Release: R3
- Reuse `packages/main/test/e2e-support.ts` helpers.

## Dependencies
- US-118 Validate skill-declared sections and fields
- US-125 Definition-of-done checklist in the review
- US-129 Pause and resume the workshop
- US-133 Guided API key setup

## Implementation Details
- `packages/main/test/r3-journeys.e2e.test.ts` (new): the four Release 3 journeys with the scripted test agent, reusing the `e2e-support.ts` helpers.
  - AC-1: Settings → Skills → *User stories* → *Customize* → *Extend* with the required section *Notes* → generate the stories → *Validation issues* lists the missing section → *Ask agent to fix* → the follow-up review has no issues → *Keep*.
  - AC-2: an implementation skill with two definition-of-done items and the check command `git --version` → story *Export unmet* to In Progress → Review → *Confirm and run checks* → the *Definition of done* checklist shows the passed check and the item that is not met → *Request corrections…* is pre-filled with it.
  - AC-3: workshop *Develop with AI* → *Always allow for this workshop* → answer → *Undo last update* → *Pause* → app restart → dashboard card *Workshop paused* → *Resume* → *Finish workshop* → the intent is a Draft with *Open questions*.
  - AC-4: setup wizard step *AI provider* → *Verify & save* with a key without credit (explanation and next step, no key in the message) → with a valid key *Verified ✓*.
  - A local helper `answerUntil` answers relayed requests also when the pending-decisions panel opened by itself or a review dialog covers it.
- `packages/core/src/test-agent.ts`:
  - A fix run of the stories target appends the sections the validation reported missing with Edit. A full rewrite of an existing story file (with its status line) is denied by the built-in rules ("Agents cannot change story status").
  - A connection test with a key containing `no-credit` fails with "Your credit balance is too low to access the Anthropic API.".
- AC-5 / NFR-035, `packages/application/src/specs/workshop-service.ts`:
  - After a turn, the turn and the coverage are saved and `workshop.updated` is emitted at once. The undo blob of the changed intent is stored, and the intent reindexed, only afterwards (undo is refused while the session is still active).
  - Measured on animation frames in the renderer, from the turn's write of the intent file until draft and coverage chip show it (an upper bound of "after the turn is applied"): before the change 0.9–2.0 s, after it 0.40–0.46 s (Windows 11).
- CI: the job matrix runs `pnpm test:e2e` (all `*.e2e.test.ts`) on Windows, macOS and Linux (`.github/workflows/ci.yml`), so the new journeys run on all three OSes.
- Finding for the product owner: an agent that rewrites a story file it has just generated as a whole (status unchanged) is denied with the status-change message. Real agents mostly edit; allowing writes that keep the status would be a separate change.

## Test Coverage
- E2E: `packages/main/test/r3-journeys.e2e.test.ts` (4 scenarios; AC-1 run three times in a row without failure, together with `workshop.e2e` and `setup-and-specs.e2e` 7/7 green).
- Unit: `packages/core/test/test-agent.test.ts` (+2: fix with Edit, no-credit connection test), `packages/application/test/workshop-service.test.ts` (+1: update notified before the reindex) — 7 new tests in all.
- Coverage (lines): `workshop-service.ts` 95.4 %, `test-agent.ts` 80 %; full unit suite 1715 passed.
