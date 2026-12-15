---
id: US-184
title: Import journeys end to end and fidelity checks
status: done
size: M
epic: Import an existing specification (Release 4)
---

## Business Value
The import is proven on a realistic repository and cannot silently change user files.

## Description
As a **developer**, I want **end-to-end and fidelity tests for importing an existing specification** so that **the import keeps working and never changes my files**.

## Acceptance Criteria
- [x] AC-1: E2E (keyboard only): adopt a copy of a pmd-like fixture repository (Git, 16 stories in the Claude skill format, `status: blocked` / `done` / `ready for development`, blockers and dependencies sections, free epic names) → import mode with `spec` → summary → board shows each story in its mapped column, blocked ones with their reason; Settings → Skills lists the repository's Claude skills for import.
- [x] AC-2: Moving an imported story Backlog → Ready after *Clear blocked* changes exactly one line per action in `git diff`.
- [x] AC-3: NFR-041: after importing a generated repository with 500 Markdown files, every file outside `.specforge/` is byte-identical, and the index completes in under 5 s (perf suite).
- [x] AC-4: Security: an agent run cannot write `.specforge/mapping.yaml`; story moves by agents stay impossible for imported stories.
- [x] AC-5: Contrast checks of the import dialog and the mapping editor in light and dark.

## Technical Notes
- Related design document: use_cases.md#UC-060, technical_decisions.md (NFR-041)
- Related requirements: FR-153, FR-155, FR-157, NFR-041
- Intent decision: D43
- Release: R4

## Dependencies
- US-179 Import an existing specification in the adopt dialog
- US-181 Blocked marker on the board
- US-182 Edit the specification mapping in the settings
- US-183 Epic names as swimlanes and epic files from names

## Implementation Details
- `packages/main/test/spec-import.e2e.test.ts` — keyboard-only journey on a generated pmd-like Git repository (16 stories in the Claude skill format without `kind:`, statuses `blocked` / `done` / `ready for development` / `to do`, *Blockers* and *Dependencies* sections, epic names *Plattform* / *Reporting*, a `.claude/skills/generate-userstories/SKILL.md`): adopt → import mode with `spec` → column per foreign value (*blocked* → *Backlog + Blocked*) → summary (*Backlog 6 · Ready 6 · … · 4 blocked*) → every card in its mapped column, blocked cards with the reason from the *Blockers* section; *Clear blocked* and Backlog → Ready each change exactly one line in `git diff -U0` (`status: blocked` → `status: to do` → `status: ready for development`); Settings → Skills → *Import Claude skills* lists the repository's skill; axe contrast checks of the import dialog and `#settings-mapping` in light and dark.
- `packages/core/test/spec-import.perf.test.ts` (perf suite) — generated repository with 500 Markdown files (480 stories, 96 blocked, intent, requirements, design, supporting files): `mapping.preview` → `projects.import`; every file outside `.specforge/` keeps its SHA-256, the board holds all 480 cards; import + index measured 2.6–3.3 s on this machine (limit 5 s).
- `packages/core/test/r4-security-ipc.test.ts` — `boot({prepare})`; new US-184 AC-4 case: an imported project whose agent tries to write `.specforge/mapping.yaml` in the worktree is denied `built_in`, the attempt on the main workspace's story file is relayed and denied, the story still ends in Review by SpecForge only, and the imported story file gets only `status: in review` (its own vocabulary) plus the `branch:` line.
- `packages/core/test/project-lifecycle.test.ts` — expectations follow the new `inspectFolder.detectedSpecRoot` and `checkSpecRoot.importable` fields (an RSpec `spec/` folder without Markdown is not importable).
- Spec text corrected (FR-154, `data_model.md`, `domain_model.md`, ADR-037): without a mapping file SpecForge reads front matter only; the standard layout pre-fills a new mapping. `data_model.md` lists `story.status_issue` (migration 50).

## Test Coverage
- `packages/main/test/spec-import.e2e.test.ts` (1 journey) — AC-1, AC-2, AC-5
- `packages/core/test/spec-import.perf.test.ts` (1) — AC-3
- `packages/core/test/r4-security-ipc.test.ts` (+1) — AC-4
- Test-only story; the production code it exercises is covered by US-177–US-183 (≥ 79 % lines per file).
