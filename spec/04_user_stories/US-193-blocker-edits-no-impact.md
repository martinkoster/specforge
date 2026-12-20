---
id: US-193
title: Blocker edits do not flag impact
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Lifting a blocker does not flood the board with *Potentially impacted* flags the user must clear by hand.

## Description
As a **developer**, I want to **clear or edit a blocker without dependents being flagged as potentially impacted** so that **impact flags keep meaning that content changed**.

## Acceptance Criteria
- [x] AC-1: The story content hash leaves out the blocker section (mapping heading, default *Blockers*, any level, up to the next heading of the same or a higher level).
- [x] AC-2: Clearing a blocker with section removal on an approved story flags none of its dependents or downstream elements.
- [x] AC-3: Changing the description or acceptance criteria still flags them as before.

## Technical Notes
- Related design document: ADR-037 (8b), data_model.md story
- Related requirements: FR-166, FR-071
- Intent decision: D45
- Release: R4

## Dependencies
- US-086 Potentially impacted flags
- US-187 Remove the Blockers section with Clear blocked

## Implementation Details
- `packages/application/src/indexing/parse-artifact.ts`: a story's element hash skips the blocker section (mapping heading, default *Blockers*, any level, up to the next heading of the same or a higher level).
- `packages/adapters/sqlite/src/schema.ts`: migration 51 `story_hash_without_blockers` clears the stored story hashes, so the first index after the upgrade stores the new hash without reporting a change.

## Test Coverage
- `packages/application/test/parse-artifact.test.ts` (+2), `packages/adapters/sqlite/test/impact-flags.test.ts` (+1), `packages/core/test/spec-import-ipc.test.ts` (no impact flag after Clear blocked with section removal).
- Coverage: parse-artifact.ts 96.9 % lines.
- 4 tests.
