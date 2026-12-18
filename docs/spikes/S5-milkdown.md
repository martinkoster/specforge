# Spike S5 — Milkdown as SpecForge's rendered Markdown editor

**Story:** US-214 · **Prepares:** ADR-039 (intent D49) · **Date:** 2026-12-17
**Prototype:** none merged. A throw-away Vitest measurement (happy-dom) and an esbuild bundle were run locally and deleted. · **Environment:** Windows 11, Node 24, Milkdown 7.25.0

## Questions

1. Which Milkdown packages are needed, and what do they pull in?
2. Does Milkdown run under the renderer CSP (`style-src 'self'` plus nonce, no `unsafe-inline`)?
3. How faithful is Milkdown's Markdown round trip on our files, and which block kinds change?
4. How large is the lazy chunk, and do the licences pass `pnpm check:licenses`?

## Findings

### 1. Packages

- `@milkdown/kit` depends on `@milkdown/components`, which pulls in **Vue 3**, DOMPurify, Floating UI and lodash-es. It is not used.
- SpecForge installs the individual packages, all at 7.25.0 and MIT-licensed:
  - `@milkdown/core`, `ctx`, `prose`, `transformer`, `utils`;
  - `@milkdown/preset-commonmark`, `preset-gfm`;
  - `@milkdown/plugin-history`, `plugin-listener`, `plugin-clipboard`.
- Underneath are ProseMirror (MIT) and unified/remark (MIT).
- `@milkdown/react` only wraps `Editor.make()` in a React provider. A `useEffect` with a ref mounts the editor just as well, so the package is **not needed**.
- `unified`, `remark-parse` and `remark-stringify` are added directly for the block-level splice (US-215).

### 2. CSP

- Neither Milkdown nor ProseMirror creates `<style>` elements, calls `insertRule` or uses `adoptedStyleSheets`.
- `prosemirror-view` sets styles only through the CSSOM (`element.style.cssText`, 8 places), which `style-src 'self'` allows. Radix and React Flow already rely on the same rule.
- ProseMirror's base CSS (`prosemirror-view/style/prosemirror.css`) is not injected; SpecForge ships the equivalent rules in its own stylesheet.
- **No nonce and no CSP change are needed.**
- This was confirmed by reading the code. The first check in the real sandboxed renderer is the US-216/US-221 E2E with the production CSP.

### 3. Round trip

The measurement opened each body (front matter removed) in a headless Milkdown editor with CommonMark + GFM and compared `getMarkdown()` with the input. It covered 305 files: `spec/`, `.claude/skills/`, `packages/skills/skills/` and the local `../pmd/spec`.

| Measure | Result |
|---|---|
| Files byte-identical after the round trip | **8 of 305** (2.6 %) |
| Top-level blocks with the same mdast (no positions) | **6,393 of 6,418** (99.6 %) |
| Headings / paragraphs / lists / code / quotes / rules / HTML | 0 differences |
| Tables | 25 of 204 differ |
| Time | ≈ 89 ms per file in happy-dom (27 s for 305 files) |

- Almost every file is reformatted: tables are padded to aligned columns, the delimiter row becomes `| --- |`, `*` bullets are normalised, and blank lines and escapes change.
- Without the **block-level splice** (ADR-039 (3)), the first save would rewrite whole files. The splice is required.
- The 25 table differences only come from rows with fewer cells than the header, which Milkdown pads with empty cells. This is semantically harmless, but it shows that changed blocks are written in Milkdown's style.
- `stringifyOptions` should follow the file's style where remark allows it: bullet `-`/`*`, emphasis `*`/`_`, fence.
- Raw HTML blocks are kept by Milkdown as HTML nodes and serialised unchanged.
- Placeholders such as `{{folders.stories}}` are plain text in Milkdown, but `{{` and `_` may be escaped when a changed block is written. Protected source blocks (FR-187) are therefore still needed for skills: blocks whose re-serialisation does not reproduce the same mdast, and placeholder lines.

### 4. Size and licences

- An esbuild bundle of the editor entry (core, presets, history, listener, clipboard, utils) is **478 KB minified, 148 KB gzip**. It is loaded as a lazy chunk with the editor. The start chunk (US-147 budget) is unaffected.
- `pnpm check:licenses` passes; only the two existing review items remain.
- `pnpm audit:deps` reports no high or critical advisories.

## Decision

**Go.** ADR-039 is confirmed with two amendments:

- no `@milkdown/react` (mount via ref);
- no CSP nonce for Milkdown.

The block-level splice and protected source blocks stay mandatory.
