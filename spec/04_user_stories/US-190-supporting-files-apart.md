---
id: US-190
title: Supporting files apart and import actions in view
status: done
size: S
epic: Import an existing specification (Release 4)
---

## Business Value
Indexes, backlogs and templates do not look like unapproved artifacts, and the import can be confirmed without hunting for the button.

## Description
As a **developer**, I want **see supporting files apart from artifacts and the import buttons always in view** so that **the project overview shows only what needs approval**.

## Acceptance Criteria
- [x] AC-1: Specifications lists supporting files in a collapsed *Supporting files* group without approval badges.
- [x] AC-2: The dashboard's artifact list leaves supporting files out.
- [x] AC-3: The import dialog keeps *Cancel* / *Import* visible while its content scrolls (1280 × 800).

## Technical Notes
- Related design document: ui_design_concept.md, use_cases.md#UC-060
- Related requirements: FR-164, FR-154
- Intent decision: D44
- Release: R4

## Dependencies
- US-178 Index specification files through the mapping
- US-179 Import an existing specification in the adopt dialog

## Implementation Details
- `packages/application/src/specs/artifact-service.ts`: group `supporting` / *Supporting files*, listed last.
- `packages/application/src/board/dashboard.ts`: supporting files left out of the dashboard's artifacts.
- `packages/ui/src/specs/ArtifactList.tsx`: the supporting group is a collapsed `<details>` (*Supporting files (n)*, opened when one of them is selected) without approval badges; `styles/areas/specs.css`.
- `packages/ui/src/projects/AdoptProjectDialog.tsx` (`className="adopt-dialog"`) + `styles/areas/projects.css`: sticky footer so *Cancel* / *Import* stay visible while the dialog scrolls.

## Test Coverage
- Coverage: artifact-service.ts 100 %, dashboard.ts 100 %, ArtifactList.tsx 100 % lines
- `packages/application/test/artifact-service.test.ts` (+1), `packages/application/test/dashboard.test.ts` (+1), `packages/ui/test/specs-design.test.tsx` (+2); E2E in US-191 checks the footer inside a 1280 × 800 window.
- 4 tests.
