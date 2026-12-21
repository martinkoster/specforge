---
id: US-228
title: Formatting toolbar with text formats
status: done
size: M
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
Formatting becomes discoverable: users who do not know Markdown shortcuts can format headings and emphasis with a click, which is the main gap of the rendered editor today.

## Description
As a **SpecForge user**, I want **a toolbar with small icon buttons at the top of the Markdown editor as soon as I click into it** so that **I can format text without knowing Markdown syntax**.

## Acceptance Criteria
- [x] AC-1: When a `MarkdownDocumentEditor` gets focus a `role="toolbar"` appears at its top (sticky while scrolling) and stays while focus is in the editor or the toolbar; it is hidden for read-only documents.
- [x] AC-2: Text group in the *Rendered* view: block type select (Normal, Heading 1–4), Bold, Italic, Strikethrough, Inline code, Clear formatting, and Undo / Redo right-aligned — each a 28 px icon button with `aria-label` and a tooltip *Label (Shortcut)* (e.g. *Bold (Ctrl+B)*, ⌘ on macOS).
- [x] AC-3: Buttons reflect the cursor: an active format is highlighted with `aria-pressed="true"`, the block type select shows the current block, unavailable actions are disabled with the reason in the tooltip.
- [x] AC-4: Keyboard: Alt+F10 moves focus from the editor to the toolbar, ←/→ move between buttons (roving tabindex), Enter/Space runs the action and returns focus to the editor, Esc returns without action.
- [x] AC-5: Every action is one undoable step and saving writes only the changed blocks (FR-185, unit test on the splice result).

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.9; c4_architecture.md ADR-040; use_cases.md UC-062 (2d – 2h); user_flows.md UF-30 (2a)
- Related requirements: FR-189, FR-183, NFR-020
- Intent decision: D51
- One command layer `packages/ui/src/markdown/format-commands.ts` (ADR-040 (1)): id, Lucide icon, label, shortcut, `rendered` command (Milkdown commonmark commands via `commandsCtx`), `source` transform (filled in by US-230), `isActive` / `isEnabled`.
- Tooltips via the shared `Tooltip` component; buttons need styled classes (`cleanupChecked`).

## Dependencies
- None

## Implementation Details
- `packages/ui/src/markdown/format-commands.ts` (new): the action catalogue (`FORMAT_COMMANDS`: label, Lucide icon, group, shortcut; `BLOCK_TYPES`; `tooltipText` with Ctrl/⌘) and the pure Source transforms.
- `packages/ui/src/markdown/FormatToolbar.tsx` (new): `role="toolbar"` *Formatting* with the block-type select, 28 px icon buttons with `aria-label`, `aria-pressed` for toggles, `aria-disabled` + reason in the tooltip (*Label — reason*), roving tabindex (←/→, Home/End), Enter/Space run and return the focus, Esc returns.
- `packages/ui/src/markdown/rendered-commands.ts` (new): `renderedFormatState` (active marks, block, disabled reasons) and `runRenderedCommand` — each action between two `closeHistory` dispatches (one undo step).
- `MarkdownDocumentEditor.tsx`: toolbar at the top (sticky), Alt+F10, Ctrl/Cmd+K; `milkdown.ts`: `formatState()`, `run()`, update plugin.
- Decision (found by the E2E): without the focus the toolbar keeps its place, invisible and inert (`.format-toolbar-idle`, `aria-hidden`) — hiding it shifted the layout under the pointer, so a click that blurred the editor landed elsewhere.
- `ArtifactEditor.tsx`: Ctrl/Cmd+S flushes the rendered editor's debounced edit first (an edit right before the shortcut was not saved).

## Test Coverage
- `packages/ui/test/format-toolbar.test.tsx` (27 tests: focus/idle/read-only, names, tooltips, pressed and disabled states, block select, keyboard, one undo step with byte-identical splice), `packages/ui/test/format-commands.test.ts` (11, incl. fast-check), `packages/ui/test/artifact-editor.test.tsx` (Ctrl+S right after an edit), E2E `formatting-toolbar.e2e.test.ts`. Coverage: `FormatToolbar.tsx` 96 % lines, `rendered-commands.ts` 99 %, `format-commands.ts` 99 %.
