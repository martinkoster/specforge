---
id: US-115
title: Projects area with project overview
status: done
size: S
epic: Projects & workspace
---

## Business Value
Closes a gap in FR-003 / UC-003: while a project was open, the *Projects* navigation entry showed only a heading. Users can now see all registered projects with their state at a glance and switch, rename, close or remove (unlink) them without closing the current project first.

## Description
As a **SpecForge user**, I want **a Projects area that lists all my projects with mode and activity** so that **I can manage and switch projects at any time**.

## Acceptance Criteria
- [x] AC-1: The *Projects* area lists every registered project (sorted by name) with name, path, mode (Git / No Git), current phase, number of active runs and number of pending decisions; a missing folder is shown as *Folder not found*. The area also offers *Open existing project*, *Adopt existing code* and *Create new project*.
- [x] AC-2: The open project is marked *Open* and can be closed; any other project can be switched to (*Switch to*); projects can be renamed inline; a missing project can be located.
- [x] AC-3: *Remove from list* asks for confirmation and leaves the workspace files untouched; it is disabled with the reason while the project has active runs (UC-003 2a) or is the open project; a removal refused by the core shows its message.
- [x] AC-4: The list reloads after every shell-state change (run and decision counts stay current).

## Technical Notes
- Related design document: spec/03_design/functional_design/use_cases.md UC-003; ui_design_concept.md (tables, status badges, row menus)
- Related requirements: FR-003
- Release: R1 (gap closed after the R1 merge; numbered after the R2 stories)

## Dependencies
- US-017, US-022

## Implementation Details
Files created / modified:
- `packages/application/src/projects/project-registry.ts` — `ProjectRegistry.overview()` (all projects by name with path, VCS mode, last opened, phase label, missing flag, active runs, pending decisions; unreadable pending decisions count as 0); `ProjectRecord.vcsMode`, `ProjectActivity.pendingDecisions`, type `ProjectOverview`
- `packages/core/src/handlers/project-handlers.ts` — query `projects.overview`; new dependency `pendingDecisions`
- `packages/core/src/composition.ts` — pending decisions per project via `pendingCount(pendingOf(id))`
- `packages/ipc-contract/src/contract.ts` — query `projects.overview`
- UI: `projects/ProjectsArea.tsx` (new: page header with project actions, table *Registered projects*, inline rename, remove confirmation, blockers as menu hints), `components/Menu.tsx` (optional `hint` line per item, e.g. why it is disabled), `App.tsx` (*Projects* renders the area while a project is open; without an open project the start wizard stays; the empty-folder / adopt callouts also show in the Projects area), `styles/areas/projects.css` (new), `styles/components/overlay.css` (menu hint)

Decisions / deviations:
- The open project cannot be removed from the list (close it first) — removing the project the core is working on would leave the shell without a registry entry.
- Without an open project the *Projects* entry keeps showing the start wizard (it already lists the recent projects with the same actions).

## Test Coverage
- Test files: `packages/application/test/project-registry.test.ts` (+3), `packages/core/test/project-registry-ipc.test.ts` (+1), `packages/ui/test/projects-area.test.tsx` (10, new), `packages/ui/test/app.test.tsx` (+1)
- 15 new tests
