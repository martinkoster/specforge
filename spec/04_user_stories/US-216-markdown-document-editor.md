---
id: US-216
title: Markdown document editor with Rendered and Source tabs
status: done
size: M
epic: Rendered Markdown editing (Release 4)
---

## Business Value
One editor for all Markdown documents: rendered and editable by default, with the source a tab away.

## Description
As a **user**, I want **to edit Markdown in a rendered view and switch to the source with a tab at the bottom** so that **I have the full width for reading and editing and the source when I need it**.

## Acceptance Criteria
- [x] AC-1: `MarkdownDocumentEditor` (lazy chunk) renders the body with Milkdown (commonmark + GFM: headings, emphasis, inline code, links, lists, task lists with clickable checkboxes, tables with a cell toolbar, code fences, quotes, rules, images from workspace-relative paths) and Markdown input shortcuts; raw HTML is never rendered as markup.
- [x] AC-2: A sticky tab bar at the bottom offers *Rendered* · *Source* (CodeMirror `MarkdownEditor`), Ctrl/Cmd+/ toggles; the editor always opens in *Rendered*; the current text (with unsaved edits) and the dirty state carry over; the block at the top of the view stays in view.
- [x] AC-3: `value` / `onChange` expose the spliced text (US-215): `onChange` fires only on real edits, never on open or view switch.
- [x] AC-4: `focusLine` works in both views (rendered: scroll to and highlight the block containing the line).
- [x] AC-5: Styles only through tokens (`components/markdown-editor.css`); light/dark contrast passes axe-core; every control is styled (`cleanupChecked`).

## Technical Notes
- Related design document: ui_design_concept.md §8.9, user_flows.md#UF-30, ADR-039 (1)/(2)
- Related requirements: FR-183, FR-184
- Intent decision: D49 (1)/(2)
- Release: R4

## Dependencies
- US-215 Block-level splice keeps unchanged Markdown

## Implementation Details
- `packages/ui/src/markdown/MarkdownDocumentEditor.tsx` (new): rendered view by default (lazy `import('./milkdown.js')`), CodeMirror *Source* one tab away; sticky bottom tab bar (`role="tablist"` *Editor view*, *Rendered* · *Source*, Ctrl/Cmd+/ in capture phase), `status` slot; every rendered change is spliced (`spliceDocument`) and reported only when the file text changes; a view switch flushes only pending edits (`hasPendingChanges`), keeps the keyboard focus in the editor and keeps the block at the top of the view in view (`topVisibleLine`); `focusLine` highlights the block in the rendered view (decoration, applied after mount); `viewRequest` switches from outside; `onRenderedReady`; renderer measure `specforge:rendered-editor:ready`.
- `packages/ui/src/markdown/milkdown.ts` (new): `createRenderedEditor` (commonmark + GFM, history, clipboard, listener with 100 ms debounce, protected blocks first), highlight plugin, `focusBlock`, `hasPendingChanges`, `findRenderedEditor(dom)` (tests).
- `packages/ui/src/markdown/rendered-tools.ts` (new): task checkboxes toggle by click on the box and Space at the start of the item (Mod+Enter stays free for *Save* of the drawer's section editor); table toolbar (*Add row*, *Add column*, *Delete row*, *Delete column*, *Align left/center/right* — alignment per column) above the focused table, reachable with Tab.
- `packages/ui/src/styles/components/markdown-editor.css` (new, imported in `styles/index.css`): tokens only.
- Input shortcuts are Milkdown's commonmark/GFM input rules.
- Deviations: images with workspace-relative paths are not loaded — the renderer CSP (`img-src 'self' data:`) blocks workspace files and loading them would need a new IPC read; they render as broken images with their alt text. The block handle menu of §8.9 (*Turn into…*, *Delete block*) is not part of the ACs and not built.

## Test Coverage
- `packages/ui/test/markdown-document-editor.test.tsx` (10 tests: rendering, tabs and Ctrl+/, onChange only on edits, focusLine, task checkboxes, table toolbar, top block kept in view, focus kept, no serialisation without pending edits); E2E `packages/main/test/rendered-editing.e2e.test.ts` (real CSP, keyboard, axe light/dark).
- Coverage: MarkdownDocumentEditor 88 %, milkdown.ts 93 %, rendered-tools.ts 90 % (statements).
