# MVP acceptance — real Claude Code (US-066)

**Story:** US-066 · **Verifies:** intent §8 "MVP acceptance scenario", NFR-016 (≥ 9 of 10 consecutive attempts per OS), NFR-025 (manual scenario passes on each OS before release), NFR-027 / ADR-007 (provider path) · **Status:** draft 2026-11-18, updated 2026-12-20 for Releases 2–4 (main after PR #6), not yet executed

> **The MVP is successful when this workflow can be completed reliably without manually invoking Claude Code outside SpecForge.** (intent §8)

## 1. Before you start (once per OS)

| # | Precondition | Done |
|---|---|---|
| P1 | Machine or VM with a supported OS: Windows 10/11 x64, macOS (arm64 or x64), Linux x64 (Ubuntu 22.04/24.04 or similar). Record the exact OS version. | ☐ |
| P2 | Installer from the CI artifact `installers-<os>` of the commit under test (record the commit SHA). Unsigned until US-067: Windows SmartScreen → *More info → Run anyway*; macOS → right-click *Open*. | ☐ |
| P3 | Claude Code installed by the user (CON-002), e.g. `npm install -g @anthropic-ai/claude-code`; record `claude --version`. **Do not log Claude Code in for SpecForge** — SpecForge uses the provider below. | ☐ |
| P4 | Git ≥ 2.30 on PATH (≥ 2.38 recommended); record `git --version`. Git `user.name` / `user.email` set. | ☐ |
| P5 | Provider credentials (ADR-007): an Anthropic API key with enough credit, or a Bedrock / Vertex AI / Foundry configuration. **Every attempt uses this provider** — SpecForge disables AI functions without one. Note the provider used (covers US-066 AC-4). | ☐ |
| P6 | Node.js (or another runtime the agent will choose) available, so the generated task app's tests can run. | ☐ |
| P7 | An empty parent folder for the test projects, e.g. `~/sf-acceptance/`. | ☐ |
| P8 | Model chosen for the runs (Settings → execution defaults); record it. Use the same model for all attempts on all OSes. | ☐ |
| P9 | *(scenario B only)* A copy of an existing code repository with a Markdown specification in another layout (e.g. the pmd project: Claude-skill stories without `kind:`), committed in Git. | ☐ |

## 2. Attempt protocol

- **10 consecutive attempts per OS** (NFR-016). Don't skip or redo an attempt; a failed attempt counts and the next one starts fresh.
- **Installation (step A1) runs once per OS** on a clean machine. **Each attempt** starts with a fresh SpecForge profile (delete the app-data folder, table below), so the setup wizard (A2) and the start wizard (A3) run every time; it uses a new project folder `attempt-NN`.
- **Throughout the attempt, never run `claude` yourself** — any manual Claude Code invocation fails the attempt.
- Answer permission prompts as a careful user would: allow writes and test commands inside the project; deny anything outside it.
- Record start and end time, the result and every deviation in the results table (§5).

| OS | SpecForge profile to delete between attempts |
|---|---|
| Windows | `%APPDATA%\SpecForge` |
| macOS | `~/Library/Application Support/SpecForge` |
| Linux | `~/.config/SpecForge` |

Deleting the profile also deletes the saved provider secret (`secrets.json`, encrypted via the OS credential store), so the provider is entered again in A2 of every attempt.

## 3. Scenario checklist (one attempt)

| Step | Action | Expected result | ✓ |
|---|---|---|---|
| **A1** | *(once per OS)* Run the installer; start SpecForge from the Start menu / Applications / app launcher. | Windows installs per user without an administrator prompt; the app opens. | ☐ |
| **A2** | Setup wizard (shown by the splash screen's start steps): *Agent runtime* (detects or accept the Claude Code executable → verified), *Provider* (guided API key or cloud provider → **Verify & save** / **Test connection** passes), *Git* (detected), *Approval rules*, *Execution defaults*, *Ready* → **Finish**. | All steps green; no "AI functions disabled" banner afterwards. | ☐ |
| **A3** | Start wizard: **Create new project** → location `attempt-NN` in the parent folder, Git enabled → **Create**. | Project opens on the intent area with the cards *Write intent myself* / *Develop with AI*; phase stepper at *Intent*; the dashboard shows *Set up this project*. | ☐ |
| **A4** | **Write intent myself**; in the rendered editor (default view, *Rendered / Source* tabs at the bottom) enter the intent exactly: *"Build a simple task management application with user authentication, task creation, assignment, and a Kanban board."*; save. | Saved to `spec/01_intent/intent.md`; switching to *Source* shows the same text. | ☐ |
| **A5** | Run the **AI quality check**; answer or dismiss its findings / clarifications; **Approve** the intent. | Findings are shown in place; the intent is approved; the next-step hint points to requirements. | ☐ |
| **A6** | **Specifications** → target *Requirements* → **Generate**. Answer the permission prompt(s); review the changes → **Keep**; open and **Approve** the requirement files. | Requirement files under `spec/02_requirements/`; review dialog lists the changes; approvals stick. | ☐ |
| **A7** | Same for *Design* → `spec/03_design/`; approve. | Design files generated and approved. | ☐ |
| **A8** | Same for *Epics* → **Approve epic structure**. | Epics listed; coverage strip shows the requirements covered. | ☐ |
| **A9** | Same for *User stories* (per approved epic); open the stories and approve at least **4**, of which at least one depends on another. | Stories under `spec/04_user_stories/` with valid dependencies; approved. | ☐ |
| **A10** | **Dashboard**: review the artifacts and the trace; ask the read-only chat one question about the requirements. | Dashboard shows phase progress; chat answers without changing files. | ☐ |
| **A11** | **Kanban**: move the approved stories to *Ready*, then to *In Progress* (the *Design* stage of the built-in Default pipeline). | Independent stories start in parallel (up to 3); dependent ones show *Waiting for US-xxx* and are queued; cards show *Stage 1 of 3*. | ☐ |
| **A12** | **Executions**: watch the live logs; answer permission requests (notification + pending decisions) and questions from the agent (question card: *Awaiting answer*). | Logs stream; the prompt shows tool name and target; runs continue after allow / answer; denied actions don't happen. | ☐ |
| **A13** | Wait until the runs finish. Confirm the implementation skill's check commands when SpecForge asks (*Confirm and run checks*). | Each story passes *Design → Build → Test* (automatic gates) and moves to *Review*; the stage timeline shows one commit per stage; the agent ran the project's tests (log / checks / Definition of done). | ☐ |
| **A14** | Open a story in *Review*: inspect the overall diff, the stage timeline, the Definition of done, the decision log and the assumptions; **Approve**; follow the merge instructions (merge the story branch yourself). | Story moves to *Done*; the queued dependent story starts automatically and reaches *Review*. | ☐ |
| **A15** | Approve the remaining stories (or reject one with a reason → it goes back to the agent / rework). | All moved stories end in *Done* (or rejected as intended). | ☐ |
| **A16** | Close and restart SpecForge. | Project, board and run history are restored (persistent state). | ☐ |

**Pass** = A2–A16 (and A1 for the first attempt) succeed without invoking Claude Code outside SpecForge and without a SpecForge-attributable failure.

## 3b. Scenario B — Release 2–4 capabilities (once per OS)

Run once per OS after the 10 attempts of scenario A, in the last attempt's project unless a step says otherwise. Same rules: never run `claude` yourself; failures are classified as in §4. Scenario B does not count towards NFR-016's 9 of 10.

| Step | Action | Expected result | ✓ |
|---|---|---|---|
| **B1** | **Intent workshop:** new project `workshop-NN` → **Develop with AI**; answer three questions, **Undo last update** once, **Pause**, restart SpecForge, **Resume workshop**, **Finish**. | Draft grows per answer with the changed sections highlighted; undo restores the previous text; the session resumes after the restart; open key points end up under *Open questions*. | ☐ |
| **B2** | **Skills:** Settings → Skills → customize the *implementation* skill: add a Definition-of-done item and a check command (e.g. the project's test script); add a rule. | The project skill is saved under `.specforge/skills/`; the next run's review lists the DoD item, the check result and the decision log citing the rule. | ☐ |
| **B3** | **Story drawer:** open a Backlog story on the board; edit a section by keyboard (Enter, Ctrl/Cmd+Enter); **AI ▾ → Refine with AI…** → **Keep**; **AI review** → **Apply fix**; **Split story…** → **Keep**; **Ask in chat**. | Only the edited lines change in Git; a refined Ready story asks *Keep and move to Backlog*; findings outline their section; the split parts appear in Backlog and the original is hidden as superseded; the chat thread opens with the story attached. | ☐ |
| **B4** | **Rendered editing:** in Specifications open a requirements file; edit a paragraph and a table cell in the rendered view; switch to *Source* (Ctrl/Cmd+/) and back; save. | `git diff` shows only the changed lines; front matter stays in the properties bar. | ☐ |
| **B5** | **Chat writes:** ask the chat to fix a typo in a requirement; allow the write; then **Revert** it. | The write is shown as a diff with an approval prompt; revert restores the file. | ☐ |
| **B6** | **Feature workflow:** *New feature* (wizard) → AI review → impact → stories via the delta change set → move one story through the board. | The feature page shows its lifecycle; impacted artifacts are flagged; the story reaches *Done*. | ☐ |
| **B7** | **Pipeline editor:** Settings → Pipeline: insert a stage with a human gate, **Save…** (diff preview); move a story through it: at the gate, **Move to** the next stage on the card. Then request corrections in *Review* with **Return to stage** *Build*. | The board shows a column per stage; the story waits at the gate; corrections re-run *Build* and the later stages. | ☐ |
| **B8** | **Restart with open questions:** start a run that asks a question; close SpecForge before answering; restart → **Resume**. | The question is asked again in the resumed run; the answer reaches the agent. | ☐ |
| **B9** | **Import an existing specification:** **Open existing project** on the P9 repository → adopt dialog detects the specification → check the mapping and *Status values SpecForge writes* → **Import**; open the board. | Import summary lists the files; stories land in the mapped columns (incl. Blocked); files are byte-identical until a status changes; moving a story writes the status in the project's own vocabulary; *Commit specification* in the run-base notice commits the spec before the first run. | ☐ |
| **B10** | **Codebase analysis:** on the same repository start the codebase analysis for one folder (adopt dialog); keep the draft. | A current-state draft is written; writes outside the analysis scope are prompted. | ☐ |
| **B11** | **Spec baseline and history:** create a baseline `spec-v0.1`; change a requirement; compare. | Annotated tag created; the compare view shows the change; the artifact history lists both revisions. | ☐ |
| **B12** | **Light and dark theme (D50, D52):** in the light theme glance over dashboard, board, drawer, review and editor; then switch the theme (Settings) and repeat. | Light: top bar and sidebar light blue, canvas pale blue, cards and dialogs white; active sidebar item white with a blue marker; current phase step, column counts and *Waiting for you* chips filled blue; *Waiting for you* zone pale blue with a blue left edge; running/queued/ready badges teal. Boxes and pop-ups square, buttons and inputs only slightly rounded. Dark: neutral shell with the blue accent. All text readable; no layout breaks. | ☐ |

## 4. Classifying failures (NFR-016)

| Class | Examples | Counts as failure? |
|---|---|---|
| **SpecForge** | crash or hang; a run stuck without a way to cancel/retry; a permission prompt never shown or its answer lost; wrong board state or a missing queue start; lost or corrupted files; review/approve doesn't work; the user has to run `claude` or Git commands that SpecForge should have done | **yes** |
| **Agent / model output** | the generated code is wrong or its tests fail; the spec content is weak; the agent gives up on a task — while SpecForge reports it correctly and offers retry / corrections | no — record as an observation |
| **Environment** | provider outage or rate limit, no credit, network down, OS update interrupting | no — repeat the attempt and note why |

Every SpecForge failure and every notable observation becomes a new story or defect in `spec/04_user_stories/` (US-066 AC-3); link it in the results table.

## 5. Results

Record per OS: OS version · SpecForge commit · Claude Code version · Git version · provider · model.

| OS | Attempt | Date | Duration | Result (pass / fail / env) | Failed step | Notes / linked story |
|---|---|---|---|---|---|---|
| Windows | 1 | | | | | |
| Windows | … | | | | | |
| macOS | 1 | | | | | |
| Linux | 1 | | | | | |
| Windows / macOS / Linux | B | | | | | Scenario B (§3b) |

**Per-OS verdict:** passes when at least 9 of 10 consecutive attempts pass (environment failures repeated, not counted).

## 6. Open points before execution

- **Cost:** every attempt runs the full spec generation and several implementation runs with the configured provider. Measure attempt 1 in the provider console before committing to 30 attempts; consider a cheaper model for all runs (P8).
- **Scope per attempt:** this draft runs installation once per OS and the setup wizard every attempt (fresh profile). To be confirmed by the product owner.
- **Scenario B:** run once per OS (not 10 times) to keep the provider cost bounded; its failures still become stories (US-066 AC-3). Record it in the results table as attempt *B*.
- **Pipeline:** new projects use the Default pipeline (Design → Build → Test), so scenario A runs three agent runs per story — measure the cost in attempt 1 (see *Cost*).
