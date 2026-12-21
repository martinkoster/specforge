---
id: US-234
title: Section tools: insert required sections, move and delete
status: done
size: M
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
Documents follow the project's skills: inserting a missing required section in the right place and reordering sections keeps specifications valid without memorising the skill.

## Description
As a **SpecForge user**, I want **to insert a required section of the skill and move or delete the section at the cursor** so that **my documents match the expected structure with little effort**.

## Acceptance Criteria
- [x] AC-1: `skills.sections({projectId, kind})` returns the effective skill's required sections in order; *Section +* lists them for the document's kind with missing sections first and marked *missing*; present ones are marked *present* and cannot be inserted a second time.
- [x] AC-2: Choosing a section inserts its heading (level as in the skill) with a placeholder paragraph at the position implied by the skill order (after the nearest preceding required section present) and puts the cursor in the placeholder.
- [x] AC-3: *Move section up / down* moves the section at the cursor (heading plus content up to the next heading of the same or higher level) past its neighbour; *Delete section* removes it after a confirmation when it has content; each is one undo step.
- [x] AC-4: Section tools are disabled with the reason when the document has no known kind (e.g. skill text) or the cursor is before the first heading; spec validation no longer reports an inserted section as missing.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.9; c4_architecture.md ADR-040; use_cases.md UC-062 (2d – 2h); user_flows.md UF-30 (2a)
- Related requirements: FR-192, FR-125
- Section boundaries as in the domain `storySections` (generalised to any heading level); the move is a ProseMirror transaction replacing the two ranges.

## Dependencies
- US-228 Formatting toolbar with text formats

## Implementation Details
- Query `skills.sections({projectId, kind})` → the effective skill's `requiredSections` (kind → skill via `skillArtifactOfKind`); level 2 because skills name plain headings.
- `packages/ui/src/markdown/sections.ts` (new, pure): `sectionAt`, `siblingSection`, `movedOrder`, `insertionIndex`, `presentHeadings`.
- *Insert section* popover (missing first, present disabled), insertion after the nearest preceding required section with a selected placeholder; *Move section up/down*; *Delete section* asks when the section has content; each one undo step. Disabled with the reason without a kind or before the first heading.

## Test Coverage
- `packages/ui/test/sections-images.test.ts` (sections), `packages/ui/test/format-toolbar.test.tsx` (insert/move/delete/undo, reasons), `packages/core/test/editor-tools-ipc.test.ts` (`skills.sections`), E2E (missing *Acceptance criteria* inserted into a story and saved). `sections.ts` 100 % lines.
