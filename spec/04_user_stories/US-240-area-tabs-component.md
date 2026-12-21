---
id: US-240
title: Shared area tabs with remembered selection
status: done
size: S
epic: Tabbed layouts and decisions (Release 4, D53)
---

## Business Value
One tab pattern for every area that chooses what to show, so Specifications, Settings and the setup wizard behave the same and are keyboard-friendly.

## Description
As a **SpecForge user**, I want to **switch between parts of an area with tabs that remember my choice** so that **I find my place again and can work with the keyboard**.

## Acceptance Criteria
- [x] AC-1: `AreaTabs` (`packages/ui/src/components/`) renders a `role="tablist"` with `role="tab"` buttons and lazily mounted `role="tabpanel"`s; the active tab has the §8.10 underline (`--accent`, `--accent-text`), `aria-selected` and `aria-controls`.
- [x] AC-2: ←/→ move to and activate the previous/next tab, Home/End the first/last; disabled-looking tabs (`aria-disabled="true"`) stay focusable, show their reason in a `Tooltip` and do not activate.
- [x] AC-3: A tab can carry a count pill and a draft marker (outlined dot with text for screen readers); overflowing tabs scroll horizontally with the active tab scrolled into view.
- [x] AC-4: `useRememberedTab(key, fallback)` reads and writes the selection in `localStorage`; an unknown stored value falls back to the first enabled tab.
- [x] AC-5: The gallery (`?test=1#gallery`) shows `AreaTabs` with a disabled tab in light and dark; axe-core reports no violations.

## Technical Notes
- Related design document: spec/03_design/functional_design/ui_design_concept.md §8.11
- Related requirements: FR-194, FR-197, NFR-044
- Intent decision: D53
- Pattern: WAI-ARIA tabs with automatic activation; tokens only; reuse `.tabs` underline styles from D50 (`styles/components/tabs.css`).

## Dependencies
- None

## Implementation Details
- `packages/ui/src/components/AreaTabs.tsx` (new): WAI-ARIA tabs with automatic activation (`role="tablist"`, `tab area-tab` buttons with `aria-selected` / `aria-controls` / `data-tab-id`, one lazily mounted `tabpanel` labelled by the active tab); ←/→/Home/End; `muted` tabs (`aria-disabled`, reason via `aria-description` + `Tooltip`); count pill and draft marker (`aria-hidden`, the accessible name stays the visible label — an `aria-label` broke axe `label-content-name-mismatch`); active tab scrolled into view; `useRememberedTab(key, fallback, ids)` in `localStorage`.
- `packages/ui/src/styles/components/tabs.css`: `.area-tabs` / `.area-tab` with the D50 underline, horizontal overflow scrolling.
- `packages/ui/src/components/ComponentGallery.tsx`: *Area tabs* sample with a muted tab.
- Import `AreaTabs` (and `AssistRail`) directly, not via the `components/index.ts` barrel — the barrel pulled them into the start chunk (US-147 budget).
- Deviation: an empty tab is *muted* (greyed, reason in the tooltip) but still activates, so its panel can offer the creating action (US-241 AC-2); a fully disabled tab is supported via `disabled`.

## Test Coverage
- Focused coverage: `AreaTabs.tsx` 88.9 % statements.
- `packages/ui/test/area-tabs.test.tsx` — 6 tests (AC-1 – AC-5).
- axe light/dark: `packages/main/test/tabbed-layouts.e2e.test.ts` (Specifications, Settings).
