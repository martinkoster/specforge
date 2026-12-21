# SpecForge — User Flows

**Last updated:** 2026-12-17

## UF-00: Application shell (always visible)

Visual layout, components, icons and themes: `ui_design_concept.md` (D25).

- **Left navigation**: Dashboard · Projects · Intent · Specifications · Kanban (disabled until stories exist) · Executions · Chat (from R3, FR-135) · Settings (FR-054).
- **Top bar**: project switcher, git/non-git badge (with isolation warning in non-git mode), **run indicator** ("2 running · 1 queued"), **pending-decisions bell** with counter (FR-033), "n spec files changed → Commit" indicator (git, FR-072).
- **Limited-mode banner** (when setup incomplete): "AI functions are disabled — Complete setup" (FR-074).
- **Right drawer** (toggle): Trace panel for the current selection (FR-055).
- Toasts for run completion, failures, permission requests; OS notification when the window is unfocused.

## UF-01: First launch — setup wizard

Full-window wizard with a step list on the left (✓ / ⚠ / ✗ per step) and *Skip setup* always visible.

1. **Welcome**: "SpecForge orchestrates AI coding agents on your machine. Let's set up your environment." → *Start*.
2. **Agent runtime**: "Claude Code found at … (v x.y) ✓" or "Not found" with install guide, *Re-check*, *Browse…*.
3. **AI provider**: choose *Anthropic API key* (masked input) or *Cloud provider* (Bedrock / Vertex AI / Foundry fields); *Test connection* runs a tiny agent run and shows ✓ or the error. Notice: "Claude Code sends your prompts and code to this provider. SpecForge itself sends nothing."
4. **Git**: "Git 2.56 found ✓ — needed for parallel runs and isolated branches" or "Not found (optional)".
5. **Tools allowed without asking**: checklist of suggested rules, all unticked by default, grouped: *Read & search files* · *Edit files inside the run's workspace* · *Run tests* (`npm test`, `pytest`, `mvn test`, …) · *Build* · *Git read commands*; plus *Add rule…*. Note: "Everything else will ask you first. Actions outside the workspace always ask."
6. **Execution defaults**: parallel runs (3), max run duration, idle timeout, notifications on/off, log retention.
7. **Ready**: health check summary → *Finish* → start wizard.

*Skip setup* at any step → confirmation "AI features will be disabled until setup is complete" → start wizard in limited mode.

## UF-01b: Start wizard

Centered start screen with three large cards and a recent-projects list:
- **Open existing project** → folder picker → project dashboard. If the folder isn't a SpecForge project: empty folder → "This folder is empty. *Create new project here* / *Choose another*"; non-empty folder → "This folder has no SpecForge metadata. *Adopt this folder* (Release 2; R1: note that adopting existing code arrives in Release 2) / *Choose another*".
- **Create new project** (D24) → native folder picker (pick an empty folder or create one with the picker's *New folder*) → small dialog: folder path (with *Change…*), *Project name* (pre-filled from the folder name, editable), ☑ *Initialise Git repository (recommended — enables parallel runs)* → *Create* → Intent phase of the guided process. A folder with SpecForge metadata is opened instead; a non-empty folder is rejected ("Choose an empty folder — adopting existing code arrives in Release 2").
- **Adopt existing code** (Release 2) → folder picker (non-empty folder) → dialog: folder path, *Project name* (from the folder name), *Specification folder* (`spec/`, or `docs/spec/` when `spec/` is taken — hint "`spec/` already exists and is left untouched", D27), ☑ *Initialise Git repository* (only without a repository), ☑ *Analyse the codebase to draft the intent and current-state specs* → *Adopt* → analysis progress (optional *Limit to folders…*) → Keep/Discard of the drafts → Intent phase. A subfolder of a Git repository is rejected ("Choose the repository root").
- **Recent projects**: name, path, phase chip ("Design · awaiting approval"), last opened; *⋯* → remove from list.

## UF-02: From intent to stories

(Embedded in the guided phases, UF-09; the quality check is detailed in UF-10.)

1. **Intent screen**: split view — editor left, rendered preview right. Buttons: Save · Quality check / Analyse intent · Approve.
2. User clicks *Analyse intent* → right pane becomes a "Clarification" panel; a small live log shows the agent working.
3. Questions appear as cards (question, why it matters, options if proposed). User types answers or picks options, ticks/unticks assumptions, clicks *Send answers*. Further questions may follow.
4. User clicks *Finish* → a diff of the intent shows the new "Clarified decisions" section → *Accept*.
5. User clicks *Approve intent*; header badge turns from "Draft" to "Approved".
6. **Specifications screen**: tabs Requirements · Design · ADRs · Stories · Test concepts. Each empty tab shows a primary button "Generate …" with its input status ("Intent: Approved ✓").
7. User clicks *Generate requirements* → progress panel with live stream; permission prompts may appear (UF-05).
8. On completion a "Review changes" dialog lists created files with diffs → *Keep* / *Discard*.
9. Requirements list view: table of IDs, titles, priority, approval state; clicking opens the element with its trace links. *Refine with AI* opens an instruction box; the result appears as a diff to accept.
10. User approves; repeats for Design (component diagrams rendered from Markdown/ASCII) and Stories.
11. **Stories tab** shows the proposed dependency list ("US-005 depends on US-002 — needs session handling") with accept/remove per item and a mini dependency graph. Cycle errors appear inline in red.

## UF-03: Planning on the Kanban board

1. **Board**: five columns. Card shows ID, title, size, approval badge, and dependency badges:
   - 🔒 "Blocked by 2" (open blocking predecessors), ⛓ "Blocks 3", ↔ "Related".
2. Hovering/selecting a card highlights its predecessors (amber outline) and successors (blue outline) and draws connector lines; unrelated cards dim.
3. A toolbar toggle "Dependency view" switches to a graph layout (nodes coloured by column) for the whole backlog.
4. User drags Backlog → Ready. Unapproved story: the card snaps back with a tooltip "Approve this story first" + *Approve* link.
5. User adds a dependency by alt-dragging from one card to another, or in the story drawer (*Depends on* / *Related to* pickers).
6. **Epic swimlanes** (default when epics exist; toolbar toggle *By epic / Flat*):
   ```
                 Backlog   Ready   In Progress   Review   Done
   ▼ EP-001 User authentication · In progress ▓▓▓▓▓░░░ 5/8 · ▶ Start epic
                 US-006    US-004  US-003 ⏳      US-002   US-001 …
   ▶ EP-002 Task management · Not started 0/6 · depends on EP-001   (collapsed)
   ▼ No epic
                 US-019
   ```
   Lane header: ID, title, derived status, progress, derived dependency (Release 2), *Start epic* (Release 2), *Open epic*. Cards show the epic colour tag in both views; toolbar *Epic filter* (multi-select). Dragging a card across lanes asks "Move US-009 to EP-002?". Lanes reorder by dragging their header.
7. (Release 2) An epic in *Ready for epic review* shows a highlighted header with *Review epic*.
8. (Release 4) The columns between *Ready* and *Review* are the project's pipeline stages (default *Design · Build · Test*; Classic *In Progress*); see UF-26 and `ui_design_concept.md` §8.2.

## UF-04: Starting work, parallel runs and the queue

1. User drags three independent Ready stories to In Progress. Each card shows a spinner "Running · 0:12" within seconds.
2. User drags a fourth story → card shows ⏳ "Queued — waiting for run slot (3/3)".
3. User drags US-005 (depends on US-002 which is in Review) → card shows ⏳ "Queued — waiting for US-002 (Review)".
4. Dragging US-008 whose predecessor US-006 is still in Backlog → dialog: "US-006 is not in progress. US-008 will wait until US-006 is done. Queue anyway?"
5. Clicking a queued card → drawer shows the reason, the position in the queue and *Remove from queue*.
6. In non-git projects: dragging to In Progress opens a confirmation "The agent will change files directly in your workspace. A snapshot is taken so you can review and restore. Continue?" and only one story can run. While a chat or specification run that may write is active, the card shows ⏳ "Queued — waiting for workspace" (FR-116b).
6b. In git projects with uncommitted changes in the main working copy: the move shows a warning "Your uncommitted changes are not part of this run's base" (FR-116c).
7. When US-002 is approved later, US-005's card switches to "Running" automatically with a small note "Started after US-002 was approved".
7b. (Release 4) With the default pipeline the user drags to *Design* (the only highlighted column); after Design the card moves on to *Build* automatically, or waits with *Move to <stage>* at a human gate; a card waiting for an answer shows *Awaiting answer · 2* (UF-27).
8. If US-005 depends on two unmerged stories whose branches conflict: card shows ⚠ "Blocked — predecessor branches conflict" with *Details* (files), the hint "Merge US-002 and US-003 into main, then click Re-check", and the actions *Re-check* (re-queues the story, `ConflictResolved`; merged predecessors are detected and the base branch is used) and *Remove from queue* (→ Ready).

## UF-05: Watching runs and answering permission prompts

1. **Executions screen**: list of runs (running first): story, status chip (Running / Awaiting approval / Queued / Failed …), elapsed time, files touched count, pending prompts count.
2. Selecting a run shows its live stream (agent messages, tool calls collapsible, test output) and a "Files touched" side list; *Tile* shows up to 3 streams side by side.
3. A permission prompt appears as a modal-less card pinned at the top of the screen and in the bell: "**US-003 · Run #2** wants to run `npm install bcrypt` in `…/worktrees/US-003`" with *Allow* · *Deny…* · *Always allow `npm install` for this project*. Writes outside the workspace show a red "Outside workspace" label and no "Always allow".
4. While waiting, the card on the board shows "Awaiting your approval"; other runs keep going.
5. *Cancel run* asks for confirmation; card returns to Ready with "Cancelled" in its history.

## UF-06: Reviewing results

1. When a run completes, a toast "US-003 ready for review" appears; the card moves to Review.
2. **Review screen** (story drawer, *Review* tab):
   - Header: outcome, agent summary, tests "42 passed · 0 failed", coverage "81 %", open issues.
   - Warnings: "Overlap with US-004 in `src/auth/session.ts`", "Potentially impacted by change in FR-012".
   - File list (added/modified/deleted) with per-file diff (side-by-side toggle); *Open in editor*.
   - Tabs: Log · Permissions · Context (what the agent was given).
3. Actions:
   - *Approve* → confirmation shows "Merge `specforge/US-003` into `main`. Merge after: US-002 (stacked)". Card → Done.
   - *Request corrections* → text box (pre-filled with pending feature feedback, if any — Release 2); card → In Progress, the correction is started via the queue (ahead of normal stories) and the same run thread continues.
   - *Reject* → reason box; card → Ready, history shows "Rejected"; in non-git projects a checkbox "Restore files from snapshot" (default on).
4. (Release 4) The review adds the stage timeline, decision log and assumptions, and *Request corrections* asks for the stage to return to (UF-28).

## UF-07: Recovering

1. User closes the window while 2 runs are active → dialog "2 runs are active (US-003, US-004). Closing will stop them. Close anyway?"
2. On next start: a banner "2 runs were interrupted" → each card shows ⚡ "Interrupted" with *Resume* · *Retry* · *Discard*.
3. A failed run (timeout, crash) shows ✖ "Failed — exceeded 60 min" with the same actions and a link to the log.

## UF-08: Settings

1. **Environment status**: runtime, provider (configured / not configured), Git, health check *Re-run*, *Open setup wizard* (FR-075).
2. **Agent runtimes**: detected path/version, *Verify*, default model, effort, timeouts, environment variables (secret toggle → stored in OS keychain, displayed as ••••), boundary notice.
3. **Default approval rules** (global): table (effect, tool, pattern, applies to, created from) — inherited by all projects.
4. **Appearance**: theme *System* (default, follows the OS) / *Light* / *Dark* as a segmented control with live preview; applied immediately and kept across restarts (FR-117, D25).
5. **Project**: instructions & conventions editor, base branch, branch pattern, worktree folder, snapshot exclusions, parallel runs (1–N, locked to 1 in non-git with explanation), log retention, effective approval rules (global rules with per-project *disable*, plus project rules; origin column).

## UF-09: Guided phases

1. A horizontal **stepper** is shown at the top of every phase screen and on the dashboard:
   `① Intent ✓ — ② Requirements ● awaiting approval — ③ Design ○ — ④ User stories ○ — ⑤ Kanban (locked: no stories)`.
2. Each phase screen has a **loop bar**: *Write / Generate* → *Quality check* → *Review & refine* → *Approve*, with the current step highlighted and a primary button for the recommended action ("Run quality check").
3. Clicking a later phase whose inputs are Draft shows: "Requirements are not approved yet. Design generated now may need rework. *Continue anyway* / *Go to Requirements*".
4. After approving the last stories, a celebration-free, plain message: "12 stories approved. *Open Kanban* · *View plan*".

## UF-10: AI quality check

1. On any artifact: *Quality check* → right panel "Checking…" with live log.
2. Result: score-free list of findings grouped by severity (Critical / Major / Minor / Info); each finding: title, location link, explanation, *Apply fix* · *Dismiss* · *Ask in chat*.
3. *Apply fix* shows a diff → *Accept* / *Discard*. Clarification questions appear as a separate "Questions" section with answer fields (as in UF-02 step 3).
4. Header badge: "3 open findings (1 major)".

## UF-11: Decision review (Release 2)

1. *Review decisions (5 open)* opens a focused one-item-per-screen view: "Decision 2 of 5 · ADR-006 Claude Code integration".
2. Shows context, then options as radio cards (recommended first, labelled "Recommended"), each with description/trade-offs, plus *Enter own answer* and *Defer*.
3. *Next* moves on; a progress bar shows decided / deferred / remaining.
4. Summary screen lists all decisions and a diff of the artifact updates → *Apply*.

## UF-12: Dashboard (project home)

From R3 (D34, FR-135) the dashboard is arranged for overview; the R1/R2 list below describes the content, the layout is:

```
Dashboard                                         [＋ Add feature ▾]
Intent ✓ › Requirements ✓ › Design › Stories › Kanban     ← stepper
┌ Focus zone ─────────────────────────────────────────────────────┐
│ Next: Review US-003 — run completed 5 min ago          [Review] │
│ (2 decisions) (Workshop paused 4/7) (Draft: Comments) (Setup: 2) │
└─────────────────────────────────────────────────────────────────┘
┌ Progress (≈ 2/3) ──────────────┐ ┌ Context (≈ 1/3) ─────────────┐
│ Stories 7/20 · [Open Kanban]   │ │ Project chat — latest thread │
│ Active features                │ │   [Open chat] [New question] │
│ Epics                          │ │ Idea inbox (3)               │
│ Runs (running / queued)        │ │ Usage                        │
└────────────────────────────────┘ │ Spec baselines               │
                                   └──────────────────────────────┘
┌ Artifacts ─────────────────────┐ ┌ Recent activity ─────────────┐
```

- **Focus zone**: the next-step card (primary action) and chips only for items that exist: pending decisions (→ decision review), open workshop (*Resume n/m*), draft features (one chip each up to three, then *+n more*), open setup items (*Setup: n open*, expands the checklist in place). Without a next step or items: "Nothing is waiting for you".
- **Columns**: every widget is a card with a title and at most one action; empty widgets shrink to one line ("No epics yet") instead of disappearing. Below 1280 px the zones stack: focus → progress → context → artifacts → activity.
- The chat panel is no longer on the dashboard (item 8 below); the **chat card** shows the latest thread (title, last used, first line of the last answer) or the empty state "Ask the agent about this project".

Content (R1/R2; before R3 laid out top to bottom, two columns on wide screens):
1. **Header**: project name, mode badge, stepper (UF-09; shows *Maintenance* after initial delivery), and the primary split button **＋ Add feature ▾** (menu: *Add feature* · *Capture idea* · *Edit specs directly*) — visible once the main intent is approved.
1b. (Release 2) **Active features widget** (UF-17): one card per feature intent with mini stepper and next step; **Idea inbox** counter ("3 ideas").
2. **Next step card**: "Next: Review US-003 — run completed 5 min ago" with primary button; secondary line "Also: 2 decisions open".
3. **Stories widget**: stacked bar Backlog / Ready / In Progress (queued shown hatched) / Review / Done, totals, progress "7 of 20 done (35 %)", "3 approved branches not merged" with *Refresh* (merge detection, FR-115); **Open Kanban** button (disabled with hint "No user stories yet — go to User stories" when none exist); *View plan*.
4. **Activity widget**: running and queued runs with status chips; pending decisions list (top 5, *Show all*).
4b. **Epics widget**: one row per epic — title, status chip, progress bar (5/8), "Review epic" when ready; click → board filtered to the epic's lane.
5. **Artifacts widget**: grouped list — Intent · Requirements (4) · Design (8) · ADRs (15) · Epics (4) · Stories (20) · Test concepts — each with state chip (Draft / Approved / Impacted), last changed, *Open*.
6. (Release 2) **Usage widget**: "This project: $4.12 · Implementation $3.05 · Specs $0.71 · Chat $0.36 (as reported by Claude Code)".
7. **Recent activity** timeline: generations, approvals, runs, reviews, chat changes ("Chat edited `src/app.ts` — outside Kanban flow").
8. **Chat panel** (right side, collapsible; *Expand* to full screen) — UF-13. From R3 replaced by the chat card linking to the *Chat* area.

## UF-13: Project chat

From R3 (D34, FR-135) the chat is its own navigation area *Chat*: thread list on the left (title, last used, *New thread*), conversation at full width on the right. The selected thread and an unsent message are kept when the user switches areas. Entry points: sidebar *Chat* and the dashboard chat card (*Open chat* selects the latest thread, *New question* starts a new thread with the input focused). The steps below apply unchanged inside the area; the *Expand* action is dropped.

1. Panel header: thread selector (titles, last used), *New thread*, *Expand*.
2. Message list: user messages, streamed agent answers (Markdown), collapsed tool-use lines ("Read 4 files", "Searched for 'session'").
3. Release 1: the chat is read-only — write attempts appear inline as "Denied — chat is read-only in this version" (FR-089). From Release 2 (FR-091) permission prompts appear inline: "Agent wants to edit `src/auth/login.ts`" *Allow* / *Deny…* / *Always allow…*; overlap warning "This file is changed by running story US-004".
3b. (Release 2) When the conversation describes new functionality, the agent may offer a card "Create a feature intent from this conversation?" → opens UF-17 pre-filled; or "Save as idea" (UF-19).
4. (Release 2) Below an answer that changed files: "Changed 2 files" with expandable diffs, labels "spec (now Draft)" / "code — outside Kanban flow", and *Revert*.
5. Recommendations from the agent ("Move US-007 to Ready?") appear as cards with *Go to board* — never executed by the agent.
6. In limited mode the input is disabled: "Complete setup to chat with the agent".

## UF-15: Epics in the User stories phase

1. Phase screen shows two sub-steps: **A Epics** → **B Stories**.
2. *Generate epics* → list of epic cards (title, goal, value, linked requirements, acceptance criteria) and a coverage strip "Requirements covered: 18/20 — FR-041, FR-057 not covered".
3. Card actions: edit, *Merge with…*, *Split*, delete; drag to reorder; *Quality check*; *Approve epic structure*.
4. Sub-step B: per epic *Generate stories* (or *Generate for all approved epics*); stories appear grouped by epic with their dependencies.

## UF-16: Epic review (Release 2)

1. *Review epic EP-001* opens: header with goal and progress "8/8 Done".
2. Sections: **Stories** (each with review outcome, run summary, link), **Changes** (union of changed files; expand per file → per-story diffs), **Epic acceptance criteria** (checklist), **AI completeness check** (button; results: covered ✓ / gap ⚠ with *Create follow-up story*).
3. Actions: *Confirm epic Done* · *Add follow-up story* · *Skip review*.

## UF-17: Add feature (feature wizard) (Release 2)

Opens as a large right-side sheet over the dashboard (so the project stays visible), with a step indicator `Describe · AI review · Clarify · Save`. Shortcut **Ctrl/Cmd+Shift+F** from anywhere.

1. **Describe**
   - Large text box: "What would you like to add or change?" with placeholder examples ("Users can comment on tasks and mention teammates").
   - Optional, collapsed *More details*: motivation ("why"), target users, priority (Must/Should/Could), related area — epic picker with suggestions as you type.
   - Primary: *Review with AI* · secondary: *Save as idea* (inbox) · *Save without AI* (limited mode).
2. **AI review** (live progress, ~seconds to a minute)
   - Left: the **enhanced draft** rendered as the future feature intent — Problem · Goal · Scope (in / out) · Success criteria · Constraints · Assumptions — each AI-added part highlighted with *Keep / Remove / Edit*.
   - Right: **Findings** — "Overlaps with FR-034 (task details)" with *View*; "Conflicts with ADR-005?" with *Explain*; "Fits epic EP-002 Task management" (suggestion).
3. **Clarify**
   - Question cards one below the other: question, why it matters, suggested answers as chips (e.g. *Plain text* / *Markdown* / *Rich text*), free-text field; *Answer later* option.
   - *Send answers* → draft updates in place (changed parts briefly highlighted); further questions may appear; *Done clarifying*.
4. **Save**
   - Preview of `spec/01_intent/FI-003-task-comments.md` (title editable, ID auto), *Save & approve* (primary) · *Save as draft*.
   - Confirmation screen: feature stepper `Feature intent ✓ → Impact → Requirements → Design → Epic & stories → Kanban → Epic review` with **Continue to impact analysis** (primary) and *Back to dashboard*.

The wizard can be closed at any step; the dashboard shows "Draft feature: Task comments — resume".

## UF-18: Feature delivery screens (Release 2)

- **Feature page** (from the Active features card): header with FI-ID, status, stepper; tabs *Intent · Impact · Changes · Epic & stories · Activity*.
- **Impact**: three columns — *Specs* (requirements, design, ADRs), *Work* (epics, stories not started, in-flight stories ⚠, Done stories → rework ♻), *Code areas*. Each item: reason, confidence chip, source (trace / AI), checkbox. Items from the trace graph appear instantly; AI items stream in ("Analysing code…"). *Approve impact* (primary).
- **Changes** (delta requirements / design): change set grouped by file; per change a diff with badge *New FR-118* / *Modified FR-034* / *Deprecated FR-020*; *Accept* / *Discard* per change, *Accept all*; *Quality check*; *Approve*.
- **In-flight dialog** on applying changes: table of affected stories (state, change summary) with a required choice per row: *Continue unchanged* · *Cancel / dequeue* · *Apply in corrections* (Review: pre-fills the correction feedback; Running: stored and pre-filled when the story reaches Review — the user still clicks *Request corrections*).
- **Epic & stories**: proposed epic (new or "extend EP-002"), stories with badges *New* / *Adjusted* (diff) / *Rework of US-008* ♻; *Approve* → stories appear in the epic lane; button *Open on Kanban*.
- On completion: banner "Task comments is done 🎯 — Create spec baseline `spec-v1.3`?" *Create* · *Skip*.

## UF-19: Idea inbox (Release 2)

- **Capture**: from *Add feature ▾ → Capture idea*, the inbox widget's input line, the chat ("save as idea"), or shortcut **Ctrl/Cmd+Shift+I** → small popover with one text line + optional note → *Save* (Enter).
- **Inbox list** (dashboard widget, expandable page): idea, date, source; row actions *Turn into feature* (opens UF-17 pre-filled) · *Merge into…* (feature picker) · *Dismiss* (reason).

## UF-14: Implementation plan (Release 2)

1. *View plan*: graph with waves as columns (Wave 1, Wave 2, …), cards coloured by board state and grouped by epic (toggle), critical path drawn bold, per-wave size sum; epic-level dependencies shown as a compact epic graph above.
2. Selecting a wave → *Start wave (3 Ready stories)* → confirmation lists the stories and those skipped (not Ready) → stories move to In Progress (queued where needed).

## UF-20: Intent workshop (Release 3)

Entry: start wizard step *Intent* and the intent phase show two cards — **Write intent myself** (editor, as before) and **Develop with AI** ("Brainstorm the key points with the AI; you keep the final say"). An open session shows *Resume workshop (3/8 key points)*.

1. Full-width view, two panes. Left: dialogue — the current question card (question, *why this matters* line, suggested answers as chips, free-text field, *Skip*), earlier turns collapsed above. Right: the live draft of `intent.md` (rendered, *Edit* toggle), sections changed in the last turn highlighted, *Undo last update*.
2. Top bar: coverage indicator — one chip per key point (open ○ / partial ◐ / covered ●), e.g. `Problem ● · Users ◐ · Goals ○ …`; clicking a chip asks the AI to focus on it.
3. After *Send*: "Updating the draft…" in the right pane; a permission prompt appears only if the write is not covered by an allow rule for the intent file.
4. When everything is covered: callout "All key points are covered — finish the workshop?" with **Finish** (primary) and *Keep refining*.
5. *Finish* → summary screen: open points (if any) added as open questions; buttons **Run quality check**, *Approve intent*, *Back to dashboard*.
6. *Pause* (header) or closing returns to the dashboard; the intent phase card shows "Workshop paused — Resume".

Adopted codebase: the draft opens with the as-is description (greyed "from codebase analysis" label); the first question card is about the desired change.

## UF-21: Skills settings (Release 3)

- Settings → Project → **Skills**: table *Artifact · Effective skill (Base / Extended / Replaced) · Status · Last changed*; header actions *Import Claude skills*.
- Row → detail: tabs **Effective** (resolved prompt, read-only), **Project skill** (editor with front-matter form: mode, required sections, required fields; for *Implementation* additionally *Definition of done* list and *Check commands* table with command, timeout, pass condition), **Diff to base**. Actions *Customize* (no project skill yet), *Reset to base* (danger, confirmation).
- Import dialog: list of found Claude skills with preview, per row *Artifact type* select and *Mode*; *Import selected*.
- Run panel (existing): new line *Skills: stories (project, extend) · a1b2c3* with *changed since this run* badge when applicable.

## UF-22: Definition of done in the review (Release 3)

- Board card while checks run: substate badge *Checking… (2/3)*.
- Review screen gets a **Definition of done** panel above the diff: rows with status icon, text, source chip (*Agent* / *SpecForge*), for commands the exit code / measured value and *Show output*.
- Unconfirmed commands: warning callout "2 check commands need your confirmation before SpecForge runs them" listing the exact commands, **Confirm and run checks**, *Not now*.
- *Request corrections* opens with the failed items pre-filled; *Approve* stays enabled (failed items shown in the confirmation dialog).

## UF-23: Guided provider setup (Release 3)

- Provider step: choice *Anthropic API key* · *Amazon Bedrock* · *Google Vertex AI* · *Microsoft Foundry*.
- **Anthropic API key**: numbered steps — (1) **Open Claude Console** (opens the API key page in the browser), (2) "Choose a workspace and name the key, e.g. `specforge-<machine>`" (copy button), (3) "Set a spend limit (recommended)", (4) paste field (masked) → **Verify & save**. Result line: *Verified* ✓, or an error callout with cause and next step (e.g. "No credit on this account — add credit in the Console" with link).
- **Cloud providers**: required fields (region / project / resource, model), *Detected credentials* list (e.g. "AWS profile `default` found"), help links, **Test connection**.
- A note under the choice: "SpecForge cannot create keys for you — Anthropic only allows this in the Console."

## UF-25: Startup splash screen (Release 3)

Shown in the main window from its first frame until the first screen is interactive (D35, FR-136):

```
                 .   *    .
              *    \ | /    *          ← sparks with every hammer blow
                 ──  ✦  ──
            ┌──────────────────┐
            │   ═══  spec  ═══ │        ← the mark draws itself (stroke animation), accent glow
            └──────┐    ┌──────┘
               ▀▀▀▀▀▀▀▀▀▀▀▀             ← anvil
              S p e c F o r g e         ← shimmering lettering · version below
        ✔ Starting SpecForge
        ✔ Checking environment
        ◌ Opening “Task Manager” …
        ━━━━━━━━━━━━━━━━━━━━──────────  ← progress line (one segment per step)
```

1. The window opens with the splash on the theme background; the taskbar/dock shows indeterminate progress.
2. The steps tick off as the core reports them; the project step names the last-opened project (or is omitted without one).
3. As soon as the first screen (setup wizard, start screen or project) is interactive, the splash cross-fades into it (≤ 300 ms) and the taskbar progress ends.
4. Core start failure: the steps stop with ✖, the error and *Show details* / *Retry* (the existing core restart).
5. Reduced motion: static mark, no sparks or shimmer; the steps and progress line stay.

## UF-24: Project setup checklist (Release 3)

- Dashboard card *Set up this project* (after create/adopt, while items are open): items with status icon and action link — *Specification folder* ✓, *Intent* (Write / Develop with AI), *Skills* (Using base skills — Customize), *Definition of done* (Recommended — Define), *Check commands* (2 awaiting confirmation — Review), *Approval rules*, *AI provider*.
- *Dismiss* hides the card; the project overview (Projects area) keeps a *Setup checklist* entry.

## UF-26: Edit the pipeline (Release 4)

Entry: Settings → Project → **Pipeline** (sidebar entry under *Skills*), the setup checklist item *Pipeline*, or *Edit pipeline…* in the board's column header menu.

1. Header: title *Pipeline*, template badge (*Design / Build / Test* · *Classic* · *Custom*), validation badge (*Valid* ✓ / *2 problems*), actions *Templates ▾* and *Reset to template*.
2. Flow (horizontal, scrolls when wide): `Backlog → Ready` (muted, fixed, lock icon on hover: "Fixed state") → stage cards → `Review → Done` (muted, fixed). Each stage card: name, skill chip (*design-story · base*), write-scope icon (eye = read-only / pencil = code), stage number. Each arrow into a stage carries a gate chip (*You move it* / *Automatic after success*); the arrow out of *Ready* shows *You start it* and has no gate choice; the arrow into *Done* shows *You approve*.
3. Hovering or focusing an arrow shows a **+** button: *Add stage here*. Cards are drag handles; with keyboard focus Alt+←/→ moves a card, Delete removes it (confirmation if a skill-specific setting would be lost).
4. Selecting a card opens the **side panel** (right): *Name*, *Description*, *Skill* (combobox of effective stage skills with source badge and one-line description; *Open skill* and *Create skill…*), *Gate into this stage* (segmented: *You move it* · *Automatic after success*; disabled with explanation for the first stage), *Write scope* (segmented: *Read only* · *Code*; hint from the skill's `writeScope`), *Max duration* (optional, placeholder = project default). Below: read-only summary of the skill — rules count, DoD items, check commands (with confirmation state).
5. Validation is live: a problem outlines the card and shows the message under the field (e.g. "Skill *test-e2e* does not exist"); the header badge lists all problems.
6. **Save** (primary, disabled while invalid or unchanged) opens the preview dialog: diff of `.specforge/pipeline.yaml` (CodeMirror merge view) and, if stories are in flight, the callout "US-012 (Build) keeps its current stages; changed skills apply from its next stage run." Refused changes show "Remove *Build* is not possible while US-012 and US-014 are in it" with links to the cards.
7. *Templates ▾*: *Design / Build / Test (recommended)*, *Classic (single In Progress stage)* — each with a mini-flow preview; applying shows the same diff preview; disabled with explanation while stories are between Ready and Review.

Empty/default state: for a project without a pipeline file a callout says "Using the default pipeline — no configuration needed. Changes are saved to `.specforge/pipeline.yaml`."

## UF-27: Answer a question batch (Release 4)

Entry points (all open the same **question card**): the pending-decisions drawer (group *US-012 · Design*), the board card chip *Awaiting answer · 2*, the run panel tab *Questions*, the dashboard focus chip *2 questions waiting*, and the OS notification ("US-012 · Design has 2 questions").

1. Card header: story/run title, stage chip, *Question 1 of 2*, progress dots; *Blocking* badge ("The run waits for your answer").
2. Body: the question (large text), *Why* line with a rule chip (*DES-3 No new infrastructure without an ADR* — click opens the rule in the skill), options as radio cards (label + trade-offs, the recommended one pre-selected with a *Recommended* badge), *Own answer* text field (if allowed).
3. Footer: **Answer** (primary, Enter), *Answer all recommended* (Ctrl/Cmd+Enter; shows how many), *Later* (L). Number keys 1–4 select options; Tab reaches the own-answer field.
4. After *Answer*: the next question slides in; after the last one the card shows "Answers sent — the run continues" for 2 s and closes; the board card returns to *Running*.
5. Non-blocking questions do not open a card: the run panel shows them live in *Assumptions* ("Assumed: DB table (recommended) — confirm in review").
6. Run panel *Questions* tab keeps the history: question, answer (or *own answer*), time.

## UF-28: Review a story's stage timeline (Release 4)

1. Review screen (story in *Review*): above the diff a **stage timeline** — horizontal steps `Design ✓ · Build ✓ · Test ✓` with duration and counters (e.g. Build: *3 decisions · 1 deviation · 2 assumptions · DoD 5/6*); *Overall diff* is selected by default.
2. Selecting a stage step switches the panel below to that stage: tabs **Decisions** (decision log grouped by rule — rule id + text as group header, decisions as rows with rationale; groups *Deviation*, *Unknown rule*, *No rule cited* highlighted with warning style and listed first), **Questions** (answered questions), **Assumptions**, **Definition of done** (UF-22), **Plan** (planning stages) and **Diff** (only this stage's commit).
3. **Assumptions** callout above the timeline when unconfirmed assumptions exist: "2 assumptions made by the AI — please confirm" with **Confirm all** and per row *Override…* (opens the options of the original question plus own answer). An override shows "Needs correction" on the stage step and enables *Request corrections* pre-filled.
4. *Request corrections* dialog: feedback (pre-filled with failed DoD items and overridden assumptions), **Return to stage** select (stages of the pass, default: last stage that changed code, write-scope icon per option), note "Test will run again afterwards."
5. *Approve* confirms the remaining assumptions (stated in the confirmation dialog).
6. The story drawer (any state) shows the same timeline in compact form for running or waiting stories, with the current stage pulsing and a *Move to Test* action when a human gate waits.

## UF-29: Story details in the board drawer (Release 4)

1. Kanban board: click a card (or Enter on it) → the **story drawer** slides in from the right (640 px default, remembered width; the board stays usable). Header: `US-005` (mono), title, status badge (with stage / sub-state), approval badge, action bar **Edit** · **AI ▾** (*Refine with AI*, *AI review*, *Split story*, *Ask in chat*) · **Maximize** · **Close**. Tabs: **Details** · **Activity** · **Trace** (Review stories open on *Activity*).
2. **Details**: properties row (size, epic, requirements/design chips, dependencies, Blocked marker) and the story's sections as rendered Markdown in file order — acceptance criteria as a checklist. Open AI-review findings appear in a callout above the sections.
3. Hover or focus a section → pencil icon; click (or Enter) → the section becomes an inline Markdown editor with *Save* (Ctrl/Cmd+Enter) and *Cancel* (Esc). Save → only this section is written; a conflict opens the conflict dialog. The title is edited the same way in the header.
4. In Progress / Review: no edit icons; info callout "Changes would not reach the running agent — use *Request corrections*". Done: info callout with *Create rework story*.
5. **AI ▾ → Refine with AI**: popover with scope (*Whole story* / a section, pre-selected when opened from a section's menu) and instruction → run progress inline in the drawer (questions via the question card) → **Review changes** dialog (diff) with *Keep* / *Discard*. For a Ready story *Keep* confirms "US-005 goes back to Backlog until you approve it again".
6. **AI ▾ → AI review**: findings callout (severity badge, location link scrolls to and highlights the section, *Apply fix* → step 5's review dialog, *Dismiss*); the *Details* tab shows the open-finding count.
7. **AI ▾ → Split story**: optional instruction → review dialog listing the proposed stories (title, size, ACs, dependencies) and the changes to the original (*superseded by*) and its dependents → *Keep* → the parts appear in Backlog, the drawer shows the original as *Split into US-0xx, US-0yy* (read-only) with links to the parts.
8. **AI ▾ → Ask in chat**: the chat area opens with a new thread "US-005: <title>" and the story attached as context.
9. **Maximize** → the same view as a full page over the board; *Restore* (or Esc) returns to the drawer; Esc in the drawer closes it (after *Discard changes?* when a section has unsaved edits).

## UF-30: Rendered Markdown editing (Release 4)

1. Open an artifact (Intent / Specifications area), a story section (drawer) or a skill text: the editor shows the **Rendered** view — properties bar (front matter chips, *Edit in Source*) above the rendered, editable document; at the bottom edge a tab bar **Rendered** · **Source** (Ctrl/Cmd+/), with the save state on the right (*Saved* / *Unsaved changes*).
2. Edit in place: click into a paragraph and type; `## ` + text makes a heading, `- ` a list, `[ ] ` a task; checkboxes toggle with a click or Space; table cells are edited in place (Tab moves to the next cell, a table toolbar adds/removes rows and columns); a slash-free block menu (`⋮⋮` handle on hover) offers *Turn into* (heading levels, list, quote, code) and *Delete block*.
2a. **Formatting toolbar** (D51, FR-189 – FR-193): with the editor focused a row of small icon buttons sits at its top — block type (Normal / H1–H4), **B** *I* ~~S~~ `code`, link, clear formatting · bullet / numbered / task list, outdent / indent · quote, code block, rule · table, image · *Section +*, move section up / down · *Next ID*, *Reference* · undo / redo; hovering shows *Bold (Ctrl+B)* etc.; the button of an active format is highlighted. In a table a context toolbar appears above it (rows, columns, alignment, delete table). *Image* opens the file chooser (paste and drop work too) and asks for an alt text. The same toolbar works in *Source*. In the narrow story-drawer section editor the less used groups move into a *More* (⋯) menu.
3. Protected blocks (raw HTML, comments, placeholders) look like a monospace box labelled *Source*; typing there edits the raw text.
4. *Source* tab → CodeMirror with the same text (unsaved edits included); back to *Rendered* → the same block is at the top.
5. Save → only changed blocks are written; the header's *History* and *Compare with baseline* show a one-block diff.

## UF-31: Tabbed specifications and the decision register (Release 4)

1. **Specifications**: under the page header a tab bar *Requirements (4)* · *Design (5)* · *Epics & Stories (126)* · *Test concepts* (greyed: *No test concepts yet*) · *Decisions (93)* · *Supporting files*; the Generate panel sits in the tab of its phase, the Epics panel in *Epics & Stories*.
2. Below the tabs: file chips (≤ 8 files) — `functional_requirements` ● · `non_functional_requirements` ○ … — or, for stories, a picker button *US-005 Login form ▾* that opens a filtered list (type, ↑/↓, Enter).
3. The document fills the width (reading width 860 px); on the right a 48 px **rail** with *Quality check (3)*, *Refine with AI*, *Trace (12)*; the header toggle *Show assistance* opens the 22 rem panel; the choice is remembered.
4. **Decisions** tab: filter chips *ADR (40)* · *Intent (53)* and *Proposed (1)* · *Accepted (90)* · *Deprecated* · *Superseded*, a search field and *New ADR*; the table *ID · Title · Status · Date · File*; selecting a row opens the file at the heading in the editor below/next to the register (split: register 40 %, editor 60 %; the register collapses to a picker after opening); proposed rows carry *Review in decision review*.
5. *New ADR* → small dialog *Title* (+ *File* when there are several) → the editor opens at `### ADR-041: …` with the template, unsaved.
6. **Ctrl/Cmd+P** anywhere → *Go to element* dialog (search field, recent elements, results *ID · title · kind · file*) → Enter jumps.
7. **Dashboard** context column: card *Architecture decisions* — *40 accepted · 1 proposed*, the proposed ADR highlighted with *Review*, the latest three, *Open register*.
8. **Story drawer** Details: section *Decisions* with chips *ADR-032 · Accepted · via FR-143*.
9. **Settings**: tab bar Environment · Appearance · Agent · Approval rules · Project · Skills · Pipeline · Mapping; one section at a time; `#settings-pipeline` opens *Pipeline*.
10. **Chat**: the thread list collapses to a rail; the header shows the thread switcher *Thread title ▾* with search and *New thread*.
11. **Setup wizard**: numbered stepper on top (*1 Runtime · 2 Provider · 3 Git · 4 Rules · 5 Done*), content full width below.
