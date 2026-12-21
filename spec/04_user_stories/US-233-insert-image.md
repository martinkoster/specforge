---
id: US-233
title: Insert images from the toolbar, clipboard and drag and drop
status: done
size: S
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
Adding a screenshot to a story or a diagram to the design takes one action instead of copying files and typing paths.

## Description
As a **SpecForge user**, I want **to insert an image with a button, by pasting or by dropping it** so that **SpecForge stores it in the project and links it for me**.

## Acceptance Criteria
- [x] AC-1: *Image* opens the file chooser (image types); a pasted or dropped image file starts the same flow.
- [x] AC-2: A dialog asks for the alt text (required) and shows the target `assets/<name>`; *Insert* stores the file (US-232) and inserts `![alt](relative path)` at the cursor; the image appears in the rendered view.
- [x] AC-3: A refused file (size, type) shows the reason in the dialog; nothing is inserted.
- [x] AC-4: In *Source* the button inserts the Markdown link after storing the file the same way.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.9; c4_architecture.md ADR-040; use_cases.md UC-062 (2d – 2h); user_flows.md UF-30 (2a)
- Related requirements: FR-191
- The renderer reads the file with the File API (`file.arrayBuffer()`), no path crosses the process boundary (ADR-040 (2)).

## Dependencies
- US-228 Formatting toolbar with text formats
- US-232 Project images: store and show

## Implementation Details
- *Image* opens the hidden file input (image types); a pasted or dropped image file starts the same flow (`MarkdownDocumentEditor` paste/drop capture).
- `ImageDialog` (`FormatToolbar.tsx`): alt text required, target `assets/<name>`, *Insert* stores via `specs.addAsset` and inserts `![alt](relative path)`; a refusal shows the reason (`role=alert`), nothing is inserted. In Source the same flow inserts the Markdown link.

## Test Coverage
- `packages/ui/test/format-toolbar.test.tsx` (file chooser → dialog → stored + inserted + resolved; refusal; paste; disabled reason without a project), E2E (image from a file, shown rendered, stored under `spec/assets`; axe on the dialog light/dark).
