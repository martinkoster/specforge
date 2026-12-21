# SpecForge — Use Cases

**Source:** `spec/02_requirements/` (FR-001 – FR-204), intent D1–D53  
**Last updated:** 2026-12-21

**Actors**
- **User** — the human operator (architect, developer, tech lead). The only actor that may approve artifacts, move stories into *Ready* / *In Progress*, and accept work.
- **Agent** — a coding-agent run (initially Claude Code) executing on the user's machine through the agent adapter.
- **Scheduler** — the SpecForge system component that starts queued runs and moves completed runs to *Review*.
- **File system / Git** — the project workspace, edited also by external tools.

---

## A. Projects and workspace

## UC-001: Create project
**Actor(s)**: User
**Trigger**: User selects "Create new project" in the start wizard (UC-029). The guided variant with folder creation and Git initialisation is UC-029 flow B; this use case describes the underlying registration.
**Preconditions**: SpecForge is installed and running.
**Main Success Flow**:
1. User enters a project name and selects or creates a workspace folder.
2. System detects whether the folder is a Git repository (FR-004) and shows *git mode* (with current branch) or *non-git mode*.
3. System creates the specification structure (`spec/01_intent` … `spec/05_test_concepts`) and a `.specforge/project.yaml` descriptor, if not present.
4. System registers the project in the local database and opens it on the Intent screen.
**Alternative Flows**:
- 2a. Non-git folder: system shows the isolation warning and explains that parallel execution needs Git (D12); offers "Initialise Git repository" (runs `git init` + initial commit on confirmation).
- 3a. Folder already contains a SpecForge structure: system imports existing artifacts instead of creating new ones (UC-002 step 3). A folder with a specification but without `.specforge/` metadata is imported through UC-060 (Release 4, D43).
- 3b. Folder not writable: error naming the folder; user selects another.
**Postconditions**: Project exists, is listed, and is open.
**Related Requirements**: FR-001, FR-004, FR-027, FR-058

## UC-002: Open / reopen project
**Actor(s)**: User
**Trigger**: User selects a project from the list, or SpecForge starts with a last-opened project (from Release 3 behind the startup splash screen, which shows *Opening “<project>”*; FR-136, UF-25).
**Preconditions**: Project is registered.
**Main Success Flow**:
1. System verifies the workspace path exists.
2. System re-detects git/non-git mode.
3. System scans and indexes workspace artifacts (IDs, links, story status, dependencies) and reconciles with the database (FR-018).
4. System runs startup recovery for the project (UC-024).
5. System shows the last-used screen with board, artifacts and run history restored.
**Alternative Flows**:
- 1a. Workspace missing (moved/deleted): system offers "Locate folder" or "Remove project".
- 3a. Artifact parse errors (e.g. broken front-matter): affected files are listed as *Invalid* with the error; the rest loads normally.
**Postconditions**: Project state equals the state before the last close.
**Related Requirements**: FR-002, FR-004, FR-018, FR-041

## UC-003: Manage projects
**Actor(s)**: User
**Trigger**: User opens the Projects area.
**Preconditions**: —
**Main Success Flow**:
1. System lists registered projects with path, mode, and counts of active runs / pending decisions.
2. User switches, renames, or removes (unlinks) a project.
3. On remove, system asks for confirmation, removes database entries, and leaves workspace files untouched.
**Alternative Flows**:
- 2a. Project has active runs: removal is blocked until runs are cancelled.
**Postconditions**: Project list updated.
**Related Requirements**: FR-003

---

## B. Intent and specifications

## UC-004: Write and edit intent
**Actor(s)**: User
**Trigger**: User opens the Intent area.
**Preconditions**: Project open.
**Main Success Flow**:
1. User writes or edits the intent in the Markdown editor (template offered for new intents).
2. User saves; system writes `spec/01_intent/<name>.md` and marks the intent *Draft*.
3. User marks the intent *Approved* when satisfied.
**Alternative Flows**:
- 2a. File changed externally since opening: conflict dialog (keep mine / take theirs / view diff).
- 2b. (Release 3) Direct edit of an approved spec adds new scope (e.g. a new requirement section or a significant intent change): system suggests "This looks like a new feature — create a feature intent instead?" (UC-043); dismissing saves the edit normally (FR-114).
**Postconditions**: Intent stored in workspace.
**Related Requirements**: FR-005, FR-012, FR-013, FR-018, FR-114

## UC-005: Clarify intent with AI
**Actor(s)**: User, Agent
**Trigger**: User clicks "Analyse intent".
**Preconditions**: Intent saved; agent runtime configured and verified.
**Main Success Flow**:
1. System starts a *specification run* (type `clarify`) via the agent adapter with the intent and a clarification instruction.
2. Agent returns questions, ambiguities, alternatives and assumptions in the structured result.
3. System shows them as a question list; user answers each, or accepts/rejects proposed assumptions.
4. User submits answers; system resumes the same agent session with the answers (multi-turn).
5. When the agent reports no further questions, or the user ends the dialogue, system writes a "Clarified decisions / assumptions" section into the intent (as a proposed change, UC-008).
**Alternative Flows**:
- 1a. Agent executable missing/unauthenticated: error with link to settings (FR-056).
- 2a. Agent requests permission (e.g. read files): relayed as in UC-020.
- 4a. User cancels: run marked *Cancelled*; answers given so far are kept as a draft.
**Postconditions**: Intent contains documented answers and assumptions (Draft until approved).
**Related Requirements**: FR-006, FR-014, FR-028, FR-032

## UC-006: Generate specification artifacts
**Actor(s)**: User, Agent
**Trigger**: User clicks "Generate requirements" / "Generate design" / "Generate stories" / "Generate test concepts" (Release 2).
**Preconditions**: Upstream artifacts exist (intent for requirements; requirements for design; design for stories; requirements + stories for test concepts).
**Main Success Flow**:
1. System checks the approval state of the inputs (FR-013).
2. System starts a specification run with the inputs, the target folder, the ID conventions and the output templates.
3. Execution view shows the run streaming; permission requests are relayed (UC-020).
4. On completion, system parses the produced/changed files, assigns them *Draft*, indexes IDs and links (FR-016), and presents a summary with a diff of all changes.
5. User accepts the changes (files kept) or discards them (files restored).
**Alternative Flows**:
- 1a. Inputs are Draft: warning "Inputs not approved — continue?"; user confirms or cancels.
- 4a. Produced files violate the format (missing IDs, invalid front-matter): listed as validation issues; user can fix manually or "Ask agent to fix".
- 4b. For stories: proposed dependencies are validated (cycles, unknown IDs) and reported (FR-063).
**Postconditions**: New/updated Draft artifacts in workspace, indexed.
**Related Requirements**: FR-007, FR-008, FR-009, FR-010, FR-011, FR-013, FR-016, FR-063

## UC-007: Review and approve artifacts
**Actor(s)**: User
**Trigger**: User opens a Draft artifact or the "Pending approvals" list.
**Preconditions**: Draft artifact exists.
**Main Success Flow**:
1. User reads the rendered artifact and its trace links.
2. User edits if needed and saves.
3. User clicks "Approve"; system sets `approval: approved` (front-matter) with approver timestamp.
**Alternative Flows**:
- 3a. Approving stories: approving a story file = Backlog story becomes eligible to be moved to Ready (it stays in Backlog).
**Postconditions**: Artifact Approved.
**Related Requirements**: FR-012, FR-013

## UC-008: Refine artifact with AI
**Actor(s)**: User, Agent
**Trigger**: User selects an artifact (or section) and "Refine with AI", entering an instruction.
**Preconditions**: Artifact exists.
**Main Success Flow**:
1. System starts a specification run (type `refine`) with the artifact, the instruction and linked context.
2. On completion, system shows the proposed change as a diff.
3. User accepts (file written, status → Draft) or discards (no change).
**Alternative Flows**:
- 3a. (Release 2) Accepted change modifies elements that have downstream links: impacted artifacts flagged (UC-010).
**Postconditions**: Artifact refined or unchanged.
**Related Requirements**: FR-014, FR-017

## UC-009: Navigate traceability
**Actor(s)**: User
**Trigger**: User opens the "Trace" panel of any artifact element, story, run or changed file.
**Preconditions**: Indexed artifacts.
**Main Success Flow**:
1. System shows upstream and downstream links (intent ↔ requirements ↔ design/ADRs ↔ stories ↔ runs ↔ changed files/tests).
2. User clicks a link to navigate; changed files open as diff or in the default editor.
**Postconditions**: —
**Related Requirements**: FR-016, FR-055

## UC-010: Handle changes and impact (Release 2)
**Actor(s)**: User
**Trigger**: An artifact element with downstream links is changed (in-app, by agent, or externally).
**Preconditions**: Trace links exist.
**Main Success Flow**:
1. System computes downstream elements (incl. dependent stories, FR-071) and flags them *Potentially impacted* with the source change.
2. User reviews each flagged item and either edits it, or clears the flag.
**Postconditions**: Impact flags reflect unresolved potential impacts.
**Related Requirements**: FR-017, FR-071

## UC-011: View artifact history (Release 2)
**Actor(s)**: User
**Trigger**: User opens "History" of an artifact.
**Main Success Flow**:
1. System lists revisions (git log for the file, or local revisions in non-git mode).
2. User selects two revisions; system shows the diff.
**Related Requirements**: FR-015

## UC-012: Reconcile external edits
**Actor(s)**: File system (external editor, git checkout, agent)
**Trigger**: A watched workspace file changes.
**Preconditions**: Project open.
**Main Success Flow**:
1. System debounces the change, re-parses the file, and updates the index (IDs, links, status, dependencies). Only the main workspace is watched and indexed; run worktrees never are (FR-116a).
2. Board and open views refresh.
3. If a story's status changed to a value that requires a human transition the file change did not legitimately make (e.g. → `in_progress` written by an agent), system reverts it in the index, flags the file and notifies the user (FR-023).
**Alternative Flows**:
- 1a. File open with unsaved changes: conflict prompt.
- 1b. Parse error: file marked *Invalid*; previous indexed state retained.
**Related Requirements**: FR-018, FR-020, FR-023, FR-116

---

## C. Dependencies and Kanban

## UC-013: Manage story dependencies
**Actor(s)**: User
**Trigger**: User edits dependencies in the story view, or drags a "depends on" connector between cards on the board.
**Preconditions**: Stories exist.
**Main Success Flow**:
1. User adds a blocking (`depends_on`) or related (`related_to`) dependency to another story.
2. System validates: target exists, no self-reference, no cycle in the blocking graph.
3. System writes the dependency to the story front-matter and updates badges/highlighting.
**Alternative Flows**:
- 2a. Cycle: refused with the cycle path (e.g. US-001 → US-003 → US-001).
- 3a. Story is queued or running: change applies to queue evaluation immediately; adding a blocking dependency to a *running* story only shows a warning (the run is not stopped).
**Postconditions**: Dependency graph updated.
**Related Requirements**: FR-062, FR-063, FR-064

## UC-014: Prioritise and approve stories for implementation
**Actor(s)**: User
**Trigger**: User works on the Kanban board.
**Preconditions**: Stories in Backlog.
**Main Success Flow**:
1. User orders cards in Backlog and Ready.
2. User moves a story Backlog → Ready (requires story file Approved — artifact approval; there is no separate story approval).
3. System updates front-matter `status: ready`.
**Alternative Flows**:
- 2a. Story not Approved: move refused with "Approve the story first" and a shortcut.
- 2b. Story flagged *Potentially impacted*: warning; user confirms.
- 2c. From R4 (FR-155): story carries the *Blocked* marker: move refused with its reason and *Clear blocked*; clearing it is a human action written back to the file (FR-157).
- 3a. From R4 (FR-157): an imported story file gets the status value of the project's reverse status mapping (e.g. `ready for development`), and only that line changes.
**Related Requirements**: FR-019, FR-020, FR-021, FR-155, FR-157

## UC-015: Start implementation (move to In Progress)
**Actor(s)**: User, Scheduler
**Trigger**: User moves a Ready story to In Progress.
**Preconditions**: Story in Ready; agent runtime configured.
**Main Success Flow**:
1. System records the human authorisation (user, timestamp) and sets `status: in_progress`.
2. System evaluates start conditions (via the Scheduler): all blocking predecessors *Done*, free run slot (limit, D10/D12), in non-git mode no write-capable chat/spec run active, no conflict in stacked base.
3. All satisfied: system prepares the execution workspace (UC-016) and starts the run (UC-017).
**Alternative Flows**:
- 2a. Open blocking predecessor(s): story enters *Queued* with reason "Waiting for US-x (state)" (UC-018).
- 2b. Predecessor in Backlog/Ready (not progressing): warning before queuing "US-x is not in progress — US-y would wait indefinitely"; user confirms or cancels.
- 2c. No free slot: story *Queued* with "Waiting for run slot (3/3)".
- 2d. Non-git mode: confirmation dialog with isolation warning (FR-039) before start.
- 2e. Non-git mode with an active chat or specification run that may write: story *Queued* with "Waiting for workspace" until that run ends (FR-116b).
- 2f. Git mode with uncommitted changes in the main working copy: warning "Your uncommitted changes are not part of this run's base"; user continues or cancels (FR-116c).
**Postconditions**: Story running or queued.
- From R4 (FR-137, FR-140): the move goes from *Ready* to the **first work stage** of the project pipeline (Classic: *In Progress*) and starts that transition's skill; see UC-056.
**Related Requirements**: FR-021, FR-022, FR-027, FR-039, FR-065, FR-116

## UC-016: Prepare execution workspace
**Actor(s)**: Scheduler
**Trigger**: A run is about to start.
**Main Success Flow (git mode)**:
1. System determines base: if every blocking predecessor is merged into the base branch (merge detection, UC-049) (or there are none) → base branch; else → predecessor branch (single) or a temporary integration merge of predecessor branches (several).
2. System creates branch `specforge/<story-id>[-n]` and a worktree in the configured worktree location.
3. System records base commit, stacked-on branches, branch and worktree path in the run.
**Alternative Flows**:
- 1a. Merge of several predecessor branches conflicts: abort, story *Blocked (conflict)*; pending decision created (FR-067). After resolving (e.g. merging predecessors) the user clicks *Re-check* → story re-queued (`ConflictResolved`), or removes it from the queue (→ Ready).
- 2a. Retry with "reuse branch": existing branch checked out in a new worktree.
- Non-git mode: system snapshots the workspace (respecting exclusions) and records the snapshot ID.
**Postconditions**: Isolated workspace ready.
**Related Requirements**: FR-038, FR-039, FR-053, FR-067, FR-115

## UC-017: Execute story run
**Actor(s)**: Agent, Scheduler, User (observer)
**Trigger**: Workspace prepared.
**Main Success Flow**:
1. System assembles the context: story, acceptance criteria, linked requirements/design/ADRs, epic context (goal, epic acceptance criteria, sibling stories with status/summaries — FR-099), project instructions, dependency context (predecessors' summaries and changed files; related and concurrently running stories with files touched), scope instruction, result schema (FR-037, FR-068).
2. System launches the agent via the adapter in the worktree; run status *Running*.
3. Events are streamed, persisted and displayed live (UC-019).
4. Permission requests are relayed (UC-020); writes to `spec/**` and `.specforge/**` are denied by a built-in rule, so story status, approval, epic and dependencies stay in the main workspace (FR-116a).
5. Agent finishes and emits the structured result; system validates it.
6. System computes changed files (diff vs. base commit / snapshot), stores the result, and moves the story to *Review*; notification "US-x ready for review".
**Alternative Flows**:
- 4a. Time awaiting a permission decision pauses both the idle and the max-duration timeout (FR-042).
- 5a. No/invalid structured result: run *Completed – result unavailable*; story still moves to Review.
- 5b. Agent exits with error / timeout / crash: run *Failed* with reason; story stays In Progress marked Failed (UC-023).
- 5c. Agent's result contains dependency recommendations: shown as suggestions (UC-013 shortcut).
- 6a. (Release 2) Overlap with files changed by another active/unmerged story: both flagged (FR-070).
- 6b. (Release 4, git mode) Before the story moves to Review, the system commits the run's remaining changes on the story branch (`<story>: Implementation` / `<story>: Corrections`, FR-173).
**Postconditions**: Story in Review (or Failed).
- From R4 (FR-140, FR-141, FR-146): a story run is a **stage run** — it uses the stage skill of its transition, receives the handover of the earlier stages, may raise questions (UC-057) and reports decisions and assumptions; completion triggers the next gate (UC-056) instead of always moving to *Review*.
**Related Requirements**: FR-022, FR-024, FR-028, FR-029, FR-030, FR-036, FR-037, FR-040, FR-042, FR-068, FR-070, FR-099, FR-116, FR-172, FR-173

## UC-018: Queue and auto-start
**Actor(s)**: Scheduler
**Trigger**: Any event that may unblock queued stories: a story approved (Done), a run finishes/cancels/fails/is interrupted (slot freed), a dependency removed, concurrency limit raised, conflict resolved (user *Re-check*), a write-capable chat/spec run ended (non-git), a correction, retry or resume requested.
**Preconditions**: Queued stories exist.
**Main Success Flow**:
1. Scheduler evaluates queued entries: corrections and resumes first, then FIFO order of human authorisation.
2. For each whose start conditions hold and while slots are free: start (UC-016, UC-017), logging the trigger.
**Alternative Flows**:
- 1a. Predecessor rejected/cancelled: dependents remain queued; notification to user (A11).
- User removes story from queue → back to Ready (FR-065).
**Postconditions**: Queue advanced; limit never exceeded.
**Related Requirements**: FR-065, FR-066

## UC-019: Monitor runs
**Actor(s)**: User
**Trigger**: User opens Agent executions, or clicks a running card.
**Main Success Flow**:
1. System shows all active and queued runs (story, status, elapsed time, pending permissions, files touched).
2. User selects a run to see its live stream, or tiles several side by side.
3. User searches the log, opens touched files.
**Related Requirements**: FR-031, FR-069, FR-056

## UC-020: Decide on a permission request
**Actor(s)**: Agent, User
**Trigger**: A running agent requests permission for a tool action.
**Preconditions**: Run active.
**Main Success Flow**:
1. Adapter receives the request; system evaluates project approval rules (FR-051) and confinement rules (NFR-008).
2. No rule matches: run status *Awaiting approval*; system creates a pending decision, shows a prompt (story, run, tool, arguments, working dir, *outside workspace* flag) and an OS notification if unfocused.
3. User chooses Allow, Deny (optionally with message to the agent), or "Always allow for this project".
4. System returns the decision to the agent, logs it (decider, time), and resumes the run.
**Alternative Flows**:
- 1a. Allow/deny rule matches (and action is inside workspace): auto-decided, logged as "by rule".
- 3a. User dismisses / app is closing: treated as Deny (NFR-007); there is no prompt timeout, and waiting time pauses the run timeouts (FR-042).
- Multiple runs: requests are queued per run and shown as separate labelled entries.
**Postconditions**: Decision recorded; run continues.
**Related Requirements**: FR-032, FR-033, FR-051, NFR-007, NFR-008, NFR-012

## UC-021: Cancel run
**Actor(s)**: User
**Trigger**: User clicks Cancel on a running or awaiting-approval run.
**Main Success Flow**:
1. System asks for confirmation.
2. System aborts the agent and kills its process tree; run *Cancelled*; logs kept.
3. Story → Ready; worktree retained (cleanup offered); slot freed → UC-018. If the story was queued or blocked, *Remove from queue* has the same effect without a run to abort.
**Related Requirements**: FR-034, FR-069

## UC-022: Review implementation
**Actor(s)**: User
**Trigger**: User opens a story in Review.
**Preconditions**: Run completed.
**Main Success Flow**:
1. System shows the result summary, test counts, coverage, open issues, overlap warnings, permission log, and the changed-file list with diffs (only the story's own changes, FR-043).
2. User chooses one of:
   - **Approve** → story *Done*; system shows branch, base branch and merge order (predecessors first); triggers UC-018.
   - **Request corrections** → user enters feedback (pre-filled if feature in-flight feedback is pending, UC-046); story → In Progress; system emits `CorrectionRequested` to the Scheduler, which resumes the same agent session in the same worktree with the feedback via the RunLauncher (priority *correction*; queued ahead of normal stories if no slot); on completion → Review again.
   - **Reject** → user enters optional reason; story → Ready; branch marked *rejected* (git) or snapshot restore offered (non-git).
**Alternative Flows**:
- 2a. Request corrections when the session can no longer be resumed (session expired): system offers a fresh run on the same branch with feedback + previous summary as context.
- 2b. Approve with *Potentially impacted* flag: warning; user confirms.
**Postconditions**: Story Done / In Progress / Ready.
- From R4 (FR-144, FR-148, FR-150, FR-151): the review shows the stage timeline, decision logs and assumptions (UC-058); *Request corrections* asks for the stage to return to (UC-059).
**Related Requirements**: FR-025, FR-027, FR-043, FR-044, FR-045, FR-046, FR-047, FR-055

## UC-023: Retry / resume failed or interrupted run
**Actor(s)**: User
**Trigger**: User selects Retry or Resume on a Failed / Interrupted / Cancelled / Rejected story.
**Main Success Flow**:
1. *Retry*: user chooses "fresh branch from base" or "reuse existing branch" (git); system posts `RetryRequested` to the Scheduler, which creates the new run when a slot is free (UC-018, UC-016, UC-017).
2. *Resume*: system posts `ResumeRequested` to the Scheduler (priority *correction*), which resumes the agent session of the last run in its worktree with a "continue" prompt.
3. *Discard*: run closed, story → Ready.
- From R4: retry and resume act on the failed or interrupted **stage** run; the story stays in its stage (FR-142, FR-144).
**Related Requirements**: FR-026, FR-027, FR-035, FR-041

## UC-024: Recover after close or crash
**Actor(s)**: User, System
**Trigger**: (a) User closes SpecForge while runs are active; (b) SpecForge starts after a crash.
**Main Success Flow (a)**:
1. System shows a dialog listing active runs and queued stories.
2. On confirm, system terminates agent process trees, marks runs *Interrupted*, persists state, and exits. Queued stories remain queued.
**Main Success Flow (b)**:
1. On startup, system finds runs in an active state and marks them *Interrupted*; their persisted logs are complete except for at most the last 1 s before the crash (FR-040).
2. System kills any orphaned agent processes recorded in the process registry.
3. User is notified and can Retry / Resume / Discard each (UC-023).
**Related Requirements**: FR-040, FR-041, NFR-015

---

## D. Configuration

## UC-025: Configure agent runtime
**Actor(s)**: User
**Trigger**: Setup wizard step 1–2 (UC-028), or Settings → Agent runtimes.
**Main Success Flow**:
1. System auto-detects the Claude Code executable (PATH and per-OS common locations) and shows path + version.
2. User accepts or overrides the path; system verifies (version check, minimum version).
3. User sets defaults: model, effort/parameters, permission defaults, environment variables (secret values stored in OS credential store), timeouts.
4. (Release 2) System shows the execution-boundary notice for the runtime (FR-057).
**Alternative Flows**:
- 1a. Not found: instructions and link to install; "Browse…" for manual path.
- 2a. Unsupported version: warning with minimum version.
**Related Requirements**: FR-048, FR-049, FR-057, NFR-006

## UC-026: Configure project settings
**Actor(s)**: User
**Trigger**: Settings → Project.
**Main Success Flow**:
1. User edits project instructions and conventions.
2. User sets base branch, branch pattern, worktree location, snapshot exclusions.
3. User sets concurrency limit (fixed 1 in non-git), timeouts, log retention/verbosity.
4. User manages approval rules (allow/deny patterns).
5. User overrides agent settings per project.
**Related Requirements**: FR-027, FR-049, FR-050, FR-051, FR-052, FR-053

## UC-027: Handle pending decisions
**Actor(s)**: User
**Trigger**: User opens the pending-decisions panel (always-visible counter).
**Main Success Flow**:
1. System lists, grouped by story/run: permission requests, stories in Review, failed/interrupted runs, blocked queue items (conflicts), agent recommendations, impacted artifacts.
2. User acts on an item, which opens the corresponding screen/dialog.
- From R4: open agent questions appear as batched question cards in the queue (UC-057, FR-147).
**Related Requirements**: FR-033, FR-056, FR-023

---

## E. User workflow: setup, start, guided phases, dashboard, chat

## UC-028: First-start setup
**Actor(s)**: User
**Trigger**: SpecForge starts and no completed setup is recorded; or user opens Settings → Run setup.
**Preconditions**: —
**Main Success Flow**:
1. System shows the setup wizard with steps and their status.
2. **Agent runtime**: system detects Claude Code (PATH, per-OS locations), shows path + version; user confirms or browses (UC-025).
3. **AI provider**: user enters an API key or selects a cloud provider configuration; system stores secrets in the OS credential store and runs a short connection test run.
4. **Git**: system detects Git and version; shows "optional — required for parallel runs".
5. **Default approval rules**: system lists suggested rules (edit files inside run workspace, read-only tools, detected test/build commands); user enables the desired ones, may add own rules; none enabled by default.
6. **Execution defaults**: parallel runs (3), timeouts, notifications, log retention.
7. **Summary & health check**: all checks re-run; user clicks *Finish*; system records setup as complete and opens the start wizard (UC-029).
**Alternative Flows**:
- 2a. Claude Code not found: install instructions and *Re-check*; user may *Skip*.
- 3a. Connection test fails: error from the run shown (e.g. invalid key); user corrects or *Skip*.
- Any step: *Skip setup* → system records setup as incomplete, enters limited mode (UC-038), opens the start wizard.
**Postconditions**: Global settings and default rules stored; setup state = complete or incomplete.
**Related Requirements**: FR-073, FR-074, FR-075, FR-048, FR-049, FR-051, ADR-007

## UC-029: Start wizard
**Actor(s)**: User
**Trigger**: No project is open (after setup, at start without last project, after *Close project*).
**Main Success Flow**:
1. System shows *Open existing project*, *Create new project*, *Adopt existing code folder*, and recent projects with phase.
2. User selects an option.
   - **A – Open existing**: user picks a folder; if `.specforge/project.yaml` exists, system registers/opens it (UC-002) and shows its dashboard (UC-034).
   - **B – Create new** (D24): user picks or creates an empty folder in the native folder picker; system shows the folder, the project name (pre-filled from the folder name, editable) and the Git checkbox (on); on *Create* the system runs `git init`, writes the SpecForge structure and an initial commit, registers the project and opens the guided process at Intent (UC-031).
   - **C – Adopt existing code** (Release 2): user picks a non-empty folder; see UC-030.
   - **Recent**: opens the project on its dashboard.
**Alternative Flows**:
- A-1a. Folder has no SpecForge metadata: if empty, system offers *Create new project here* (→ B with this folder); otherwise it offers *Adopt this folder* (→ C, Release 2; in Release 1 it explains that adopting existing code arrives in Release 2) or *Choose another*.
- B-1a. Picked folder holds `.specforge/project.yaml`: system opens it as an existing project (→ A).
- B-1b. Picked folder is not empty and has no metadata: error with a hint to choose or create an empty folder (adopting existing code → C, Release 2); user picks another folder.
- B-1c. Git not installed: checkbox disabled with explanation; project created in non-git mode.
- Recent project path missing: *Locate* / *Remove from list*.
**Postconditions**: A project is open.
**Related Requirements**: FR-076, FR-077, FR-078, FR-001, FR-002, FR-004

## UC-030: Brownfield onboarding (Release 2)
**Actor(s)**: User, Agent
**Trigger**: User chooses *Adopt existing code* on the start screen, or *Adopt this folder* after opening a non-empty folder without SpecForge metadata (UC-029 A-1a).
**Preconditions**: Folder contains files, has no `.specforge/project.yaml` and is not registered.
**Main Success Flow**:
1. System inspects the folder (`project.inspectFolder` → `notEmpty` with Git status and a suggested specification folder) and shows the adopt dialog: folder path, project name (pre-filled from the folder name, editable), specification folder (`spec/`, or `docs/spec/` when `spec/` exists, D27, editable), ☑ *Initialise Git repository* (only shown when no repository is detected) and ☑ *Analyse the codebase now*.
2. User confirms. System writes `.specforge/project.yaml` (incl. `specRoot`) and the empty specification structure under the chosen folder and registers the project. With *Initialise Git* it runs `git init` and commits only the SpecForge files (existing files stay untracked for the user to commit); in an existing repository nothing is committed.
3. With analysis requested, system starts an `analyze` specification run (ADR-014): the agent may read the whole workspace; writes are allowed only into the specification folder, which is snapshotted first.
4. Agent drafts, all `approval: draft`: the intent (`01_intent/intent.md`: as-is description plus a "Desired change" section for the user), a current-state summary and design (`03_design/…`: architecture, components, technologies with versions) and current-state requirements (`02_requirements/…` with FR/NFR IDs).
5. System validates the drafts and shows the Keep/Discard review used for specification runs.
6. System opens the guided process at Intent (UC-031) with the drafts.
**Alternative Flows**:
- 1a. Folder is a subfolder of a Git repository: system explains that adoption needs the repository root (or a folder without version control) and offers *Choose another*.
- 1b. Chosen specification folder lies outside the workspace or inside `.specforge/`: validation message at the field; *Adopt* stays disabled. A chosen folder that is not empty: up to Release 3 the same validation message; from Release 4 the dialog switches to import mode when the folder contains Markdown files (UC-060), otherwise the message stays.
- 1c. Folder holds `.specforge/project.yaml` after all (e.g. created meanwhile): system opens it as an existing project (UC-002).
- 3a. User unchecked analysis: the guided process starts with the intent template; *Analyse codebase* stays available on the Intent screen.
- 3b. Large codebase: the agent summarises the top-level structure first; the user can limit the analysis to folders (passed in the run context). Normal timeouts and *Cancel* apply.
- 5a. User discards: the specification folder is restored to its snapshot; analysis can be re-run from the Intent screen.
- 5b. The run's computed changes include paths outside the specification folder (should be impossible under the policy): the run fails with the list of paths and the files are restored.
**Postconditions**: Project registered with its specification folder; Draft current-state artifacts exist if analysed; no source file modified.
**Related Requirements**: FR-079, FR-077, FR-007, FR-008, ADR-014, ADR-024

## UC-031: Guided phase process
**Actor(s)**: User, Agent
**Trigger**: New project created, or user clicks a phase in the stepper.
**Main Success Flow**:
1. System shows the stepper Intent → Requirements → Design → User stories → Kanban with derived status per phase and highlights the recommended phase.
2. User opens a phase; the phase screen shows the loop: *Write/Generate* → *Quality check* → *Review & refine* → *Approve* with the current step highlighted (UC-032, UC-033, UC-006, UC-007, UC-008).
3. User approves the phase's artifacts; system marks the phase approved and recommends the next phase.
4. After stories are approved, the *Kanban* step opens the board with the stories in Backlog; the plan view (UC-036, Release 2) is offered.
**Alternative Flows**:
- 2a. Phase inputs not approved: warning "Requirements are still Draft — continue anyway?" (soft gate); user confirms or returns.
- 3a. User reopens an earlier phase and changes an approved artifact: later phases show *Potentially impacted* (UC-010).
- Limited mode: *Generate* and *Quality check* disabled; manual writing and approval possible.
**Postconditions**: Phase statuses reflect artifact states.
**Related Requirements**: FR-080, FR-081, FR-013, FR-017

## UC-032: Run AI quality check
**Actor(s)**: User, Agent
**Trigger**: User clicks *Quality check* on an artifact or phase.
**Main Success Flow**:
1. System starts a `quality_check` specification run with the artifact, its inputs and the phase-specific criteria.
2. Agent returns findings (severity, location, explanation, suggested fix) and clarification questions in the structured result.
3. System lists findings grouped by severity next to the document; clicking one scrolls to the location.
4. For each finding user chooses *Apply fix* (→ proposal diff, accept/discard), *Dismiss* (with optional reason) or *Ask* (opens a chat thread with the finding as context).
5. Clarification questions are answered as in UC-005.
**Postconditions**: Findings stored with state (open/applied/dismissed); artifact Draft if fixes applied.
**Related Requirements**: FR-082, FR-006, FR-014

## UC-033: Decision review (Release 2)
**Actor(s)**: User, Agent
**Trigger**: User clicks *Review decisions* (dashboard, phase screen or pending decisions).
**Main Success Flow**:
1. System collects open items: open questions, assumptions to confirm, proposed ADRs, open agent recommendations.
2. For items without options, system runs an agent step to propose options with a recommendation and trade-offs.
3. System presents items one by one: context, options (recommended first), *Accept recommended* / *Choose alternative* / *Own answer* / *Defer*.
4. After the last item, system shows a summary and the proposed artifact changes (ADR statuses, decision tables, assumption resolutions) as a diff; user accepts.
**Alternative Flows**:
- 3a. User stops midway: decided items are kept, remaining stay open.
**Postconditions**: Decisions recorded in artifacts with date.
**Related Requirements**: FR-083

## UC-034: View project dashboard
**Actor(s)**: User
**Trigger**: User opens a project or clicks *Dashboard*.
**Main Success Flow**:
1. System shows: phase stepper, recommended next step with action button, story statistics per state, progress, approved-but-unmerged branches (UC-049), active/queued runs, pending decisions, epics widget (status, progress, *Review epic*; FR-101), active features widget with mini steppers and next steps (Release 2, FR-113), idea inbox counter (Release 2, FR-113), usage & cost (Release 2), recent activity, artifact list per phase with states (incl. epics), Kanban link, chat panel.
1b. (Release 3, FR-135) Layout: focus zone (next step + chips for pending decisions, open workshop, draft features, open setup items), progress column, context column with the chat card, then artifacts and recent activity.
2. User clicks the next-step button → system navigates to the corresponding screen/action.
3. User clicks an artifact → artifact viewer; Kanban link → board; an epic → board filtered to its lane; a feature card → its current phase (Release 2).
**Alternative Flows**:
- 1a. No stories: Kanban link disabled with hint and shortcut to the User stories phase.
- 1b. Limited mode: banner "Complete setup to enable AI" with action.
**Related Requirements**: FR-033, FR-054, FR-085, FR-086, FR-087, FR-088, FR-090, FR-101, FR-113, FR-135

## UC-035: Chat with the project agent
**Actor(s)**: User, Agent
**Trigger**: User types in the dashboard chat panel (from Release 3: the *Chat* area, reached from the sidebar or the dashboard chat card, FR-135) or opens a chat thread.
**Preconditions**: Setup complete (not limited mode).
**Main Success Flow**:
1. User selects an existing thread or creates a new one.
2. User sends a message; system starts or resumes the thread's agent session (`chat` run) in the main workspace with project context.
3. Agent answers, streaming into the thread; tool use is shown collapsed.
4. Release 1: the chat is read-only — write requests are denied by policy with an explanation shown inline (FR-089). From Release 2 (FR-091): if the agent wants to write a file or run a command, the permission relay applies (UC-020); prompts appear inline in the thread and in pending decisions.
5. (Release 2) Files changed by this message are listed under the answer with diffs and *Revert*.
6. (Release 2) Spec files changed → Draft + impact flags; code changes → activity "Chat change outside Kanban flow".
**Alternative Flows**:
- 2a. (Release 2) Non-git workspace with an active implementation run: write requests are refused automatically with explanation; while a write-capable chat run is active, implementation starts wait with "Waiting for workspace" (FR-116b).
- 3a. Agent proposes a story transition or run start: shown as recommendation card (never executed).
- 4a. (Release 2) Write to a file touched by an active run's branch: prompt shows *Overlap with US-x*.
- 5a. (Release 2) User clicks *Revert*: system restores the file(s) (git: previous content; non-git: pre-message snapshot) and records the revert.
**Postconditions**: Thread persisted; changes tracked.
**Related Requirements**: FR-089, FR-091, FR-092, FR-023, FR-032, FR-116, FR-135, NFR-031

## UC-036: Plan implementation waves (Release 2)
**Actor(s)**: User
**Trigger**: User opens *Plan* (Kanban step of the stepper, board toolbar or dashboard).
**Preconditions**: Stories exist.
**Main Success Flow**:
1. System computes waves (topological levels of the blocking graph, split by concurrency limit) and the critical path.
2. System shows the graph with waves as columns, critical path highlighted, sizes per wave.
3. User selects a wave and *Start wave*; system moves its Ready stories to In Progress (each move recorded as human authorisation; non-Ready stories listed as skipped).
**Alternative Flows**:
- 3a. With *group by epic* enabled, user selects an epic and *Start epic* (FR-098): same as UC-041 step 5.
**Related Requirements**: FR-084, FR-022, FR-064, FR-098

## UC-037: Review usage and cost (Release 2)
**Actor(s)**: User
**Trigger**: User opens the usage widget on the dashboard or a run's details.
**Main Success Flow**:
1. System shows totals per project, per phase and per run, as reported by the runtime, with time filter.
**Related Requirements**: FR-090

## UC-038: Work in limited mode
**Actor(s)**: User
**Trigger**: Setup incomplete or runtime/provider check fails.
**Main Success Flow**:
1. System shows a persistent banner "AI functions disabled — complete setup".
2. All AI actions (generate, quality check, refine, chat, implementation start) are disabled with tooltip; manual editing, approval, dependencies and board planning work.
3. User clicks the banner → setup wizard opens at the first incomplete step (UC-028).
**Related Requirements**: FR-074, FR-075

## UC-039: Commit specification changes
**Actor(s)**: User
**Trigger**: User clicks the "n spec files changed" indicator → *Commit spec changes* (git mode).
**Main Success Flow**:
1. System lists uncommitted changes under `spec/` and `.specforge/` with diffs and a generated commit message (e.g. "specforge: approve requirements; move US-003 to Ready").
2. User edits the message if wanted and confirms.
3. System commits only those paths on the current branch of the main workspace (FR-116a).
**Alternative Flows**:
- 3a. Git hooks fail: error output shown; nothing committed.
**Related Requirements**: FR-072, FR-116

---

## F. Epics, features and branches

## UC-040: Generate and manage epics
**Actor(s)**: User, Agent
**Trigger**: User enters the User stories phase and clicks *Generate epics*, or creates an epic manually.
**Preconditions**: Requirements and design exist (soft gate if Draft).
**Main Success Flow**:
1. System starts a `generate` specification run (target: epics) with requirements and design.
2. Agent proposes epics (goal, value, linked requirements, acceptance criteria, rationale) as files under `spec/04_user_stories/epics/`.
3. System validates (unique IDs, requirement links, every Must-have requirement covered by ≥ 1 epic — uncovered ones reported) and shows the epic list with a coverage matrix.
4. User edits, merges, splits, reorders or deletes epics, optionally runs the quality check, and approves the epic structure.
5. User clicks *Generate stories* for all or selected approved epics; system runs story generation per epic (UC-006) with the epic as context; every story gets `epic: EP-xxx`.
**Alternative Flows**:
- 1a. Manual: user creates an epic from a template; assigns existing stories via the story drawer or by dragging cards into the epic's lane (UC-041).
- 4a. Deleting an epic with stories: stories move to *No epic* after confirmation.
**Postconditions**: Approved epics; stories linked to epics.
**Related Requirements**: FR-093, FR-094, FR-082, FR-010

## UC-041: Work with epics on the board
**Actor(s)**: User
**Trigger**: User opens the Kanban board with epics present.
**Main Success Flow**:
1. System shows the board *by epic*: one swimlane per epic (header: ID, title, derived status, progress, counts, derived epic dependencies (Release 2)) plus *No epic*.
2. User collapses/expands lanes, filters by epic, or toggles to the flat view (cards keep an epic colour tag).
3. User moves cards between columns (normal transition rules, UC-014/UC-015).
4. User drags a card into another lane → confirmation → story's `epic` changes.
5. (Release 2) User clicks *Start epic* in a lane header → confirmation lists Ready stories (and skipped ones) → each is moved to In Progress as a human authorisation (started or queued).
**Related Requirements**: FR-095, FR-096, FR-097, FR-098, FR-021, FR-022, FR-065

## UC-042: Epic review (Release 2)
**Actor(s)**: User, Agent
**Trigger**: All stories of an epic are Done → epic status *Ready for epic review* (pending decision).
**Main Success Flow**:
1. User opens the epic review.
2. System shows stories with review outcomes, combined changes (per-story diffs grouped, union of changed files), and the epic acceptance criteria as a checklist.
3. User optionally runs *AI completeness check*: system starts a `quality_check` run (target: epic) with epic criteria and combined changes; agent reports covered criteria and gaps.
4. User ticks the checklist and clicks *Confirm epic Done*.
**Alternative Flows**:
- 4a. *Add follow-up stories*: user (or a gap's *Create story* action) creates stories in the epic (Backlog, Draft); epic returns to *In progress*. The same applies to stories added after the review was confirmed or skipped: the stored review outcome is cleared.
- 4b. *Skip review*: epic becomes Done without review record.
**Postconditions**: Epic Done (later *Merged* once all branches are merged) or back In progress.
**Related Requirements**: FR-100, FR-095, FR-033

## UC-043: Add a feature (feature wizard) (Release 2)
**Actor(s)**: User, Agent
**Trigger**: User clicks *＋ Add feature* (dashboard header, Intent area, command palette/shortcut), *Turn into feature* (idea inbox) or accepts the chat's suggestion.
**Preconditions**: Main intent approved; not in limited mode (otherwise the wizard works without AI steps: describe → save).
**Main Success Flow**:
1. **Describe**: user enters the idea and optional motivation, target users, priority, related epic/area.
2. **AI review**: system starts a `feature_review` run with the idea, main intent, requirement/epic index and ADR titles; agent returns an enhanced draft (problem, goal, scope in/out, success criteria, constraints, assumptions), overlaps, conflicts and questions.
3. **Clarify**: user answers questions, accepts/rejects suggestions; each round resumes the session and updates the draft (live preview).
4. **Save**: system writes `spec/01_intent/FI-xxx-<slug>.md` (Draft) with clarified decisions; user clicks *Approve* (or *Save as draft*).
5. System shows the feature's stepper with *Continue to impact analysis*.
**Alternative Flows**:
- 2a. Agent finds the idea already covered by FR-x / EP-y: shown prominently; user may *Withdraw*, *Merge into FI-z* or continue.
- 2b. Conflict with an ADR or requirement: shown with the conflicting element; becomes a decision item (UC-033).
- Any step: *Close* keeps the wizard draft; reopening resumes at the same step.
- Later: *Withdraw* (terminal): open change sets discarded, applied delta changes kept (user may deprecate manually), linked not-started stories flagged for keep/delete.
**Postconditions**: Feature intent saved (Draft or Approved); idea (if any) linked.
**Related Requirements**: FR-102, FR-103, FR-104, FR-111

## UC-044: Analyse feature impact (Release 2)
**Actor(s)**: User, Agent
**Trigger**: User clicks *Continue to impact analysis* / *Impact* in the feature stepper.
**Preconditions**: Feature intent approved (soft gate).
**Main Success Flow**:
1. System computes the trace-based impact immediately (related epics/requirements → downstream elements, stories, runs, files) and shows it.
2. System starts an `impact` run in parallel; agent reads specs and code and adds/qualifies items with reasons and confidence.
3. System shows the categorised impact list: requirements (change/deprecate/add), design/ADRs, epics (extend/new), not-started stories, in-flight stories, Done stories (rework candidates), code areas.
4. User confirms, removes or adds items and approves the impact list.
**Postconditions**: Confirmed impact list scopes the delta phases.
**Related Requirements**: FR-106

## UC-045: Deliver a feature through delta phases (Release 2)
**Actor(s)**: User, Agent
**Trigger**: Impact list approved.
**Main Success Flow**:
1. **Requirements (delta)**: system runs delta generation scoped to the impact list; change set (new / modified / deprecated) shown grouped by file; user accepts/discards per change; quality check; approve.
2. **Design (delta)**: same for design elements and ADRs (new ADRs as Proposed → decision review).
3. **Epic & stories**: agent proposes new epic (default) or extension of existing epics; user approves; stories generated incl. adjustments to not-started stories (diffs) and rework stories for Done stories (`reworks:`); dependencies validated.
4. Before applying any change affecting queued/running/in-review stories, the in-flight protection dialog (UC-046) requires per-story decisions.
5. Stories appear in the epic lane on the Kanban; normal delivery (BP-02) incl. epic review.
6. When all stories linked to the feature (`feature: FI-xxx`) are Done, feature intent → *Done*; system offers a spec baseline (UC-048).
**Related Requirements**: FR-104, FR-105, FR-107, FR-108, FR-109, FR-110, FR-112

## UC-046: Decide on in-flight impact (Release 2)
**Actor(s)**: User
**Trigger**: Accepting a change set that touches queued, running or in-review stories.
**Main Success Flow**:
1. System lists the affected stories with state and the relevant changes.
2. User decides per story: *Continue unchanged* (flag potentially impacted) / *Cancel or dequeue* (→ Ready) / *Apply in corrections* (Review: correction feedback pre-filled, user confirms *Request corrections*; Running: feedback stored as pending and pre-filled into *Request corrections* when the story reaches Review — no system-initiated correction).
3. System applies the change set and the decisions, recording them on story and feature intent.
**Alternative Flows**:
- 2a. User cancels the dialog: change set not applied.
**Related Requirements**: FR-110, FR-045, FR-034

## UC-047: Capture and triage ideas (Release 2)
**Actor(s)**: User
**Trigger**: *Capture idea* (Add feature menu, inbox widget, chat, shortcut).
**Main Success Flow**:
1. User types a one-liner (optional note) → system appends it to `spec/01_intent/ideas.md` with date and source.
2. Later, in the inbox, user chooses per idea: *Turn into feature* (UC-043 pre-filled), *Merge into FI-x*, or *Dismiss* (reason).
**Related Requirements**: FR-111

## UC-048: Create a spec baseline (Release 2)
**Actor(s)**: User
**Trigger**: Feature intent becomes Done (offer) or user clicks *Create baseline*.
**Preconditions**: Git mode.
**Main Success Flow**:
1. If spec changes are uncommitted, system offers *Commit spec changes* (UC-039).
2. System proposes a tag name (next `spec-vX.Y`) and notes (included feature intents and epics).
3. User confirms; system creates an annotated tag on the base-branch commit.
**Related Requirements**: FR-112, FR-015, FR-072

## UC-049: Detect merged branches
**Actor(s)**: System, User
**Trigger**: Project opened, window focused, a git operation performed by SpecForge finished, periodic check (default every 60 s), or user clicks *Refresh*.
**Preconditions**: Git mode; approved stories with branches not yet detected as merged.
**Main Success Flow**:
1. System checks each such branch with `git merge-base --is-ancestor <branch> <base>`.
2. For each merged branch, system sets the story's `mergedAt`; the card shows *Merged*; the "merged" count and the "Merge n approved branches" next step update.
3. If all stories of a Done epic are merged, the epic shows *Merged*.
4. Queued or later stories whose predecessor is now merged are based on the base branch instead of the predecessor branch (UC-016).
**Alternative Flows**:
- 1a. Git fails (e.g. branch deleted, repository locked): check skipped for that branch, logged; last known state kept; retried on the next trigger.
**Postconditions**: Merge state of approved stories is current (SpecForge never merges itself).
**Related Requirements**: FR-115, FR-067, FR-086, FR-095

---

## G. Guided project start and artifact skills (Release 3)

## UC-050: Develop the intent in the intent workshop (Release 3)
**Actor(s)**: User, Agent
**Trigger**: User chooses *Develop with AI* in the start wizard or the intent phase (or *Resume workshop*).
**Preconditions**: Project open; not in limited mode (otherwise only *Write intent myself* is offered); no other open workshop session for the intent (else it is resumed).
**Main Success Flow**:
1. System resolves the intent skill (UC-051) and opens the workshop view: dialogue left, live draft of the intent file right, coverage indicator with the skill's key points.
2. System starts a `workshop` run with the intent skill, the current intent file (empty, as-is draft of an adopted codebase, or existing intent) and the coverage so far.
3. Agent asks one question with suggested answers and reports the key point it addresses.
4. User picks a suggestion, edits it or answers freely (or *Skip*).
5. System records a baseline of the intent file and resumes the session with the answer; the agent updates the intent file (write limited to that file, through the permission relay) and returns the updated coverage and the next question.
6. System shows the changed draft sections highlighted and updates the coverage indicator. Steps 3–6 repeat.
7. When all key points are covered, the agent proposes to finish; user clicks *Finish*. System writes open points under *Open questions*, sets the intent to Draft and offers *Run quality check* / *Approve* (UC-004, UC-033).
**Alternative Flows**:
- 2a. Adopted codebase (FR-121): the draft starts from the as-is intent; the first questions concern *Desired change*; the as-is part is kept unless the user edits it.
- 4a. *Undo last update*: system restores the intent file from the turn baseline (3-way if edited since) and marks the turn reverted.
- 4b. User edits the draft directly: the next turn passes the edited file to the agent.
- Any step: *Pause* (or closing the view / app) keeps the session; *Resume* continues with session resume or, if the agent session is gone, a new session with the stored dialogue summary.
- 7a. User finishes with open key points: they are listed under open questions; the indicator stays partial.
**Postconditions**: Intent file written (Draft); workshop session finished; dialogue and coverage stored.
**Related Requirements**: FR-118, FR-119, FR-120, FR-121, FR-005, FR-013

## UC-051: Manage artifact skills (Release 3)
**Actor(s)**: User
**Trigger**: User opens Settings → Project → Skills, or follows a link from the project setup checklist.
**Preconditions**: Project open.
**Main Success Flow**:
1. System lists every artifact type with its effective skill: *base*, *project (extend)* or *project (replace)*, and validation status.
2. User selects *stories* → *Customize*. System creates `.specforge/skills/stories/SKILL.md` from a template (`mode: extend`, empty rules) and opens the editor.
3. User edits rules, required sections/fields (and for *implementation*: definition-of-done items and check commands) and saves.
4. System validates the front-matter and shows the effective skill and a diff against the base skill.
**Alternative Flows**:
- 2a. *Import Claude skills*: system lists `.claude/skills/*/SKILL.md` with a preview; user assigns artifact type and mode per skill; system copies them to `.specforge/skills/` adding the SpecForge fields; originals unchanged (FR-127).
- 3a. Switch *extend* ↔ *replace*: the effective skill preview changes accordingly.
- 4a. Invalid front-matter: error shown; runs use the base skill until fixed.
- *Reset to base*: after confirmation the project skill folder is deleted.
- Changed check commands (implementation skill) require confirmation (UC-052).
**Postconditions**: Project skill files in the workspace; the next run of that artifact type uses the effective skill and records its version.
- From R4 (FR-149, FR-152): skills may declare numbered rules (form section *Rules*); the artifact type `stage` lists the stage skills (base: *design-story*, *implementation*, *test*); *Create skill* in the pipeline editor (UC-055) opens this view on the new skill.
**Related Requirements**: FR-123, FR-124, FR-125, FR-126, FR-127, FR-128, FR-149, FR-152

## UC-052: Check the definition of done of a run (Release 3)
**Actor(s)**: User, Agent, SpecForge (check runner)
**Trigger**: An implementation or correction run completes.
**Preconditions**: Effective implementation skill with DoD items and/or check commands.
**Main Success Flow**:
1. The run prompt contained the DoD; the agent's structured result reports every item (met / not met / n/a + note).
2. System compares the declared check commands with the project's confirmed set (fingerprint). All confirmed → system runs them one by one in the run's worktree / snapshot workspace (arg arrays, timeout, redacted output); story shows *Checking…*.
3. System evaluates exit code and optional pass condition per command, stores the results and moves the story to Review.
4. Review shows the DoD checklist: agent items and command results with source, output on demand.
5. User approves (also with failed items) or requests corrections; failed items are pre-filled into the correction feedback.
**Alternative Flows**:
- 2a. Unconfirmed or changed commands: they are shown as *awaiting confirmation* and not run; the review offers *Confirm commands* (lists the exact commands; confirmation applies to later runs) and *Run checks now* after confirming.
- 2b. Command times out: result *timed out*; remaining commands still run.
- 1a. Agent omits an item: shown as *not reported*.
**Postconditions**: Check results and DoD reports stored with the run; human decision recorded.
**Related Requirements**: FR-129, FR-130, FR-131, FR-132, FR-036, FR-047

## UC-053: Set up AI provider access with guidance (Release 3)
**Actor(s)**: User
**Trigger**: Provider step of the setup wizard, or Settings → Environment → *Change provider*.
**Preconditions**: Agent runtime verified (else the step explains the dependency).
**Main Success Flow (Anthropic API key)**:
1. System shows the guide: *Open Claude Console* (opens the API key page in the default browser), steps for workspace, key name (suggested `specforge-<machine>`), spend limit.
2. User creates the key in the Console and pastes it.
3. System stores it in the OS credential store and runs a connection test through the agent.
4. System shows *verified*; the step is complete.
**Alternative Flows**:
- 3a. Test fails: system classifies the error (invalid key, no credit, rate limit, network, runtime problem) and shows the explanation and next step (e.g. link to billing); the key can be replaced.
- 1a. Cloud provider (Bedrock / Vertex / Foundry): the guide lists required settings, shows detected credentials (AWS profile/SSO, gcloud application-default login, Azure login) as *found / not found*, user completes the settings, connection test as above (FR-134).
**Postconditions**: Provider configured and verified; capabilities updated (limited mode ends).
**Related Requirements**: FR-133, FR-134, FR-073, FR-075

## UC-054: Follow the project setup checklist (Release 3)
**Actor(s)**: User
**Trigger**: Project created, adopted or opened while checklist items are open; or *Setup checklist* in the project overview.
**Preconditions**: Project open.
**Main Success Flow**:
1. System derives the checklist: specification root, intent, artifact skills, definition of done and check commands (incl. confirmation), approval rules, provider access — each *done / recommended / missing*.
2. User follows an item link (e.g. *Definition of done* → implementation skill in UC-051).
3. After the change the item status updates automatically.
**Alternative Flows**:
- *Dismiss*: the checklist card is hidden for the project; it stays available in the project overview.
**Postconditions**: Project configured as far as the user chose.
**Related Requirements**: FR-122

## H. Configurable story pipeline (Release 4)

## UC-055: Configure the project pipeline (Release 4)
**Actor(s)**: User
**Trigger**: User opens Settings → Project → Pipeline, follows the *Pipeline* item of the setup checklist (UC-054), or *Edit pipeline* in the board's column menu.
**Preconditions**: Project open. Without a `.specforge/pipeline.yaml` the effective pipeline is the default (projects created from R4) or the Classic pipeline (older projects).
**Main Success Flow**:
1. System shows the pipeline as a flow: *Backlog* and *Ready* (fixed, muted) → work stages as cards → *Review* → *Done* (fixed); every transition arrow is labelled with its gate (*human* / *auto*) and skill; a validation badge shows *valid*.
2. User selects a stage card; the side panel shows name, description, skill (effective stage skills with source, *Open skill*, *Create skill*), gate, write scope (*none* / *code*) and optional maximum duration.
3. User adds a stage *Security review* after *Build* (*Add stage* on the arrow, or keyboard), picks a project skill and the gate *human*.
4. System validates live (FR-137): unique ids, 1–8 stages, existing skills, first gate human, write scope allowed; problems are shown on the affected card and field.
5. User clicks *Save*; system shows the diff of `.specforge/pipeline.yaml` and, if stories are in flight, which of them the change affects (FR-145).
6. User confirms; system writes the file, re-validates it through the watcher and emits `pipeline.changed`; the board shows the new column.
**Alternative Flows**:
- 1a. Invalid file (edited outside SpecForge): system shows the issues with *Open file* and *Reset to template*; the last valid pipeline stays in force and new stage starts are blocked with the explanation (FR-137).
- 2a. *Create skill*: system creates a project stage skill from the stage template and opens it in Settings → Skills (UC-051); returning selects it for the stage.
- 3a. Reorder by drag and drop or Alt+←/→ on the focused card; remove via the card menu.
- 5a. The change removes or reorders a stage that holds stories: *Save* is refused with the list of those stories (links to their cards) (FR-145).
- *Templates*: *Design / Build / Test* or *Classic*: system previews the resulting file; applying is refused while a story is between *Ready* and *Review* (FR-145).
- *Reset to template*: restores the template the project started with after the diff preview.
**Postconditions**: `.specforge/pipeline.yaml` written and valid; board, scheduler and setup checklist use the new pipeline; stories in flight keep their pinned stage list.
**Related Requirements**: FR-137, FR-138, FR-139, FR-145, FR-149, NFR-037

## UC-056: Move a story through the pipeline stages (Release 4)
**Actor(s)**: User, Agent, Scheduler, SpecForge (check runner)
**Trigger**: User moves an approved story from *Ready* to the first work stage.
**Preconditions**: Valid pipeline; story *Ready*; not in limited mode.
**Main Success Flow**:
1. User drags the card to the first stage (only that column is highlighted as a target) or uses *Start* on the card. The move is the authorisation (D11); system opens a **pipeline pass** that pins the current stage list.
2. Scheduler queues and starts the stage run (FR-027, FR-065); the first stage run creates the story's worktree/branch (stacked base where needed).
3. System builds the prompt from the stage skill (with its rules, DoD and check commands), the story context and the handover of earlier stages of the pass, and starts the agent with a fresh session; a write-scope *none* stage gets every write denied by the built-in rules.
4. Agent works; questions follow UC-057; the result reports summary, decisions (with rule ids), assumptions and — for planning stages — the plan.
5. System runs the confirmed check commands of the stage skill (UC-052), stores the results and commits the stage's changes on the story branch (*US-012 · Build*).
6. The next transition's gate decides: **auto** — valid result, checks passed, no DoD item *not met*, no blocking question open → the next stage is queued and keeps the slot; **human** → the card waits in its stage with *Move to <next stage>*.
7. Steps 2–6 repeat per stage; after the last stage the story moves automatically to *Review* (UC-058).
**Alternative Flows**:
- 1a. User drops the card on a later stage or on *Review*: refused with the explanation (e.g. *Build starts automatically after Design*).
- 1b. Blocking predecessors not Done: queued as before (UC-015).
- 4a. Run fails or is interrupted: the story stays in its stage with *Retry*, *Resume*, *Back to Ready* (UC-023).
- 6a. Automatic gate not met (failed check, DoD item *not met*): the card shows the reason and *Retry*, *Continue anyway* (human override, recorded in the pass), *Back to Ready*.
- 6b. Pipeline changed during the pass: the pinned stage list applies; changed skills, gates or write scopes of later transitions take effect at their next run (FR-145).
- Classic pipeline: one stage *In Progress* — behaviour as UC-015/UC-017.
**Postconditions**: Story in *Review* (or waiting/stopped in a stage); one run per stage recorded with stage, transition and skill version; one commit per stage that changed files.
**Related Requirements**: FR-137, FR-138, FR-140, FR-141, FR-142, FR-143, FR-152, FR-019, FR-021, FR-022, FR-123, NFR-037, NFR-039

## UC-057: Answer questions raised by the AI (Release 4)
**Actor(s)**: User, Agent
**Trigger**: A running agent (any run kind except chat) raises one or more questions.
**Preconditions**: Run active.
**Main Success Flow**:
1. Agent raises a question through the runtime's question tool (Claude Code) or a SpecForge question block: text, why (cited rule), 2–4 options with trade-offs, one recommended, own answer allowed, blocking.
2. System records the question; questions of the same run within 3 s (or before the user opens the card) join one **batch**. For a blocking question the story enters *awaiting answer*, the slot stays held and the timeouts pause.
3. System shows the batch as one question card in the pending queue, on the board card and in the run panel, raises one OS notification when the window is not focused, and counts it in the dashboard focus zone.
4. User opens the card: *question 1 of 3*, recommended option pre-selected, cited rule as a chip (opens the rule in the skill).
5. User answers each question (option, or own text) — or presses *Answer all recommended* (Ctrl/Cmd+Enter).
6. System returns the answers into the same agent session; the run continues; the answered history stays in the run panel.
**Alternative Flows**:
- 1a. Non-blocking question: the agent continues with its recommended option; system records it as an **assumption** (status *assumed*) and shows it live in the run panel; it is confirmed or overridden in the review (UC-058).
- 5a. *Later*: the card stays in the queue; the run keeps waiting (no timeout).
- 5b. User cancels the run while it waits: the story returns to *Ready* (stage run cancelled).
- 2a. SpecForge closes before the answer: on restart the run is *interrupted*; *Resume* asks the stored questions again (FR-146).
- Spec, analysis and other non-story runs: same card, grouped under the run instead of a story.
**Postconditions**: Questions, answers and assumptions stored with the run (redacted); run continued or still waiting.
**Related Requirements**: FR-146, FR-147, FR-148, FR-033, FR-042, NFR-038

## UC-058: Review a story's stages (Release 4)
**Actor(s)**: User
**Trigger**: A story reaches *Review* after its last stage, or the user opens the story drawer of a story in a stage.
**Preconditions**: At least one completed stage run in the current pass.
**Main Success Flow**:
1. System shows the review with the overall diff (default) and the **stage timeline**: one entry per stage with skill and version, outcome, duration, commit, and counters (decisions, questions, assumptions, DoD).
2. User expands *Design*: plan, answered questions and the decision log.
3. The decision log is grouped by rule (rule text from the skill version used); deviations, unknown rules and decisions without a rule are highlighted (FR-150).
4. The **assumption list** shows every assumption of the pass; user clicks *Confirm all* or overrides a single one (another option or own text).
5. User selects the *Build* entry to see only that stage's diff and DoD checklist (UC-052).
6. User approves (UC-022): the story moves to *Done*; remaining assumptions count as confirmed.
**Alternative Flows**:
- 4a. An assumption is overridden: the result is marked *needs correction*; *Request corrections* is offered with the override pre-filled (UC-059).
- 1a. A stage's skill changed since its run: the entry shows *skill changed since this run* (FR-128).
- 3a. No decisions reported: *no decisions reported* is shown for that stage.
**Postconditions**: Assumptions confirmed or overridden; review decision recorded.
**Related Requirements**: FR-148, FR-150, FR-151, FR-036, FR-047, NFR-040

## UC-059: Request corrections to a stage (Release 4)
**Actor(s)**: User, Agent, Scheduler
**Trigger**: User chooses *Request corrections* in the review.
**Preconditions**: Story in *Review*; pipeline with at least one work stage.
**Main Success Flow**:
1. System opens the correction dialog: feedback field pre-filled with failed DoD items and overridden assumptions; stage picker pre-selecting the last stage that changed code.
2. User edits the feedback, keeps or changes the stage, confirms.
3. Story moves to the chosen stage (sub-state *queued*); the Scheduler starts the correction run with priority (FR-027), resuming that stage's agent session where possible.
4. After the correction run the following stages run again according to their gates (UC-056); the story returns to *Review*.
**Alternative Flows**:
- 3a. Session not resumable: fresh session with the stage's previous summary and the feedback.
- 2a. User picks a stage with write scope *none* (e.g. *Design*): its new plan is handed over to the later stages, which run again.
- *Reject* instead: story returns to *Ready* as in UC-022; the pass ends.
**Postconditions**: Correction round recorded in the pass and the story's run history.
**Related Requirements**: FR-144, FR-045, FR-148

## UC-060: Import an existing specification (Release 4)
**Actor(s)**: User
**Trigger**: User adopts a folder (UC-030) whose specification folder already holds a specification written outside SpecForge, or opens *Specification mapping* in Settings → Project.
**Preconditions**: Folder has no `.specforge/project.yaml`; it is a repository root or not in a repository (UC-030 rules).
**Main Success Flow**:
1. System inspects the folder and pre-fills the specification folder with a detected candidate (a folder holding `01_intent/` or `04_user_stories/`); the user may change it.
2. Because the folder contains Markdown files, the dialog switches to **import mode** and shows the mapping preview (FR-154): files per artifact kind, files matching no pattern, supporting files; the foreign story status values found with their target column (FR-155), including values mapped to *Backlog + Blocked*, and per column the value SpecForge writes back (FR-160: from the files, else declared by the project's skills or index, else SpecForge's own word); the number of stories that only wait for dependencies (FR-161); the approval question per artifact kind (FR-156); and the board workflow, *Classic* pre-selected (FR-163). *Analyse the codebase now* is off.
3. User adjusts patterns, status targets or approval answers; the preview updates.
4. User confirms *Import*. System writes `.specforge/project.yaml` (with `specRoot`) and `.specforge/mapping.yaml`, registers the project and indexes the specification through the mapping (dependencies section FR-158, epic names FR-159).
5. System shows the import summary: artifacts per kind, stories per column, blocked stories with their reasons, files with issues, epic names without epic files (with *Create epic files*).
6. User opens the board: stories appear in their mapped columns; blocked stories in Backlog with the *Blocked* badge.
**Alternative Flows**:
- 2a. The folder has no Markdown files: normal adoption (UC-030).
- 3a. A status value is left unmapped: the preview marks it; after import such stories appear in Backlog with an index issue.
- 5a. User chooses *Create epic files*: system drafts one epic per name as a reviewed specification change (keep / discard); story files stay unchanged.
- 3b. A written-back value reads back into another column: the field shows the issue and *Import* stays disabled (FR-160).
- 6a. User moves an imported story or clears its Blocked marker: system writes only the changed key in the file's own format (FR-157).
- 6b. The story's file has a blocker section: *Clear blocked* asks *Also remove the Blockers section* (checked); confirming removes the section as well (FR-162). Without an own Backlog status value it also asks *Then*: *Move to Ready* (pre-selected) or *Keep in Backlog* (FR-165) — stories that only wait for their dependencies do not count as an own Backlog value (FR-169); neither the cleared nor the removed section flags dependents as potentially impacted (FR-166).
- 6c. Every status SpecForge writes for an imported story is also written into the story's row and the status counts of the specification's index tables (FR-167). For a column the project has no value for, SpecForge writes its own word in the project's spelling (`in progress`, FR-170); a count row of such a word is removed when it drops to 0 (FR-171), also in wider tables, where a new value gets a row with only Status and Count filled (FR-175). Moving a story whose blocker section only waited for stories that are now Done to Ready offers to remove the section (FR-174). The summary and the board name what runs would not see — specification files never committed, changed Claude skills and code — with *Commit specification* (FR-172).
- 6d. The dashboard's next step skips earlier phases without artifacts when later ones exist (FR-168).
- 7. Later, in Settings → Project → *Specification mapping*, the user edits patterns or status mapping; the preview shows the effect; saving re-indexes.
**Postconditions**: Project registered with its specification root and mapping; no file outside `.specforge/` changed (NFR-041).
**Related Requirements**: FR-153, FR-154, FR-155, FR-156, FR-157, FR-158, FR-159, FR-160, FR-161, FR-162, FR-163, FR-164, FR-165, FR-166, FR-167, FR-168, FR-169, FR-170, FR-171, FR-172, FR-174, FR-175, FR-079, NFR-041

## I. Story details on the board (Release 4)

## UC-061: Work on a story in the board drawer (Release 4)
**Actor(s)**: User, AI Agent (refine, review, split)
**Trigger**: User clicks a story card on the Kanban board (or presses Enter on it), or opens a story linked from elsewhere (dashboard, trace, search).
**Preconditions**: Project open; the story is indexed from the main workspace.
**Main Success Flow**:
1. System slides the story drawer in from the right at the remembered width (default 640 px) with the story's header (id, title, status, approval, actions) and the tab *Details* (*Activity* for a story in Review) (FR-176).
2. System renders the story's sections in file order (description, acceptance criteria as a checklist, technical notes, …) and its properties (size, epic, links, dependencies, Blocked marker).
3. User clicks a section of a story in Backlog or Ready; system turns it into the inline rendered editor with its *Source* tab (FR-177, UC-062).
4. User edits and saves (Ctrl/Cmd+Enter); system replaces only that section in the file (conflict check against the hash read), keeps the approval and re-renders; for an approved story that gains new scope it suggests a feature intent (FR-114).
5. User chooses *Refine with AI* for the story or a section and enters an instruction; system starts a specification refinement of the story file and shows its progress and questions in the drawer (FR-178).
6. System shows the proposal as a diff; user chooses *Keep*; system writes it and sets the story to Draft.
**Alternative Flows**:
- 3a. Story is In Progress or Review: sections are read-only with the hint to use *Request corrections*; Done: read-only with *Create rework story* (FR-109).
- 3b. User switches to another card or closes the drawer with unsaved edits: system asks *Discard changes?*.
- 4a. File changed on disk since it was read: system shows the conflict dialog (reload / overwrite / compare) (FR-012).
- 6a. Story is in Ready: before writing, system confirms "US-xxx goes back to Backlog until you approve it again"; confirming writes Draft and the Backlog status in one write.
- 6b. User chooses *Discard*: file unchanged.
- 5a. *AI review*: system runs the quality check on the story; findings appear above the sections with location, *Apply fix* (continues at step 6) and *Dismiss* (FR-179).
- 5b. *Split story*: system proposes 2–4 stories; the review lists the parts and the changes to the original and its dependents; *Keep* creates the parts (new ids, Draft, Backlog, `split_from`), marks the original `superseded_by` (it leaves the board) and makes its dependents depend on all parts (FR-180).
- 5c. *Ask in chat*: system opens the chat area with a new thread for the story and the story attached as context (FR-181).
- 5d. Limited mode (no verified runtime/provider): AI actions are disabled with the capability explanation.
- 1a. User chooses *Maximize*: the same view fills the page over the board; *Restore* returns to the drawer (FR-182).
**Postconditions**: Only the edited section, title or the kept proposal changed in the story file (and, for a split, the new part files and the `depends_on` of dependents); approval and board status follow FR-177 / FR-178.
**Related Requirements**: FR-012, FR-014, FR-019, FR-082, FR-109, FR-114, FR-176, FR-177, FR-178, FR-179, FR-180, FR-181, FR-182, NFR-042

## J. Rendered Markdown editing (Release 4)

## UC-062: Edit a Markdown document in the rendered or source view (Release 4)
**Actor(s)**: User
**Trigger**: User opens an artifact in the Intent or Specifications area, edits a story section in the drawer (UC-061) or a skill text in Settings.
**Preconditions**: The document is readable; editing is allowed for it (story editability, FR-177).
**Main Success Flow**:
1. System opens the document in the **Rendered** tab: the front matter as a read-only properties bar (FR-186), the body rendered and editable (FR-183); the tab bar *Rendered* · *Source* is at the bottom.
2. User edits text, toggles a checkbox, changes a table cell or types a Markdown shortcut; the document is marked unsaved.
3. User saves (Ctrl/Cmd+S or *Save*); system replaces only the changed top-level blocks in the original text (FR-185) and writes the file atomically (FR-012 conflict rules).
**Alternative Flows**:
- 2a. User switches to *Source* (tab or Ctrl/Cmd+/): the CodeMirror editor shows the current text with the unsaved edits; edits there are kept when switching back (FR-184).
- 2b. The document holds content the rendered view cannot represent (raw HTML, comments, placeholders, …): it appears as a protected source block, edited as plain text (FR-187).
- 2c. User chooses *Edit in Source* in the properties bar: system switches to *Source* with the cursor in the front matter.
- 3a. File changed on disk meanwhile: conflict dialog (reload / overwrite / compare).
- 1a. A quality finding or search result points to a line: system scrolls the active view to it (rendered: the block containing the line, highlighted).
- 2d. User formats with the toolbar at the top of the editor (FR-189): block type, inline formats, lists, quote, code block, link, undo/redo; in *Source* the same buttons insert Markdown syntax.
- 2e. User inserts a table or works in one with the table context toolbar — rows, columns, column alignment, delete table (FR-190).
- 2f. User chooses, pastes or drops an image: system copies it to `<spec root>/assets/`, asks for an alt text and inserts a relative link; the image is shown in the rendered view (FR-191). A file that is too large or not an image is refused with the reason.
- 2g. User inserts a required section of the effective skill, or moves / deletes the section at the cursor (FR-192).
- 2h. User inserts the next free element ID or a reference to an element found by search (FR-193).
**Postconditions**: Only the bytes of changed blocks differ from the file before the save; a save without edits writes nothing.
**Related Requirements**: FR-012, FR-177, FR-183, FR-184, FR-185, FR-186, FR-187, FR-189, FR-190, FR-191, FR-192, FR-193, NFR-043

## K. Tabbed layouts and architecture decisions (Release 4)

## UC-063: Look up and record architecture decisions (Release 4)
**Actor(s)**: User
**Trigger**: User opens the *Decisions* tab in Specifications, the dashboard card *Architecture decisions*, *Go to element* (Ctrl/Cmd+P) or a decision listed in the story drawer.
**Preconditions**: Project open; the specification is indexed.
**Main Success Flow**:
1. User opens Specifications; system shows the tabs per specification type with the last used tab and file (FR-194, FR-195) and the assistance panel collapsed to a rail (FR-196).
2. User chooses the *Decisions* tab; system lists the ADRs and intent decisions with ID, title, status and file, filter chips with counts and a search field (FR-200).
3. User filters (e.g. *ADR* + *Accepted*) or types a search; system narrows the list.
4. User chooses an entry; system opens its file in the editor at the heading (or table row), highlighted.
**Alternative Flows**:
- 2a. User chooses *New ADR*, enters a title (and the file when there are several): system inserts the template with the next ADR number and status Proposed, adds the decision-log row and opens the editor there unsaved; the user completes and saves it (FR-201).
- 4a. Entry is a proposed ADR: *Review in decision review* opens the decision review at the item (UC-033); accepting or rejecting happens there (FR-083).
- 1a. User presses Ctrl/Cmd+P anywhere, types an ID or words of a title and presses Enter: system opens the element in its tab/area or, for a story, the story drawer (FR-203).
- 1b. User opens the dashboard: the *Architecture decisions* card shows counts per status, the latest ADRs and the proposed ones with *Review* and *Open register* (FR-202).
- 1c. User opens a story in the board drawer: the decisions that apply to it are listed with *via*; clicking one opens it as in step 4 (FR-204).
- 1d. A specification type has no files: its tab is greyed out with the reason and, where possible, the action that creates the files.
**Postconditions**: Nothing changes unless the user saved a new ADR; decisions stay accepted or rejected only by humans.
**Related Requirements**: FR-083, FR-193, FR-194, FR-195, FR-196, FR-200, FR-201, FR-202, FR-203, FR-204, NFR-044

## Coverage matrix (FR → UC)

Generated from each use case's *Related Requirements*.

| FR | UC | FR | UC | FR | UC |
|---|---|---|---|---|---|
| FR-001 | UC-001, UC-029 | FR-040 | UC-017, UC-024 | FR-079 | UC-030, UC-060 |
| FR-002 | UC-002, UC-029 | FR-041 | UC-002, UC-023, UC-024 | FR-080 | UC-031 |
| FR-003 | UC-003 | FR-042 | UC-017, UC-057 | FR-081 | UC-031 |
| FR-004 | UC-001, UC-002, UC-029 | FR-043 | UC-022 | FR-082 | UC-032, UC-040, UC-061 |
| FR-005 | UC-004 | FR-044 | UC-022 | FR-083 | UC-033, UC-063 |
| FR-006 | UC-005, UC-032 | FR-045 | UC-022, UC-046, UC-059 | FR-084 | UC-036 |
| FR-007 | UC-006, UC-030 | FR-046 | UC-022 | FR-085 | UC-034 |
| FR-008 | UC-006, UC-030 | FR-047 | UC-022, UC-058 | FR-086 | UC-034, UC-049 |
| FR-009 | UC-006 | FR-048 | UC-025, UC-028 | FR-087 | UC-034 |
| FR-010 | UC-006, UC-040 | FR-049 | UC-025, UC-026, UC-028 | FR-088 | UC-034 |
| FR-011 | UC-006 | FR-050 | UC-026 | FR-089 | UC-035 |
| FR-012 | UC-004, UC-007, UC-061, UC-062 | FR-051 | UC-020, UC-026, UC-028 | FR-090 | UC-034, UC-037 |
| FR-013 | UC-004, UC-006, UC-007, UC-031 | FR-052 | UC-026 | FR-091 | UC-035 |
| FR-014 | UC-005, UC-008, UC-032, UC-061 | FR-053 | UC-016, UC-026 | FR-092 | UC-035 |
| FR-015 | UC-011, UC-048 | FR-054 | UC-034, user_flows UF-00 | FR-093 | UC-040 |
| FR-016 | UC-006, UC-009 | FR-055 | UC-009, UC-022 | FR-094 | UC-040 |
| FR-017 | UC-008, UC-010, UC-031 | FR-056 | UC-019, UC-027 | FR-095 | UC-041, UC-042, UC-049 |
| FR-018 | UC-002, UC-004, UC-012 | FR-057 | UC-025 | FR-096 | UC-041 |
| FR-019 | UC-014, UC-056, UC-061 | FR-058 | UC-001, (install: technical) | FR-097 | UC-041 |
| FR-020 | UC-012, UC-014 | FR-059 | — (Later) | FR-098 | UC-036, UC-041 |
| FR-021 | UC-014, UC-015, UC-041, UC-056 | FR-060 | — (Later) | FR-099 | UC-017 |
| FR-022 | UC-015, UC-017, UC-036, UC-041, UC-056 | FR-061 | — (Later) | FR-100 | UC-042 |
| FR-023 | UC-012, UC-027, UC-035 | FR-062 | UC-013 | FR-101 | UC-034 |
| FR-024 | UC-017 | FR-063 | UC-006, UC-013 | FR-102 | UC-043 |
| FR-025 | UC-022 | FR-064 | UC-013, UC-036 | FR-103 | UC-043 |
| FR-026 | UC-023 | FR-065 | UC-015, UC-018, UC-041 | FR-104 | UC-043, UC-045 |
| FR-027 | UC-001, UC-015, UC-022, UC-023, UC-026 | FR-066 | UC-018 | FR-105 | UC-045 |
| FR-028 | UC-005, UC-017 | FR-067 | UC-016, UC-049 | FR-106 | UC-044 |
| FR-029 | UC-017 | FR-068 | UC-017 | FR-107 | UC-045 |
| FR-030 | UC-017 | FR-069 | UC-019, UC-021 | FR-108 | UC-045 |
| FR-031 | UC-019 | FR-070 | UC-017 | FR-109 | UC-045, UC-061 |
| FR-032 | UC-005, UC-020, UC-035 | FR-071 | UC-010 | FR-110 | UC-045, UC-046 |
| FR-033 | UC-020, UC-027, UC-034, UC-042, UC-057 | FR-072 | UC-039, UC-048 | FR-111 | UC-043, UC-047 |
| FR-034 | UC-021, UC-046 | FR-073 | UC-028 | FR-112 | UC-045, UC-048 |
| FR-035 | UC-023 | FR-074 | UC-028, UC-038 | FR-113 | UC-034 |
| FR-036 | UC-017, UC-058 | FR-075 | UC-028, UC-038, UF-08 | FR-114 | UC-004, UC-061 |
| FR-037 | UC-017 | FR-076 | UC-029 | FR-115 | UC-016, UC-049 |
| FR-038 | UC-016 | FR-077 | UC-029 | FR-116 | UC-012, UC-015, UC-017, UC-035, UC-039 |
| FR-039 | UC-015, UC-016 | FR-078 | UC-029 | FR-117 | UF-08 (Appearance), ui_design_concept.md §3 |
| FR-118 | UC-050 | | | | |
| FR-119 | UC-050 | | | | |
| FR-120 | UC-050 | | | | |
| FR-121 | UC-050 | | | | |
| FR-122 | UC-054 | | | | |
| FR-123 | UC-051, UC-056 | | | | |
| FR-124 | UC-051 | | | | |
| FR-125 | UC-051 | | | | |
| FR-126 | UC-051 | | | | |
| FR-127 | UC-051 | | | | |
| FR-128 | UC-051 | | | | |
| FR-129 | UC-052 | | | | |
| FR-130 | UC-052 | | | | |
| FR-131 | UC-052 | | | | |
| FR-132 | UC-052 | | | | |
| FR-133 | UC-053 | | | | |
| FR-134 | UC-053 | | | | |
| FR-135 | UC-034, UC-035 | | | | |
| FR-136 | UC-002, user_flows UF-25 | | | | |
| FR-137 | UC-055, UC-056 | | | | |
| FR-138 | UC-055, UC-056 | | | | |
| FR-139 | UC-055 | | | | |
| FR-140 | UC-056 | | | | |
| FR-141 | UC-056 | | | | |
| FR-142 | UC-056 | | | | |
| FR-143 | UC-056 | | | | |
| FR-144 | UC-059 | | | | |
| FR-145 | UC-055 | | | | |
| FR-146 | UC-057 | | | | |
| FR-147 | UC-057 | | | | |
| FR-148 | UC-057, UC-058, UC-059 | | | | |
| FR-149 | UC-051, UC-055 | | | | |
| FR-150 | UC-058 | | | | |
| FR-151 | UC-058 | | | | |
| FR-152 | UC-051, UC-056 | | | | |
| FR-153 | UC-060, UC-030 | | | | |
| FR-154 | UC-060 | | | | |
| FR-155 | UC-014, UC-060 | | | | |
| FR-156 | UC-060 | | | | |
| FR-157 | UC-014, UC-060 | | | | |
| FR-158 | UC-060 | | | | |
| FR-159 | UC-060 | | | | |
| FR-160 | UC-060 | | | | |
| FR-161 | UC-060 | | | | |
| FR-162 | UC-014, UC-060 | | | | |
| FR-163 | UC-060 | | | | |
| FR-164 | UC-060 | | | | |
| FR-165 | UC-014, UC-060 | | | | |
| FR-166 | UC-010, UC-060 | | | | |
| FR-167 | UC-060 | | | | |
| FR-168 | UC-060 | | | | |
| FR-169 | UC-014, UC-060 | | | | |
| FR-170 | UC-060 | | | | |
| FR-171 | UC-060 | | | | |
| FR-172 | UC-017, UC-060 | | | | |
| FR-173 | UC-017 | | | | |
| FR-174 | UC-014, UC-060 | | | | |
| FR-175 | UC-060 | | | | |
| FR-176 | UC-061 | | | | |
| FR-177 | UC-061, UC-062 | | | | |
| FR-178 | UC-061 | | | | |
| FR-179 | UC-061 | | | | |
| FR-180 | UC-061 | | | | |
| FR-181 | UC-061 | | | | |
| FR-182 | UC-061 | | | | |
| FR-183 | UC-061, UC-062 | | | | |
| FR-184 | UC-062 | | | | |
| FR-185 | UC-062 | | | | |
| FR-186 | UC-062 | | | | |
| FR-187 | UC-062 | | | | |
| FR-188 | UF-00 (shell), ui_design_concept.md §2.1, §8.10 | | | | |
| FR-189 | UC-062 | | | | |
| FR-190 | UC-062 | | | | |
| FR-191 | UC-062 | | | | |
| FR-192 | UC-062 | | | | |
| FR-193 | UC-062, UC-063 | | | | |
| FR-194 | UC-063 | | | | |
| FR-195 | UC-063 | | | | |
| FR-196 | UC-063 | | | | |
| FR-197 | UF-31 (Settings), ui_design_concept.md §8.11 | | | | |
| FR-198 | UF-31 (Chat), ui_design_concept.md §8.11 | | | | |
| FR-199 | UF-31 (Setup wizard), ui_design_concept.md §8.11 | | | | |
| FR-200 | UC-063 | | | | |
| FR-201 | UC-063 | | | | |
| FR-202 | UC-063 | | | | |
| FR-203 | UC-063 | | | | |
| FR-204 | UC-063 | | | | |
