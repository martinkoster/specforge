# SpecForge — Functional Requirements

**Source:** `spec/01_intent/intent.md` v0.2 incl. §13 Clarified decisions (D1–D47)  
**Last updated:** 2026-12-15

Each requirement has a **Release** (R1 = MVP per intent §8, R2, R3, Later) and a MoSCoW **Priority** within that release. Capabilities deferred beyond the planned releases are listed as *Won't Have (MVP)* with Release *Later* so they stay traceable. The release overview is in `requirements_summary.md`.

---

## 1. Project and workspace management

### FR-001: Create a project linked to a local workspace
**Description**: The user can create a project by giving it a name and selecting (or creating) a local folder as its workspace. The workspace holds source code, specifications, configuration, and generated artifacts. New projects are created through the start wizard (FR-076, FR-078; adoption of existing code FR-079).
**Source**: §5.1 "Each project is associated with a local workspace containing source code, specifications, configurations, and generated artifacts."; §8 "create a project"; D14.
**Priority**: Must Have
**Release**: R1
**Acceptance**: After creating a project with a chosen folder, the project appears in the project list, the folder contains the SpecForge specification structure (e.g. `spec/`), and the project can be opened.

### FR-002: Reopen projects with full state across restarts
**Description**: Projects, their artifacts, Kanban state, execution history, and logs are persisted and restored when the application is restarted.
**Source**: §5.1 "Projects must be reopenable across application restarts without losing planning or execution state."; §8 "persistent project state".
**Priority**: Must Have
**Release**: R1
**Acceptance**: Create a project, generate artifacts, move stories, complete a run; quit and relaunch SpecForge; all artifacts, story states, run records and logs are shown unchanged.

### FR-003: Manage multiple projects
**Description**: The user can list, switch between, rename and remove (unlink, without deleting files) multiple projects.
**Source**: §5.1 "SpecForge shall support creating and managing multiple software projects."; D14 (recent projects in the start wizard).
**Priority**: Must Have
**Release**: R1
**Acceptance**: With two projects registered, the user can switch between them and each shows its own artifacts and board; removing a project leaves its workspace folder untouched.

### FR-004: Detect workspace version-control mode
**Description**: On project creation and opening, SpecForge detects whether the workspace is a Git repository and records the project as *git mode* or *non-git mode*. In non-git mode the UI displays a persistent notice that agent runs are not isolated (see FR-039).
**Source**: D6 "Git is optional … must clearly warn the user that runs are not isolated."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Opening a git repo shows git mode with the current branch; opening a plain folder shows non-git mode and a visible isolation warning.

---

## 2. Intent management

### FR-005: Create and edit intents
**Description**: The user can create, edit and save natural-language intents as Markdown files in the workspace. An intent may describe a new application, a feature, or a change to existing software.
**Source**: §5.2 "Users shall be able to create, edit, and refine natural-language intents. Intents may describe an entirely new application, a feature, or a change to existing software."
**Priority**: Must Have
**Release**: R1
**Acceptance**: The user enters the MVP acceptance intent (§8) in the editor, saves it, and the text is stored as a Markdown file under `spec/01_intent/`.

### FR-006: AI-assisted intent clarification
**Description**: On request, SpecForge runs the configured agent (via the agent adapter, FR-028) to analyse the intent and return clarification questions, identified ambiguities, proposed alternatives, and assumptions. The user answers in the UI; answers and agreed assumptions are recorded with the intent. Multi-turn clarification continues the same agent session.
**Source**: §5.2 "The AI shall be able to ask clarification questions, identify ambiguities, propose alternatives, and document assumptions before generating specifications."; D1.
**Priority**: Must Have
**Release**: R1
**Acceptance**: For an ambiguous intent the agent returns at least one question; after the user answers, the answers and assumptions appear in the intent's Markdown and are used as input for requirements generation.

---

## 3. Specification-driven development

### FR-007: Generate requirements from the intent
**Description**: SpecForge generates functional and non-functional requirements and constraints from the intent by running the configured agent through the agent adapter, writing Markdown files to `spec/02_requirements/`.
**Source**: §4.2, §5.3 "Requirements"; D1 "Use the same vendor-neutral agent adapter … SpecForge does not call model APIs directly."
**Priority**: Must Have
**Release**: R1
**Acceptance**: From the MVP acceptance intent, a generation run produces requirement files with uniquely identified requirements; no direct model-API call is made by SpecForge (verifiable by network/process inspection: only the agent CLI is invoked).

### FR-008: Generate the design
**Description**: SpecForge generates a design (solution architecture, components, interfaces, data models) from intent and requirements via the agent adapter and stores it as Markdown in `spec/03_design/`.
**Source**: §4.2, §5.3 "Design — Solution architecture, components, interfaces, and data models".
**Priority**: Must Have
**Release**: R1
**Acceptance**: A design generation run produces Markdown files covering architecture, components, interfaces and data model, each referencing the requirement IDs it addresses.

### FR-009: Generate and record architecture decision records
**Description**: The design generation identifies important architecture decisions and records each as an ADR (context, decision, alternatives, consequences) in Markdown.
**Source**: §5.3 "ADRs — Important architecture decisions and rationale"; Goal 2.
**Priority**: Should Have
**Release**: R1
**Acceptance**: A generated design contains at least one ADR file with context, decision, alternatives and consequences sections.

### FR-010: Generate user stories with acceptance criteria
**Description**: SpecForge generates implementable user stories from the approved requirements and design via the agent adapter. Each story is a Markdown file with a unique ID, description, acceptance criteria, links to source requirements/design, proposed dependencies (FR-063), and status in front-matter. New stories start in *Backlog*.
**Source**: §4.3 "AI creates reviewable, testable user stories."; §5.3 "User stories"; D2; D11.
**Priority**: Must Have
**Release**: R1
**Acceptance**: From the MVP acceptance scenario, a set of stories is generated; each has an ID, ≥1 acceptance criterion, ≥1 requirement link, and `status: backlog`; all appear in the Backlog column.

### FR-011: Generate test concepts
**Description**: SpecForge can generate test concepts (validation scenarios and expected outcomes) linked to requirements and stories.
**Source**: §5.3 "Test concepts — Validation scenarios and expected outcomes".
**Priority**: Should Have
**Release**: R2
**Acceptance**: A test-concept generation produces Markdown scenarios, each referencing at least one requirement or story ID.

### FR-012: View and edit all artifacts in the application
**Description**: All artifacts (intent, requirements, design, ADRs, stories, test concepts) can be viewed with rendered Markdown and edited in the application. Changes are saved to the workspace files.
**Source**: §5.3 "All artifacts shall be editable, versionable, and stored in human-readable formats, preferably Markdown."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Editing a requirement in SpecForge and saving changes the corresponding Markdown file on disk; the file remains readable in any text editor.

### FR-013: Human approval of generated artifacts
**Description**: AI-generated or AI-modified artifacts are marked *Draft* until a human explicitly approves them. Downstream generation (design from requirements, stories from design) uses approved artifacts by default and warns when inputs are still Draft.
**Source**: §4 "AI-generated artifacts must never automatically become approved requirements or implementation work without an appropriate human-controlled transition."; Goal 10.
**Priority**: Must Have
**Release**: R1
**Acceptance**: After generation, artifacts show status *Draft*; only a user action changes them to *Approved*; starting story generation with draft design shows a warning requiring confirmation.

### FR-014: Iterative refinement of artifacts
**Description**: The user can request AI regeneration or refinement of an artifact (or part of it) with free-text instructions; the result is presented as a change the user can accept or discard before it overwrites the file.
**Source**: §4 "Each stage must allow human review, refinement, and iteration."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Requesting "add a password-reset requirement" produces a proposed change shown as a diff; discarding leaves the file unchanged, accepting writes it and sets the artifact to Draft.

### FR-015: Artifact versioning
**Description**: Artifact changes are versioned. In git mode this uses the repository history; in non-git mode SpecForge keeps local revision snapshots. The user can view an artifact's history and compare revisions.
**Source**: §5.3 "editable, versionable"; D6.
**Priority**: Should Have
**Release**: R2
**Acceptance**: After two edits to a requirements file, its history shows both revisions and a diff between them, in both git and non-git mode.

### FR-016: Traceability between artifacts
**Description**: Every artifact element carries a stable ID (e.g. FR-001, US-001). SpecForge maintains links intent → requirements → design/ADRs → stories → execution runs → changed files/tests, and can show these links in both directions.
**Source**: Goal 9 "Maintain traceability from original intent through specifications and stories to implemented code and tests."; §5.3 "maintain relationships between artifacts".
**Priority**: Must Have
**Release**: R1
**Acceptance**: From a requirement the user can navigate to all linked stories and their runs; from a run, back to its story and requirements.

### FR-017: Downstream impact analysis
**Description**: When an artifact changes, SpecForge identifies linked downstream artifacts and flags them as *Potentially impacted* until a human reviews and clears the flag.
**Source**: §5.3 "identify potentially impacted downstream artifacts when specifications change."
**Priority**: Should Have
**Release**: R2
**Acceptance**: In a sample project, editing requirement REQ-3 flags all stories linked to REQ-3 as potentially impacted; clearing the flag on a story removes it.

### FR-018: Detect and reconcile external edits
**Description**: SpecForge watches workspace artifacts and detects changes made outside the application (text editor, git checkout, agent). It reloads changed files, re-parses IDs, links and story status, and alerts the user if an open unsaved editor conflicts with an external change.
**Source**: D2 "SpecForge must detect and reconcile external edits to Markdown artifacts."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Changing a story's `status` front-matter in an external editor moves the card on the board within 2 s; editing a file open with unsaved changes in SpecForge shows a conflict prompt.

---

## 4. Kanban-based execution

### FR-019: Kanban board with five states
**Description**: The project has a Kanban board with columns *Backlog*, *Ready*, *In Progress*, *Review*, *Done*, showing each story as a card with ID, title, execution indicator, and dependency indicators (FR-064). Queued stories (FR-065) are shown in *In Progress* with a distinct *Queued* sub-state. From R4 the columns between *Ready* and *Review* are the work stages of the project pipeline (FR-137, FR-143); the five columns above are the *Classic* pipeline (FR-138).
**Source**: §5.4 table of states; §4.4.
**Priority**: Must Have
**Release**: R1
**Acceptance**: All stories appear in the column matching their `status` front-matter; the five columns are present in this order.

### FR-020: Persist story status in story files
**Description**: A story's board state is stored in its Markdown front-matter in the workspace; card order and other UI-only state are stored in the local database.
**Source**: D2.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Moving a card to Ready changes `status: ready` in the story file; card order survives an app restart.

### FR-021: Enforce allowed state transitions
**Description**: The board enforces the following transitions:

| From | To | Initiated by |
|---|---|---|
| Backlog | Ready | Human (approval) |
| Ready | Backlog | Human |
| Ready | In Progress | Human only — starts execution or queues the story (FR-022, FR-065) |
| In Progress (Queued) | In Progress (Running) | System, when blocking predecessors are Done and a run slot is free (FR-066) |
| In Progress | Review | System, when a run completes (FR-024) |
| In Progress | Ready | Human, by cancelling the run or removing the story from the queue (FR-034, FR-065) |
| Review | Done | Human, by approving (FR-044) |
| Review | In Progress | Human, by requesting corrections (FR-045) |
| Review | Ready | Human, by rejecting (FR-046) |

Any other transition is rejected with an explanation. Backlog → Ready requires the story file to be *Approved* (FR-013); this is the only story approval — there is no separate approval step.

**Execution sub-states within *In Progress*** (DB-only, shown on the card):

| Sub-state | Meaning | Exits |
|---|---|---|
| Queued (reason: dependency / slot / workspace) | Authorised, waiting to start (FR-065, FR-116) | → Preparing (system, FR-066); → Ready (human: remove from queue) |
| Blocked (conflict) | Predecessor branches conflict when building the stacked base (FR-067) | → Queued (human: *Re-check* after resolving); → Ready (human) |
| Preparing | Execution space being created | → Running (system); → Failed (system) |
| Running | Agent working | → Awaiting permission; → Review (system: completed); → Failed (system); → Ready (human: cancel, FR-034) |
| Awaiting permission | Run paused for a human decision (FR-032) | → Running (decision); → Ready (human: cancel) |
| Failed | Run could not complete (agent error, timeout, agent crash) | → Queued (human: Retry / Resume, via Scheduler, FR-035); → Ready (human: discard) |
| Interrupted | Run stopped by app close/crash (FR-041) | same as Failed |

Correction rounds (FR-045) re-enter *In Progress* via the Scheduler (Queued → Preparing → Running) in the same execution space. From R4 *In Progress* stands for the work stages of the project pipeline (FR-137): the rows *Ready → In Progress* and *In Progress → Review* apply to the first and last stage, transitions between stages follow their gates (FR-142), *Review → In Progress* returns to a chosen stage (FR-144), and the sub-states apply per stage, extended by *Awaiting answer* (a blocking agent question, FR-146; exits like *Awaiting permission*).
**Source**: §5.4; §4.4; D5; D11.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Dragging a card from Backlog directly to In Progress is refused with a message; each permitted transition succeeds only via its designated initiator.

### FR-022: Start execution when a story is moved to In Progress
**Description**: When a human moves a story from *Ready* to *In Progress*, SpecForge starts a background run of the configured coding agent for that story in the project workspace (git: dedicated branch/worktree; non-git: workspace directly) — provided all blocking predecessors are *Done* and a run slot is free (FR-027). Otherwise the story is queued (FR-065). From R4 the move starts the first work stage of the project pipeline with the skill of that transition (FR-140, FR-141).
**Source**: §5.4 "Moving a story from Ready to In Progress shall initiate execution through the configured AI coding agent."; Goal 4; §8; D10; D11.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Dragging a Ready story without open blocking dependencies to In Progress, with a free run slot, creates a run record and starts the agent process within 5 s, without any manual CLI invocation.

### FR-023: Agents cannot initiate implementation work
**Description**: No agent output, tool call or result can move a story into *In Progress* or start a new implementation run. Agents may only write *recommendations* (e.g. "US-004 is ready"), which are shown to the user as suggestions.
**Source**: §5.4 "Agents may recommend transitions but shall not autonomously initiate new implementation work by moving stories into progress."; core principle.
**Priority**: Must Have (prohibition and display of recommendations — FR-068, FR-086 and FR-092 rely on recommendation cards)
**Release**: R1
**Acceptance**: An agent run that edits another story's front-matter to `status: in_progress` does not start a run; SpecForge reverts or flags the change and shows it to the user.

### FR-024: Move completed runs to Review
**Description**: When a run finishes (successfully or with failed tests), the story moves to *Review* and the run's result is attached. A run that fails to execute (crash, timeout, agent error) keeps the story in *In Progress* with sub-state *Failed* (FR-021) and frees its run slot.
**Source**: §8 "move completed implementations into a human review state."; §4.5–4.6.
**Priority**: Must Have
**Release**: R1
**Acceptance**: A successfully completed run moves the card to Review automatically; a run killed by timeout leaves the card in In Progress marked Failed.

### FR-025: Never mark a story Done automatically
**Description**: Only an explicit human approval moves a story to *Done*, regardless of the agent's reported outcome.
**Source**: §5.6 "An agent reporting success must not automatically mark a story as Done."
**Priority**: Must Have
**Release**: R1
**Acceptance**: A run reporting full success leaves the story in Review until the user approves.

### FR-026: Visible failed and interrupted runs with recovery actions
**Description**: Failed, cancelled, and interrupted runs are visibly marked on the card and in the execution view, keep their logs, and offer *Retry*, *Resume* (where the agent supports session resume), and *Cancel/Discard* actions.
**Source**: §5.4 "Failed or interrupted executions must remain visible and support retry, cancellation, and recovery."; D8.
**Priority**: Must Have
**Release**: R1
**Acceptance**: A failed run shows a failure badge on the card; Retry starts a new run for the same story; the previous run's log remains accessible.

### FR-027: Parallel implementation runs with a configurable limit
**Description**: Multiple stories can be implemented in parallel, each by its own agent run (separate agent process, session, branch and worktree). The maximum number of concurrently running implementation runs is configurable per project (default 3). Stories moved to *In Progress* beyond the limit are queued (FR-065). In non-git mode the limit is forced to 1 and the settings explain that parallel execution requires Git (D12). **Slot rules**: implementation, correction, retry and resume runs count toward the limit and are all started by the Scheduler (corrections and resumes before new stories, then FIFO by authorisation time); runs that are Failed, Interrupted or Cancelled free their slot; specification, chat, quality-check, impact, feature-review, analysis, decision-option and connection-test runs do not count toward the limit (in non-git mode FR-116 applies).
**Source**: D10; D12; §5.7 "concurrency limits".
**Priority**: Must Have
**Release**: R1
**Acceptance**: With the default limit of 3, moving 4 independent Ready stories to In Progress starts 3 runs concurrently in 3 separate worktrees and queues the 4th, which starts automatically when one run finishes; in a non-git project the limit field is fixed at 1 with an explanation.

---

## 5. Agent orchestration

### FR-028: Vendor-neutral agent adapter interface
**Description**: All agent interaction goes through an adapter interface independent of any vendor, covering at least: capability discovery, start run (prompt, working directory, configuration), stream events (output, progress, tool use), permission requests and responses, cancel, resume session, and structured final result. Both specification-generation runs and implementation runs use this interface.
**Source**: §5.5 "vendor-independent agent abstraction that separates the application workflow from the specific coding tool."; Goal 5; D1; D7.
**Priority**: Must Have
**Release**: R1
**Acceptance**: The core application code contains no references to Claude-Code-specific commands or formats outside the Claude Code adapter module; a test/mock adapter can drive the full workflow.

### FR-029: Claude Code adapter
**Description**: SpecForge provides an adapter that runs the locally installed Claude Code CLI in non-interactive mode, maps its streamed output to adapter events, relays its permission requests, supports cancellation and session resume, and extracts the structured result.
**Source**: §5.5 "Initially, Claude Code shall be supported through its locally installed CLI."; §8.
**Priority**: Must Have
**Release**: R1
**Acceptance**: With Claude Code installed, the MVP acceptance scenario (§8) runs end-to-end through this adapter.

### FR-030: Background execution
**Description**: Runs execute in background processes. While a run is active the user can navigate and use all other parts of the application.
**Source**: §5.5 "Agent execution shall run in the background"; Goal 7; §6.
**Priority**: Must Have
**Release**: R1
**Acceptance**: During an active run the user can open and edit artifacts, browse the board, and change settings without blocking (see NFR-001).

### FR-031: Live execution view
**Description**: An execution view shows, for each run, the live streamed output, current status (preparing, running, awaiting approval, completed, completed without result, failed, cancelled, interrupted; queued stories are shown via their queue entry), elapsed time, tool activity, and files touched so far.
**Source**: §5.5 "streamed output and execution status available through the UI"; Goal 8; §8 "display execution output, track status".
**Priority**: Must Have
**Release**: R1
**Acceptance**: While a run is active, new agent output appears in the view within 1 s of being emitted (NFR-002), and the status updates on state changes.

### FR-032: Interactive permission relay
**Description**: When a running agent requests permission for an action (e.g. running a shell command, editing a file, network access), SpecForge pauses that run (other runs continue), shows the request (story ID, run, tool, arguments, working directory) to the user, and forwards the user's *Allow* or *Deny* decision to the agent. Denials are reported back to the agent and logged.
**Source**: D3 "permission requests from a running agent are surfaced in the SpecForge UI for live human approval or denial."; §7 "Secure by default"; Goal 10.
**Priority**: Must Have
**Release**: R1
**Acceptance**: When the agent attempts to run a shell command, a permission prompt appears in SpecForge; choosing Deny prevents the command and the agent receives a denial; both decisions are recorded in the run log.

### FR-033: Pending-decisions queue and notifications
**Description**: SpecForge shows a global, always-visible indicator and list of pending human decisions (permission requests, stories in Review, failed runs, queue blockages such as conflicts in stacked branches), grouped by story/run when several runs are active. New permission requests raise an in-app notification and, if the window is not focused, an OS notification. From R4 the queue also holds the agents' open questions as batched question cards (FR-147).
**Source**: D3 "the UI needs a pending-approvals queue and clear notifications."; §6 "clear feedback about … pending human decisions".
**Priority**: Must Have
**Release**: R1
**Acceptance**: With the window minimised, a permission request triggers an OS notification; the pending-decisions counter shows the number of open items from any screen.

### FR-034: Cancel a run
**Description**: The user can cancel an active run. The agent process (and child processes) is terminated, the run is marked *Cancelled* with logs preserved, and the story returns to *Ready*.
**Source**: §5.4 "support retry, cancellation, and recovery".
**Priority**: Must Have
**Release**: R1
**Acceptance**: Cancelling a running run terminates the agent process tree within 10 s; the story appears in Ready and the run in history as Cancelled.

### FR-035: Retry a run
**Description**: For a failed, cancelled, interrupted or rejected story, the user can start a new run (fresh session). In git mode the user chooses to reuse the existing branch or start from a fresh branch off the base branch.
**Source**: §5.4 "support retry"; D5 "a retry starts a fresh run."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Retrying a failed story creates a new run record linked to the same story; prior runs remain in its history.

### FR-036: Structured run result
**Description**: Implementation runs instruct the agent to finish with a structured result conforming to a SpecForge-defined schema (at least: outcome, summary, tests run/passed/failed, coverage if available, changed files, open issues). SpecForge validates and stores it; if missing or invalid, the run is shown as completed with *result unavailable* and the raw log remains the reference. From R3 the result also carries the definition-of-done item reports (FR-129). From R4 the result also carries the run's decisions with cited skill rules (FR-150), its assumptions (FR-148) and, for planning stages, the plan (FR-141).
**Source**: D7; §5.6 "present the generated changes and available test results."
**Priority**: Must Have
**Release**: R1
**Acceptance**: A completed run shows tests passed/failed counts from the parsed result; a run whose output lacks a valid result shows "result unavailable" without crashing.

### FR-037: Assemble agent context for a story
**Description**: For an implementation run, SpecForge builds the agent prompt from the story (incl. acceptance criteria), linked requirements, design and ADRs, project instructions and conventions (FR-050), dependency context (FR-068), and the result-schema instruction (FR-036).
**Source**: §10 "Claude Code should be guided by explicit requirements, architectural decisions, and testable acceptance criteria."; §5.5 "project instructions".
**Priority**: Must Have
**Release**: R1
**Acceptance**: The run detail shows the assembled prompt/context, which includes the story's acceptance criteria and the IDs of linked requirements.

### FR-038: Isolated branch/worktree per run (git mode)
**Description**: In git mode each story run executes in a dedicated branch and Git worktree created from the configured base branch — or, for stories with unmerged blocking predecessors, from the predecessor branch(es) (FR-067) — leaving the user's main working copy and other runs' worktrees untouched. Branch naming includes the story ID.
**Source**: §5.6 "Implementation should occur in an isolated Git branch or worktree where practical"; D6.
**Priority**: Must Have
**Release**: R1
**Acceptance**: During a run, files in the main working copy are unchanged; a branch such as `specforge/US-003` and a worktree exist; the run's changes are commits/changes on that branch only.

### FR-039: Pre-run snapshot and warning (non-git mode)
**Description**: In non-git mode, before a run starts SpecForge shows an explicit warning that the agent will modify the workspace directly and requires confirmation; it then snapshots the workspace files (respecting configurable exclusions) so that diffs can be computed and the pre-run state can be restored on rejection.
**Source**: D6 "For non-git workspaces SpecForge must snapshot files before a run to compute diffs, and must clearly warn the user that runs are not isolated."
**Priority**: Must Have
**Release**: R1
**Acceptance**: In a non-git project, starting a run shows the warning; after the run, Review shows a correct diff against the snapshot; restoring the snapshot returns all tracked files to their pre-run content.

### FR-040: Persist run records
**Description**: Each run is stored in the local database with: run ID, story ID, type (spec generation / implementation), adapter and configuration used, agent session ID, branch/worktree or snapshot reference, status history with timestamps, full log, permission decisions, and structured result. State is written continuously during the run.
**Source**: D2; D5 "Agent session identifiers must be persisted per run."; D8 "Run state must be persisted continuously."; Goal 9.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Killing the SpecForge process mid-run and restarting shows the run with the log output received up to at most 1 s before the kill (NFR-015).

### FR-041: Handle application close and crash during a run
**Description**: Closing SpecForge while a run is active shows a warning naming the active run; on confirmation the agent process tree is terminated and the run marked *Interrupted*. On startup, runs left in an active state (e.g. after a crash) are marked *Interrupted* and any orphaned agent processes started by SpecForge are terminated. The user can retry, resume (session resume), or cancel interrupted runs.
**Source**: D8.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Closing during a run shows the warning; after confirming and relaunching, the run shows *Interrupted* with its log and the Retry/Resume/Cancel actions; no agent process from the previous session is still running.

### FR-042: Run timeouts
**Description**: Each run is subject to a configurable maximum duration and maximum idle time (no output). Exceeding either terminates the run and marks it *Failed (timeout)*. Time spent awaiting a human permission decision pauses both the idle timeout and the maximum-duration timeout. Permission prompts themselves have no timeout; dismissal or shutdown counts as deny (NFR-007). From R4 the same applies to time spent awaiting an answer to a blocking agent question (FR-146).
**Source**: §5.7 "Execution timeouts".
**Priority**: Must Have
**Release**: R1
**Acceptance**: With a 1-minute maximum duration configured, a longer run is terminated after ~1 minute and shows Failed (timeout).

---

## 6. Human review and quality control

### FR-043: Review changed files and diffs
**Description**: For a story in Review, SpecForge lists all files added, modified and deleted by the run and shows a side-by-side or unified diff per file (git: branch vs. the commit it was created from — base branch or stacked predecessor state — so only the story's own changes are shown; non-git: workspace vs. snapshot).
**Source**: §5.6 "inspect modified files, review diffs"; §4.6; §8.
**Priority**: Must Have
**Release**: R1
**Acceptance**: For a run that modified 3 files and added 1, the review view lists exactly these 4 files and shows correct diffs for each.

### FR-044: Approve an implementation
**Description**: The user can approve a story in Review, which moves it to *Done*, records the approval (timestamp), and — in git mode — shows the branch name and base branch with instructions for manual merge, including the required merge order for stacked branches (predecessors first). SpecForge does not merge. Approval may unblock queued dependent stories (FR-066).
**Source**: §5.6 "approve the result"; D4 "The user merges manually."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Approving moves the card to Done; the story detail shows the branch to merge; the base branch is unchanged by SpecForge.

### FR-045: Request corrections
**Description**: The user can request corrections by entering feedback. The story returns to *In Progress* and the agent resumes the same session on the same branch/worktree with the feedback as input. The correction round is recorded as part of the story's run history. From R4 the user chooses the pipeline stage the story returns to (FR-144).
**Source**: §5.6 "request corrections"; D5.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Submitting feedback restarts the agent with the stored session ID; the new output appears in the same run thread; on completion the story returns to Review with an updated diff.

### FR-046: Reject an implementation
**Description**: The user can reject a story in Review with an optional reason. The story returns to *Ready*. In git mode the branch is retained and marked *rejected*; in non-git mode the user is offered to restore the pre-run snapshot.
**Source**: §5.6 "reject the implementation"; D5; D6.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Rejecting moves the card to Ready, the run history shows *Rejected* with the reason, and the branch still exists (git mode).

### FR-047: Show execution results in review
**Description**: The review view shows the structured result (FR-036): outcome, summary, test counts, coverage, open issues; plus access to the full log and permission decisions. From R4 the review adds the stage timeline with decision logs, questions and assumptions (FR-151).
**Source**: §5.6 "present the generated changes and available test results"; Success criterion 6.
**Priority**: Must Have
**Release**: R1
**Acceptance**: The review view shows tests passed/failed and the agent's summary for a completed run.

---

## 7. Configuration

### FR-048: Configure agent runtime executables
**Description**: In a graphical settings screen the user can configure installed agent runtimes. For Claude Code, SpecForge auto-detects the executable on PATH and common install locations on each OS, lets the user override the path, and verifies it (e.g. version check).
**Source**: §5.7 "Installed agent runtimes and executable paths."; §8 "basic configuration of the Claude Code executable".
**Priority**: Must Have
**Release**: R1
**Acceptance**: On a machine with Claude Code installed, settings show the detected path and version; entering an invalid path shows a validation error.

### FR-049: Configure agent execution settings
**Description**: Per runtime (global default) and per project (override), the user can configure: model (where supported), execution parameters, permitted/pre-denied tools, and environment variables. Available options are taken from the adapter's capability discovery.
**Source**: §5.5 "Agent configurations shall support selection of the runtime, model where supported, execution parameters, project instructions, permitted tools, and relevant environment settings."; Goal 6.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Selecting a different model in project settings causes the next run to be started with that model (visible in the run record's configuration).

### FR-050: Project instructions and reusable conventions
**Description**: The user can maintain project-specific instructions and reusable development conventions (e.g. coding standards, test requirements) that are included in every agent run's context for that project.
**Source**: §5.7 "Project instructions and reusable development conventions."; Goal 6.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Adding "Use TypeScript strict mode" to project instructions makes it appear in the assembled context of the next run (FR-037).

### FR-051: Approval policies
**Description**: The user can define global default permission rules (set in the first-start setup, FR-073) and per-project rules (e.g. always allow file edits inside the worktree, always allow `npm test`, always deny network commands). New projects inherit the global defaults; project rules can extend or override them, and the effective rule set shows each rule's origin (global / project). Requests matching an *allow* or *deny* rule are decided automatically and logged; all others are relayed interactively (FR-032). The default policy relays every request. From a permission prompt the user can choose "allow always for this project", creating a rule. New projects show suggested rules (e.g. file edits inside the run's worktree, detected test/build commands) that the user can enable with one click; none are enabled by default (ADR-013).
**Source**: §5.7 "Execution permissions and approval policies."; D3; D13 "which tools shall be accepted without prior approval".
**Priority**: Must Have (raised from Should Have by D13)
**Release**: R1
**Acceptance**: After creating an allow rule for `npm test`, the next run executes `npm test` without a prompt and the log shows "auto-allowed by rule".

### FR-052: Execution and logging preferences
**Description**: The user can configure run timeouts (FR-042), the concurrency limit (FR-027, default 3; fixed at 1 in non-git mode), log retention, and log verbosity.
**Source**: §5.7 "Execution timeouts, concurrency limits, and logging preferences."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Changing log retention to 7 days removes logs older than 7 days at next startup; changed timeouts apply to the next run.

### FR-053: Configure workspace and repository settings
**Description**: Per project the user can view and change the workspace path, the base branch for runs (git mode), branch naming pattern, worktree location, and snapshot exclusions (non-git mode).
**Source**: §5.7 "Project workspaces and Git repositories."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Changing the base branch to `develop` makes the next run's branch start from `develop`.

---

## 8. User experience

### FR-054: Primary navigation
**Description**: The main navigation exposes Dashboard (project home, FR-085), Projects, Intents, Specifications, Kanban, Agent executions, and Settings. The Kanban entry is disabled until at least one user story exists (FR-088). From R3 the navigation also contains *Chat* (project chat, FR-089, FR-135) between Agent executions and Settings.
**Source**: §6 "The primary navigation shall expose a project dashboard, projects, intents, specifications, Kanban, agent execution, and settings."; D16.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Each of the seven areas is reachable with one click from any screen (Kanban once stories exist).

### FR-055: Cross-navigation between story, specification, execution and code
**Description**: From a story the user can open its linked requirements/design, its runs, and the changed files; from a run, its story and changed files; from a changed file, the diff and the file in the user's default editor/IDE.
**Source**: §6 "Users should be able to move naturally between a story, its underlying specification, the associated agent execution, and the resulting source code."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Starting from a Done story, the user reaches a linked requirement, the run log, and a changed file's diff, each with one click.

### FR-056: Activity and status feedback
**Description**: SpecForge shows clear status for agent activity (running/waiting/idle), errors (with actionable messages), and completed work, including a run-completion notification.
**Source**: §6 "clear feedback about agent activity, pending human decisions, errors, and completed work."; Goal 8.
**Priority**: Must Have
**Release**: R1
**Acceptance**: When a run completes, an in-app notification appears and the card's indicator changes; when the agent executable is missing, the error message names the problem and links to settings.

### FR-057: Show execution boundaries
**Description**: SpecForge displays, per agent runtime, what leaves the machine (e.g. "Claude Code sends prompts and code to its configured AI provider") and which provider/model a run used, as far as the adapter can report it.
**Source**: §7 "SpecForge shall make these dependencies and execution boundaries understandable to users."
**Priority**: Should Have
**Release**: R2
**Acceptance**: The settings page for Claude Code and every run record show the external-provider notice and the model used.

### FR-058: Install and launch as a desktop application
**Description**: SpecForge is distributed as an installable desktop application for Windows, macOS and Linux and is launched like any native application.
**Source**: §8 "a locally installable desktop application"; D9.
**Priority**: Must Have
**Release**: R1
**Acceptance**: On a clean machine of each OS, the installer installs SpecForge and it launches to the project screen.

---

## 9. Story dependencies and parallel execution

### FR-062: Story dependency model
**Description**: A story can declare dependencies on other stories of two types: **blocking** (`depends_on`: the story must not start before the predecessor is *Done*) and **related** (`related_to`: non-blocking; the stories touch overlapping areas and may run in parallel). Dependencies are stored in the story's front-matter (D2) and are part of the traceability graph (FR-016).
**Source**: D11 "Stories can declare blocking ('strong') dependencies and non-blocking ('related') dependencies."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Adding `depends_on: [US-002]` to US-005 in the UI writes it to US-005's front-matter; editing the front-matter externally updates the dependency in the UI (FR-018).

### FR-063: Propose, edit and validate dependencies
**Description**: During story generation (FR-010) the agent proposes blocking and related dependencies with a short rationale; they are Draft until the human approves the stories (FR-013). The user can add, change and remove dependencies in the story view and directly on the board. SpecForge rejects dependency cycles and references to unknown stories, naming the stories involved.
**Source**: D11 "requires dependency cycle detection"; §4 "AI-generated artifacts must never automatically become approved … without an appropriate human-controlled transition."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Generated stories contain proposed dependencies with rationale; trying to add US-001 → US-003 when US-003 → US-001 already exists is refused with a message naming the cycle.

### FR-064: Visualise dependencies on the Kanban board
**Description**: Cards show dependency indicators: a *Blocked by n* badge with the open blocking predecessors, a *Blocks n* badge, and a *Related* marker. Selecting or hovering a card highlights its predecessors and successors on the board and draws connecting lines. A dependency graph view shows all stories and dependencies with their current state, with blocking chains distinguishable from related links.
**Source**: D11 "Dependencies are visualised on the Kanban board"; user request "it must be visualized in the Kanban board".
**Priority**: Must Have (badges, highlighting) / Should Have (graph view)
**Release**: R1
**Acceptance**: A story depending on an unfinished story shows *Blocked by 1 (US-002)*; selecting it highlights US-002; once US-002 is Done the badge disappears.

### FR-065: Queue stories with unmet blocking dependencies
**Description**: When a human moves a story to *In Progress* and any blocking predecessor is not *Done*, or no run slot is free, the story enters the *Queued* sub-state instead of starting. The card shows the reason (e.g. "Waiting for US-002 (Review)", "Waiting for free run slot (3/3)"). Before queuing, SpecForge warns if a predecessor is not itself in progress (Backlog/Ready), as the story would otherwise wait indefinitely. The user can remove a story from the queue (back to *Ready*). If a predecessor is rejected or cancelled, queued dependents stay queued and the user is notified.
**Source**: D11 "A story moved to In Progress whose blocking predecessors are not yet Done is queued"; user request "Stories that have strong linear dependencies must be queued."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Moving US-005 (depends on US-002 in Review) to In Progress puts US-005 in Queued with the reason shown; moving it back to Ready removes it from the queue; no run is created while it is queued.

### FR-066: Automatic start from the queue
**Description**: A scheduler starts queued stories automatically as soon as all their blocking predecessors are *Done* and a run slot is free, in the order in which they were queued. The human move to *In Progress* counts as the authorisation for this start (D11); no agent can cause a start. Each automatic start is logged with its trigger (e.g. "US-002 approved").
**Source**: D11 "starts automatically once they are Done … an automatic start from the queue is not an autonomous agent decision."; FR-023; CON-005.
**Priority**: Must Have
**Release**: R1
**Acceptance**: With US-005 queued behind US-002, approving US-002 starts US-005's run within 5 s; the run record shows the trigger; with all slots busy, US-005 starts when the next slot is freed.

### FR-067: Stacked branches for dependent stories
**Description**: In git mode, if a blocking predecessor's branch is not yet merged into the base branch when the dependent story starts, the dependent's branch is created from the predecessor's branch. With several unmerged predecessors, SpecForge creates the dependent's branch from a merge of their branches; if that merge conflicts, the run is not started, the story stays Queued with status *Blocked (conflict)*, and the user is notified to resolve it (e.g. by merging the predecessors manually). The story records which branches it is stacked on. Predecessors already merged into the base branch are taken from the base branch.
**Source**: D11 "Its branch is stacked on the predecessor branch(es) when these are not yet merged into the base branch."; D4.
**Priority**: Must Have
**Release**: R1
**Acceptance**: With US-002 Done but unmerged, US-005's branch contains US-002's commits; the Review diff of US-005 (FR-043) shows only US-005's changes; with two conflicting predecessor branches, US-005 shows *Blocked (conflict)* and no run starts.

### FR-068: Dependency awareness of agents
**Description**: The context of each implementation run (FR-037) includes: (a) for blocking predecessors — their story text, acceptance criteria, run summary and changed files; (b) for related stories and other stories currently running in parallel — their story text, status and files changed so far; and (c) an instruction to stay within the story's scope and not modify functionality owned by other stories. Agents may report detected dependency issues (e.g. "needs US-007 first") in the structured result (FR-036); these appear as recommendations for the human (FR-023) and never change dependencies automatically.
**Source**: D11 "included in the agent's context"; user request "agents need to be aware of it".
**Priority**: Must Have
**Release**: R1
**Acceptance**: The assembled context of US-005's run lists US-002's summary and changed files and the currently running stories; an agent-reported missing dependency is shown as a suggestion that the user can accept to add the dependency.

### FR-069: Monitor and control multiple concurrent runs
**Description**: The execution view shows all active and queued runs at once (story, status, elapsed time, pending permission requests) and lets the user switch between their live streams, or view them side by side. Each run can be cancelled individually; cancelling one run does not affect others. Permission prompts (FR-032) and notifications always identify the story and run they belong to.
**Source**: D10 "Scheduler and run management must handle concurrent runs, concurrent permission prompts and concurrent reviews."; Goal 8.
**Priority**: Must Have
**Release**: R1
**Acceptance**: With 3 runs active, the overview lists all 3 with live status; cancelling one leaves the other 2 running; two simultaneous permission requests from different runs are shown as two separate, labelled entries.

### FR-070: Detect overlapping changes between parallel runs
**Description**: While runs execute in parallel, SpecForge tracks which files each run changes. If two active or unmerged story branches modify the same file, both cards and reviews show an *Overlap* warning naming the other story and file(s), and the overlap is included in the context of later correction rounds (FR-045). SpecForge may suggest adding a related or blocking dependency.
**Source**: D10; §5.6 "reducing the risk of overwriting unrelated changes".
**Priority**: Should Have
**Release**: R2
**Acceptance**: When US-003 and US-004 both edit `src/auth/session.ts`, both cards show an Overlap warning naming the other story and the file.

### FR-071: Cascade information to dependents
**Description**: When a story that has dependents changes in a way that may affect them — its story text or acceptance criteria are edited — SpecForge flags its dependents (queued, running, in Review or Done) as *Potentially impacted* (FR-017) and shows which predecessor changed.
**Source**: D11; §5.3 "identify potentially impacted downstream artifacts when specifications change."
**Priority**: Should Have
**Release**: R2
**Acceptance**: Editing the acceptance criteria of US-002 flags US-005 (depends on US-002) as potentially impacted with a reference to US-002.

### FR-072: Offer to commit specification changes
**Description**: In git mode SpecForge shows when files under `spec/` and `.specforge/` have uncommitted changes (e.g. from status transitions, approvals, generation) and offers a one-click *Commit spec changes* that commits only those paths on the current branch with a generated message. SpecForge never commits automatically and never commits other files.
**Source**: ADR-004 decision (2026-10-13); D2.
**Priority**: Should Have
**Release**: R1
**Acceptance**: After moving two stories, the indicator shows "2 spec files changed"; *Commit spec changes* creates one commit containing only those files; uncommitted code changes remain uncommitted.

---

## 10. User workflow: setup, start wizard, guided phases, dashboard, chat

### FR-073: First-start setup wizard
**Description**: On first start (no completed setup recorded) SpecForge opens a setup wizard with the steps: (1) agent runtime — detect and verify Claude Code (path, version, minimum version); (2) AI provider — enter API key or select cloud provider configuration (ADR-007), stored in the OS credential store, with a connection test run; (3) Git — detect Git and version (optional); (4) default approval rules — choose which tools/commands may run without prior approval (global defaults, FR-051), starting from suggested rules, none pre-enabled; (5) execution defaults — parallel runs, timeouts, notifications, log retention; (6) summary and health check. Each step shows status (OK / warning / missing) and help to fix it. From R3 the provider step guides the creation of the API key or cloud provider access (FR-133, FR-134).
**Source**: D13; user request "on first start-up … the app starts in a configuration mode".
**Priority**: Must Have
**Release**: R1
**Acceptance**: On a fresh install the wizard opens; completing all steps with valid inputs records setup as complete, and the next start goes directly to the start wizard; the selected default rules appear as global rules.

### FR-074: Limited mode when setup is incomplete
**Description**: The user can skip setup or individual steps. Without a verified agent runtime and AI provider, SpecForge runs in limited mode: projects can be created/opened, artifacts edited manually, stories and the board managed, but all AI functions (generation, quality check, chat, runs) are disabled with an explanation and a persistent "Complete setup" banner that opens the wizard at the missing step.
**Source**: D13 "Setup can be skipped; SpecForge then runs in a limited mode".
**Priority**: Must Have
**Release**: R1
**Acceptance**: Skipping setup opens the start wizard; *Generate requirements* is disabled with tooltip "Agent not configured — complete setup"; moving a story to In Progress is refused with the same explanation.

### FR-075: Re-run setup and environment status
**Description**: The setup wizard can be re-opened from Settings at any time. An environment status page shows the current state of runtime, provider credentials (configured / not configured, never the value), Git, and default rules, and re-runs the health check on demand.
**Source**: D13 "setup can be re-opened from Settings".
**Priority**: Should Have
**Release**: R2
**Acceptance**: After uninstalling Claude Code, the status page shows the runtime as missing and AI functions switch to limited mode.

### FR-076: Start wizard
**Description**: When no project is open (after setup, on start, or via "Close project"), SpecForge shows a start wizard with: *Open existing project*, *Create new project*, *Adopt existing code folder* (from Release 2, FR-079), and a list of recent projects (name, path, last opened, phase).
**Source**: D14; user request "provide a wizard for 1.) opening an existing project 2.) create a new project".
**Priority**: Must Have
**Release**: R1
**Acceptance**: With no project open the start wizard is shown with its elements (without *Adopt* in Release 1); clicking a recent project opens it on its dashboard.

### FR-077: Open an existing SpecForge project
**Description**: *Open existing project* lets the user select a folder. If it contains `.specforge/project.yaml`, the project is registered (if not yet) and opened on its dashboard. If not, SpecForge explains that this is not a SpecForge project and offers *Create new project here* (empty folder only, FR-078) or *Adopt this folder* (non-empty folder, from Release 2 with FR-079; in Release 1 the explanation says that adopting existing code arrives in Release 2).
**Source**: D14 "open an existing SpecForge project (folder with `.specforge` metadata)"; D24.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Selecting a folder cloned from a repository that contains SpecForge metadata opens it with all artifacts, stories and dependencies indexed; selecting an empty folder without metadata offers *Create new project here*; selecting a non-empty folder without metadata explains why it cannot be opened (Release 2: offers *Adopt this folder*).

### FR-078: Create a new project in an empty folder
**Description**: *Create new project* opens the native folder picker, in which the user picks an empty folder or creates a new one (D24). A short dialog then shows the chosen folder, the project name (pre-filled from the folder name, editable) and the Git checkbox. If the picked folder already holds `.specforge/project.yaml`, it is opened as an existing project (FR-077); a non-empty folder without metadata is rejected with a hint to choose an empty folder (adopting existing code: FR-079, Release 2). SpecForge initialises Git by default (checkbox, explained: required for parallel runs and isolation), creates the SpecForge structure and an initial commit, and starts the guided phase process at *Intent* (FR-080).
**Source**: D14, D24 (2026-11-18: folder-first instead of name / parent location / folder name).
**Priority**: Must Have
**Release**: R1
**Acceptance**: Picking a new empty folder `task-manager/` and confirming the pre-filled name "task-manager" creates in it `.git`, `.specforge/`, `spec/` and one initial commit, and opens the Intent phase.

### FR-079: Brownfield onboarding (adopt existing code)
**Description**: *Adopt existing code folder* registers a folder that contains code but no SpecForge metadata. SpecForge creates the SpecForge structure (Git detected; offer `git init` if absent), then — on request — runs an analysis run in which the agent reads the codebase (read-only) and drafts: a current-state summary, a draft intent ("as-is" description plus a section for the desired change, to be completed by the user), and draft current-state requirements and design (architecture, components, technologies). All drafts are *Draft* and enter the guided phase process. The user chooses the specification folder during adoption (default `spec/`; `docs/spec/` is proposed when `spec/` already exists for another purpose, D27) — from Release 4, a chosen folder that already holds a specification is imported as it is (FR-153, D43); it is stored in `.specforge/project.yaml` and all SpecForge specification paths are relative to it. Adoption requires the folder to be a repository root or not under version control; a subfolder of a Git repository is rejected with an explanation.
**Source**: D14 "adopt an existing code folder … AI analyses the codebase and drafts intent and current-state specifications".
**Priority**: Should Have
**Release**: R2
**Acceptance**: Adopting a sample repository produces a Draft intent and a current-state design document naming the detected languages, frameworks and main components; no source file is modified. Adopting a repository whose `spec/` folder holds RSpec tests proposes `docs/spec/` and leaves `spec/` untouched.

### FR-080: Guided phase process (stepper)
**Description**: Every project shows a phase stepper *Intent → Requirements → Design → User stories → Kanban*, with per-phase status (not started / in progress / awaiting approval / approved / potentially impacted) derived from artifact states. The stepper recommends the next phase. Gates are soft: starting a phase whose inputs are not approved shows a warning that the user can confirm (FR-013). Earlier phases can be reopened at any time; changes there flag later phases as potentially impacted (FR-017). The *Kanban* step becomes available once stories exist and opens the board.
**Source**: D15; user request "guided through a process 1.) intent 2.) requirements 3.) designs 4.) user stories 5.) Kanban".
**Priority**: Must Have
**Release**: R1
**Acceptance**: In a new project the stepper shows Intent as current; after approving the intent, Requirements is recommended; starting Design with Draft requirements shows the warning; after story generation the Kanban step shows the stories on the board.

### FR-081: Uniform phase loop
**Description**: Each phase screen offers the same loop: (1) *Write / Generate* (manual or AI generation from approved inputs), (2) *AI quality check* (FR-082), (3) *Review & refine* (manual edit, refine with AI, decision review FR-083), (4) *Approve*. The screen shows which step the phase is in and what is recommended next.
**Source**: D15 "Each phase follows the loop generate → AI quality check → review/refine → approve".
**Priority**: Must Have
**Release**: R1
**Acceptance**: For the Requirements phase all four steps are available; after generation the screen recommends "Run quality check"; after approval it recommends "Continue to Design".

### FR-082: AI quality check of artifacts
**Description**: For any artifact (intent, requirements, design, ADRs, stories, test concepts) the user can run an AI quality check. The agent evaluates phase-specific criteria — e.g. intent: completeness, ambiguity, scope, success criteria, constraints, conflicts; requirements: testability, measurability, coverage of the intent, contradictions; design: coverage of requirements, consistency with constraints, open decisions; stories: INVEST, acceptance criteria, dependencies — and returns findings (severity, location, explanation, suggested fix) plus clarification questions. Findings are listed; each suggested fix can be applied as a proposal (diff, FR-014) or dismissed. For the intent this includes the clarification dialogue (FR-006).
**Source**: D15; user request "AI support to check, validate and enhance the created written intent".
**Priority**: Must Have
**Release**: R1
**Acceptance**: Running the check on an intent lacking success criteria returns a finding "No success criteria" with a suggested section; applying it shows a diff and, on accept, adds the section and sets the intent to Draft.

### FR-083: Decision review mode
**Description**: SpecForge collects open items from the project's artifacts — open questions, assumptions to confirm, proposed ADRs, agent recommendations — and lets the user walk through them one by one. Each item shows context, options (with a recommended option and trade-offs, generated by the agent where not present) and allows *Accept recommended*, *Choose alternative*, *Enter own answer*, or *Defer*. Decisions are written back to the source artifacts (e.g. ADR status → Accepted, assumption → decision table) as proposals for acceptance, with date.
**Source**: D18.
**Priority**: Should Have
**Release**: R2
**Acceptance**: With three proposed ADRs, decision review presents them one at a time; accepting the recommended option sets the ADR status to Accepted with today's date; deferring keeps it Proposed and lists it again next time.

### FR-084: Implementation plan view
**Description**: After stories exist, a plan view shows the dependency graph with suggested *waves* (sets of stories without mutual blocking dependencies that can run in parallel within the concurrency limit), the critical path (longest blocking chain), and per-wave size totals. The user can select a wave and move its Ready stories to In Progress in one action (each move remains a human authorisation, FR-022).
**Source**: D19.
**Priority**: Should Have
**Release**: R2
**Acceptance**: For stories A→B→C and independent D, E, the plan shows wave 1 {A, D, E}, wave 2 {B}, wave 3 {C} and critical path A→B→C.

### FR-085: Project dashboard
**Description**: Opening a project shows its dashboard (project home) with: current phase and phase stepper (FR-080); recommended next step with a one-click action (FR-086); story statistics (total; per state Backlog / Ready / In Progress incl. queued / Review / Done; merged); implementation progress (Done vs. total, by wave if available); active and queued runs; pending decisions (FR-033); usage & cost summary (from Release 2, FR-090); recent activity (last generations, approvals, runs, reviews). From R3 the dashboard is arranged as a focus zone, a progress column and a context column (FR-135).
**Source**: D16; user request "a Dashboard … overview on the current project status".
**Priority**: Must Have
**Release**: R1
**Acceptance**: For a project with 10 stories (3 Done, 2 In Progress, 1 Review, 4 Ready) the dashboard shows these counts, 30 % progress, the running stories and the next-step recommendation.

### FR-086: Recommended next step
**Description**: SpecForge determines the recommended next step deterministically from project state (rule-based, not AI), e.g. "Complete setup", "Write your intent", "Run quality check on intent", "Approve requirements", "Generate user stories", "Review US-003", "Answer 2 permission requests", "Merge 3 approved branches", "Move Ready stories to In Progress". Rules are evaluated in a fixed priority order (blocking human decisions first). Steps for capabilities of later releases (e.g. feature intents, epic review) are included once those capabilities exist. The chat agent may additionally suggest steps, shown as agent suggestions.
**Source**: D16 "what is recommended next".
**Priority**: Must Have
**Release**: R1
**Acceptance**: With an approved intent and no requirements, the recommendation is "Generate requirements"; when a permission request is pending, it takes precedence.

### FR-087: Artifact links on the dashboard
**Description**: The dashboard lists all project artifacts grouped by phase (intent, requirements, design incl. ADRs, stories, test concepts) with approval state, impact flags, last change and generating run. Each entry opens the artifact in the viewer/editor for review.
**Source**: D16 "include links to the created artifacts … so that the user can easily access the documents and review them".
**Priority**: Must Have
**Release**: R1
**Acceptance**: After requirements generation the dashboard shows the four requirement files as Draft; clicking one opens it.

### FR-088: Kanban link on the dashboard
**Description**: The dashboard contains a prominent link to the Kanban board with story counts. While no user story exists, the link (and the Kanban navigation entry) is disabled with the hint "No user stories yet — generate or write stories first" and a shortcut to the User stories phase.
**Source**: D16 "The dashboard must include a link to the Kanban. In case there is no user story written yet, the link to the Kanban is disabled."
**Priority**: Must Have
**Release**: R1
**Acceptance**: In a new project the Kanban link is disabled with the hint; after the first story file is indexed it becomes enabled.

### FR-089: Project chat with the AI agent
**Description**: The dashboard contains a chat panel (also openable full-screen) to converse with the configured agent about the project: ask questions, get explanations, request analyses or suggestions. The chat agent works in the project's main workspace and receives project context (intent summary, artifact index, board state, project instructions). Conversations are organised in multiple threads per project (title, created/last used); each thread is a resumable agent session and can be continued after restarts. Chat runs are specification-type runs (not counted toward the concurrency limit, ADR-009). **In Release 1 the chat is read-only**: all write requests are denied by policy with an explanation; write capability (FR-091) follows in Release 2. From R3 the chat has its own navigation area *Chat* instead of the dashboard panel; the dashboard links to it (FR-135).
**Source**: D17; user request "the Dashboard also allows the user to chat with the underlying AI CLI".
**Priority**: Must Have
**Release**: R1
**Acceptance**: Asking "Which stories depend on US-002?" returns an answer referencing the correct stories; closing and reopening SpecForge shows the thread, and a follow-up question continues the same session.

### FR-090: Usage and cost overview
**Description**: For every run (including chat and specification runs) SpecForge records token usage and cost as reported by the adapter and shows them per run, aggregated per phase (intent, requirements, design, stories, implementation, chat) and per project, on the dashboard and in the execution view. Values are labelled "as reported by <runtime>"; when not reported, "n/a".
**Source**: D20.
**Priority**: Should Have
**Release**: R2
**Acceptance**: After two implementation runs reporting $0.42 and $0.31, the dashboard shows $0.73 for Implementation and the project total includes it.

### FR-091: Chat agent may edit specifications and code
**Description**: The chat agent may create and modify files in the main workspace — specifications and source code — but every write (and every other permission-requiring action) goes through the permission relay and approval rules (FR-032, FR-051). SpecForge records all files changed by each chat message and shows them inline in the thread as a diff, with *Revert this change* (git: restore from HEAD/previous content; non-git: from a pre-message snapshot). Specification files changed by the chat become Draft and trigger impact analysis (FR-013, FR-017). Code changes made via chat are labelled as "outside the Kanban flow" in the activity feed.
**Source**: D17 "may read the project and edit specifications and code in the main workspace; every write goes through the permission relay".
**Priority**: Must Have
**Release**: R2
**Acceptance**: Asking the chat to fix a typo in `README.md` triggers a permission prompt; after allowing, the thread shows the diff and *Revert*; reverting restores the original content.

### FR-092: Chat restrictions
**Description**: The chat agent can never move stories, change story status, or start, queue or cancel implementation runs; it can only recommend (FR-023). It may draft new stories (as Draft, status Backlog). In non-git workspaces chat writes are refused while an implementation run is active (shared working copy, D12). In git workspaces, writes to files currently touched by active runs' branches show an *overlap* warning in the permission prompt.
**Source**: D17 "It can never move stories or start implementation runs. … In non-git workspaces chat writes are blocked while an implementation run is active."
**Priority**: Must Have
**Release**: R1
**Acceptance**: Asking the chat to "start US-004" results in an explanation and a recommendation card, not a run; in a non-git project with an active run, a chat edit request is refused with the reason.

---

## 11. Epics

### FR-093: Epic artifact
**Description**: An epic is a Markdown artifact (`spec/04_user_stories/epics/EP-xxx-<slug>.md`) with ID, title, goal, business value, linked requirements/design elements, epic-level acceptance criteria, scope notes and approval state. A story references at most one epic via `epic: EP-xxx` in its front-matter; stories without an epic are allowed. Epics are part of the traceability graph (requirement → epic → story).
**Source**: D21.
**Priority**: Must Have
**Release**: R1
**Acceptance**: Creating epic EP-001 writes the file with front-matter; assigning US-003 to EP-001 writes `epic: EP-001` to US-003; the trace panel (FR-016) of a requirement linked to EP-001 shows EP-001 and its stories.

### FR-094: Epic-first story generation
**Description**: The User stories phase has two steps: (1) *Generate epics* — the agent proposes epics from the approved requirements and design (goal, value, linked requirements, acceptance criteria, rationale), the user reviews, edits, merges/splits and approves the epic structure; (2) *Generate stories* — stories are generated per approved epic (all or selected epics), each linked to its epic, with dependencies (FR-063). Epics and stories can also be created and assigned manually. The quality check (FR-082) covers epics (coverage of requirements, overlap between epics, size balance).
**Source**: D21 "the AI first proposes epics (user approves the structure), then generates stories per epic".
**Priority**: Must Have
**Release**: R1
**Acceptance**: For the MVP acceptance intent, *Generate epics* proposes epics such as "User authentication", "Task management", "Kanban board"; after approval, *Generate stories* for "User authentication" creates stories all carrying `epic: EP-001`.

### FR-095: Derived epic status and progress
**Description**: Epic status is derived from its stories and never set on the board: *Not started* (no story beyond Ready), *In progress* (≥ 1 story In Progress, Review or Done, not all Done), *Ready for epic review* (all stories Done, epic review not confirmed), *Done* (epic review confirmed or explicitly skipped — the outcome `confirmed` / `skipped` is stored in the epic file), *Merged* (Done and all story branches merged into the base branch, detected per FR-115). Adding a story to an epic that is Done or Merged clears the stored review outcome and returns the epic to *In progress*. Progress = Done stories / total (count and size-weighted).
**Source**: D21 "Epic status is derived from its stories; epics are never executed by agents."
**Priority**: Must Have
**Release**: R1
**Acceptance**: With EP-001 having 8 stories of which 5 are Done and 1 In Progress, EP-001 shows *In progress* and 5/8; when the last story is approved it shows *Ready for epic review*.

### FR-096: Kanban swimlanes per epic
**Description**: The board can be shown *by epic* (default when epics exist) or *flat*. In epic view each epic is a horizontal swimlane spanning the five columns, with a lane header (ID, title, status, progress bar, story counts) and collapse/expand; stories without an epic appear in a *No epic* lane. Cards show an epic colour tag in both views; an epic filter limits the board to selected epics. Moving cards between columns follows the normal transition rules (FR-021); dragging a card into another lane changes its epic after confirmation. Lane order follows epic order in the backlog (reorderable by drag).
**Source**: D21 "The Kanban board shows swimlanes per epic (toggle to flat board)."
**Priority**: Must Have
**Release**: R1
**Acceptance**: With two epics, the board shows two lanes plus *No epic*; collapsing EP-002 hides its cards but keeps its header with counts; dragging US-009 from the *No epic* lane into EP-002 asks for confirmation and then writes `epic: EP-002`.

### FR-097: Derived epic dependencies
**Description**: SpecForge derives epic-level dependencies from story dependencies (EP-B depends on EP-A if any story of EP-B has a blocking dependency on a story of EP-A) and shows them in lane headers ("depends on EP-001"), in the dependency graph (grouped by epic) and in the plan view. Epic dependencies are not declared separately.
**Source**: D21; FR-062.
**Priority**: Should Have
**Release**: R2
**Acceptance**: When US-012 (EP-002) depends on US-003 (EP-001), EP-002's lane header shows "depends on EP-001".

### FR-098: Start an epic
**Description**: From the lane header or the plan view the user can *Start epic*, which moves all Ready stories of the epic to In Progress in one action. Each move is a human authorisation (FR-022); stories with open blocking dependencies or beyond the concurrency limit are queued (FR-065); non-Ready stories are listed as skipped.
**Source**: D21; FR-084.
**Priority**: Should Have
**Release**: R2
**Acceptance**: *Start epic* on EP-001 with 4 Ready stories (one depending on another) starts 3 runs and queues 1; the confirmation lists all 4.

### FR-099: Epic context for agents
**Description**: The context of an implementation run (FR-037) includes the story's epic: goal, epic acceptance criteria, and the other stories of the epic with status and (for Done stories) run summaries and changed files, so the agent builds consistent parts of one feature.
**Source**: D21.
**Priority**: Must Have
**Release**: R1
**Acceptance**: The assembled context of a run for US-004 (EP-001) contains EP-001's goal and lists US-001 – US-003 with status and summaries.

### FR-100: Epic review
**Description**: When all stories of an epic are Done, the epic shows *Ready for epic review* (pending decision, FR-033). The epic review shows: all stories with their review outcomes; the combined changes (per-story diffs grouped, with the union of changed files); the epic acceptance criteria as a checklist; and an optional AI completeness check (agent evaluates the combined changes against the epic acceptance criteria and reports gaps). The user can *Confirm epic Done*, *Add follow-up stories* (created in the epic, status Backlog; epic returns to In progress), or *Skip review* (epic becomes Done).
**Source**: D21 "an optional epic review (combined changes, epic acceptance criteria, AI completeness check) lets the user confirm the epic or add follow-up stories".
**Priority**: Should Have
**Release**: R2
**Acceptance**: After the last EP-001 story is approved, the epic review lists 8 stories and the union of changed files; the AI check reports "Password reset email not covered"; *Add follow-up story* creates US-021 in EP-001 and EP-001 returns to In progress.

### FR-101: Epics on the dashboard
**Description**: The dashboard shows an epics widget with each epic's status and progress, and links to the epic artifact, its board lane and (from Release 2) its epic review. The artifact list includes epics. The next-step engine includes "Review epic EP-x" and "Approve epic structure" (FR-086).
**Source**: D21; D16.
**Priority**: Must Have
**Release**: R1
**Acceptance**: The dashboard lists EP-001 *In progress 5/8* and EP-002 *Not started 0/6*; clicking EP-001 opens the board filtered to its lane.

---

## 12. Evolving an existing project: feature intents

### FR-102: "Add feature" entry points
**Description**: Once the main intent is approved, the dashboard shows a prominent primary action **＋ Add feature** in its header (with a split-button menu: *Add feature*, *Capture idea* (FR-111), *Edit specs directly*). The same action is available from the Intent area, from the idea inbox (*Turn into feature*), from the chat (agent may suggest "Create a feature intent from this conversation?"), and via the command palette / shortcut (e.g. Ctrl/Cmd+Shift+F). Before the main intent is approved, the action points the user to the main intent instead.
**Source**: D22; user request "a button … in the Dashboard like 'Add feature'".
**Priority**: Must Have
**Release**: R2
**Acceptance**: On the dashboard of a project with an approved intent, *Add feature* is visible in the header; clicking it opens the feature wizard; the shortcut opens the same wizard from any screen.

### FR-103: Feature wizard with AI review, enhancement and clarification
**Description**: The feature wizard guides the user in four steps: (1) **Describe** — free text for the idea, optional fields motivation, target users, priority, and related epic/area (pickers); (2) **AI review** — a `feature_review` agent run analyses the idea against the main intent and existing specs and returns an enhanced draft (problem, goal, scope in/out, success criteria, constraints, assumptions), detected overlaps with existing requirements/epics, conflicts with requirements/ADRs, and clarification questions; (3) **Clarify** — the user answers questions and accepts/rejects suggestions in a multi-turn dialogue (same session); the draft updates live; (4) **Save** — the feature intent is written as Markdown `spec/01_intent/FI-xxx-<slug>.md` beside the main intent (Draft), with the Q&A recorded as clarified decisions; the user can approve immediately or later. The wizard can be closed and resumed (draft kept).
**Source**: D22; user request "the user can enter his feature idea, the feature is reviewed by AI and enhanced, questions are asked by the AI, the feature intent is documented as Markdown beside the main intent".
**Priority**: Must Have
**Release**: R2
**Acceptance**: Entering "Users can comment on tasks" produces a draft with goal, scope and success criteria, flags an overlap with an existing requirement on task details, and asks at least one question (e.g. "Should comments support mentions?"); after answering and saving, `spec/01_intent/FI-001-task-comments.md` exists with the answers recorded.

### FR-104: Feature intent artifact and lifecycle
**Description**: A feature intent has ID `FI-xxx`, title, problem, goal, scope (in/out), success criteria, constraints, assumptions, clarified decisions, related epics/requirements, and a status: *Draft* → *Approved* → *In delivery* (delta specs or stories exist) → *Done* (all stories linked to the feature via `feature: FI-xxx` are Done) or *Withdrawn* (terminal, set by the user: open change sets are discarded, already applied delta changes remain and may be deprecated by the user, linked stories not yet started are listed for a keep/delete decision). All requirements, design elements, ADRs, epics and stories created or changed for the feature link to it (`feature: FI-xxx` / trace links `introduces` / `changes`).
**Source**: D22.
**Priority**: Must Have
**Release**: R2
**Acceptance**: After delta requirements are accepted for FI-001, FI-001 shows *In delivery* and its trace panel lists the new and changed requirements.

### FR-105: Feature-scoped guided phases
**Description**: Each feature intent has its own stepper: *Feature intent → Impact → Requirements (delta) → Design (delta) → Epic & stories → Kanban → Epic review*, with the same loop per phase (generate → quality check → review/refine → approve, FR-081) and soft gates (FR-080). After the feature intent is approved, the wizard's final screen offers *Continue to impact analysis*. Several features can be in progress at the same time, each with its own stepper. The project-level stepper switches to *Maintenance* once the initial delivery is complete (all initial epics Done) and shows active features instead.
**Source**: D22 "the user is then guided through feature-scoped phases"; user request "guided through the further phases like requirements generations, design generation, epic and user story breakdown".
**Priority**: Must Have
**Release**: R2
**Acceptance**: After saving FI-001 and approving it, the feature's stepper shows *Impact* as next step; the dashboard shows FI-001 with its stepper among active features.

### FR-106: Impact analysis for a feature
**Description**: For an approved feature intent SpecForge runs an impact analysis combining (a) the trace graph (elements linked to the feature's related epics/requirements and their downstream stories, runs and files) and (b) an `impact` agent run that reads specs and code. Result: a categorised impact list — requirements to change / deprecate / add, design elements and ADRs affected (or new ADRs needed), epics to extend or create, stories not started to adjust, in-flight stories (queued, running, in review) affected, Done stories whose implementation is affected (→ rework candidates, FR-109), and code areas likely touched. Each item has a reason and a confidence level (high / medium / low; trace-derived items are always high); the user confirms, removes or adds items. The confirmed impact list scopes the following delta phases.
**Source**: D22.
**Priority**: Must Have
**Release**: R2
**Acceptance**: For FI-001 "task comments", the impact list includes the data-model design element for tasks, the epic "Task management", and the Done story implementing the task detail view as rework candidate, each with a reason.

### FR-107: Delta specification generation
**Description**: In the Requirements (delta) and Design (delta) phases, the agent generates only changes scoped by the confirmed impact list: new elements with new IDs, modified elements as diffs, deprecated elements marked `[DEPRECATED]` with reason (never deleted or renumbered), new ADRs. Each change links to the feature intent and is presented in a single change set (grouped by file) for accept/discard per change. Accepted changes set the affected artifacts to Draft until approved and trigger impact flags downstream (FR-017). Changelogs/summary tables are updated with an entry referencing the feature.
**Source**: D22 "Approved artifacts are changed only via reviewed diffs with stable IDs."
**Priority**: Must Have
**Release**: R2
**Acceptance**: Delta requirements for FI-001 add new requirements with the next free IDs and modify one existing requirement as a diff; discarding one change leaves that element untouched; accepted elements carry `feature: FI-001`.

### FR-108: Feature epic and story breakdown
**Description**: In the Epic & stories phase the agent proposes either a new epic for the feature (default) or extending existing epic(s) identified in the impact analysis, then generates stories per epic (FR-094), including adjustments to not-started stories (as diffs) and rework stories (FR-109). All stories link to the feature intent. Dependencies on existing stories (including Done ones) are proposed and validated (FR-063).
**Source**: D22.
**Priority**: Must Have
**Release**: R2
**Acceptance**: For FI-001 the agent proposes new epic "Task comments" with 4 stories, one of them a rework story for the existing task view; all link to FI-001 and appear in the new epic's lane in Backlog.

### FR-109: Rework stories for implemented functionality
**Description**: When a feature affects functionality implemented by Done stories, SpecForge never reopens them. Instead it proposes **rework stories** (`reworks: [US-008]`) describing the required change, with acceptance criteria and a link to the feature intent. Rework stories are normal stories (Backlog, approval, Kanban, agent run); their agent context includes the original story, its run summary and changed files (FR-068). The original story shows "Reworked by US-xxx".
**Source**: D22 "Done stories are never reopened; affected implemented functionality gets new rework stories."
**Priority**: Must Have
**Release**: R2
**Acceptance**: The rework story for US-008 carries `reworks: [US-008]`; US-008 stays Done and displays "Reworked by US-023"; the run context for US-023 includes US-008's summary and changed files.

### FR-110: In-flight protection
**Description**: When the user accepts delta specifications or story changes that affect stories currently queued, running or in Review, SpecForge requires an explicit decision per affected story before applying: *Continue unchanged* (change applies to future work only; story flagged *Potentially impacted*), *Cancel / dequeue* (story returns to Ready to be updated), or *Apply in corrections* (the change is stored as pending correction feedback and pre-filled into *Request corrections* when the story is — or reaches — Review; the human still triggers the correction, FR-045; there is no system-initiated transition). Decisions are recorded on the story and the feature intent.
**Source**: D22 "Accepting deltas that affect queued, running or in-review stories requires an explicit per-story decision".
**Priority**: Must Have
**Release**: R2
**Acceptance**: Accepting a requirement change linked to running US-011 opens a dialog requiring a choice for US-011; choosing *Continue unchanged* flags US-011 as potentially impacted and records the decision.

### FR-111: Idea inbox
**Description**: Users can capture one-line ideas (with optional note) without processing them — from the *Add feature* menu, the dashboard inbox widget, the chat ("save as idea") or the shortcut. The inbox lists ideas with date and source; each idea can be *Turned into feature* (opens the feature wizard pre-filled), *Merged* into an existing feature intent, or *Dismissed* (with reason). Ideas are stored as Markdown in `spec/01_intent/ideas.md` (versionable).
**Source**: D22 "An idea inbox captures quick ideas for later triage".
**Priority**: Should Have
**Release**: R2
**Acceptance**: Capturing "Export board as PDF" adds it to the inbox; *Turn into feature* opens the wizard with the text pre-filled; after saving the feature intent, the idea shows "→ FI-002".

### FR-112: Spec baselines
**Description**: When a feature intent reaches *Done* (or on demand), SpecForge offers to create a spec baseline: a Git tag (e.g. `spec-v1.3`, name editable) on the current base-branch commit, with notes listing the included feature intents and epics. Requires git mode and committed spec changes (offers *Commit spec changes* first, FR-072). The dashboard shows baselines in a history view; artifacts can be compared with a baseline (FR-015).
**Source**: D22 "completing a feature offers a spec baseline (Git tag)".
**Priority**: Should Have
**Release**: R2
**Acceptance**: Completing FI-001 shows *Create baseline spec-v1.1*; confirming creates the tag; comparing a requirement changed by FI-001 with baseline spec-v1.0 shows the delta introduced by FI-001.

### FR-113: Active features on the dashboard
**Description**: The dashboard shows an *Active features* widget: each feature intent with status, its mini stepper (current phase highlighted), linked epic progress and next step; completed features are listed collapsed with their baseline. The next-step engine (FR-086) includes feature steps ("Answer 2 questions for FI-002", "Review impact of FI-001", "Approve delta requirements for FI-001"). An inbox counter shows untriaged ideas.
**Source**: D22; D16.
**Priority**: Must Have
**Release**: R2
**Acceptance**: With FI-001 in *Design (delta) · awaiting approval* and FI-002 *Draft*, both appear with their steppers; clicking FI-001 opens its current phase.

### FR-114: Direct edits remain possible
**Description**: Small corrections can still be made directly in existing specifications (normal edit, approval and impact flags, FR-012/FR-017). When a direct edit of approved specs adds new scope — defined as adding a new element-ID heading (e.g. a new requirement) or a new top-level section to an approved artifact, or changing more than 30 % of the main intent's lines — SpecForge suggests "This looks like a new feature — create a feature intent instead?" without blocking the edit.
**Source**: D22 "Small corrections may still be edited directly in existing specs."
**Priority**: Could Have
**Release**: R3
**Acceptance**: Adding a new requirement heading to an approved requirements file shows the suggestion; dismissing it saves the edit normally.

---

## 13. Consistency and integration rules

### FR-115: Merge detection
**Description**: SpecForge detects when a story branch has been merged by the user into the base branch (e.g. `git merge-base --is-ancestor <branch> <base>`) — on project open, on window focus, after Git operations it performs, periodically (default every 60 s) and via a manual *Refresh*. Detection sets the story's merged timestamp and drives the *Merged* epic status (FR-095), the merged count on the dashboard (FR-085), the next step "Merge n approved branches" (FR-086), the removal of overlap records (FR-070) and the switch of stacked bases to the base branch for later stories (FR-067).
**Source**: D4 (user merges manually); D11; FR-095.
**Priority**: Must Have
**Release**: R1
**Acceptance**: After the user merges `specforge/US-003` into `main` outside SpecForge and returns to the window, US-003 shows *Merged* within 5 s; a story depending on US-003 started afterwards branches from `main`.

### FR-116: Workspace consistency rules
**Description**: (a) Story status, approval, epic and dependency information is read only from the main workspace; run worktrees are never indexed; implementation runs cannot write `spec/**` or `.specforge/**` (built-in deny). *Commit spec changes* (FR-072) commits on the current branch of the main workspace. (b) Non-git mode (shared working copy): an implementation run does not start while a chat or specification run that may write is active — it is queued with reason "waiting for workspace" — and chat/specification writes are denied while an implementation run is active (FR-092). (c) Git mode: when a run starts while the main working copy has uncommitted changes, the user is warned that these changes are not part of the run's base.
**Source**: D2, D6, D12, D17; quality review 2026-10-14.
**Priority**: Must Have
**Release**: R1
**Acceptance**: An agent edit of a story file inside a worktree is denied; in a non-git project, moving a story to In Progress while a chat answer is being generated queues it with "waiting for workspace" and starts it after the chat run ends; in a git project with an uncommitted change in `src/`, starting a run shows the warning.

### FR-117: Colour theme selection
**Description**: SpecForge offers a light and a dark theme (UI design concept, D25). By default the theme follows the operating system's light/dark preference; *Settings → Appearance* lets the user choose *System*, *Light* or *Dark*. The choice applies immediately to the whole application (including editor, diff, graph and log views), is kept across restarts and is applied before the first window paint.
**Source**: D25 (2026-11-18).
**Priority**: Should Have
**Release**: R1
**Acceptance**: With the OS in dark mode and *System* selected, the app starts dark; switching to *Light* turns every area light without restart; after a restart the app opens light with no dark flash; *System* follows a later OS change.

### FR-188: Colour that marks importance in the light theme
**Description**: The light theme uses a blue accent and a light-blue tinted application shell (top bar, sidebar, content canvas, board columns) on which white cards, dialogs and drawers stand out. Blue is reserved for importance: what waits for the user (the dashboard's *Waiting for you* zone and its chips, the pending-decisions counter, the board's *Awaiting answer* / *Awaiting permission* entry points), where the user is (active sidebar area, current phase step, active tab) and the board's structure (column counts, the selected card, drop targets, gate columns). The dark theme takes the same blue accent and keeps neutral surfaces. The informational status (*Ready / Queued / Running*) is teal, so it is not confused with the accent; status is still shown with icon and text.
**Source**: D50 (2026-12-20).
**Priority**: Should Have
**Release**: R4
**Acceptance**: In the light theme the sidebar, top bar, canvas and board columns are light blue and cards are white; the primary button, the active sidebar item, the current phase step, the active tab, column counts, the selected card and every *Waiting for you* chip use the blue accent; a running story shows a teal *Running* badge; no indigo accent remains in either theme; the automated contrast check passes in both themes for all primary areas.

---

## 14. Guided project start and artifact skills (Release 3)

### FR-118: Develop the intent with the AI (intent workshop)
**Description**: Besides writing the intent directly (FR-005, unchanged), the user can develop it together with the AI in an *intent workshop*: a dedicated view with a dialogue and a live draft of the intent file side by side. The AI asks one question at a time, offers suggested answers (selectable or freely edited), summarises what was agreed and updates the draft after each round. The workshop writes only the intent file, through the permission relay (FR-042); every update can be reverted. The start wizard (FR-076) and the intent phase both offer *Write intent myself* and *Develop with AI*. Finishing the workshop leaves a Draft intent that goes through the existing quality check and approval (FR-013).
**Source**: D28 "develop the intent together with the AI … a dedicated view with a dialogue … and a live draft"; §5.2.
**Priority**: Must Have
**Release**: R3
**Acceptance**: Starting *Develop with AI* in a new project opens the workshop; after answering the first question the draft shows the corresponding section; reverting the last update restores the previous draft; finishing leaves `intent.md` with `approval: draft`; *Write intent myself* still opens the editor directly.

### FR-119: Workshop key points and coverage
**Description**: The workshop works through the key points defined by the resolved intent skill (FR-123, FR-124); the base set is problem, target users, goals, scope and non-goals, constraints, success criteria, risks and open questions. A coverage indicator shows for every key point whether it is covered, partially covered or open; the AI addresses open points before proposing to finish and lists remaining gaps as open questions in the draft. The user can finish at any time.
**Source**: D28 "works through the key points defined by the intent skill … coverage indicator"; D29.
**Priority**: Must Have
**Release**: R3
**Acceptance**: With the base intent skill the indicator lists the eight base key points; after the problem is discussed it shows *Problem* as covered; a project intent skill that adds the key point *Compliance* makes it appear in the indicator of the next workshop; finishing with open points writes them under open questions.

### FR-120: Pause and resume workshop sessions
**Description**: A workshop session (dialogue, draft state, coverage) is stored by SpecForge (like feature wizard drafts) and can be paused and resumed later, also after a restart; resuming continues the same conversation (agent session resume where available, otherwise a new session with the stored dialogue summary). One open session per intent.
**Source**: D28 "a workshop session can be paused and resumed".
**Priority**: Should Have
**Release**: R3
**Acceptance**: Pausing a session after three questions, restarting SpecForge and resuming shows the previous dialogue and coverage, and the next question continues where the session stopped.

### FR-121: Workshop on an adopted codebase
**Description**: For a project adopted from existing code (FR-079), the workshop starts from the current-state intent drafted by the codebase analysis and focuses on its *Desired change* section, keeping the as-is description unless the user changes it.
**Source**: D28 "for adopted codebases the workshop starts from the current-state intent of the analysis".
**Priority**: Should Have
**Release**: R3
**Acceptance**: After adopting and analysing a sample repository, *Develop with AI* opens with the as-is description in the draft; the first question concerns the desired change; the as-is section is unchanged after the session.

### FR-122: Project setup checklist
**Description**: SpecForge shows a project setup checklist for new and existing projects: specification root, intent, artifact skills (base or adapted), definition of done and check commands, approval rules, provider access. Each item shows its status (done / recommended / missing) and links to the place where it is configured. The checklist can be dismissed and re-opened from the project overview.
**Source**: D28 "a project setup checklist guides the configuration of new and existing projects".
**Priority**: Should Have
**Release**: R3
**Acceptance**: In a new project the checklist shows *Definition of done* as recommended with a link to the implementation skill; after adapting the skill the item shows done; after dismissing it, it can be re-opened from the project overview.

### FR-123: Base skills per artifact type
**Description**: Every artifact-producing run uses a skill — a prompt recording the standards the artifact must meet (format, sections, conventions). SpecForge ships read-only base skills for intent, requirements, design, epics, stories, test concepts, implementation, quality check and codebase analysis; they replace the conventions currently built into the run prompts. The resolved skill (FR-124) is included in the prompt of the run by SpecForge; FR-050 project instructions continue to apply in addition. From R4 base skills also exist for the artifact type `stage` (pipeline stage skills, FR-140) and their content is adopted from SpecForge's own spec-driven skills (FR-152).
**Source**: D29 "SpecForge ships base skills per artifact type … they replace the conventions currently built into the prompts".
**Priority**: Must Have
**Release**: R3
**Acceptance**: A story generation run in a project without project skills contains the base stories skill in its prompt; every listed artifact type has a base skill visible in the skills settings; no artifact-producing run uses conventions that are not part of a skill or the project instructions.

### FR-124: Project skills extend or replace base skills
**Description**: Project skills are stored in the repository under `.specforge/skills/<name>/SKILL.md` in the Claude skill format (front-matter `name`, `description` plus SpecForge fields: `artifact`, `mode`, required sections and fields, check commands). There are two levels only — base and project. With `mode: extend` (default) the project skill is appended to the base skill, so later improvements of the base skill still apply; with `mode: replace` it replaces the base skill. An invalid project skill (unknown artifact, malformed front-matter) is reported and the base skill is used.
**Source**: D29 "Project skills live in the repository … two levels only … extends the base skill (default) or replaces it".
**Priority**: Must Have
**Release**: R3
**Acceptance**: A project stories skill with `mode: extend` adds its rules after the base rules in the next story run's prompt; switching it to `mode: replace` removes the base rules; a skill with malformed front-matter shows an error in the skills settings and the run uses the base skill.

### FR-125: Skill-declared artifact checks
**Description**: Required sections and front-matter fields declared in the resolved skill are checked by the validation after a specification run (in addition to FR-063 and the existing schema checks). Failures are listed per file and can be passed to a fix run, as for other validation issues.
**Source**: D29 "Required sections and fields declared in a skill are checked by the validation after the run (fix run on failure)".
**Priority**: Must Have
**Release**: R3
**Acceptance**: A stories skill requiring the section *Definition of Ready* makes a generated story without that section fail validation with a message naming file and section; the fix run adds it and validation passes.

### FR-126: Manage skills in the settings
**Description**: Settings → Project → Skills lists every artifact type with its effective skill (base, extended, replaced). The user can create a project skill from the base skill, edit it, compare it with the base skill (diff), switch between extend and replace, and reset to the base skill (deleting the project skill after confirmation). Changes are ordinary workspace files, versioned with the repository.
**Source**: D29 "settings UI for skills (editor, diff against base, reset to default, import)".
**Priority**: Should Have
**Release**: R3
**Acceptance**: Creating a project skill for stories from the base skill writes `.specforge/skills/stories/SKILL.md`; the diff shows the edits against the base; *Reset to base* removes the file after confirmation and the list shows *base* again.

### FR-127: Import Claude skills
**Description**: Existing Claude skills in the workspace (`.claude/skills/*/SKILL.md`) can be imported once as project skills: SpecForge shows a preview, the user assigns each skill to an artifact type and mode, and the skill is copied to `.specforge/skills/`. The originals are not changed and are never loaded by the agent through its own settings.
**Source**: D29 "Existing Claude skills from `.claude/skills/` can be imported once as copies (with preview)".
**Priority**: Should Have
**Release**: R3
**Acceptance**: In a workspace with `.claude/skills/user-stories/SKILL.md`, the import lists it; assigning it to *stories* / *replace* creates `.specforge/skills/user-stories/SKILL.md` with the SpecForge fields added; the original file is unchanged.

### FR-128: Record skill versions per run
**Description**: Every run record (FR-040) stores, per skill used, its source (base / project), mode and content hash (base skills: SpecForge version). The run panel shows which skills a run used and whether a skill changed since.
**Source**: D29 "Every run records the skill versions it used".
**Priority**: Should Have
**Release**: R3
**Acceptance**: After a story generation run the run panel lists *stories (project, extend)* with its hash; after editing the project skill the same run shows *changed since this run*.

### FR-129: Definition of done in the implementation skill
**Description**: The implementation skill holds the project's definition of done (DoD) as a list of items. Implementation runs receive the DoD in their prompt and must report the status of every item (met / not met / not applicable, with a short note) in the structured result (FR-036). Missing item reports are shown as *not reported*.
**Source**: D30 "The implementation skill holds the project's definition of done … the agent reports the status of every DoD item in its structured result".
**Priority**: Must Have
**Release**: R3
**Acceptance**: With a DoD of three items, a completed run's structured result contains three item reports; a run that omits one shows it as *not reported* in the review.

### FR-130: Check commands after implementation runs
**Description**: The implementation skill may declare check commands (e.g. tests, lint, coverage), each with an optional pass condition. After an implementation run completes, SpecForge itself runs the confirmed check commands (FR-131) in the run's worktree or snapshot workspace, with a timeout, without a shell (argument arrays), capturing redacted output and exit code. Check commands never run in the main workspace and occupy only their own run's slot.
**Source**: D30 "SpecForge itself runs the check commands declared in the skill … in the run's worktree after the run".
**Priority**: Must Have
**Release**: R3
**Acceptance**: With the check command `pnpm test`, a completed run shows its exit code and output in the review; a command exceeding its timeout is shown as *timed out*; the main workspace is untouched.

### FR-131: Confirm check commands
**Description**: Because check commands come from the repository, SpecForge runs a check command only after the user has confirmed it for the project; any change to the declared commands requires a new confirmation. Unconfirmed commands are shown as *awaiting confirmation* in the review and in the project setup checklist and are not executed.
**Source**: D30 "Check commands … are confirmed by the user before first use and after every change".
**Priority**: Must Have
**Release**: R3
**Acceptance**: After cloning a project with declared check commands, the first completed run shows them as awaiting confirmation and does not execute them; after confirming, the next run executes them; changing one command in the skill makes it require confirmation again.

### FR-132: Definition-of-done results in the review
**Description**: The review screen (FR-047) shows a DoD checklist combining the agent's item reports (FR-129) and the check command results (FR-130), each marked with its source (agent / SpecForge). Failed or unreported items do not block approval; the human approves or requests corrections, and the failed items are offered as context for the correction run.
**Source**: D30 "The review shows both … a failed item does not block — the human decides".
**Priority**: Must Have
**Release**: R3
**Acceptance**: A run with a failed coverage command shows the item as failed with source *SpecForge*; *Approve* remains available; *Request corrections* pre-fills the failed items.

### FR-133: Guided API key setup
**Description**: The provider step of the setup wizard (FR-073) and Settings → Environment (FR-075) guide the user through creating an Anthropic API key: *Open Claude Console* opens the API key page in the browser; step-by-step instructions cover workspace choice, a suggested key name (`specforge-<machine>`) and a spend limit; the pasted key is verified immediately and stored only in the OS credential store; typical errors (invalid key, no credit, rate limit) are explained with the next step. SpecForge does not create keys itself and offers no claude.ai subscription login.
**Source**: D31 "the setup wizard and Settings → Environment guide the user … paste with immediate verification … help for typical errors".
**Priority**: Must Have
**Release**: R3
**Acceptance**: In the provider step, *Open Claude Console* opens the key page; pasting a valid key shows *verified* and stores it in the credential store; pasting a key of an account without credit shows the no-credit explanation with a link to billing.

### FR-134: Guided cloud provider setup
**Description**: For Amazon Bedrock, Google Vertex AI and Microsoft Foundry the provider step offers equivalent guides: required settings (region, project, resource, model access), detection of existing credentials (AWS profile / SSO, gcloud application-default login, Azure login) with their status, and a connection test through the agent.
**Source**: D31 "equivalent guides for Amazon Bedrock, Google Vertex AI and Microsoft Foundry that detect existing credentials".
**Priority**: Should Have
**Release**: R3
**Acceptance**: On a machine with a configured AWS profile, the Bedrock guide shows the profile as detected; entering the region and running the test reports success or the missing model access.

### FR-135: Focused dashboard and chat area
**Description**: The dashboard (FR-085) is arranged for overview: below the header and phase stepper a **focus zone** shows the recommended next step (FR-086) and compact chips for items waiting on the user — pending decisions (FR-033), an open intent workshop (FR-120), draft features (FR-110) and open setup checklist items (FR-122); below it a **progress column** (stories with Kanban link, active features, epics, runs) and a **context column** (project chat card, idea inbox, usage, spec baselines); artifacts and recent activity follow at the bottom. Below 1280 px window width the columns stack in this order. The project chat (FR-089) is a navigation area *Chat* of its own with the thread list and the conversation at full width; the dashboard shows a chat card with the latest thread (title, last used, start of the last answer) and *Open chat* / *New question*.
**Source**: D34 "rearranged for overview … the project chat moves out of the dashboard into its own navigation area".
**Priority**: Should Have
**Release**: R3
**Acceptance**: In a 1280 × 800 window, for a project with a pending decision and a paused workshop, the next step and both chips are visible above the stories widget without scrolling; the sidebar shows *Chat*, and *Open chat* on the dashboard opens the Chat area with the latest thread selected.

### FR-136: Startup splash screen
**Description**: From the window's first frame until the first screen (setup wizard, start screen or the reopened project) is interactive, the window shows a splash screen instead of an empty page: the animated SpecForge mark (*Forge sparks*: the mark draws itself, sparks per hammer blow, accent glow, shimmering lettering), the version, the start steps with their state — *Starting SpecForge*, *Checking environment*, *Opening “<project>”* — and a progress line. It then fades into the app within 300 ms. The splash never delays the app (no minimum display time). If the core fails to start, the splash shows the error with *Show details* and *Retry*. With reduced motion (OS setting) the mark is static and no sparks are shown; the colours follow the theme preference (light/dark). While starting, the taskbar (Windows) / dock (macOS) shows indeterminate progress.
**Source**: D35 "a splash screen in the main window from its first frame until the first screen is interactive".
**Priority**: Should Have
**Release**: R3
**Acceptance**: On a start with a last-opened project, the first rendered frame of the window shows the splash; *Opening “Task Manager”* is shown while the project opens; with reduced motion no animation runs; the splash is gone within 300 ms after the project screen is interactive.

---

## 15. Configurable story pipeline (Release 4)

### FR-137: Project-specific story pipeline
**Description**: The story lifecycle on the board is defined per project by a **pipeline**: the fixed states *Backlog*, *Ready*, *Review* and *Done* plus an ordered list of one to eight **work stages** between *Ready* and *Review* (id, name, optional description). The **transitions** are derived from the order — *Ready* → first stage, stage → next stage, last stage → *Review* — and each transition into a work stage names the **skill** it executes (FR-140), its **gate** (FR-142) and its **write scope** (*none* / *code*). Backward moves (Review → a stage for corrections, a stopped stage → *Ready*) follow FR-021 and FR-144. The pipeline is stored in the repository as `.specforge/pipeline.yaml` (versioned and shared like project skills; no agent run may write it, NFR-037); a missing file means the default pipeline (FR-138). SpecForge validates the file on every change (unique ids, 1–8 stages, existing stage skills, allowed gates and write scopes) and shows problems in Settings → Pipeline; an invalid file keeps the last valid pipeline in force and blocks new stage starts with an explanation, while running stages continue.
**Source**: D36 "between the fixed states … the user configures work stages … every transition into a work stage names a skill that is executed".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A pipeline with the stages *Spec check*, *Build* and *Verify* shows these columns between *Ready* and *Review*; deleting the skill used by *Verify* marks the pipeline invalid in Settings → Pipeline, the board keeps the previous pipeline and starting a story explains the problem.

### FR-138: Default and Classic pipelines
**Description**: SpecForge needs no pipeline configuration. New projects are created with the **default pipeline** *Design → Build → Test* (gates as in D40, shipped stage skills of FR-152): *Design* (write scope *none*; produces a plan and raises questions), *Build* (write scope *code*; implementation skill, test-first), *Test* (write scope *code*; verifies the acceptance criteria, coverage and check commands). Projects that existed before R4 keep the **Classic pipeline** — one stage *In Progress* with the implementation skill, i.e. the behaviour of FR-021/FR-022 — until the user switches. Settings → Pipeline offers both as templates; applying a template writes `.specforge/pipeline.yaml` after a preview of the change.
**Source**: D40 "SpecForge works without any pipeline configuration … Existing projects keep the Classic pipeline".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A newly created project shows the columns *Backlog, Ready, Design, Build, Test, Review, Done* without any configuration, and moving an approved story to *Design* starts a run with the *design-story* skill; a project opened from R3 shows *In Progress* as before; applying *Design / Build / Test* in its settings changes the board after the preview is confirmed.

### FR-139: Pipeline editor in the settings
**Description**: Settings → Project → Pipeline shows the pipeline as a horizontal flow (fixed states muted, work stages as cards, transitions as arrows labelled with gate and skill). The user can add, rename, describe, reorder (drag and drop and keyboard) and remove stages, and per transition choose the skill (effective stage skills with source, a link to open it in Settings → Skills, *Create skill* from the stage template), the gate, the write scope and an optional maximum-duration override. Changes are validated live (FR-137) and saved after a diff preview of `.specforge/pipeline.yaml`; *Reset to template* restores the default or Classic pipeline. Removing a stage that holds stories is refused with those stories listed (FR-145).
**Source**: D36 "the user configures work stages … and the transitions between them in Settings → Pipeline".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Using only the keyboard, the user adds a stage *Security review* between *Build* and *Test*, assigns a project skill and the gate *human*, sees the file diff and saves; the board shows the new column; removing *Build* while a story is in it is refused with that story listed.

### FR-140: A skill per transition
**Description**: Every transition into a work stage executes the skill configured for it as one agent run for the story (FR-141). Stage skills are skills of the artifact type `stage` (FR-123, FR-124) — base stage skills (FR-152) or project skills in `.specforge/skills/<name>/SKILL.md` — and may declare rules (FR-149), a definition of done (FR-129) and check commands (FR-130, FR-131), which apply to that stage's runs. The run prompt contains the resolved stage skill, the story context (FR-037) and the handover (FR-141); FR-050 project instructions apply in addition. The run record stores the stage, the transition and the skill version used (FR-128).
**Source**: D36 "Every transition into a work stage names a skill that is executed".
**Priority**: Must Have
**Release**: R4
**Acceptance**: With *Build → Test* configured to the project skill *test-e2e*, the run panel of the story's Test run lists *test-e2e (project)* with its hash, its DoD items and its check commands — and no other stage skill.

### FR-141: Stage runs on a shared story branch
**Description**: All stage runs of a story use the same execution space: one worktree and branch (git) or the workspace with snapshots (non-git), created by the first stage run with stacked bases as in FR-067. Each stage run is a separate run with a fresh agent session; its prompt contains a **handover** from the completed earlier stages of the current pass — summaries, decisions (FR-150), answered questions (FR-146), assumptions with their confirmation state (FR-148), the design plan if any, and diff statistics. Stages with write scope *none* may only read (built-in deny for every write); stages with *code* follow the implementation write rules (no writes to the specification root or `.specforge/**`). After a completed stage with changes SpecForge commits them on the story branch with the stage name in the message. Stage runs are implementation-type runs for slots, queue and priorities (FR-027, FR-065); an automatic next stage that starts immediately keeps the slot.
**Source**: D37 "All stages of a story work on the same worktree and branch … Each stage is its own run with a fresh agent session … handover".
**Priority**: Must Have
**Release**: R4
**Acceptance**: For a story passing *Design → Build → Test*, the story branch holds one commit per stage that changed files, the Build run's context shows the Design plan and the answered questions in its handover, and a Design run's attempt to write a file is denied without a permission prompt.

### FR-142: Transition gates
**Description**: Each transition into a work stage has a gate: **human** — the user moves the card (drag and drop, card action or keyboard) and the move authorises the run — or **automatic after success** — the next stage is queued as soon as the previous stage run completed with a valid result, every confirmed check command passed, no DoD item is *not met* and no blocking question is open. The transition out of *Ready* is always human (D11), the transition from the last stage to *Review* is automatic, and the transition to *Done* is always the human approval (FR-025). When an automatic transition does not start, the story stays in its stage with the reason and the actions *Retry*, *Resume*, *Continue anyway* (human override, recorded) and *Back to Ready*. Agents can never trigger a transition (FR-023).
**Source**: D36 "each transition has a gate — human … or automatic after success"; D11; FR-025.
**Priority**: Must Have
**Release**: R4
**Acceptance**: With *Design → Build* automatic and *Build → Test* human, a successful Design run queues Build without user action; after Build the story waits in *Build* with *Move to Test*; a Build run with a failed `pnpm test` check stays in *Build* with the reason and *Continue anyway*.

### FR-143: Board with configured stages
**Description**: The Kanban board (FR-019) shows one column per state of the project pipeline in order, with epic swimlanes, dependency badges and the queue as before. Cards in a work stage show the execution sub-state (FR-021, extended by **awaiting answer**), the stage progress of the story (e.g. *Stage 2 of 3*) and the number of open questions and unconfirmed assumptions. While dragging, allowed drop targets are highlighted and disallowed ones explain why on hover/focus (e.g. *Build starts automatically after Design*). Columns narrower than their minimum width collapse to a strip with the column name and count. With more than five work stages the board can show them grouped as one *In Progress* column with stage chips (toggle, remembered per project).
**Source**: D36; §6 "clear feedback"; D25.
**Priority**: Must Have
**Release**: R4
**Acceptance**: With the default pipeline, a story waiting for an answer in *Design* shows *Awaiting answer · 2 questions* on its card; dragging a Ready story highlights only *Design* and a drop on *Build* shows the explanation; with eight stages the grouped view shows one *In Progress* column with stage chips.

### FR-144: Corrections and retries per stage
**Description**: *Request corrections* in *Review* (FR-045) lets the user choose the stage to return to (default: the last stage that changed code); the correction run of that stage resumes its agent session where possible and receives the feedback, overridden assumptions (FR-148) and failed DoD items; the later stages then run again according to their gates. A failed or interrupted stage run can be retried (fresh session) or resumed in its stage; *Back to Ready* ends the pass and keeps the branch as in FR-046 *Reject*.
**Source**: D37 "Corrections from Review return to a stage chosen by the user … later stages run again".
**Priority**: Should Have
**Release**: R4
**Acceptance**: Requesting corrections for a story in *Review* with *Build* selected resumes the Build session with the feedback; after it completes, the *Test* stage runs again before the story returns to *Review*.

### FR-145: Pipeline changes with stories in flight
**Description**: A story keeps the stage list that was in force when it left *Ready* (stored with the story's pass) until it reaches *Review* or returns to *Ready*; a correction from *Review* (FR-144) continues that pass with the same stage list. Saving a pipeline that removes or reorders stages holding stories is refused with those stories listed; renaming a stage or changing a transition's skill, gate or write scope is allowed and takes effect from that transition's next run. Switching the template (FR-138) is allowed only while no story is between *Ready* and *Review*.
**Source**: D36; D40 "No migration of stories in flight".
**Priority**: Should Have
**Release**: R4
**Acceptance**: While a story is in *Build*, changing the skill of *Build → Test* takes effect for that story's Test run, whereas removing *Test* is refused naming the story; switching from Classic to the default pipeline is refused while a story is *In Progress*.

### FR-146: Questions from the agent during a run
**Description**: Every agent run except the chat (FR-089, which asks within the conversation) can raise questions — through Claude Code's question tool (relayed by the adapter instead of a permission prompt) or a SpecForge question block for adapters without such a tool. A question has a text, why it is asked (optionally citing a skill rule, FR-149), two to four options with trade-offs and one recommended option, whether an own answer is allowed, and whether it is **blocking** (default from the skill; non-blocking ones follow FR-148). A blocking question puts the story into the sub-state *awaiting answer* (other runs: run status *awaiting answer*), keeps the slot and pauses the idle and duration timeouts (as FR-042); the answer — an option or own text — is returned into the same agent session. Questions have no timeout. Unanswered questions survive a restart: the run is *interrupted* (FR-026 recovery) and *Resume* asks them again with their stored context. Questions and answers are stored with the run (FR-040) and redacted like logs.
**Source**: D38 "Agents may raise questions in every agent run … A blocking question pauses the run … The answer goes back into the same agent session".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A Design run asking a blocking question with three options shows the story *awaiting answer*; choosing the second option continues the run and its log shows the answer received; when SpecForge is closed and reopened before answering, the run is interrupted and *Resume* shows the same question again.

### FR-147: Efficient question cards
**Description**: Open questions appear in the pending-decisions queue (FR-033) grouped by story and run, on the board card, in the run panel and — when the window is not focused — as an OS notification; the dashboard focus zone counts them (FR-135). Questions of one run raised within a short window (3 s) or before the user opens them are **batched into one card** that shows them one at a time with progress (*question 1 of 3*): context, why (with the cited rule and a link to it), options with the recommended one pre-selected and its trade-offs, own answer, and the actions *Answer*, *Answer all recommended* and *Later*. Cards are fully keyboard-operable (number keys select an option, Enter answers, Ctrl/Cmd+Enter answers all remaining with the recommended options). Answering the last question of a blocking batch continues the run immediately. The run panel keeps the answered history.
**Source**: D38 "shown as a question card … several questions of one run are batched into one card with Answer all recommended".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A run raising three questions within one second produces one OS notification and one card *question 1 of 3*; pressing Ctrl+Enter answers all three with the recommended options and the run continues; the pending counter drops by one.

### FR-148: Non-blocking questions as assumptions
**Description**: For a non-blocking question the agent continues with its recommended option and records an **assumption** (question, chosen option, rationale, cited rule). Assumptions are shown live in the run panel and, when the stage completes, in the review (FR-151) as a list with **Confirm all**, confirm individually or **Override** with another option or own text. An override marks the result *needs correction* and pre-fills the feedback of a correction run (FR-144); confirmed assumptions are passed on in the handover (FR-141). Unconfirmed assumptions do not block automatic gates but are counted on the card and in the review; approving a story confirms its remaining assumptions.
**Source**: D38 "A non-blocking question does not stop the run … recorded as an assumption … confirmed or overridden at once in the review".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A Build run recording two assumptions completes and the next automatic stage starts; in *Review* the list shows both with *Confirm all*; overriding one and requesting corrections pre-fills the feedback with the overridden assumption.

### FR-149: Skill rules
**Description**: A skill may declare numbered **rules** in its front matter (`rules: [{id, text}]`, ids unique within the skill, e.g. `IMP-1`). Rules are rendered into the prompt with their ids, and the agent is instructed to cite them for its decisions (FR-150) and questions (FR-146). Settings → Skills shows and edits the rules in the front-matter form (FR-126); the effective skill of an *extend* project skill contains the base rules plus the project rules, and a project rule with the id of a base rule replaces it. Invalid rule declarations are reported as skill issues.
**Source**: D39 "skills declare numbered rules (front-matter rules, like the DoD items)".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A project skill extending *implementation* with the rule `IMP-9 No new runtime dependencies without an ADR` shows the base rules and IMP-9 in the effective view; the context of the next Build run lists IMP-9 with its id.

### FR-150: Decision log per run
**Description**: The structured result (FR-036) of every skill-driven run carries a list of **decisions** — what was decided, the cited rule ids, the rationale and whether it is a **deviation** from a cited rule (with reason). SpecForge validates the rule ids against the run's skill version and flags unknown ids. The review and run panel show the decision log **grouped by rule** (rule text from the skill version used), then *no rule cited*; deviations, unknown rules and decisions without a rule are highlighted. A result without decisions shows *no decisions reported*.
**Source**: D39 "Every stage run reports its decisions … each citing the rule(s) it followed … declaring any deviation … decision log grouped by rule".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A Build run reporting three decisions — two citing `IMP-1`, one a deviation from `IMP-4` — shows *IMP-1 · 2 decisions* and *IMP-4 · deviation* (highlighted) in the review; a decision citing `IMP-77` is shown as *unknown rule*.

### FR-151: Stage timeline in the review
**Description**: The review screen (FR-047) and the story drawer show the story's **stage timeline** of the current pass: one entry per stage with skill and version, outcome, duration and commit, and expandable sections for the plan (Design-type stages), the decision log (FR-150), questions and answers (FR-146), assumptions (FR-148), the DoD checklist and check results (FR-132) and the diff of that stage. The overall diff (base … story branch) stays the default view. An entry whose skill changed since the run shows *skill changed since this run* (FR-128).
**Source**: D37; D39 "The review shows a decision log"; §5.6.
**Priority**: Should Have
**Release**: R4
**Acceptance**: For a story that passed three stages, the review shows three timeline entries; expanding *Design* shows its plan, two answered questions and its decisions; selecting *Build* shows only the Build commit's diff.

### FR-152: Shipped base skills from SpecForge's spec-driven workflow
**Description**: The base skills for requirements, design, stories and implementation adopt the method of the skills SpecForge is developed with (`.claude/skills/` of the SpecForge repository) in a SpecForge edition (D41): layout placeholders instead of fixed `spec/` paths, one story per implementation run, no writes to the specification root or `.specforge/**`, no story status changes, questions through FR-146 instead of interactive prompts, rules (FR-149), and definition of done and check-command templates in the front matter. The implementation skill (strict TDD — failing tests per acceptance criterion first, then the implementation, then refactoring; coverage target ≥ 75 % for changed code) is the *Build* stage skill. New base stage skills: *design-story* (plan of components, files, tests and risks for one story; questions for unclear acceptance criteria; write scope *none*) and *test* (every acceptance criterion verified by a test, regression run, coverage, check commands; may change tests and fix defects). The base skill version is raised; projects with *extend* skills receive the new base content (FR-124).
**Source**: D41 "The base skills shipped with SpecForge adopt the method of the skills SpecForge itself is built with … in a SpecForge edition".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A new project's Settings → Skills lists *design-story*, *implementation* and *test* as base stage skills; the base *implementation* skill contains the red–green–refactor rules with rule ids and the coverage DoD item; no base skill contains a literal `spec/` path or an instruction to change a story status.

---

## 16. Import an existing specification (Release 4)

### FR-153: Import an existing specification folder
**Description**: When the user adopts a folder (FR-079) whose chosen specification folder already exists and contains Markdown files, the adopt dialog switches to **import mode** instead of refusing the folder: the specification folder is pre-filled with a detected candidate (a folder holding `01_intent/` or `04_user_stories/`, e.g. `spec/` or `docs/spec/`) and stays editable; the dialog shows a preview of the mapping (FR-154) with the number of files per artifact type and the files that match no pattern, the foreign story status values found and the board column each maps to (FR-155), and the approval question (FR-156); *Analyse the codebase now* is off by default. Importing writes only `.specforge/project.yaml` (with the chosen `specRoot`) and `.specforge/mapping.yaml`; no file of the specification or the code is changed. After the import SpecForge indexes the specification and shows an import summary (artifacts per type, stories per column, blocked stories, files with issues, epic names without epic files).
**Source**: D43 (1) "the user chooses the folder where the existing specification resides … uses it as the project's specification root as it is"; "The import writes nothing but `.specforge/`".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Adopting a copy of a repository with `spec/01_intent/intent.md`, `spec/02_requirements/README.md` and 16 story files `spec/04_user_stories/US-0xx-*.md` without `kind:` front matter offers import mode with `spec` pre-filled, previews *1 intent · 16 stories · 3 supporting files*, and after *Import* the board shows the 16 stories; `git status` shows only `.specforge/` as new.

### FR-154: Configurable artifact mapping
**Description**: Each project has a **specification mapping** (`.specforge/mapping.yaml`): an ordered list of glob patterns relative to the specification root, each mapped to an artifact kind (intent, feature intent, requirements, design, epic, story, test concept), and a list of supporting files that are no artifacts (e.g. `README.md`, `backlog.md`, `_TEMPLATE.md`). The first matching pattern decides a file's kind when the file has no `kind:` in its front matter; an explicit `kind:` always wins; files without front matter are accepted. A missing mapping file means **front matter only** (an artifact's kind comes from its `kind:` key, as before Release 4), so existing projects behave unchanged; the **standard layout** (SpecForge's own folders, FR-002) is the pre-fill of a new mapping, and *Reset to standard layout* removes the file. The mapping is edited in the import dialog (FR-153) and in Settings → Project → *Specification mapping* with a live preview (files per kind, unmatched files); saving re-indexes the project. Story files found by the mapping need an `id:` (`US-xxx`) and a `title:` — taken from the first `#` heading when missing.
**Source**: D43 (2) "a configurable mapping per project (folder/file patterns → artifact type …) edited in the import dialog and in the settings and pre-filled with SpecForge's standard layout … an explicit `kind:` always wins".
**Priority**: Must Have
**Release**: R4
**Acceptance**: With the standard mapping, `spec/04_user_stories/US-003-backend.md` without `kind:` is indexed as story US-003 and `spec/04_user_stories/README.md` as a supporting file; after changing the story pattern to `stories/*.md` in Settings the preview shows the new count before saving, and saving re-indexes; a file with `kind: design` inside the stories folder stays a design artifact.

### FR-155: Status mapping and the Blocked marker
**Description**: The mapping holds a **status mapping** from the story status values used in the files (e.g. `ready for development`, `in progress`, `blocked`) to board statuses; SpecForge's own values map to themselves and need no entry. A value may map to *Backlog with the Blocked marker*. A **blocked** story is shown in Backlog with a *Blocked* badge and its reason — the text of the configured blocker section (default `## Blockers`) or of the front-matter key `blocked:` in SpecForge's own format; it cannot be moved to Ready (the move is refused with the reason) until a human clears the marker (*Clear blocked* on the card, written back per FR-157). Unknown status values are reported as index issues and the story is shown in Backlog with the issue. The marker is independent of dependency badges (FR-034).
**Source**: D43 (2) "foreign story status values → board columns"; D43 (3) "Backlog with a Blocked marker and the reason from its blocker section; it cannot be moved to Ready until a human clears the marker".
**Priority**: Must Have
**Release**: R4
**Acceptance**: A story file with `status: blocked` and a `## Blockers` section *ADR-001 not yet approved* is shown in Backlog with *Blocked — ADR-001 not yet approved*; dragging it to Ready is refused with that reason; after *Clear blocked* it can be moved; a story with `status: parked` (unmapped) appears in Backlog with the issue *Unknown status "parked"*.

### FR-156: Approval of imported artifacts
**Description**: The import asks once, per artifact kind, whether artifacts **without an `approval:` key** count as approved (*Treat the existing specification as approved?*; pre-selected: stories whose status maps to Ready, In Progress, Review or Done, and the intent when stories exist). The answer is stored in the mapping (`approvalDefaults`) and can be changed in the settings; an explicit `approval:` in a file always wins. No file is changed by the answer. Approving or un-approving such an artifact later writes `approval:` into that file (FR-157). Stories that count as approved can be moved to Ready; others need an approval first (FR-018 unchanged).
**Source**: D43 (4) "the import asks once whether the existing artifacts count as approved (per artifact type) — the answer is stored with the mapping, the files stay untouched".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Importing with *stories: approved* and *requirements: draft* lets the user move an imported Backlog story to Ready without approving it first, while the requirements show *Draft*; the story file is byte-identical after the import; approving a requirements file adds `approval: approved` to its front matter and changes nothing else.

### FR-157: Write-back in the file's own format
**Description**: When SpecForge changes an imported file — a board move, clearing the Blocked marker, the stage key, an approval — it writes **only the changed front-matter key**, keeps all other lines, key order, comments and the body byte for byte, and writes the status through the **reverse status mapping** (the first foreign value mapped to the target column, or the mapping's `write` override; SpecForge's own value if none exists). Keys SpecForge would add in its own format (`specforge:`, `kind:`) are not added to imported files. Files without front matter get a minimal front matter only when a key must be written. The result is shown in the usual change tracking (FR-072).
**Source**: D43 (5) "SpecForge writes back in the file's own format: the status through the reverse mapping, only the changed key, `approval:` only on an explicit approval, so the project's own skills keep working".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Moving an imported story from Backlog to Ready changes exactly one line from `status: backlog` to `status: ready for development` (with the mapping `ready for development → Ready`); `git diff` shows no other change; moving it to In Progress writes the mapped value and the `stage:` key and nothing else.

### FR-158: Dependencies from a Markdown section
**Description**: The mapping names a **dependencies section** (default `## Dependencies`); every list item in that section that starts with a story id (`- US-002 …`) becomes a blocking dependency of the story, the rest of the line its rationale. Front-matter `depends_on:` wins when present (the section is then ignored for that story). Dependencies read from the section are validated like all dependencies (FR-033: unknown ids and cycles are issues) and drive the *Blocked by n* badges, the graph and the queue order. SpecForge never rewrites the section.
**Source**: D43 (6) "dependencies listed in a Markdown section (`- US-xxx …`) become blocking dependencies (`depends_on:` wins)".
**Priority**: Should Have
**Release**: R4
**Acceptance**: A story whose `## Dependencies` lists `- US-002 (Spring Boot 4.2) – …` shows *Blocked by 1 (US-002)* while US-002 is not Done; with an additional `depends_on: [US-005]` in its front matter only US-005 counts.

### FR-159: Epic names without epic files
**Description**: A story whose `epic:` value is not an epic id (e.g. `epic: plattform`) is grouped under that **epic name**: the board's epic swimlanes, filters and the story drawer show the name; no dangling-reference issue is raised. The import summary and Specifications offer *Create epic files for n epic names*: SpecForge drafts one epic file per name (next free EP ids, title from the name, the stories listed) as a specification change the user reviews and keeps or discards (FR-072); keeping it does not rewrite the stories' `epic:` values — the mapping records name → epic id.
**Source**: D43 (7) "free epic names group stories into swimlanes, and the import summary offers to create epic files for them as a reviewed change".
**Priority**: Should Have
**Release**: R4
**Acceptance**: Stories with `epic: plattform` and `epic: modularisierung` show two swimlanes *plattform* and *modularisierung* without link issues; *Create epic files* proposes `EP-001-plattform.md` and `EP-002-modularisierung.md` in a review; after *Keep*, the swimlanes show *EP-001 plattform* and the story files are unchanged.

### FR-160: Written-back status values asked at import
**Description**: The import dialog (FR-153) and *Specification mapping* in the settings show, per board column, the **status value SpecForge writes** when a story moves there (FR-157). The value is pre-filled from (1) a status value found in the files that maps to the column, else (2) a status value the project **declares** — a backticked or quoted word in a line mentioning *status* of the project's Claude skills (`.claude/skills/*/SKILL.md`) or of a supporting file of the specification (index, backlog), whose column suggestion (FR-155) is that column —, else (3) SpecForge's own word, marked *not used by the project*. Declared values that no file uses are added to the status mapping so that they read back. A written value must map back to the same column (and, for Backlog, not to the Blocked marker); otherwise the field shows the issue and *Import* / *Save* stay disabled. The values are stored as the mapping's `write` entries; SpecForge's own word needs no entry.
**Source**: D44 (1) "written-back status values are asked at import … pre-filled from the values in the files, else from the status values the project declares … a written value must read back into the same column".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Importing a repository whose stories use only `blocked` and `done` and whose `.claude/skills/generate-userstories/SKILL.md` says the status must be `ready for development`, `blocked`, or `done` pre-fills *Ready → ready for development* and *Backlog → backlog (not used by the project)*; after the import, moving a story to Ready writes `status: ready for development`; entering `done` for Ready shows *"done" reads back as Done* and disables *Import*.

### FR-161: Blocker lines that only wait for stories
**Description**: A line of a story's blocker section (FR-155) that **only waits for other stories** — it references story ids and no other ids (e.g. `ADR-001`, `D1`), or no id at all while it names stories (*story*, *stories*, *Stories*) and the story has dependencies — is no Blocked reason: the story's dependencies (FR-158, FR-034) already express the wait. The Blocked reason consists of the remaining lines; a story whose blocker section holds only such lines gets **no Blocked marker** and sits in the column its status maps to without the marker (Backlog for a blocked value). The file is not changed. The import preview and summary say how many stories only wait for dependencies.
**Source**: D44 (2) "blocker lines that only wait for stories … are not a Blocked reason … a story without any other blocker line gets no Blocked marker; the file is unchanged".
**Priority**: Should Have
**Release**: R4
**Acceptance**: A story with `status: blocked`, `## Dependencies` listing US-002 and a `## Blockers` section with only *US-002 ist noch nicht done.* is shown in Backlog without *Blocked* and with *Blocked by 1*; a story whose blocker section also says *ADR-001 is not yet approved* is blocked with only that line as its reason.

### FR-162: Removing the blocker section with Clear blocked
**Description**: *Clear blocked* (FR-155) of a story whose file contains the blocker section asks *Clear the Blocked marker of US-xxx?* with the checkbox **Also remove the Blockers section** (checked) and the section's text. Confirming writes the status per FR-157 and, when checked, removes the section — its heading and all lines up to the next heading of the same or a higher level (subsections included) — and nothing else. A story in SpecForge's own format (`blocked:` key, no section) is cleared without the question.
**Source**: D44 (3) "*Clear blocked* of a story whose file has a blocker section asks Also remove the Blockers section (checked by default) — the only write beyond the changed key, and only on that explicit choice".
**Priority**: Should Have
**Release**: R4
**Acceptance**: Clearing an imported story with a `## Blockers` section and the checkbox left checked changes the status line and removes the section in `git diff`, the other sections stay byte-identical; with the checkbox unchecked only the status line changes.

### FR-163: Board workflow chosen at import
**Description**: The import dialog asks *Workflow on the board*: **Classic (In Progress)**, pre-selected, or **Default (Design → Build → Test)** (FR-138). Classic is pinned by writing the Classic template to `.specforge/pipeline.yaml`; Default needs no file (`createdWith: R4`). The dialog's note lists the files the import writes. The choice can be changed later in Settings → Pipeline (FR-139).
**Source**: D44 (4) "the import dialog asks for the board workflow: Classic (In Progress) pre-selected, or Default (Design → Build → Test); Classic is pinned in `.specforge/pipeline.yaml`".
**Priority**: Should Have
**Release**: R4
**Acceptance**: Importing with the pre-selection shows the board with an *In Progress* column and writes `.specforge/pipeline.yaml`; importing with *Default* shows *Design*, *Build* and *Test* columns and writes no pipeline file.

### FR-164: Readable import results
**Description**: (1) A Blocked reason made of several blocker lines is shown as a list — one item per line, as written — on the card, in the drawer and in the import summary; (2) the Backlog header's *n blocked* count stays on one line in narrow columns; (3) supporting files (FR-154) are listed apart from artifacts: Specifications shows them in a collapsed *Supporting files* group without approval badges, the dashboard's artifact list leaves them out; (4) the import dialog keeps *Cancel* / *Import* visible while its content scrolls.
**Source**: D44 (5) "import results stay readable: several blocker lines are shown as a list, the Backlog's blocked count fits narrow columns, supporting files are listed apart from artifacts, the import dialog keeps its actions in view".
**Priority**: Could Have
**Release**: R4
**Acceptance**: A story with two blocker lines shows two list items on its card; at a 180 px column the header reads *Backlog 14 · 14 blocked* on one line; `spec/04_user_stories/README.md` appears under *Supporting files* and not in the dashboard's artifact list; at 1280 × 800 *Import* is visible without scrolling.

### FR-165: Clearing a blocker without a Backlog status value
**Description**: When an imported story is cleared (FR-155, FR-162) and the project has **no own status value for Backlog** — no `write` entry, no non-blocked status value mapped to Backlog, and no story whose file holds such a value —, the *Clear blocked* dialog asks *Then*: **Move to Ready** (pre-selected; writes the project's Ready value, FR-157) or *Keep in Backlog* (writes SpecForge's word, marked *not used by the project*). Move to Ready is the human transition Backlog → Ready (FR-030) in the same write and is refused for the same reasons (e.g. an unapproved story). With an own Backlog value the dialog does not ask.
**Source**: D45 (1) "when the project has no own status value for Backlog … *Clear blocked* asks what follows: Move to Ready (pre-selected) … or Keep in Backlog".
**Priority**: Should Have
**Release**: R4
**Acceptance**: In a project whose stories use only `blocked`, `done` and `ready for development`, *Clear blocked* of US-003 shows *Move to Ready (writes "ready for development")* selected; confirming moves the card to Ready and `git diff` shows `-status: blocked` / `+status: ready for development` only; choosing *Keep in Backlog* writes `status: backlog`.

### FR-166: Status and blocker edits do not flag impact
**Description**: The content hash of a story (FR-071) leaves out its blocker section (the mapping's `blockers` heading, default *Blockers*) — like the front matter, which already holds the status. Clearing a blocker, removing the blocker section or editing it therefore flags no dependent or downstream element as *Potentially impacted*; changes to the description, acceptance criteria or other sections still do.
**Source**: D45 (2) "status and blocker edits are no content change: a story's Blockers section does not count for *Potentially impacted*".
**Priority**: Should Have
**Release**: R4
**Acceptance**: After *Clear blocked* with *Also remove the Blockers section* on an approved US-003 that US-004, US-012 and US-013 depend on, none of them is *Potentially impacted*; editing US-003's acceptance criteria still flags them as before.

### FR-167: Index files kept in step with written statuses
**Description**: When SpecForge writes the status of an **imported** story (a file without `kind:`, FR-157), it also updates the specification's supporting files (FR-154) that list the story: in a Markdown table with a *Status* column, the row containing the story id gets the new value — only if the cell held the old value —; in a table with a *Status* column followed by a *Count*/*Anzahl* column, the old value's count goes down and the new value's up (a missing row is added before the total row of a two-column table). Only those cells change (minimal line edits, CRLF and padding kept); nothing else in the file. SpecForge's own format is unchanged.
**Source**: D45 (3) "when SpecForge writes an imported story's status, it also updates that story's status cell in the tables of the specification's supporting files … and the matching Status / Count rows — only cells that held the old value".
**Priority**: Should Have
**Release**: R4
**Acceptance**: Moving imported US-003 from `blocked` to Ready changes `| US-003 | … | blocked |` to `… | ready for development |` in `backlog.md` and `README.md`, and the counts `blocked 14 → 13`, `ready for development 0 → 1`; `git diff` shows only those lines.

### FR-168: Next step respects later phases
**Description**: The next-step engine (FR-086) and the phase stepper (FR-080) skip an earlier specification phase that has **no artifacts** when a later specification phase has artifacts: it is not the current or recommended phase and no *Generate …* step is proposed for it. Generating it stays possible from Specifications.
**Source**: D45 (4) "an earlier specification phase without artifacts is not recommended when a later phase already has artifacts".
**Priority**: Could Have
**Release**: R4
**Acceptance**: An imported project with an approved intent, two draft design files, stories and no requirements recommends *Review and approve the design*, not *Generate the requirements*; the stepper's recommended phase is Design.

### FR-169: Dependency waits are no own Backlog value
**Description**: For the *Then* question of FR-165, a story counts as using an own Backlog value only when its file holds a status value that maps to Backlog **without** the Blocked marker. A story whose file holds a blocked value but only waits for its dependencies (FR-161 (2), no Blocked marker) does not count.
**Source**: D46 (1) "a story whose file says `blocked` but only waits for its dependencies … does not count as a story using a Backlog value".
**Priority**: Should Have
**Release**: R4
**Acceptance**: In a project with `blocked`, `ready for development` and `done`, where US-018 is `blocked` and only waits for US-017, *Clear blocked* of US-003 still asks *Then* with *Move to Ready* selected and does not write `status: backlog`.

### FR-170: SpecForge's words in the project's spelling
**Description**: When the project has no status value for a column (no `write` entry, no non-blocked mapped value), SpecForge writes its own word for the column in the project's spelling: with spaces between words when any of the project's status values contains a space, with hyphens when any contains a hyphen, otherwise unchanged (`in_progress`). Reading a status value, a board word in any of these spellings (`in progress`, `In-Progress`) maps to its column. The import (FR-153, FR-160) keeps a value spelled differently from SpecForge's word (e.g. a declared `in progress`) as a mapping entry, so it counts as the project's own.
**Source**: D46 (2) "for a column the project has no value for … SpecForge writes its own word in the project's spelling".
**Priority**: Should Have
**Release**: R4
**Acceptance**: In pmd (values `ready for development`, `blocked`, `done`) a story moved to In Progress gets `status: in progress` in its file and in `backlog.md`; the board re-reads it as In Progress; *Status values SpecForge writes* shows `in progress`.

### FR-171: No empty count rows of SpecForge's words
**Description**: When FR-167 lowers a count in a two-column *Status / Count* table to 0 and the row's value is not part of the project's vocabulary (a mapped status value or a `write` value), the row is removed. Rows of the project's own values stay, also at 0; count columns in wider tables are only counted.
**Source**: D46 (3) "a Status / Count row of a two-column table whose value is not part of the project's vocabulary is removed when its count drops to 0".
**Priority**: Could Have
**Release**: R4
**Acceptance**: After US-017 goes from In Progress to Review in pmd, `backlog.md` has `| review | 1 |` and no `| in progress | 0 |` row; `| ready for development | 0 |` stays.

### FR-172: What runs do not see
**Description**: In git mode the board shows, while there is something to show, a notice that runs start from the last commit of the current branch and what they would not see: files under the specification root that were never committed, new or changed files under `.claude/skills/`, and changed or new code files (outside the specification root, `.specforge/` and `.claude/`). With uncommitted specification or skill files it offers **Commit specification**, which commits exactly the uncommitted files under the specification root, `.specforge/` and `.claude/skills/` on the current branch (FR-072 rules: hooks may refuse, nothing else is staged). Code changes are only named. *Dismiss* hides the notice for the session until what is uncommitted changes. The import summary (FR-153) shows the same notice.
**Source**: D47 (1) "runs only see committed work … SpecForge names on the board (and in the import summary) what runs would not see … and offers Commit specification".
**Priority**: Should Have
**Release**: R4
**Acceptance**: After importing pmd (untracked `spec/` and `.claude/`, 31 changed files) the board says *Runs start from the last commit on feature/US-001-java-25* with the counts of specification files, skills and code files; *Commit specification* commits the specification and skill files only, the notice then names only the code files; in non-git mode no notice appears.

### FR-173: Classic runs commit their work
**Description**: After a completed implementation, retry, resume or correction run outside a pipeline stage (git mode), SpecForge commits the run's remaining changes on the story branch after the checks, as `<story>: Implementation` (corrections: `<story>: Corrections`) with the run summary as body — like stage commits (FR-141): the user's identity (else SpecForge's), hooks and signing skipped. Nothing to commit → no commit. Non-git mode is unchanged.
**Source**: D47 (2) "after a completed Classic implementation or correction run SpecForge commits the run's remaining changes on the story branch".
**Priority**: Must Have
**Release**: R4
**Acceptance**: After US-017 reaches Review, `git log -1 specforge/US-017` shows `US-017: Implementation` with the files the run changed; the review diff and the merge instructions are unchanged.

### FR-174: Settled blocker sections on Move to Ready
**Description**: When a user moves an imported story (FR-157) from Backlog to Ready and its blocker section only waits for stories (FR-161) that are all Done (a line without ids waits for the story's dependencies), SpecForge shows the section and offers *Also remove the Blockers section* (checked); confirming removes it in the same write as the status. Without such a section the move happens at once, as before.
**Source**: D47 (3) "moving an imported story from Backlog to Ready offers to remove its blocker section when every line only waits for stories and all of them are Done".
**Priority**: Should Have
**Release**: R4
**Acceptance**: With US-017 Done, moving US-018 (Blockers: "US-017 ist noch nicht `done`.") to Ready asks *Move US-018 to Ready?*; confirming writes `status: ready for development` and removes the section; with US-017 still in Review the move does not ask.

### FR-175: Count rows in wide tables
**Description**: FR-167 and FR-171 also apply to a *Status / Count* column pair inside a wider table: a missing value gets a new row in which only Status and Count are filled (before the row holding the total), and such a row — all other cells empty, value not part of the project's vocabulary — is removed when its count drops to 0. Rows with other cells filled are only counted.
**Source**: D47 (4) "a Status / Count column pair inside a wider table also gets a row for a new value … and loses it again at 0".
**Priority**: Could Have
**Release**: R4
**Acceptance**: In pmd's README (`| Größe | Anzahl | | Status | Anzahl |`) US-017 → In Progress adds `|  |  | | in progress | 1 |` before `| L | 2 | | **Gesamt** | **26** |` and lowers `ready for development`; at Done the row is gone and `done` is 3.


### FR-176: Story details in the board drawer
**Description**: Clicking a story card (or pressing Enter on it) slides the story drawer in from the right, JIRA-style. The drawer is 640 px wide by default and can be resized by dragging its left edge or with the keyboard (480 px up to 75 % of the window; the width is remembered per user). Its header shows the story id, title, board status (with stage and sub-state), approval and an action bar; below are three tabs: **Details** — the story's content rendered from its Markdown sections in file order (description, acceptance criteria with their check state, technical notes, …, in the file's own headings, also for imported stories) and its properties (size, epic, requirements and design links, dependencies, Blocked marker); **Activity** — queue position, runs, the stage timeline (FR-151) and, for stories in Review, the review (FR-043); **Trace** — the trace panel (FR-016) and rejected branches. Stories in Review open on *Activity*, all others on *Details*. The board stays usable while the drawer is open; clicking another card switches the drawer to that story.
**Source**: D48 (1) "the drawer slides in from the right at 640 px, resizable … header … tabs Details, Activity and Trace".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Clicking US-005 on the board shows its description, its acceptance criteria as a checklist and its technical notes under *Details*; dragging the left edge to 900 px and reopening the drawer after a restart shows it at 900 px; a story in Review opens on *Activity* with the review.

### FR-177: Edit a story section in the drawer
**Description**: In *Details*, each section of a story in **Backlog** or **Ready** can be edited in place: clicking the section (or its edit icon, or Enter on the focused section) turns it into an inline Markdown editor (the shared rendered editor of FR-183, with its *Source* tab) with *Save* (Ctrl/Cmd+Enter) and *Cancel* (Esc); the title is edited the same way. Saving replaces only that section's body (or the `title`), keeps every other byte of the file, and is refused with the conflict dialog when the file changed meanwhile (FR-012 save rules). Manual edits keep the approval; the direct-edit scope suggestion (FR-114) applies to approved stories. Stories in **In Progress** and **Review** are read-only with the hint "Changes would not reach the running agent — use *Request corrections*"; **Done** stories are read-only with *Create rework story* (FR-109). An editor with unsaved changes asks before the drawer switches story or closes.
**Source**: D48 (2) "clicking a section opens it inline as a Markdown editor and saving writes only that section"; D48 (3) "editable only in Backlog and Ready".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Editing AC-2 of a Ready story and saving changes only the lines of the *Acceptance Criteria* section on disk (`git diff`), the story stays approved and in Ready; a story in Review shows no edit icons and the read-only hint.

### FR-178: Refine a story with AI from the drawer
**Description**: For a story in Backlog or Ready the drawer offers **Refine with AI** for the whole story or for one section (section menu), with a free instruction (e.g. "make the acceptance criteria measurable", "add error cases"). It runs as a specification refinement (FR-014) limited to the story file; while it runs the drawer shows its progress and questions (FR-147); the proposal is shown as a diff with *Keep* / *Discard*. Keeping makes the story Draft (FR-014). For a story in **Ready**, *Keep* first confirms "US-xxx goes back to Backlog until you approve it again" and then writes Draft and the Backlog status in one write. Not offered in limited mode (capability explanation) or for stories in In Progress, Review or Done.
**Source**: D48 (4) "AI changes that are kept make the story Draft … for a story in Ready … it goes back to Backlog"; D48 (5) "Refine with AI (whole story or one section, free instruction)".
**Priority**: Should Have
**Release**: R4
**Acceptance**: *Refine with AI* on the *Acceptance Criteria* of a Ready story with "add error cases" shows a diff of that section; *Keep* asks for confirmation, then the story is Draft in Backlog and the file holds the new criteria; *Discard* leaves the file unchanged.

### FR-179: AI review of a story from the drawer
**Description**: For a story in Backlog or Ready the drawer offers **AI review**, the quality check (FR-082) of the story file (INVEST, testable acceptance criteria, links to requirements, dependencies). Its findings appear in the *Details* tab above the sections, ordered by severity, each with its location (clicking it scrolls to and highlights the section), explanation and *Apply fix* (a proposal reviewed like FR-178, with the same Ready guard) or *Dismiss*. A badge on the tab counts open findings; findings of an earlier review stay until dismissed or the story changes.
**Source**: D48 (5) "AI review (quality check with findings, Apply fix / Dismiss)".
**Priority**: Should Have
**Release**: R4
**Acceptance**: AI review of a story whose acceptance criteria are not testable returns a finding located at *Acceptance Criteria*; *Apply fix* shows the diff, *Keep* writes it (Ready: after the Back-to-Backlog confirmation) and the finding is marked applied.

### FR-180: Split a story with AI
**Description**: For a story in Backlog or Ready the drawer offers **Split story**: an AI run proposes 2–4 smaller stories that together cover the original's acceptance criteria (optionally guided by an instruction). The review lists the proposed stories (title, size, acceptance criteria, dependencies among them) and the changes to the original and its dependents; *Keep* writes them in one change: each part gets the next free story id, `approval: draft`, `status: backlog` (in the project's vocabulary for imported projects), the original's epic, the original's dependencies plus those among the parts, and `split_from: <original id>`; the original keeps its file and id, gets `superseded_by: [ids]`, leaves the board and the dependency graph and is shown as *Split into …* in search, trace and its own drawer (read-only); stories that depended on the original depend on all parts. Ids are never reused or renumbered. *Discard* changes nothing. A superseded story cannot be moved or started.
**Source**: D48 (5) "Split story (2–4 proposed stories)"; D48 (6) "the parts get new ids … the original stays as a file with superseded_by … stories that depended on the original depend on all parts".
**Priority**: Could Have
**Release**: R4
**Acceptance**: Splitting US-030 (size L, 6 ACs) into two parts and keeping creates US-0xx and US-0yy in Backlog (Draft) with `split_from: US-030`; US-030 has `superseded_by: [US-0xx, US-0yy]` and is no longer on the board; US-031, which depended on US-030, now depends on both parts.

### FR-181: Ask the chat about a story
**Description**: The drawer's action menu offers **Ask in chat**: it opens the chat area (FR-135) with a new thread titled after the story, the story file attached as context (path and id), and the cursor in the message field; nothing is sent until the user sends a message. Chat rules (FR-091 / FR-092) apply unchanged: changes to the story file made by the chat are approved per write, revertible, and make the story Draft.
**Source**: D48 (5) "Ask in chat (opens the project chat with the story as context)".
**Priority**: Could Have
**Release**: R4
**Acceptance**: *Ask in chat* on US-005 opens the chat area with a thread "US-005: <title>" showing the story as attached context and an empty message field; the first message the user sends includes the story file in the agent's context.

### FR-182: Full view of a story
**Description**: The drawer header offers **Maximize**, which shows the same story view (header, tabs, editing, actions) as a full page over the board, with *Restore* to return to the drawer at its previous width and *Close*; Esc restores first, then closes. The full view is reachable by keyboard and keeps unsaved section edits when toggled.
**Source**: D48 (1) "Maximize shows the same content as a full page over the board".
**Priority**: Could Have
**Release**: R4
**Acceptance**: With a section editor open, *Maximize* shows the story full-page with the editor and its unsaved text; *Restore* returns to the drawer at its width; Esc twice closes it.


### FR-183: Rendered Markdown editing by default
**Description**: Every Markdown editor of SpecForge — the intent and specification editors, the draft editor of the intent workshop, the section editor of the story drawer (FR-177) and the skill text in Settings → Skills — opens in a **rendered view that can be edited directly**: headings, paragraphs, bold/italic/code, links, bullet and numbered lists, task lists (checkboxes toggle with a click or Space), tables (cells editable, rows/columns added and removed), fenced code blocks (with language), block quotes, horizontal rules and images (relative paths from the workspace). Typing Markdown shortcuts (`## `, `- `, `1. `, `[ ] `, `**…**`, `` ` ``) converts them as in common editors; Undo/Redo work as usual. The side-by-side source/preview split view is removed. Raw HTML is never rendered as markup (FR-012 safety).
**Source**: D49 (1) "every Markdown editor … opens in a rendered view that can be edited directly … the split view is removed".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Opening `requirements_summary.md` shows its tables rendered; changing a priority cell to *Could Have* and saving changes that table row on disk; typing `## Scope` at the start of a new line produces a heading.

### FR-184: Switch between rendered and source view
**Description**: A tab bar at the **bottom** of every Markdown editor offers *Rendered* and *Source* (CodeMirror Markdown editor as before); Ctrl/Cmd+/ toggles. A document always opens in *Rendered*; a switch holds while the document stays open (also across saves). Switching keeps the current content including unsaved changes, the dirty state and the scroll position of the block at the top of the view; the search and quality-finding jumps (*go to line*) work in both views (the rendered view scrolls to and highlights the block containing the line).
**Source**: D49 (2) "a tab bar at the bottom of the editor switches between Rendered and Source … every document opens rendered".
**Priority**: Must Have
**Release**: R4
**Acceptance**: Editing a paragraph in *Rendered*, switching to *Source* shows the edit unsaved; switching back keeps it; reopening the file shows *Rendered* again; a quality finding at line 120 scrolls the rendered view to the block of line 120.

### FR-185: Only changed blocks are rewritten
**Description**: Saving after edits in the rendered view writes the original file text with **only the top-level blocks the user changed** replaced by their new Markdown; every unchanged block, the front matter and the whitespace between unchanged blocks keep their original bytes (line endings included). Inserted blocks are written with the file's line ending; deleted blocks are removed with their separating blank line. A rendered view that is opened and saved without edits changes nothing. The same applies to section edits (FR-177) and skill texts.
**Source**: D49 (3) "SpecForge compares the edited document block by block … and writes Milkdown's Markdown only for blocks the user changed".
**Priority**: Must Have
**Release**: R4
**Acceptance**: In an imported story using `*` bullets and CRLF line endings, checking one acceptance-criterion box in the rendered view and saving changes exactly that line (`git diff`: one line); all other bullets keep `*` and CRLF.

### FR-186: Properties bar for front matter
**Description**: In the rendered view the YAML front matter is not shown as text but as a read-only **properties bar** above the content: status, approval, size, epic and, as chips, requirements/design links and dependencies (artifact kinds show their own keys; unknown keys under *More*). Chips that name an artifact or element open it. The front matter is edited only in *Source*; the rendered view never changes it.
**Source**: D49 (4) "front matter as a read-only properties bar in the rendered view … edited only in Source".
**Priority**: Should Have
**Release**: R4
**Acceptance**: A story with `status: ready`, `approval: approved`, `size: M`, `epic: EP-002` shows those values in the bar and no YAML text; clicking `EP-002` opens the epic; the bar offers *Edit in Source*, which switches to *Source* with the cursor in the front matter.

### FR-187: Protected source blocks
**Description**: Content the rendered editor cannot represent without loss — raw HTML, HTML comments, reference-style link definitions, footnotes, unknown fenced or inline syntax such as `{{placeholders}}` in skills, and any top-level block whose Markdown would not read back to the same structure — is shown in the rendered view as a **protected source block** (monospace, labelled *Source*), editable as plain text and written back exactly as typed; it is never re-serialised. Each protected block offers *Edit in Source*.
**Source**: D49 (3) "content the rendered view cannot represent without loss … is shown as a protected source block".
**Priority**: Should Have
**Release**: R4
**Acceptance**: A base skill containing `{{folders.stories}}` and an HTML comment opens with both as protected blocks; editing a paragraph elsewhere and saving leaves the placeholder line and the comment byte-identical.

### FR-189: Formatting toolbar in the Markdown editor
**Description**: Every Markdown editor (FR-183) shows a fixed toolbar at its top as soon as it has focus. Small icon buttons, each with a tooltip naming the function and its shortcut, offer: block type (Normal, Heading 1–4), bold, italic, strikethrough, inline code, link (insert / edit / remove), clear formatting, bullet / numbered / task list, indent / outdent, quote, code block (with language), horizontal rule, undo / redo. Buttons show the state at the cursor (active format highlighted, unavailable functions disabled). The toolbar works in the *Rendered* view (ProseMirror commands) and in the *Source* view (Markdown syntax inserted around the selection or at the line start); it is reachable by keyboard (Alt+F10 or Tab from the editor's frame, arrow keys between buttons) and wraps into an overflow menu when the editor is narrow (story drawer section).
**Source**: D51 (1), (2).
**Priority**: Must Have
**Release**: R4
**Acceptance**: Clicking into a requirements file shows the toolbar; selecting a word and pressing the *Bold* button makes it bold and the button shows as active; *Heading 2* turns the paragraph into `## …`; in *Source* the same buttons wrap the selection in `**` and prefix `## `; hovering a button shows e.g. *Bold (Ctrl+B)*; saving writes only the changed block (FR-185).

### FR-190: Table tools
**Description**: The toolbar's *Table* button inserts a table with a chosen size (rows × columns picker, header row included). While the cursor is in a table a context toolbar offers: insert row above / below, insert column left / right, delete row, delete column, column alignment (left / centre / right — the only alignment Markdown supports) and delete table; every button has an icon and a tooltip.
**Source**: D51 (3).
**Priority**: Should Have
**Release**: R4
**Acceptance**: *Table* → 3 × 2 inserts a GFM table with a header row; with the cursor in column 2, *Insert column right* adds a column and *Align centre* writes `:---:` for that column only; *Delete table* removes the whole table; the saved file contains a valid GFM table.

### FR-191: Images in the specification
**Description**: The toolbar's *Image* button opens a file chooser (PNG, JPEG, GIF, SVG, WebP; at most 10 MB); pasting or dropping an image file does the same. SpecForge copies the image into `<spec root>/assets/` (the file name is kept; on a name clash a numeric suffix is added) and inserts `![alt text](relative path)` with an alt text the user is asked for. The rendered view shows images stored in the project; images outside the project or other files are refused with an explanation.
**Source**: D51 (4).
**Priority**: Should Have
**Release**: R4
**Acceptance**: Choosing `diagram.png` in a design file copies it to `spec/assets/diagram.png`, inserts `![Login flow](../assets/diagram.png)` (path relative to the document) and shows the image in the rendered view; a second `diagram.png` becomes `diagram-2.png`; a 20 MB file is refused with the size limit.

### FR-192: Section tools
**Description**: For documents with a known kind (intent, requirements, design, epic, story, test concept, skill text excluded) the toolbar offers *Section +*: a menu of the required sections of the effective skill for that kind (FR-125), missing sections first and marked, which inserts the heading with a placeholder line at the position the skill's order implies; and, for the section at the cursor (heading plus content up to the next heading of the same or higher level), *Move section up*, *Move section down* and *Delete section* (with confirmation when it is not empty).
**Source**: D51 (5).
**Priority**: Should Have
**Release**: R4
**Acceptance**: In a story without *Business Value*, *Section +* lists it first as missing and inserts `## Business Value` before *Description*; *Move section down* on *Description* swaps it with the next section including all its content; spec validation (FR-125) no longer reports the inserted section as missing.

### FR-193: Element IDs and references
**Description**: *Next ID* inserts the next free element ID of the scheme used at the cursor (`AC-n` in a story's acceptance criteria, `FR-nnn` / `NFR-nnn` in requirements, `UC-nnn` in use cases, …), computed across the whole specification so IDs are never reused (deprecated IDs included). *Reference* opens a search over all element IDs and titles of the project and inserts the chosen ID at the cursor.
**Source**: D51 (5).
**Priority**: Could Have
**Release**: R4
**Acceptance**: In a requirements file whose highest ID is FR-188, *Next ID* inserts `FR-189` even if FR-188 is marked deprecated; in a story with AC-1 – AC-3, *Next ID* in the criteria list inserts `AC-4`; *Reference* → typing `login` lists `UC-001 Log in` and inserts `UC-001`.

### FR-194: Specification types as tabs
**Description**: The Specifications area shows one **tab per specification type** above the document instead of the artifact list on the left: *Requirements* · *Design* · *Epics & Stories* · *Test concepts* · *Decisions* (FR-200) · *Supporting files* (imported projects, FR-158). The tab label carries the number of files and a marker when files are in Draft. The *Generate* panel shows in the tab of the phase it produces, the *Epics* panel in *Epics & Stories*. A type without files is shown greyed out (still focusable) with the reason and, where one exists, the action that creates it (e.g. *No test concepts yet — Generate test concepts*). The tablist is operable with ←/→/Home/End; the chosen tab and file are remembered per project; links from the dashboard, trace, search and the phase stepper open the right tab and file. The editor gets the full content width (reading width 860 px, centred).
**Source**: D53 (1).
**Priority**: Must Have
**Release**: R4
**Acceptance**: In a project with requirements, design and stories but no test concepts, the area shows the six tabs with *Test concepts* greyed out and the reason in its tooltip; opening *Design* shows the design files and no list on the left; at 1280 × 800 the document column is at least 860 px wide; a trace link to `UC-004` opens the *Design* tab with `use_cases.md`.

### FR-195: File choice within a specification tab
**Description**: Within a tab, a type with **up to 8 files** shows them as a second row of **file chips** (file title, a Draft/Approved status dot with text in the tooltip, the open file selected); a type with **more files** (typically stories) shows a **searchable picker** — a button with the open file's ID and title that opens a list filtered as the user types (ID, title, status), operated with ↑/↓/Enter and Esc. Unsaved changes in the open file ask *Discard changes?* before another file opens (as before).
**Source**: D53 (1) "file chips … searchable picker".
**Priority**: Must Have
**Release**: R4
**Acceptance**: *Requirements* with four files shows four chips, the Draft file with an outlined dot; *Epics & Stories* with 120 stories shows the picker; typing `login` and pressing Enter opens the first matching story; with unsaved edits the confirmation appears first.

### FR-196: Collapsible assistance panel
**Description**: The panel beside the document (quality check, refine with AI, trace) in the Specifications and Intent areas is **collapsible**. Collapsed — the default — it is a narrow rail of icon buttons with counts (open quality findings, trace links) and tooltips; a toggle in the editor header (and each rail icon) opens the panel at its section. The open/closed state is remembered per user (not per project). Starting a quality check or a refinement from elsewhere (e.g. the next-step card) opens the panel.
**Source**: D53 (2).
**Priority**: Should Have
**Release**: R4
**Acceptance**: On first use the panel is collapsed and the rail shows *Quality check* with the finding count; clicking it opens the panel at the quality section; after a restart the panel is open again; in the Intent area the same toggle works.

### FR-197: Settings as tabs
**Description**: Settings shows its sections as **tabs** (Environment · Appearance · Agent · Approval rules · Project · Skills · Pipeline · Mapping …, only the sections that exist for the current project) instead of one long page with an anchor navigation; one section is visible at a time. Deep links (`#settings-pipeline`, `SettingsArea.initialSection`, the setup checklist's links) open the matching tab; unsaved changes in a section ask before switching tabs.
**Source**: D53 (3).
**Priority**: Should Have
**Release**: R4
**Acceptance**: Opening Settings shows the tab bar and the first section only; the setup checklist item *Review the pipeline* opens the *Pipeline* tab; the URL fragment changes with the tab; ←/→ move between tabs.

### FR-198: Collapsible chat thread list and thread switcher
**Description**: The thread list of the chat area is **collapsible** (state remembered per user); the chat header shows a **thread switcher** (current thread title with a searchable list of threads and *New thread*) that works with the list collapsed.
**Source**: D53 (3).
**Priority**: Could Have
**Release**: R4
**Acceptance**: Collapsing the thread list widens the conversation; the header switcher lists the threads and opens the chosen one; *New thread* starts a thread.

### FR-199: Setup wizard steps on top
**Description**: The setup wizard shows its steps as a **horizontal stepper above the content** (done / current / later, numbered, labelled) instead of the step list on the left; the content uses the full width (forms keep their 560 px). Below 1280 px the stepper shows the labels of the current step only, the others as numbers with tooltips.
**Source**: D53 (3).
**Priority**: Could Have
**Release**: R4
**Acceptance**: The wizard shows *1 Runtime · 2 Provider · …* on top with the current step highlighted; finished steps can be revisited by clicking them; keyboard and screen readers get the step state (`aria-current="step"`).

### FR-200: Decision register
**Description**: The *Decisions* tab of the Specifications area lists every **architecture decision** (`ADR-n` headings in design files) and every **intent decision** (`Dn` rows of the intent's decisions table) as a register: ID, title, status (*Proposed*, *Accepted*, *Deprecated*, *Superseded* — from the `**Status**` line or the row's text; unknown otherwise), date when present, and file. Filter chips select the type (*ADR* / *Intent*) and status (with counts); a search filters by ID and title. Choosing an entry opens its file in the editor scrolled to and highlighting its heading (or table row). *Proposed* ADRs show *Review in decision review*, which opens the decision review (FR-083) at that item — accepting or rejecting stays a human decision there. The register follows the index (external edits appear after re-indexing).
**Source**: D53 (4) "a Decisions tab … register … opens the file at the heading".
**Priority**: Must Have
**Release**: R4
**Acceptance**: In SpecForge's own specification the register lists ADR-001 – ADR-040 and D1 – D53; the chip *Proposed* shows only proposed ADRs; searching `pipeline` lists ADR-032 and D36; choosing ADR-039 opens `c4_architecture.md` at `### ADR-039`; a proposed ADR's *Review in decision review* opens that item.

### FR-201: New ADR from the register
**Description**: *New ADR* in the register asks for a title (and, with several design files containing ADRs, the target file — default: the file with the most ADRs) and inserts at the end of that file's ADR section a template `### ADR-<next>: <title>` with `**Status**: Proposed (<date>)`, *Context*, *Decision*, *Alternatives*, *Consequences*; the number is the highest ADR number across the specification plus one (deprecated included, FR-193). The file opens in the editor at the new heading with the change unsaved, so the user writes and saves it; the ADR decision-log table, if the file has one, gets a row as well. Approving the file follows the normal artifact approval.
**Source**: D53 (4) "*New ADR* inserts a template with the next ADR number".
**Priority**: Should Have
**Release**: R4
**Acceptance**: With ADR-040 as the highest number, *New ADR* "Tabbed layouts" inserts `### ADR-041: Tabbed layouts` with the four sections and status Proposed into `c4_architecture.md`, adds the log row, and opens the editor there unsaved; *Discard* leaves the file unchanged.

### FR-202: Architecture decisions on the dashboard
**Description**: The dashboard shows a card *Architecture decisions* (context column) with the number of decisions per status, the three most recently added or changed ADRs (by file position or date) and — highlighted — the proposed ADRs waiting for a decision with *Review* (decision review) and *Open register*. Without ADRs the card offers *Open register* only for projects with a design phase; it is hidden before the design phase.
**Source**: D53 (4) "a dashboard card *Architecture decisions*".
**Priority**: Should Have
**Release**: R4
**Acceptance**: A project with 40 accepted and 1 proposed ADR shows *40 accepted · 1 proposed*, the proposed ADR with *Review*, and the latest three; *Open register* opens the *Decisions* tab.

### FR-203: Go to element
**Description**: **Ctrl/Cmd+P** (and a search button in the top bar) opens *Go to element*: a search over every element ID and title of the project (requirements, use cases, ADRs, intent decisions, epics, stories, test concepts) with ID, title, kind and file; Enter opens the element where it lives — artifacts in their Specifications tab or the Intent area scrolled to the heading, stories in the board's story drawer. Ctrl/Cmd+K stays *Link* inside the editor. The dialog is keyboard-only operable and shows recent elements when empty.
**Source**: D53 (4) "quick search *Go to element*".
**Priority**: Should Have
**Release**: R4
**Acceptance**: Ctrl+P, typing `ADR-03` lists ADR-030 – ADR-039; Enter on ADR-034 opens the *Decisions*/design file at that heading; `US-005` opens the story drawer; Esc closes the dialog and returns focus.

### FR-204: Decisions in the story drawer
**Description**: The story drawer lists the **decisions that apply to the story**: ADRs and intent decisions referenced in the story file, in its epic, or in the requirements and design elements it links (one trace hop); each with ID, title and status, *via* what it applies (e.g. *via UC-004*), and a link that opens it (FR-200). A *Proposed* decision is marked.
**Source**: D53 (4) "ADRs in the story drawer".
**Priority**: Could Have
**Release**: R4
**Acceptance**: A story linking `FR-143` whose requirement cites ADR-032 shows *ADR-032 Project pipeline · Accepted · via FR-143*; clicking it opens the register entry's heading.

---

## 17. Deferred capabilities (traceability only)

### FR-059: Additional agent adapters (OpenCode, Cline, others)
**Description**: Adapters for further agent runtimes, selectable through configuration without changes to the application core.
**Source**: §9 "Support for OpenCode, Cline, and other agent runtimes shall follow the initial Claude Code integration."; Success criterion 7.
**Priority**: Won't Have (MVP) — architecture must allow it (see NFR-022).
**Release**: Later
**Acceptance**: (Future) A second adapter can be added as a new module and selected in settings with no change to core modules.

### FR-060: Parallel execution across different agent runtimes
**Description**: Run concurrent stories with different agent runtimes (e.g. Claude Code and OpenCode) and per-story runtime selection. (Parallel execution with multiple instances of the same runtime is in MVP scope — see FR-027.)
**Source**: §5.5 "Collaboration between different agent runtimes remains a long-term capability."; §9.
**Priority**: Won't Have (MVP)
**Release**: Later
**Acceptance**: (Future) Two stories run simultaneously, one with each of two configured runtimes.

### FR-061: Advanced and collaborative capabilities
**Description**: Multi-user collaboration, cloud project management, distributed execution, automated deployment, enterprise identity, external issue-tracker integration, automatic agent selection, cross-agent collaboration, cost optimisation, autonomous backlog refinement, specialised agents (§11).
**Source**: §9; §11.
**Priority**: Won't Have (MVP)
**Release**: Later
**Acceptance**: n/a for MVP.
