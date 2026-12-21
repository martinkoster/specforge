---
id: US-229
title: Lists, blocks and links in the toolbar
status: done
size: S
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
Lists, task lists, quotes and code blocks are the backbone of specifications; one click instead of syntax makes structured writing faster.

## Description
As a **SpecForge user**, I want **toolbar buttons for lists, indentation, quotes, code blocks, horizontal rules and links** so that **I can structure a document with the mouse**.

## Acceptance Criteria
- [x] AC-1: Lists group: Bullet list, Numbered list, Task list (toggle on/off and switch between the kinds), Outdent, Indent (disabled outside a list).
- [x] AC-2: Blocks group: Quote, Code block (asks for an optional language, written as the fence info), Horizontal rule.
- [x] AC-3: Link: with a selection *Link* asks for the URL and wraps the text; inside a link the button edits or removes it; the tooltip shows *Link (Ctrl+K)*.
- [x] AC-4: Each action keeps the document's own list marker and emphasis style where the splice re-serialises a block (existing remark-stringify options), shown by a unit test with `*` bullets.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.9; c4_architecture.md ADR-040; use_cases.md UC-062 (2d – 2h); user_flows.md UF-30 (2a)
- Related requirements: FR-189
- Milkdown commands: `wrapInBulletListCommand`, `wrapInOrderedListCommand`, `sinkListItemCommand` / `liftListItemCommand`, `wrapInBlockquoteCommand`, `createCodeBlockCommand`, `insertHrCommand`, `toggleLinkCommand` / `updateLinkCommand`; task list via the GFM list item `checked` attribute.

## Dependencies
- US-228 Formatting toolbar with text formats

## Implementation Details
- Lists (bullet, numbered, task — toggle and switch, indent/outdent only inside a list), blocks (quote, code block with an optional language popover written as the fence info, horizontal rule) and *Link* (URL popover; inside a link edit or *Remove link*; Ctrl/Cmd+K) in `FormatToolbar.tsx` / `rendered-commands.ts` (Milkdown commonmark/GFM commands).
- The document's own list marker and emphasis style stay through the existing `stringifyOptions` (test with `*` bullets).

## Test Coverage
- `packages/ui/test/format-toolbar.test.tsx` (US-229 AC-1 – AC-4), E2E `formatting-toolbar.e2e.test.ts` (bullet list by keyboard).
