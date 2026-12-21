# SpecForge — UI Design Concept

**Last updated:** 2026-12-21  
**Status:** Approved direction (intent D25, light-theme colour refresh D50); implemented by US-069 – US-077, D50 by US-222 – US-227, D51 (formatting toolbar, §8.9) by US-228 – US-237, D52 (square corners, §2.3) by US-238 – US-239  
**Related:** NFR-020 (accessibility), NFR-033 (visual design system), FR-117 (theme), FR-188 (colour emphasis, D50), ADR-023 (styling technique), `user_flows.md` UF-00 – UF-28; §8 Release 4 patterns (D36–D39)

## 1. Goals and direction

SpecForge looks and behaves like a **modern developer tool** in the style that developers already know and accept from tools like Linear, Vercel, GitHub's current UI and shadcn/ui-based apps:

- **Calm canvas, one accent colour that marks importance.** Structure comes from surfaces and type; the blue accent is reserved for the primary action, focus, selection, what waits for the user and where the user is (§8.10); status has its own colours. In the light theme the shell is tinted light blue so white cards stand out (D50); the dark theme keeps neutral surfaces.
- **Content first.** Little chrome, generous whitespace, clear hierarchy through type size and weight rather than borders and boxes.
- **Compact but airy.** Dense enough for boards, logs and tables; never cramped (8 px spacing grid, 32 px default control height).
- **Consistent.** Every control, card, dialog and status looks the same everywhere; one source of truth for values (design tokens).
- **Accessible by construction.** WCAG 2.1 AA contrast in both themes, visible focus, status never by colour alone (icon + text), keyboard-first (NFR-020).
- **Native-friendly.** System font stack, OS light/dark preference, OS scaling respected; no web-page look (no underlined links in chrome, no default browser buttons).

Non-goals: brand illustrations, animations beyond subtle transitions, a custom widget toolkit, per-user colour customisation (beyond light/dark).

## 2. Design tokens

All visual values are **CSS custom properties** defined once in `packages/ui/src/styles/tokens.css` (ADR-023). Components use only tokens — no raw colour, shadow or font-size literals outside the token file (enforced by a lint check, NFR-033).

### 2.1 Colour — semantic tokens

Components use semantic names; the two themes map them to concrete values. All pairs below were checked: text tokens ≥ 4.5:1 on `--bg`, `--bg-subtle` and `--surface`; `--border-strong` and `--focus` ≥ 3:1 (non-text contrast).

| Token | Purpose | Light | Dark |
|---|---|---|---|
| `--bg` | Content canvas | `#f3f7fc` | `#0c0c0e` |
| `--bg-subtle` | Sidebar, board columns, table headers | `#e8f1fb` | `#141417` |
| `--chrome-top` | Top bar (D50) | `#e3eefa` | `#0c0c0e` |
| `--surface` | Cards, dialogs, popovers, drawers, active sidebar item | `#ffffff` | `#18181b` |
| `--surface-hover` | Hovered rows / cards / ghost buttons | `#eef4fb` | `#232327` |
| `--surface-selected` | Selected row / list item | `#dcebfb` | `#0f2747` |
| `--border` | Hairlines, card and divider borders | `#d6e3f1` | `#27272a` |
| `--border-strong` | Input borders, checkboxes (≥ 3:1) | `#6b7d94` | `#71717a` |
| `--text` | Primary text | `#18181b` | `#f4f4f5` |
| `--text-muted` | Secondary text, labels | `#4b5563` | `#a1a1aa` |
| `--text-subtle` | Hints, timestamps, placeholders | `#556170` | `#8e8e98` |
| `--accent` | Primary button, filled emphasis (chips, counts), selection marker | `#1a6fd1` | `#1f6fd6` |
| `--accent-hover` | Primary button hover; expanded focus chip | `#155cb0` | `#1a62c4` |
| `--accent-text` | Links, accent text, active nav label, active tab | `#0f5bb5` | `#8cc2ff` |
| `--accent-subtle` | Accent-tinted backgrounds (focus zone, drop targets) | `#e3eefb` | `#0f2540` |
| `--on-accent` | Text on `--accent` | `#ffffff` | `#ffffff` |
| `--focus` | Focus ring | `#1a6fd1` | `#5aa2f5` |
| `--success` / `--success-subtle` | Done, passed, completed | `#146c35` / `#eaf7ee` | `#4ade80` / `#052e16` |
| `--warning` / `--warning-subtle` | Needs attention, non-git, limited mode | `#8a5300` / `#fdf6e3` | `#facc15` / `#2a2006` |
| `--danger` / `--danger-subtle` | Failed, rejected, destructive | `#b91c1c` / `#fef2f2` | `#f87171` / `#2a0f0f` |
| `--info` / `--info-subtle` | Ready, queued, running, informational (teal, D50) | `#0b6680` / `#e6f4f7` | `#2dd4bf` / `#042f2e` |

Light values revised with D50 (2026-12-20; before: neutral greys `#ffffff` / `#f7f7f8`, indigo accent `#4f46e5`, blue info `#0369a1`). Checked: every text token and status colour ≥ 5.2:1 on `--bg`, `--bg-subtle`, `--surface`, `--surface-selected` and `--accent-subtle`; white on `--accent` 4.95:1 (light) / 4.88:1 (dark); `--focus` ≥ 4.3:1 and `--border-strong` ≥ 3.6:1 on every light background.


Additional tokens (added with US-069): `--review` / `--review-subtle` (story state *Review*, light `#7e22ce` / `#faf5ff`, dark `#d8b4fe` / `#2e1065`), `--overlay` (dialog backdrop, `rgb(0 0 0 / 0.4)` / `0.6`), `--highlight` / `--highlight-strong` (log search match / current match), `--epic-0` … `--epic-7` (categorical epic colours, used only for borders and markers, never as text), `--weight-regular|medium|semibold`. With US-076: `--ansi-red|green|yellow|blue|magenta|cyan` (run-log ANSI colours; each ≥ 4.5:1 on `--bg-subtle` in both themes, verified by a unit test).

**Status mapping** (used by badges, board cards, run tiles, phase stepper): *Draft* neutral · *Approved / Done / Completed* success · *Ready / Queued / Running* info (teal) · *Needs attention / Waiting for decision / Limited mode / Non-git* warning · *Failed / Rejected / Cancelled with error* danger. Every status badge has an icon **and** a text label.

### 2.2 Typography

- **Font stack**: `"Segoe UI Variable Text", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, "SF Pro Text", Ubuntu, Cantarell, "Noto Sans", sans-serif`; monospace: `"Cascadia Code", "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", monospace`. No bundled web fonts (no licence or size cost; native feel per OS).
- **Scale** (rem, base 14 px = `font-size: 87.5%` on `html`, so OS zoom and scaling still apply):

| Token | Size / line height | Use |
|---|---|---|
| `--text-xs` | 12 / 16 px | Badges, timestamps, counters |
| `--text-sm` | 13 / 20 px | Secondary text, table cells, hints |
| `--text-md` | 14 / 20 px | Body, controls (default) |
| `--text-lg` | 16 / 24 px | Card titles, dialog titles |
| `--text-xl` | 20 / 28 px | Page titles (area headings) |
| `--text-2xl` | 24 / 32 px | Start-wizard and setup headings |

- Weights: 400 regular, 500 medium (labels, buttons, nav), 600 semibold (titles). Numbers in counters and tables use `font-variant-numeric: tabular-nums`.

### 2.3 Spacing, size, radius, elevation, motion

- **Spacing** (4 px base, 8 px rhythm): `--space-1` 4 px, `--space-2` 8, `--space-3` 12, `--space-4` 16, `--space-5` 24, `--space-6` 32, `--space-7` 48.
- **Control heights**: `--control-sm` 28 px, `--control-md` 32 px (default), `--control-lg` 40 px (wizard primary actions). Minimum hit target 24 × 24 px.
- **Radius** (D52, replaces the former `--radius-sm|md|lg|xl|full` scale): `--radius-box` **0** — every box and pop-up: cards, board columns and cards, panels, callouts, the focus zone, tables, code and protected blocks, images, dialogs, drawers, menus, popovers, tooltips, toasts, the splash card; `--radius-control` **2 px** — buttons, inputs, selects, textareas, checkboxes, tabs, badges, chips, counts, the sidebar's nav items; `--radius-round` **50 %** — shapes that are round by nature: radio buttons, status dots, spinners, switch thumbs and tracks. No other `border-radius` value is allowed (token check).
- **Elevation**: `--shadow-sm` (cards at rest: `0 1px 2px rgb(0 0 0 / 0.05)`), `--shadow-md` (hovered/dragged card, popovers), `--shadow-lg` (dialogs, toasts). Dark theme uses the same structure with higher opacity and relies more on `--border`.
- **Motion**: `--duration-fast` 120 ms, `--duration-normal` 200 ms, `--ease-standard` `cubic-bezier(0.2, 0, 0, 1)`; only opacity, transform and colour transitions. `prefers-reduced-motion: reduce` sets durations to 0.
- **Layers** (z-index tokens): `--z-sticky` 10, `--z-drawer` 20, `--z-popover` 30, `--z-dialog` 40, `--z-toast` 50.

## 3. Themes

- **Light** and **dark** are both first-class; both meet AA (NFR-020) and are covered by the automated contrast check.
- Default is **System** (follows the OS via `prefers-color-scheme`). *Settings → Appearance* offers **System / Light / Dark** (FR-117). The choice is applied immediately without restart, persists across restarts, and is applied before the first paint (no flash of the wrong theme).
- Mechanism: the main process sets Electron's `nativeTheme.themeSource` (`system` / `light` / `dark`), so `prefers-color-scheme` in the renderer, native scrollbars, form controls and title bar all follow one setting. Tokens switch with `@media (prefers-color-scheme: dark)`; `color-scheme` is set per theme.
- Third-party views use the same tokens: CodeMirror editor and merge view (theme extension reading CSS variables), the Milkdown rendered editor (Release 4, D49: plain CSS for its ProseMirror nodes in `components/markdown-editor.css`), React Flow (CSS variables for nodes, edges, background), log view ANSI palette (light and dark variants with AA contrast).

## 4. Layout

### 4.1 Application shell (UF-00)

```
┌──────────────────────────────────────────────────────────────────────┐
│ ◆ SpecForge │ Task Manager ▾ │ ● Git · main      2 running · 1 queued  🔔 3 │  top bar 48 px, --bg, bottom --border
├────────────┬─────────────────────────────────────────────────────────┤
│ ▣ Dashboard│  Page title (--text-xl)                 [secondary] [Primary] │
│ ✎ Intent   │  ─ phase stepper (when in a phase area) ─                     │
│ ☰ Specs    │                                                          │
│ ▦ Kanban   │  content: max-width 1200 px for documents and forms;     │
│ ▶ Runs     │  full width for board, graph, logs, diffs                 │
│ ✉ Chat     │  (Chat from R3, FR-135)                                   │
│            │                                                          │
│ ⚙ Settings │                                                          │
└────────────┴─────────────────────────────────────────────────────────┘
   sidebar 220 px (collapsible to 56 px icons-only), --bg-subtle, right --border
```

- **Sidebar**: icon + label per area (Lucide), 32 px rows, `--radius-control`, on `--bg-subtle` (light blue in the light theme); active item `--surface` (white) + `--accent-text` semibold + 3 px accent marker (D50); disabled items (Kanban without stories) at muted text with a tooltip explaining why. Settings pinned to the bottom. Collapse state remembered (per viewer, local).
- **Top bar** (`--chrome-top`, D50): app mark, project switcher (dropdown with recent projects), VCS badge, run indicator and pending-decisions bell with counter (filled `--accent` pill while decisions wait), *n spec files changed → Commit* as a subtle button.
- **Page header**: title, optional description, actions right-aligned (one primary at most).
- **Banners** (limited mode, non-git warning) sit full-width under the top bar as callouts, not as plain text.
- **Tabs over side lists** (Release 4, D53): an area that chooses *what* to show (specification type, settings section, setup step) uses tabs on top, not a list on the left; panels that *assist* the document (assistance panel, chat thread list) collapse to a 48 px rail — §8.11.
- **Right drawer** (trace panel, story drawer): 400 px, `--surface`, `--shadow-lg`, slides in (motion tokens), closes with Esc. The story drawer (Release 4, D48) is wider and resizable — §8.8.
- Minimum window 1024 × 640; below 1280 px width the sidebar collapses to icons automatically.

### 4.2 Content patterns

- **Cards** for dashboard widgets, start-wizard choices and run tiles: `--surface`, `--border`, `--radius-box` (square, D52), `--shadow-sm`, padding `--space-4`; header row (title + action), body, optional footer.
- **Dashboard** (R3, FR-135, UF-12): focus zone card (next step + chips as pills with count), then a two-column grid (progress ≈ 2/3, context ≈ 1/3, gap `--space-4`), then artifacts and recent activity side by side; one column below 1280 px. Widgets never span both columns.
- **Tables / lists** (recent projects, rules, runs): no vertical lines, `--border` row dividers, header row `--bg-subtle` + `--text-muted` `--text-xs` uppercase-free medium labels, hover `--surface-hover`, row actions appear on hover/focus (and are always reachable by keyboard).
- **Empty states**: icon (24 px, muted), one-line title, one-line explanation, primary action (e.g. "No stories yet — Generate stories").
- **Forms**: label above control, hint below in `--text-subtle`, errors in `--danger` with icon; one column, max 560 px wide; primary action bottom-right, secondary left of it.
- **Kanban**: columns on `--bg-subtle` with header (name + count pill filled `--accent`, D50); story cards on `--surface` with ID (mono, muted), title (medium), epic chip, dependency badge, status icon; drag shows `--shadow-md` and slight scale (1.02); drop targets highlighted with `--accent-subtle` and a dashed `--accent` border; the selected card has a 2 px `--accent` ring; swimlane headers as sticky rows.
- **Logs and diffs**: monospace `--text-sm`, `--bg-subtle` gutter, search highlights `--warning-subtle`, line numbers `--text-subtle`.

## 5. Components

Implemented as plain CSS classes in `@layer components` plus small React components where behaviour is needed (ADR-023). Every interactive component has hover, active, focus-visible, disabled and (where relevant) loading states.

| Component | Variants / notes |
|---|---|
| **Button** | `primary` (accent, max one per view), `secondary` (surface + border), `ghost` (transparent, toolbar/row actions), `danger` (destructive confirmations); sizes sm/md/lg; optional leading icon; icon-only buttons need `aria-label` + tooltip; loading shows a spinner and keeps width |
| **Input / Textarea / Select** | 32 px, `--border-strong`, `--radius-control`; focus = 2 px `--focus` ring; invalid = `--danger` border + message; read-only styled distinct from disabled |
| **Checkbox / Radio / Switch** | Native inputs restyled via `accent-color: var(--accent)` and size tokens; switch for on/off settings |
| **Segmented control / Tabs** | View toggles (board / graph, side-by-side / unified diff), settings sections |
| **Badge / Pill** | Status badge (icon + label, status colours from §2.1), count pill, neutral tag (epic chip) |
| **Callout / Banner** | info / success / warning / danger; icon, title, text, optional action; replaces ad-hoc warning paragraphs |
| **Card** | See §4.2; interactive cards (start wizard) get hover elevation and focus ring |
| **Dialog** | Radix Dialog: overlay (`rgb(0 0 0 / 0.4)`, dark 0.6), `--radius-box` (square), `--shadow-lg`, title + description, actions bottom-right, focus trap, Esc closes; destructive dialogs use `danger` primary |
| **Dropdown menu / Popover / Tooltip** | Radix primitives (project switcher, row "⋯" menus, icon-button tooltips); keyboard navigable |
| **Toast** | Bottom-right stack, `--surface` + status icon + left status stripe, auto-dismiss 5 s (warnings and errors stay; a permission warning clears once its prompt is answered), action button optional |
| **Phase stepper** | Horizontal steps with status icon (done ✓ success, current accent, blocked muted lock), labels below |
| **Progress / Spinner** | Indeterminate spinner for runs/health checks; progress bar for snapshots and indexing |
| **Kbd** | Keyboard hint chips in tooltips and menus |
| **Skeleton** | Loading placeholders for dashboard widgets and lists (instead of "Loading…" text) |

### 5.1 Icons

**Lucide** (`lucide-react`, ISC licence): 16 px in controls and lists, 20 px in navigation, 24 px in empty states; stroke width 1.75; colour inherits `currentColor`. Decorative icons are `aria-hidden`; icon-only buttons have an accessible name. Fixed mapping, e.g. Dashboard `LayoutDashboard`, Intent `Lightbulb`, Specifications `FileText`, Kanban `KanbanSquare`, Executions `Play`, Chat `MessagesSquare`, Settings `Settings`, pending decisions `Bell`, Git `GitBranch`, done `CircleCheck`, failed `CircleX`, running `LoaderCircle` (spinning), queued `Clock`, warning `TriangleAlert`, info `Info`, approve `Check`, reject `X`.

## 6. CSS architecture (ADR-023)

```
packages/ui/src/styles/
  index.css        @layer reset, tokens, base, components, areas, utilities; imports below
  reset.css        modern minimal reset (box-sizing, margins, media, form font inheritance)
  tokens.css       :root tokens (light) + @media (prefers-color-scheme: dark) overrides
  base.css         html/body, typography, links, focus-visible, scrollbars, selection
  components/*.css button, field, badge, callout, card, dialog, menu, toast, table, tabs, stepper, skeleton
  areas/*.css      shell, start, setup, dashboard, chat, intent, specs, kanban, graph, executions, review, settings
  utilities.css    few helpers: visually-hidden, stack/cluster/row gap helpers, truncate, mono
```

- **Cascade layers** keep specificity flat: areas may adapt components only through tokens or documented modifiers; no `!important` except in `utilities` and reduced-motion.
- **Naming**: component classes with variant modifiers (`.btn .btn-primary .btn-sm`, `.badge .badge-success`, `.callout .callout-warning`); area classes prefixed by area (`.kanban-card`, `.run-tile`). State via ARIA/data attributes where possible (`[aria-current='page']`, `[aria-selected]`, `[data-state='open']` from Radix, `[aria-invalid]`) rather than extra classes.
- **CSP**: the renderer CSP stays `style-src 'self'` plus the per-session nonce for CodeMirror (Milkdown/ProseMirror need none — spike S5); static CSS only, no CSS-in-JS runtime, no inline `style` attributes in markup (React `style` props are applied via the CSSOM and may be used by libraries such as Radix positioning and React Flow).
- **Guardrails** (NFR-033): a lint check (stylelint or a small repository check) rejects colour, shadow and font-size literals outside `tokens.css`; the E2E contrast check (axe `color-contrast`) runs in **both** themes for all primary areas; component styles are demonstrated on an internal, test-only gallery page used for visual smoke checks.

## 7. Accessibility checklist (applies to every story of this concept)

- Contrast AA in light and dark (text 4.5:1, large text and UI components 3:1).
- Focus always visible (`:focus-visible` ring 2 px `--focus`, offset 2 px), never removed.
- Status = icon + text; colour only reinforces.
- Hit targets ≥ 24 × 24 px; keyboard paths unchanged or improved (US-065 keyboard workflow stays green).
- Respects OS scaling (rem-based), reduced motion, high-contrast mode (`forced-colors: active` keeps borders and focus visible).

## 8. Release 4 patterns — pipeline, questions, decisions

Principles for all R4 surfaces: **progressive disclosure** (counts and chips first, details on expand), **one place per concern** (the same `QuestionCard`, `StageTimeline` and `DecisionLog` components everywhere they appear), **keyboard first** (every action has a shortcut or is reachable in tab order; shortcuts shown with `Kbd`), and **status = icon + text** (§2.1 mapping; no new colour tokens — waiting states use `--warning`, running `--info`, done `--success`, deviations `--warning`, refusals `--danger`). Light and dark are covered by the existing tokens; the axe contrast check runs on the new areas in both themes.

### 8.1 Pipeline editor (Settings → Project → Pipeline, UF-26)

- **Flow canvas**: one horizontal row on `--bg-subtle`, scrolls horizontally when wider than the content area; fixed states (*Backlog*, *Ready*, *Review*, *Done*) are compact pills in `--text-muted` with a `Lock` icon tooltip "Fixed state"; work stages are **stage cards** (`Card`, 200 px min width): stage number (mono, muted), name (medium), skill chip (neutral tag: name · *base* / *project*), write-scope icon (`Eye` read-only / `Pencil` code, with text in the tooltip), validation marker (`TriangleAlert` + `--danger` border when invalid).
- **Transition arrows** between items carry a gate chip: *You start it* (into the first stage, not editable), *You move it* (`Hand`), *Automatic* (`Zap`), *You approve* (into Done). Hover/focus on an arrow reveals a ghost **+** button "Add stage here".
- **Selection** opens a right-hand **side panel** (`Drawer` variant docked, 360 px): form per §4.2 (one column) — Name, Description, Skill (combobox with source badge and description; *Open skill* link; *Create skill…* secondary), Gate (segmented control, disabled with hint for the first stage), Write scope (segmented control; hint "The skill suggests *Read only*"), Max duration. Below a read-only **skill summary** (rules n · DoD n · checks n with confirmation status badge).
- **Reorder**: drag a card (`--shadow-md`, scale 1.02, drop slot as `--accent-subtle` gap) or Alt+←/→ with focus; live region announces "Build moved to position 2".
- **Save** opens a `Dialog` with the CodeMirror merge diff of `.specforge/pipeline.yaml`, an info `Callout` about stories in flight, and a danger `Callout` listing refused changes with links. Header badges: template (*Design / Build / Test*, *Classic*, *Custom*) and validation (*Valid* success / *n problems* danger).
- Templates menu (`Dropdown menu`) shows each template with a mini-flow (pills and arrows, non-interactive).

### 8.2 Board with pipeline columns (FR-143)

- Columns are generated from the pipeline in order; work-stage column headers show name, count pill and a small gate icon on the left edge (`Hand` / `Zap`) with tooltip "Stories move here automatically after Design" / "You move stories here".
- **Card additions**: stage progress as a segmented mini-bar (*Stage 2 of 3*, text in the tooltip and for screen readers); sub-state badge *Awaiting answer* (`MessageCircleQuestion`, warning) with question count; *n assumptions* neutral pill when unconfirmed assumptions exist; waiting at a human gate shows a ghost button *Move to Test*; a failed automatic gate shows a warning badge with the reason and the card menu actions (*Retry*, *Continue anyway*, *Back to Ready*).
- **Drag feedback**: allowed targets get `--accent-subtle` background and an accent dashed border; disallowed columns dim and show the reason on hover/focus as a tooltip-styled label at the column top ("Build starts automatically after Design"); a refused drop snaps back with a toast carrying the same reason. Keyboard moves (US-065 path) list only allowed targets.
- **Narrow windows**: a column below its minimum width (180 px) collapses to a 40 px vertical strip (rotated name + count, click expands); the emptiest columns collapse first.
- **Grouped view** (> 5 work stages, toolbar segmented *Stages / Grouped*, remembered per project): one *In Progress* column; each card shows a stage chip; a filter row of stage chips with counts on top of the column (a pressed chip shows only that stage); a drop from another column opens a small menu with the allowed stages (the others disabled with the reason).

### 8.3 QuestionCard (FR-147, UF-27)

- Shared React component used in the pending drawer, board card popover, run panel (*Questions* tab), dashboard (opened from the focus chip) and as the target of the OS notification. Width 480–640 px; `--surface`, `--radius-box`, `--shadow-md` when floating.
- **Header**: story/run title, stage chip, *Question 1 of 3* with progress dots, *Blocking* warning badge ("The run waits for you") — non-blocking questions never open a card.
- **Body**: question text (`--text-lg`, medium), *Why* line (`--text-muted`) with a **rule chip** (mono id + truncated text; click opens the rule in Settings → Skills in a new tab of the settings area), options as **radio cards** (label medium, trade-offs muted; recommended option pre-selected with a *Recommended* accent badge), *Own answer* textarea (auto-grows) when allowed.
- **Footer**: **Answer** (primary, `Enter`), *Answer all recommended* (secondary, `Ctrl/Cmd+Enter`, shows the remaining count), *Later* (ghost, `L`); number keys `1`–`4` select options. Focus starts on the recommended option; after answering, focus moves to the next question; the final state "Answers sent — the run continues" (success, 2 s) closes the card and returns focus to the trigger.
- Batched questions keep earlier answers editable until *Answer* on the last question is pressed (back arrow / `Shift+Tab` to the dots).

### 8.4 StageTimeline (FR-151, UF-28)

- Horizontal stepper variant of the phase stepper: one step per stage of the pass — status icon (done / failed / running spinner / waiting), name, duration, and a counter row (decisions · deviations · questions · assumptions · DoD x/y) as small pills; warnings counted in `--warning`.
- First item *Overall diff* (selected by default). Selecting a step loads that stage into the tab set below (**Decisions**, **Questions**, **Assumptions**, **Definition of done**, **Plan**, **Diff**); empty tabs are hidden, not disabled.
- Compact variant in the story drawer: vertical list, current stage pulsing (respects reduced motion: static accent dot), human-gate action button inline.
- A step whose skill changed since the run shows an info badge *skill changed*.

### 8.5 DecisionLog (FR-150)

- Grouped list: groups ordered **attention first** — *Deviation* (warning, `TriangleAlert`), *Unknown rule* (danger, `CircleX`), *No rule cited* (warning, `CircleHelp`) — then rules in skill order. Group header: rule id (mono), rule text (from the skill version used), count pill; collapsed by default when ≥ 6 decisions, attention groups always expanded.
- Row: decision text, rationale (muted), cited rule chips; deviation rows add "Deviation: <reason>" in a warning-subtle inset.
- Empty: `EmptyState` "No decisions reported" (neutral, with a hint that the skill asks for them).

### 8.6 AssumptionList (FR-148)

- Callout (warning) above the stage timeline when unconfirmed assumptions exist: "2 assumptions made by the AI — please confirm", **Confirm all** (primary inside the callout).
- Rows: question (medium), *Assumed: <option>* with rationale and rule chip, status badge (*Assumed* warning, *Confirmed* success, *Overridden* danger) and row actions *Confirm* / *Override…*; *Override…* expands the row inline into the radio cards of §8.3 plus own answer, then *Save override*. An override puts *Needs correction* on the stage step and pre-fills *Request corrections*.

### 8.7 Request corrections with stage choice (FR-144)

- Dialog: feedback textarea (pre-filled with failed DoD items and overridden assumptions as a bullet list), **Return to stage** select (stage name + write-scope icon; default the last stage that changed code), a muted note listing the stages that will run again ("Test will run again afterwards"), actions *Cancel* · **Request corrections**.

### 8.8 Story drawer (FR-176 – FR-182, UF-29)

- **Width**: 640 px default, resizable by a 6 px drag handle on the left edge (`col-resize` cursor, focusable, ←/→ 16 px steps, Home/End = min/max) between 480 px and 75 % of the window; remembered in the renderer's `localStorage` (`specforge.storyDrawer.width`, like the board's stage view). Slide-in with the motion tokens, none under reduced motion.
- **Header** (sticky): id (mono, `--text-muted`), title (`--text-lg`, editable like a section), status badge (stage / sub-state) and approval badge; action bar on the right: *Edit* (secondary, when one section is in view: edits the first), **AI ▾** menu (`Sparkles`: *Refine with AI*, *AI review*, *Split story*, *Ask in chat*; disabled items carry the reason as tooltip), *Maximize* / *Restore* (`Maximize2` / `Minimize2`), *Close* (`X`).
- **Tabs** (`role="tablist"`): *Details* (badge = open findings), *Activity*, *Trace*.
- **Properties** (Details, top): two-column definition list — Size, Epic (chip), Requirements / Design (chips, open the trace target), Depends on (dependency editor as today), Blocked (marker with actions).
- **Sections**: one block per Markdown section, heading as in the file; acceptance criteria render as a read-only checklist. Hover/focus shows a pencil icon button and a `⋯` menu (*Refine this section with AI*). Editing replaces the block with the Markdown editor (CodeMirror, auto height up to 60 % of the drawer, then scrolls) and *Save* (primary) · *Cancel*; unsaved state shows a dot in the section heading.
- **Read-only states**: `Callout` info at the top of *Details* (In Progress / Review: "Changes would not reach the running agent — use *Request corrections*"; Done: *Create rework story*; superseded: "Split into …" with links).
- **AI run inline**: a compact run row (spinner, *Refining acceptance criteria…*, *Cancel*, questions chip) under the header while a run of this story's drawer is active; the review opens in the existing *Review changes* dialog.
- **Findings**: `Callout` warning listing findings (severity badge, location link, text, *Apply fix*, *Dismiss*); the located section gets an `--accent-subtle` outline for 2 s after the link is used.
- **Full view**: the same component in a page container over the board (`--surface`, max content width 960 px centred), *Restore* in the header.

### 8.9 Markdown document editor (FR-183 – FR-187, UF-30)

- One component `MarkdownDocumentEditor` for every Markdown editor (artifact editor, intent-workshop draft, story-drawer section, skill text); replaces the `.split` layout of the artifact editor — the document uses the full width (reading width max 860 px, centred, in the artifact editor).
- **Rendered view** (Milkdown): typography as `.markdown-preview` today (tokens only); the caret block gets no extra chrome; tables show a context toolbar above the focused table (FR-190). The block handle `⋮⋮` planned here is replaced by the formatting toolbar's block and section tools (D51).
- **Formatting toolbar** (D51, FR-189, ADR-040): `role="toolbar"` at the top of the editor, shown while the editor (or the toolbar) has focus, sticky while scrolling; 28 px icon buttons (`btn-icon btn-ghost btn-sm`, Lucide icons 16 px), groups separated by a 1 px `--border` divider: *block type* select (Normal, Heading 1–4) · Bold, Italic, Strikethrough, Inline code, Link, Clear formatting · Bullet list, Numbered list, Task list, Outdent, Indent · Quote, Code block, Horizontal rule · Table, Image · *Section +* menu, Move section up / down, Delete section · *Next ID*, *Reference* · Undo, Redo (right-aligned). Every button has `aria-label` and a `Tooltip` *Label (Shortcut)*; an active format uses `--surface-selected` + `--accent-text` (`aria-pressed`); unavailable actions are disabled (tooltip says why, e.g. *Section tools need a document kind*). Below 560 px editor width the groups after *Lists* collapse into a *More* (⋯) `Menu`. Keyboard: Alt+F10 moves focus to the toolbar, ←/→ between buttons, Esc back to the editor.
- **Table context toolbar** (FR-190): floating above the focused table (`--surface`, `--shadow-md`, `--radius-box`): insert row above / below, insert column left / right, delete row, delete column, align left / centre / right (`aria-pressed` for the column's alignment), delete table; *Table* in the main toolbar opens a 6 × 6 size grid (keyboard: arrows + Enter).
- **Image** (FR-191): file chooser (`accept` image types), paste and drop; a small `Dialog` asks for the alt text (required) and shows the target path `assets/<name>`; images render at most at the reading width, square (`--radius-box`); images that cannot be shown render as a muted placeholder with the path.
- **Reference search** (FR-193): `Menu`-style popover with a search field, results *ID · title · kind*, Enter inserts.
- **Protected source block**: monospace on `--bg-subtle`, `--radius-box`, label *Source* (`--text-xs`, `--text-muted`) top-right with *Edit in Source*.
- **Properties bar** (front matter): one row of `StatusBadge`s (status, approval) and key–value chips (size, epic, links, dependencies; *More* for other keys), `--bg-subtle`, bottom border; chips that name an element are links; *Edit in Source* (ghost button).
- **Bottom tab bar** (sticky at the editor's bottom edge, 32 px, `--border` top): segmented tabs *Rendered* · *Source* (`role="tablist"`, Ctrl/Cmd+/ in the tooltip), right-aligned save state and, where offered, *Save*. In the drawer's section editor the tab bar sits under the section with *Save* · *Cancel*.
- **Focus**: switching views keeps keyboard focus in the editor; the tab bar is reachable with Tab after the editor (F6 jumps to it).

### 8.10 Colour emphasis (D50, FR-188)

Blue (`--accent`) marks importance; everything else stays on surfaces and type. The rules apply in both themes (the light theme additionally tints the shell, §2.1).

| Group | Element | Treatment |
|---|---|---|
| What waits for you | Dashboard focus zone *Waiting for you* | `--accent-subtle` background, `--border`, 4 px `--accent` left edge; title `--accent-text` |
| | Its chips (*n approvals*, *n questions waiting*, drafts) | filled `--accent` / `--on-accent`, `--radius-control` |
| | Pending-decisions counter in the top bar | filled `--accent` pill with the count (neutral bell without decisions) |
| | Board card entry points *Awaiting answer · n*, *Awaiting permission — review* (drawer run row) | `--accent` outline button with icon; the story's status badge keeps its warning colour |
| Where you are | Active sidebar area | `--surface` on the tinted sidebar, 3 px `--accent` marker, `--accent-text` semibold |
| | Phase stepper | current step filled `--accent` / `--on-accent`; done steps success icon; later steps neutral |
| | Tabs (drawer, review, run panel, editor bottom bar) | active tab 2 px `--accent` underline + `--accent-text` |
| | Page header | at most one primary (`--accent`) action |
| Board structure | Column header count | filled `--accent` pill (`--on-accent`); 0 stays neutral |
| | Selected card | 2 px `--accent` ring |
| | Drop target | `--accent-subtle` + dashed `--accent` border; disallowed targets unchanged (reason text) |
| | Pipeline gate columns | gate icon `--accent-text` |
| Stays neutral | Card and widget headers, dialogs, menus, tables, editor chrome | no accent tint — colour must keep its signal |

Status colours (success, warning, danger, review, teal info) are independent of the accent; a status is always icon + text. No component uses `#4f46e5`-style indigo any more; `--epic-*` categorical colours are unchanged.

### 8.11 Tabbed layouts (D53, FR-194 – FR-199, NFR-044, UF-31)

Side navigations that only choose *what* to show give way to tabs; the content gets the width.

- **Area tabs** (`AreaTabs`, shared): a `role="tablist"` row under the page header, underline tabs as §8.10 (2 px `--accent` + `--accent-text` for the active tab), label + count pill (neutral) + an outlined dot when files are in Draft; ←/→/Home/End move and activate (automatic activation; the panel renders lazily); a disabled-looking tab (`aria-disabled="true"`, still focusable) uses `--text-subtle` and a `Tooltip` with the reason; overflowing tabs scroll horizontally with fade edges. Selected tab and file per project in `localStorage` (`specforge.specs.tab.<projectId>`).
- **Specifications**: tabs *Requirements* · *Design* · *Epics & Stories* · *Test concepts* · *Decisions* · *Supporting files*; the *Generate* callout and the *Epics* panel render inside their tab above the file choice. **File chips** (≤ 8 files): `role="tablist"` second row, `--text-sm`, chip = title + status dot (filled `--success` approved, outlined `--warning` draft; text in the tooltip), the open file `--surface-selected` with `--accent-text`. **File picker** (> 8 files): button *US-005 · Login form ▾* opening a `Popover` with a search field and a `listbox` (ID mono, title, status badge; ↑/↓/Enter/Esc; at most 12 rows visible, virtualised beyond 200).
- **Assistance rail** (Specifications, Intent; FR-196): collapsed by default — a 48 px column on the right with icon buttons (`btn-icon btn-ghost`) *Quality check*, *Refine with AI*, *Trace*, each with a count badge and a tooltip; expanded — the 22 rem panel as today with a *Collapse* button in its header; the toggle *Show / Hide assistance* (`PanelRight` icon) sits in the editor header. State per user (`specforge.assistPanel`), not per project. The document column then is `minmax(0, 1fr)` with the 860 px reading width centred.
- **Settings**: `AreaTabs` with one panel visible; the fragment (`#settings-<section>`) selects the tab; `SettingsNav` and the long-page scrolling go away; unsaved changes ask before switching.
- **Chat**: the thread list collapses to a 48 px rail (state per user); the conversation header shows a **thread switcher** (title + ▾, `Popover` with search, threads by last activity, *New thread*).
- **Setup wizard**: a horizontal **stepper** on top (numbered circles `--radius-round`, label, connector line; done = `--success` check, current = filled `--accent`, later = neutral; `aria-current="step"`); below 1280 px only the current step shows its label. Content full width (forms 560 px).
- Layout check (NFR-044): 1280 × 800, sidebar expanded, rail collapsed → document column ≥ 860 px.

### 8.12 Decision register, Go to element and decisions on the dashboard and in the drawer (D53, FR-200 – FR-204)

- **Register** (*Decisions* tab): toolbar row with filter chips (type *ADR* / *Intent*, status *Proposed* / *Accepted* / *Deprecated* / *Superseded*, each with count, `aria-pressed`), a search field and *New ADR* (secondary button). Table (§4.2 table rules): *ID* (mono) · *Title* · *Status* (`StatusBadge`: Proposed = warning, Accepted = success, Deprecated / Superseded = neutral; always icon + text) · *Date* · *File* (muted, path tail). Row click / Enter opens the file in the editor below the register (register max 40 % height, scrolls; the opened entry stays selected); proposed rows show a ghost button *Review in decision review*. Empty: *No decisions recorded yet — New ADR*.
- **New ADR dialog**: `Dialog` with *Title* (required), *File* select when several design files hold ADRs, preview line *Will be ADR-041 in c4_architecture.md*; *Insert* opens the editor at the new heading (unsaved).
- **Go to element** (Ctrl/Cmd+P, top-bar search button `Search` icon with tooltip *Go to element (Ctrl+P)*): `Dialog` at the top third (560 px), search field, results list *ID · title · kind chip · file* (`listbox`, ↑/↓/Enter), recent elements (max 8, per project in `localStorage`) when empty; Esc restores the previous focus.
- **Dashboard card** *Architecture decisions* (context column): header with *Open register*; a counts row (*40 accepted · 1 proposed · 2 superseded*), proposed ADRs as rows with `--accent` outline *Review* (they wait for the user, §8.10), then *Latest* — three rows ID + title.
- **Story drawer**: on the Details tab under the properties a section *Decisions* (only when any apply) with chips *ADR-032 · Accepted* and a muted *via FR-143*; a proposed decision's chip carries the warning badge.
- **Heading highlight**: opening an element at its heading scrolls the rendered (or source) view so the heading is at the top and flashes `--accent-subtle` for 1.5 s (reduced motion: static highlight until the next click).
