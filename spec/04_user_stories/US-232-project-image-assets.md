---
id: US-232
title: Project images: store and show
status: done
size: M
epic: Markdown formatting toolbar (Release 4, D51)
---

## Business Value
Diagrams and screenshots belong next to the specification under version control; the core has to store and serve them safely because the renderer is sandboxed.

## Description
As a **SpecForge user**, I want **images I add to a document stored in the project and shown in the rendered view** so that **my specification can contain diagrams that travel with the repository**.

## Acceptance Criteria
- [x] AC-1: `specs.addAsset({projectId, documentPath, name, bytes, mimeType})` writes the image to `<spec root>/assets/` (from `specLayout`, never a `spec/` literal) and returns the path relative to the document; a name clash adds `-2`, `-3`, …; names are sanitised (no separators, no `..`).
- [x] AC-2: Refused with a reason: more than 10 MB, a MIME type other than PNG / JPEG / GIF / SVG / WebP, or bytes whose magic number does not match the type (unit tests).
- [x] AC-3: `specs.asset({projectId, path})` returns a `data:` URL for an image file inside the workspace (≤ 10 MB) and `null` for anything else (paths outside the workspace, `..`, non-images) — security test in the IPC suite.
- [x] AC-4: The rendered editor and `MarkdownPreview` resolve relative image paths against the document and show them through `specs.asset`; an image that cannot be shown appears as a muted placeholder with its path; the CSP is unchanged.
- [x] AC-5: Images under `assets/` are not indexed as artifacts and do not trigger impact flags.

## Technical Notes
- Related design document: c4_architecture.md ADR-040 (2); service_design.md *Editor tools*; data_model.md §1.1
- Related requirements: FR-191
- Writes through ArtifactStore (atomic); agents may not write `spec/**` anyway — the command is a human action from the renderer.

## Dependencies
- None

## Implementation Details
- `packages/application/src/specs/editor-tools.ts` (new): `checkAsset` (≤ 10 MB, PNG/JPEG/GIF/SVG/WebP with magic-number check), `assetFileName` (sanitised, `-2`, `-3` …), `relativePath` / `resolveRelative`, `assetMimeType`.
- `packages/adapters/workspace-fs/src/index.ts`: `writeBytes` (new files only, atomic), `readBytes`, `fileNames`.
- IPC (`contract.ts`): command `specs.addAsset`, query `specs.asset` (`data:` URL inside the workspace, `null` otherwise); `packages/core/src/handlers/editor-tool-handlers.ts` (new), `<spec root>/assets` from `specLayout`.
- `packages/ui/src/markdown/images.ts` (new): image node view resolving relative paths through `specs.asset`, muted placeholder *Image not available: path*; `MarkdownPreview` resolves the same way (`documentPath`, story drawer read view). CSP unchanged.
- Assets are no Markdown, so they are neither indexed as artifacts nor impact-flagged.

## Test Coverage
- `packages/application/test/editor-tools.test.ts` (7), `packages/adapters/workspace-fs/test/assets.test.ts` (2), `packages/core/test/editor-tools-ipc.test.ts` (6, incl. paths outside the workspace / `..` / non-images → null), `packages/ui/test/sections-images.test.ts` (image view), `packages/ui/test/markdown-preview-images.test.tsx` (2), `packages/ui/test/editor-tools.test.tsx` (2). Coverage `editor-tools.ts` 100 % lines, `editor-tool-handlers.ts` 96 %, `images.ts` 100 %.
