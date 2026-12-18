---
id: US-218
title: Properties bar for front matter
status: done
size: S
epic: Rendered Markdown editing (Release 4)
---

## Business Value
Status, approval and links stay visible in the rendered view without exposing YAML to accidental edits.

## Description
As a **user**, I want **the front matter shown as a read-only properties bar in the rendered view** so that **I see a document's context while the YAML stays intact**.

## Acceptance Criteria
- [x] AC-1: The rendered view hides the front matter text and shows a properties bar: status and approval badges, size, epic, links and dependencies as chips, other keys under *More* (keys per artifact kind).
- [x] AC-2: Chips naming an element or artifact open it (trace navigation); *Edit in Source* switches to *Source* with the cursor in the front matter.
- [x] AC-3: Saving from the rendered view never changes the front matter bytes (test with comments, key order and CRLF).

## Technical Notes
- Related design document: ui_design_concept.md §8.9 Properties bar, ADR-039 (5)
- Related requirements: FR-186
- Intent decision: D49 (4)
- Release: R4

## Dependencies
- US-216 Markdown document editor with Rendered and Source tabs

## Implementation Details
- `packages/ui/src/markdown/PropertiesBar.tsx` (new): `frontMatterProperties(file)` (yaml) → status/approval as `StatusBadge`, chips for size, epic, feature, requirements, design, depends_on (ids or `{id}` objects), related_to, reworks, stage; other keys under *More* (`details`); invalid YAML says so; chips naming an element (FR/NFR/…/US/EP ids) are buttons → `onOpenElement`; *Edit in Source* → source view, cursor on line 2.
- `MarkdownDocumentEditor` shows the bar above the rendered body when the file has front matter (prop `onOpenElement`); the rendered view never touches the front matter (`spliceDocument`).
- `ArtifactEditor` passes `onOpenElement`; `SpecificationsArea` resolves it with `trace.get` and jumps to the element's heading. Fix: a jump to another artifact waits until that artifact is loaded (`pendingJump {path, id}`) — before, trace navigation across files resolved the heading against the previous file and dropped the jump.
- CSS `.properties-bar` … in `markdown-editor.css`.

## Test Coverage
- `packages/ui/test/properties-bar.test.tsx` (3 tests: properties, chips and *Edit in Source*, editor integration with CRLF/comment front matter kept byte-identical and the cursor in the front matter), `packages/ui/test/specifications-area.test.tsx` (chip opens the element in its artifact). Coverage: PropertiesBar.tsx 100 % statements.
