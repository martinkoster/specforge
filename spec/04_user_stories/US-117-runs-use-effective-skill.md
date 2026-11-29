---
id: US-117
title: Runs use the effective skill and record it
status: ready for development
size: M
epic: Artifact skills (Release 3)
---

## Business Value
Generation and implementation runs follow the project's standards, and every run is reproducible because the used skill version is stored.

## Description
As a **product owner**, I want to **have every artifact-producing run use the effective skill of its artifact type** so that **generated artifacts and code follow my project's standards**.

## Acceptance Criteria
- [ ] AC-1: Spec runs (generate, refine, analyze, quality check) and implementation/correction runs build their prompt from the effective skill instead of the built-in conventions; project instructions (FR-050) are still included.
- [ ] AC-2: A project stories skill with `mode: extend` appears after the base rules in the next story run's prompt; with `mode: replace` the base rules are absent (asserted on the context digest).
- [ ] AC-3: Every run stores `run_skill` rows (artifact, source, mode, content hash, base version).
- [ ] AC-4: The Claude Code adapter still passes `settingSources: []`; a test asserts that a `.claude/settings.json` and a project skill asking to allow all tools do not change any permission decision (NFR-034 part 1).
- [ ] AC-5: The skill text counts towards the context budget; truncation never cuts the skill (linked elements are reduced first).

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-027, spec/03_design/technical_design/service_design.md#ContextAssembler
- Related requirements: FR-123, FR-124, FR-128, NFR-034
- Release: R3
- Replaces `targetGuidance` / `analyzeGuidance` in `spec-run-service.ts` and the system append in `context-assembler.ts`.
- Migration: `run_skill` table.

## Dependencies
- US-116 Base skills and skill resolver

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
