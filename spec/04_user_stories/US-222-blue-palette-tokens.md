---
id: US-222
title: Blue accent palette and teal info status in the tokens
status: done
size: S
epic: Light theme colour refresh (Release 4, D50)
---

## Business Value
One set of token values carries the whole refresh: every component that already uses `--accent`, `--bg-subtle` or `--info` turns blue and tinted at once, and the contrast guarantees of NFR-020 stay provable.

## Description
As a **SpecForge user**, I want **the light theme to use the blue accent and light-blue surfaces, and running work to show in teal** so that **the app has colour without losing readability**.

## Acceptance Criteria
- [x] AC-1: `tokens.css` holds the D50 values of `ui_design_concept.md` §2.1 for both themes (light: `--bg` `#f3f7fc`, `--bg-subtle` `#e8f1fb`, new `--chrome-top` `#e3eefa`, `--accent` `#1a6fd1`, `--info` `#0b6680`, …; dark: blue accent `#1f6fd6`, `--accent-text` `#8cc2ff`, `--focus` `#5aa2f5`, teal `--info` `#2dd4bf`, neutral surfaces unchanged).
- [x] AC-2: A unit test computes the WCAG contrast of every text token (`--text`, `--text-muted`, `--text-subtle`, `--accent-text`, status colours) on every background token (`--bg`, `--bg-subtle`, `--surface`, `--surface-selected`, `--accent-subtle`) in both themes: all ≥ 4.5:1; `--on-accent` on `--accent` ≥ 4.5:1; `--focus` and `--border-strong` ≥ 3:1.
- [x] AC-3: No indigo value (`#4f46e5`, `#4338ca`, `#6366f1`, `#818cf8`, `#a5b4fc`, `#eef2ff`, `#1e1b4b`) remains in the renderer or main sources except the categorical `--epic-0` (test).
- [x] AC-4: The window's pre-paint background in main (`ui-preferences.ts`) matches the new light `--bg`, so the light theme starts without a white flash; the splash screen uses the same value.
- [x] AC-5: A *Running* / *Queued* / *Ready* badge renders teal with its icon and text; success, warning, danger and review badges keep their hues.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §2.1 (D50 values and the checked pairs)
- Related requirements: FR-188, NFR-020, NFR-033
- Intent decision: D50
- The contrast pairs in §2.1 were calculated when D50 was specified (minimum 5.2:1 for text); the test reads `tokens.css` so later edits stay guarded.
- CodeMirror, the merge view, React Flow and Milkdown read the CSS variables — check them visually in the component gallery (`?test=1#gallery`).

## Dependencies
- None

## Implementation Details
- `packages/ui/src/styles/tokens.css`: D50 values for light (`--bg` `#f3f7fc`, `--bg-subtle` `#e8f1fb`, new `--chrome-top` `#e3eefa`, `--accent` `#1a6fd1`, `--info` `#0b6680`, …) and dark (accent `#1f6fd6`, `--accent-text` `#8cc2ff`, `--focus` `#5aa2f5`, teal `--info` `#2dd4bf` / `#042f2e`, `--chrome-top` `#0c0c0e`); no indigo values left (only the categorical `--epic-0`).
- `packages/main/src/ui-preferences.ts`: light pre-paint background `#f3f7fc`; the splash (`splash.css`) uses `var(--bg)`.
- Deviation: dark `--surface-selected` is `#0f2747` instead of `#102a4c` — with the latter `--text-subtle` reached only 4.44:1; `ui_design_concept.md` §2.1 updated to match.

## Test Coverage
- `packages/ui/test/colour-refresh.test.ts` (contrast matrix of every text token on every background in both themes, `--on-accent`/`--focus`/`--border-strong`, no indigo literals, §2.1 table = token file), `packages/main/test/ui-preferences.test.ts` (pre-paint background), `packages/main/test/theme.e2e.test.ts` (light window background), `packages/main/test/visual-refresh.e2e.test.ts` (teal running badge). Coverage of the changed sources ≥ 75 % (CSS / token values verified by the tests).
