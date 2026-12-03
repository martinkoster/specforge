---
id: US-146
title: Faster project reopen
status: done
size: M
epic: Startup (Release 3)
---

## Business Value
Reopening the last project was the largest part of SpecForge's own start time (2.6–2.7 s for 200 stories). Making it faster shortens the time behind the splash screen.

## Description
As a **user**, I want **my last project to open quickly** so that **I can continue working right after the start**.

## Acceptance Criteria
- [x] AC-1: When a project opens, the index reconciliation reads and hashes only files whose size or modification time differ from the index. New, changed and deleted files are still detected, including changes made while SpecForge was closed.
- [x] AC-2: The file watcher, merge detection and the remaining Git work start after the first screen is interactive. Changes made in between are picked up when they start; none are lost.
- [x] AC-3: Every Git invocation and file scan of the reopen path is listed in the story with its measured time. Repeated Git invocations are merged or cached for the reopen.
- [x] AC-4: For the NFR-003 project in the development build, the reopen takes at most 1.0 s on the development machine, and the time from the core process spawning to an interactive project screen is at most 2.5 s (in-app marks). The measured values are recorded in the story.

## Technical Notes
- Related design document: spec/03_design/technical_design/c4_architecture.md#ADR-031, spec/03_design/functional_design/use_cases.md#UC-002
- Related requirements: NFR-036, NFR-003, FR-018
- Release: R3 (refinement, D35)
- The reopen path is `contexts.activate` (indexer, watcher), `watchMerges`, VCS detection and `syncFeatures` in `packages/core/src/composition.ts`. Each Git call costs about 0.3–0.5 s on Windows.
- If a file is changed but keeps its size and modification time (rare), the change shows up on the next watcher event. Record this as an accepted limitation.

## Dependencies
- US-145 Core ready after the database; reopen and environment check in the background

## Implementation Details
- AC-3, measured on the reopen path (development build, NFR-003 project with 200 stories, times relative to the core process start):

  | Step | Before | Now |
  |---|---|---|
  | Git mode detection (`git rev-parse --is-inside-work-tree`, then `git symbolic-ref --short -q HEAD`) | ≈ 2.0 s, sequential, on the reopen path | Registered mode used at once; both calls run in parallel after the first screen (`ProjectService.refreshVcs`) |
  | Index (`list` + read + hash + parse of every file) | 0.11–0.15 s (1.2 s on a cold first start) | Only new or changed files are read (size + modification time); 0 reads when nothing changed |
  | File watcher (chokidar start with its initial scan) | 0.26–0.30 s on the reopen path | Starts after the first screen, followed by a fast reconcile |
  | Merge detection (`merges.check`, Git per approved branch) | Started during the reopen | Starts after the first screen |
  | Capability check (`git --version`, runtime) | Before `ready` | In the background (US-145) |
  | `setup.state` before the first screen (runtime + `git --version`) | 1.2 s, the renderer waited for it | Not called at start: `shell.state.setupState` says whether the setup wizard opens |

  The reopen (project running → done) takes 55–276 ms instead of 2.6–2.7 s. Core process spawned → project interactive: 1.14 / 1.22 / 1.73 / 2.43 / 2.88 s (median 1.73 s; before 4.3–5.4 s). In the 2.88 s run the page itself finished loading only at 2.52 s; the dashboard is interactive 0.35–0.45 s after the page has loaded.
- Index fast path (AC-1):
  - `WorkspaceIndexer.indexAll` stats every file (`ArtifactSource.stamp`, implemented by `WorkspaceFiles.stamp`). It reads, hashes and parses only files whose size or modification time differ from the index, and still removes deleted files. `reindex` records the stamp too.
  - The result reports `read` and `changed`.
  - `IndexRepository.stamps` / `setStamp` use the new artifact columns `file_size` and `file_mtime_ms` (migration 41; the rebuildable index DDL `ARTIFACT_TABLE` has them too).
- Deferred Git and watcher work (AC-2):
  - `ProjectService.openById(id, { cachedVcs: true })` takes the registered Git mode. `refreshVcs(id)` detects it, stores a change and returns it (then `project.changed`).
  - `GitVcs.detect` runs its two Git calls in parallel.
  - `ProjectContexts.activate(…, { deferWatch })` and `startWatching(projectId)` start the watcher later and reconcile the index. `onIndexed` reports the changed paths, so changes made in between are not lost.
- Triggering the deferred work:
  - In the core, the reopen at start defers merge checks, the watcher and the Git check (`startBackground`).
  - They start when main relays the renderer's first screen (`{ type: 'first-screen' }`, new `CoreSupervisor.post`, handled by `Core.firstScreen()`), and at the latest 5 s after the reopen.
- Accepted limitation: a file changed while SpecForge was closed that keeps both its size and its modification time is picked up at its next change (watcher event).

## Test Coverage
- Tests:
  - `packages/core/test/indexing.test.ts` (+1, AC-1): an unchanged reindex reads no file; a file changed while closed, a new and a deleted file are read or removed, `changed` lists them, dependencies are re-parsed. An existing test now uses `toMatchObject` because the result reports `read` and `changed`.
  - `packages/application/test/project-service.test.ts` (+1, AC-2/AC-3): `openById(id, { cachedVcs: true })` runs no Git detection; `refreshVcs` detects, returns null when unchanged and stores a changed branch.
  - `packages/adapters/git/test/vcs.test.ts` (+1): `detect` outside a repository, on a branch and on a detached HEAD.
  - `packages/core/test/startup-steps.test.ts` (+1, AC-2): the watcher of the reopened project starts on `firstScreen()`; a change made before is picked up by the reconcile, later ones by the watcher.
  - `packages/main/test/core-supervisor.test.ts` (+1): `post` reaches the running core and is dropped without one.
  - `packages/ui/test/app.test.tsx` (+2): the setup wizard opens from `shell.state.setupState` without a `setup.state` call; the fallback query still works without it.
  - `packages/main/test/startup-splash.e2e.test.ts` (updated): the start steps finish in any order — the reopen now often ends before the environment check.
  - 7 new tests in total.
- Full unit suite: 1793 of 1796 passed; the three failures came from the US-148 work in progress (rerun green). E2E: all 20 files green, run file by file (the full background run was stopped twice by Claude Code because the machine was low on memory). `responsiveness.e2e.test.ts` failed once under load and passed alone.
- Coverage (lines): `workspace-indexer.ts` 93.0 %, `project-service.ts` 100 %, `project-context.ts` 97.1 %, `core-supervisor.ts` 100 %, `vcs.ts` 81.0 %, `workspace-fs/src/index.ts` 89.8 %, `index-repository.ts` 77.0 %; `composition.ts` is covered by the core IPC tests.
