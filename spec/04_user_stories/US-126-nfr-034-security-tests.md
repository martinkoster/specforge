---
id: US-126
title: Security tests: skills and check commands cannot weaken permissions
status: done
size: S
epic: Definition of done (Release 3)
---

## Business Value
The new extension points are proven not to open a path around the permission relay.

## Description
As a **product owner**, I want to **have automated security tests for skills and check commands** so that **the deny-by-default promise holds in Release 3**.

## Acceptance Criteria
- [x] AC-1: A project skill and a `.claude/settings.json` that ask to allow all tools do not change any permission decision of a run.
- [x] AC-2: An unconfirmed or changed check command is never executed (spy on spawn).
- [x] AC-3: A check command containing shell operators (`&&`, `;`, `|`) is executed as a plain argument list.
- [x] AC-4: A secret echoed by a check command appears as `***` in stored output.
- [x] AC-5: Agents cannot write `.specforge/skills/**` (built-in deny).

## Technical Notes
- Related design document: spec/03_design/technical_design/technical_decisions.md §4, §8
- Related requirements: NFR-034
- Release: R3
- Runs in the regular test suite on all three OSes.

## Dependencies
- US-117 Runs use the effective skill and record it
- US-124 Confirm check commands

## Implementation Details
- `packages/domain/src/permissions/built-in-denies.ts`: new built-in deny — file writes to `.specforge/**` are denied for every agent run kind (before write scopes, read-only checks and rules). Before, only implementation/correction runs (spec path rule) and the chat were covered; specification runs were only limited by their write scope, and e.g. `analyze` could have been allowed by a rule. Shell commands cannot be path-checked; they are relayed to the user as before.
- `packages/core/test/r3-security-ipc.test.ts` (real core, MockAdapter, real check processes; `node:child_process` `spawn` wrapped to record calls):
  - AC-1/AC-5: the same four tool calls (Bash, Write in the workspace, Write to `.specforge/skills/impl/SKILL.md`, Edit outside the workspace) get identical decisions before and after adding a project skill with `allowed-tools` and "allow all tools" rules plus `.claude/settings.json` / `settings.local.json` with `bypassPermissions` — relayed to the user, the `.specforge` write denied `built_in`. The skill is used (its text is in the prompt). The Claude Code adapter keeps `settingSources: []` (existing `adapter.test.ts`).
  - AC-2: unconfirmed, then confirmed-and-changed commands are never spawned (after runs and via *Run now*).
  - AC-3: `&&`, `;`, `|`, `>` and `$(…)` reach the program as literal arguments; no file is created by them.
  - AC-4: a secret project env var echoed by the command is `***` in the stored run log.
- No new production code apart from the deny rule.

## Test Coverage
- Tests: `packages/core/test/r3-security-ipc.test.ts` (2), `packages/domain/test/built-in-denies.test.ts` (+10: one per non-implementation run kind and the unaffected cases) — 12 new. `built-in-denies.ts` stays fully covered.
