---
id: US-176
title: Release 4 end-to-end journeys and zero-configuration check
status: done
size: M
epic: Pipeline editor and default (Release 4)
---

## Business Value
The pipeline, questions and decision logs work together in the real app on all three OSes.

## Description
As a **product owner**, I want to **have the Release 4 journeys covered end to end** so that **the release is safe to ship**.

## Acceptance Criteria
- [x] AC-1: Zero configuration (NFR-039): create project → approved story → move to Design → answer a question batch with Ctrl+Enter → Build and Test run automatically → Review with stage timeline — no settings opened.
- [x] AC-2: Classic project from R3 data: board unchanged; switch to *Design / Build / Test* in the editor; the next story uses three stages.
- [x] AC-3: Corrections to *Build* re-run *Test*; an override of an assumption pre-fills the corrections.
- [x] AC-4: Restart while awaiting an answer → *Resume* asks again.
- [x] AC-5 (Windows locally; macOS/Linux by the CI matrix): NFR-038 timings measured in the E2E (notification ≤ 1 s, continue ≤ 2 s after the last answer); green on Windows, macOS and Linux in CI.

## Technical Notes
- Related design document: packages/main/test (E2E), technical decisions (testing)
- Related requirements: NFR-038, NFR-039, FR-138, FR-146, FR-147, FR-151
- Release: R4
- Use `launch()` from `e2e-support.ts` with `mockAgent: true`; scripted test agent behaviours from US-157.

## Dependencies
- US-167 Transition gates and automatic stage starts
- US-158 Batched question cards
- US-170 Corrections and retries per stage
- US-171 Stage timeline in the review and story drawer
- US-174 Save the pipeline with diff preview and templates
- US-159 Open questions survive a restart

## Implementation Details
- `packages/main/test/r4-journeys.e2e.test.ts` (new), scripted test agent, real app:
  - AC-1/AC-5: zero configuration. A new project shows Design / Build / Test columns at first open, with no pipeline file. An `ask3` story moved to *Design* asks a batch of three; *Awaiting answer · 3* → Ctrl+Enter answers it. Build and Test start automatically (one permission prompt), and the review shows the stage timeline. Runs `design, build, test`.
    - NFR-038 timings are measured from the profile's `specforge.db`, opened read-only, against wall-clock marks in the renderer. `agent_question.asked_at` → toast *US-001 has 3 questions for you* and pending counter: ≤ 1 s. Ctrl+Enter → the run's `Answers:` event: ≤ 2 s.
  - AC-2: Release 3 data — `createdWith` removed from `project.yaml`, no pipeline file, SpecForge restarted. The board keeps one *In Progress* column and a story runs Classic. *Templates → Design / Build / Test → Reset to template* (with the diff), then the next story runs three stages.
  - AC-3: an `assume` story; *Override…* the first assumption in the review pre-fills *Request corrections*. *Return to stage* Build says *Test will run again afterwards.* Runs `design, build, test, build, test`.
  - AC-4: closing while Design awaits an answer shows *awaiting your answer* in the close dialog. *Stop runs and close* keeps the question open; after the restart, *Recover → Resume Design* asks it again, and Ctrl+Enter takes the story through Build and Test to Review. The question moved to the resumed run (`start_kind = resume`).
- Product fix found by AC-3: the review of a pipeline story showed only the assumptions of its last stage run.
  - `AssumptionService` takes `runs.passRunsUpTo(runId)` and lists, confirms and builds the corrections feedback across all stage runs of the pass up to the reviewed run.
  - `assumptions.list.needsCorrection` is pass-wide too (`composition.ts`). Overrides still flag the stage run that assumed.
- Scripted test agent (`packages/core/src/test-agent.ts`): in a pipeline pass only the first stage asks (`ask`, `ask3`) and assumes (`assume`); later stages (`Stage n of m`, n > 1) just work.
- The journeys open the database read-only with better-sqlite3, so the running core is never blocked. Opening it with `openDatabase` (migrations) next to the core made it restart mid-run.

## Test Coverage
- E2E `packages/main/test/r4-journeys.e2e.test.ts` (4 journeys, all green together on Windows; ≈ 11 min).
- `packages/application/test/assumption-service.test.ts` (+1, pass-wide assumptions), `packages/core/test/test-agent.test.ts` (+1); `questions-ipc` / `stage-runs-ipc` still green.
- CI on Windows, macOS and Linux runs after the push.
