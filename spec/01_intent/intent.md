
# SpecForge — Product Intent

**Version:** 0.2  
**Status:** Product intent incl. clarified decisions D1–D53  
**Initial development tool:** Claude Code  
**Product type:** Local-first, human-directed, multi-agent AI software engineering platform

## 1. Vision

**SpecForge transforms software development from a manually executed engineering process into a human-directed, AI-powered software factory.**

Users describe what they want to build through high-level natural-language intents. SpecForge guides them through the creation and refinement of requirements, architecture designs, specifications, and user stories.

A built-in Kanban board serves as the central control interface for software delivery. Humans retain responsibility for prioritization, approval, and initiation of implementation activities, while AI coding agents autonomously execute approved work.

SpecForge is vendor-neutral and integrates with locally installed AI coding tools, initially Claude Code, with future support for OpenCode, Cline, and other agent runtimes.

The platform runs as a locally installed desktop application and orchestrates AI coding agents against local project workspaces.

**Core principle: Humans decide what to build and when. AI agents execute how it is built.**

## 2. Goals

SpecForge shall:

1. Transform natural-language intents into structured, reviewable software specifications.
2. Support AI-assisted creation of functional requirements, technical designs, architecture decisions, and user stories.
3. Provide a Kanban board for human-controlled planning and execution.
4. Automatically initiate agent-based implementation when a human moves a story into the *In Progress* state.
5. Integrate interchangeable AI coding tools through a vendor-independent abstraction.
6. Allow users to configure agent runtimes, models, execution parameters, and project-specific instructions.
7. Execute AI agents asynchronously while keeping the desktop UI responsive.
8. Provide real-time visibility into agent execution, logs, progress, generated changes, and failures.
9. Maintain traceability from original intent through specifications and stories to implemented code and tests.
10. Preserve human oversight through explicit review and approval checkpoints.
11. Support local-first operation without requiring a SpecForge-hosted cloud backend.
12. Guide users through the specification phases and support the continuous evolution of existing projects through feature intents.

## 3. Target users

SpecForge targets software architects, developers, technical leads, and engineering teams that want to use AI coding agents without surrendering control over software architecture, planning, and delivery.

It should support both experienced engineers and users with limited coding experience, while making architectural decisions and generated changes transparent and reviewable.

## 4. Core workflow

The core workflow consists of six stages:

### 4.1 Intent

The human describes the desired software.

### 4.2 Requirements & design

AI generates specifications, architecture and decisions.

### 4.3 Story generation

AI proposes epics grouping related functionality (D21), then creates reviewable, testable user stories per epic.

### 4.4 Human-controlled Kanban

The human approves stories and moves them to In Progress; stories with unfinished blocking dependencies are queued (D11).

### 4.5 Agent execution

The configured coding agent implements and tests each story; several stories may run in parallel (D10).

### 4.6 Human review

The human inspects changes, tests, and execution results.

Each stage follows the loop generate → AI quality check → review & refine → approve (D15). After the initial delivery, new features enter the same stages scoped by a feature intent (D22).

Each stage must allow human review, refinement, and iteration. AI-generated artifacts must never automatically become approved requirements or implementation work without an appropriate human-controlled transition. Exception: the project chat may edit files directly, each write individually approved by the human through the permission relay (D17).

## 5. Functional capabilities

### 5.1 Project and workspace management

SpecForge shall support creating and managing multiple software projects. Each project is associated with a local workspace containing source code, specifications, configurations, and generated artifacts.

Projects must be reopenable across application restarts without losing planning or execution state.

### 5.2 Intent management

Users shall be able to create, edit, and refine natural-language intents. Intents may describe an entirely new application, a feature, or a change to existing software.

The AI shall be able to ask clarification questions, identify ambiguities, propose alternatives, and document assumptions before generating specifications.

Besides writing the intent directly, users shall be able to develop it together with the AI in a guided brainstorming (intent workshop, D28) that covers the key points needed for the following stages.

### 5.3 Specification-driven development

SpecForge shall guide users through the following artifacts:

| Artifact | Purpose |
|---|---|
| Intent | High-level objective and expected outcome |
| Feature intent | Delta intent for a new feature or change in an existing project (D22) |
| Requirements | Functional and non-functional requirements |
| Design | Solution architecture, components, interfaces, and data models |
| ADRs | Important architecture decisions and rationale |
| Epic | Group of user stories forming one bigger feature (D21) |
| User stories | Implementable work items with acceptance criteria |
| Test concepts | Validation scenarios and expected outcomes |

All artifacts shall be editable, versionable, and stored in human-readable formats, preferably Markdown.

The system shall maintain relationships between artifacts and identify potentially impacted downstream artifacts when specifications change.

### 5.4 Kanban-based execution

The Kanban board shall provide the central human-facing execution interface.

The initial workflow shall include:

| State | Meaning |
|---|---|
| Backlog | Story exists but is not approved for implementation |
| Ready | Story is sufficiently specified and approved |
| In Progress | Implementation has been initiated by a human |
| Review | Agent execution has completed and awaits human review |
| Done | Implementation has been accepted |

Moving a story from *Ready* to *In Progress* shall initiate execution — or queue it until blocking dependencies are done and a run slot is free (D11) — through the configured AI coding agent.

The transition must be explicitly performed by a human. Agents may recommend transitions but shall not autonomously initiate new implementation work by moving stories into progress.

Failed or interrupted executions must remain visible and support retry, cancellation, and recovery.

From Release 4 the states between *Ready* and *Review* are a **configurable, project-specific pipeline** (D36): the user defines work stages such as *Design → Build → Test* and the transitions between them; every transition into a work stage runs the skill configured for it. *Backlog*, *Ready*, *Review* and *Done* stay fixed, a human still authorises the start and accepts *Done*, and agents never move stories. New projects start with a ready-to-use *Design → Build → Test* pipeline; existing projects keep the table above as the *Classic* pipeline (D40).

### 5.5 Agent orchestration

SpecForge shall introduce a vendor-independent agent abstraction that separates the application workflow from the specific coding tool.

Initially, Claude Code shall be supported through its locally installed CLI. The architecture must accommodate future adapters for OpenCode, Cline, and other tools.

Agent configurations shall support selection of the runtime, model where supported, execution parameters, project instructions, permitted tools, and relevant environment settings.

Agent execution shall run in the background, with streamed output and execution status available through the UI.

Parallel story execution by multiple agent instances is part of the MVP (see D10–D12). Dependencies between stories shall be considered: they shall be visualised on the Kanban board, made known to the executing agents, and stories with strong (blocking) dependencies shall be queued until their predecessors are complete. Collaboration between different agent runtimes remains a long-term capability.

### 5.6 Human review and quality control

Upon implementation completion, SpecForge shall present the generated changes and available test results.

The user shall be able to inspect modified files, review diffs, request corrections, approve the result, or reject the implementation.

An agent reporting success must not automatically mark a story as *Done*.

Implementation should occur in an isolated Git branch or worktree where practical, reducing the risk of overwriting unrelated changes.

### 5.7 Configuration

SpecForge shall provide a graphical configuration interface for:

- Installed agent runtimes and executable paths.
- Agent-specific configuration and supported model selection.
- Project workspaces and Git repositories.
- Execution permissions and approval policies.
- Project instructions and reusable development conventions.
- Artifact skills: SpecForge base skills per artifact type with project-specific adaptations, including the definition of done for implementation (D29, D30).
- Guided setup of the AI provider access, including creating the API key (D31).
- The story pipeline: work stages, transitions, gates and the skill of every transition, per project (D36–D40).
- Execution timeouts, concurrency limits, and logging preferences.
- First-start setup wizard and global default approval rules (D13).

Credentials and secrets must not be stored in plaintext project artifacts or exposed in agent execution logs. Provider credentials are stored only in the OS credential store.

## 6. User experience

SpecForge shall be a modern, responsive desktop application with a rich-client experience. Its visual language follows the UI design concept of D25 (modern developer-tool style, light and dark theme).

The interface should combine the usability of modern development tools with the simplicity of a project management application.

The primary navigation shall expose a project dashboard, projects, intents, specifications, Kanban, agent execution, and settings. The user workflow (first-start setup, start wizard, guided phases, dashboard and project chat) is detailed in decisions D13–D20.

Users should be able to move naturally between a story, its underlying specification, the associated agent execution, and the resulting source code.

Long-running agent tasks must not block navigation or interaction with other parts of the application.

The application shall provide clear feedback about agent activity, pending human decisions, errors, and completed work.

## 7. Architectural principles

| Principle | Intent |
|---|---|
| Local-first | Run the application and orchestrate tools on the user's machine |
| Vendor-neutral | Avoid dependencies on any single AI model or coding-agent vendor |
| Human-in-control | Humans authorize execution and accept results (chat edits individually approved, D17) |
| Specification-driven | Requirements and designs guide implementation |
| Modular | Separate UI, domain logic, persistence, and agent adapters |
| Extensible | Support additional coding agents without redesigning the core |
| Transparent | Make agent activity, decisions, and generated changes inspectable |
| Recoverable | Preserve execution state and support recovery after interruption |
| Secure by default | Restrict execution permissions and protect local data |
| Portable | Avoid unnecessary platform-specific dependencies |

**Local-first does not mean offline-only.** Locally installed coding tools may communicate with external AI providers according to their own configuration. SpecForge shall make these dependencies and execution boundaries understandable to users.

## 8. Initial MVP

The first implementation shall demonstrate the complete end-to-end workflow rather than attempting to implement every future capability.

The MVP (Release 1) shall include a locally installable desktop application with first-start setup (D13), a start wizard to create or open projects (D14), natural-language intent entry with AI quality check, guided phases for requirements, design, epics and user stories (D15, D21), a project dashboard with read-only project chat (D16, D17), and a functional Kanban board with epic swimlanes, story dependencies and parallel, dependency-aware execution (D10–D12).

It shall integrate Claude Code as the first execution adapter. Moving an approved story to *In Progress* shall launch a background Claude Code execution in the project workspace.

The application shall display execution output, track status, preserve results, and move completed implementations into a human review state.

The user shall be able to inspect the implementation and explicitly accept or reject it.

The MVP shall also include persistent project state and configuration of the Claude Code executable, provider credentials, approval rules and execution settings.

Later releases add, among others, feature intents for evolving projects (D22), chat with write access, epic review, decision review, implementation plan view, brownfield onboarding and usage & cost reporting. The release of each requirement is recorded in the requirements specification.

### MVP acceptance scenario

A user can install and launch SpecForge, complete the setup wizard, create a project via the start wizard, and enter the following intent:

> Build a simple task management application with user authentication, task creation, assignment, and a Kanban board.

The user runs the AI quality check and is guided through requirements, design, epics and user stories.

The user reviews the artifacts on the dashboard, approves several stories, and moves them to *In Progress*. Independent stories run in parallel; dependent ones are queued.

SpecForge invokes the locally installed Claude Code CLI, which implements the stories within the project workspace and executes relevant tests.

The user can observe execution progress, answer permission requests, inspect the resulting changes, and approve the implementations.

**The MVP is successful when this workflow can be completed reliably without manually invoking Claude Code outside SpecForge.**

## 9. Out of scope for the initial MVP

The initial release does not require multi-user collaboration, cloud-hosted project management, distributed execution across multiple machines, automated production deployment, enterprise identity management, or integrations with external issue trackers.

Support for OpenCode, Cline, and other agent runtimes shall follow the initial Claude Code integration.

Advanced capabilities such as parallel execution across different agent runtimes, automatic agent selection, cross-agent collaboration, cost optimization, and autonomous backlog refinement are future enhancements.

## 10. Development approach

SpecForge itself shall initially be developed using Claude Code, following a specification-driven development process.

Implementation should proceed incrementally, starting with technical spikes for the agent adapter, stacked worktrees and process management, followed by a thin end-to-end slice (project, story, agent run, review) and then the remaining capabilities release by release.

Claude Code should be guided by explicit requirements, architectural decisions, and testable acceptance criteria.

The implementation must not introduce unnecessary infrastructure or dependencies on externally hosted services.

Technology choices for the desktop framework, backend runtime, persistence mechanism, and internal orchestration architecture shall be evaluated during the design phase rather than prescribed by this intent document.

## 11. Future vision

SpecForge should evolve into a complete AI-native software engineering environment supporting the entire lifecycle from initial intent through architecture, implementation, testing, security analysis, and delivery.

Future versions may introduce specialized agents for architecture, requirements engineering, coding, testing, security, and code review.

These agents may collaborate across different vendors and models while operating within explicit human-defined boundaries.

The Kanban board shall remain the central mechanism for controlling implementation work, with further advanced capabilities for cross-project dependency monitoring, capacity management across agent runtimes and coordination of multi-agent collaboration.

## 12. Success criteria

SpecForge will be considered successful when it enables a user to:

1. Express a software development objective without manually creating all technical artifacts.
2. Refine and approve AI-generated specifications before implementation.
3. Manage implementation priorities through an intuitive Kanban board.
4. Initiate coding-agent execution through a deliberate human action.
5. Monitor execution without using the underlying agent CLI directly.
6. Review and accept generated code and test results.
7. Switch between supported agent runtimes through configuration rather than changes to the application core.
8. Retain ownership and control of the source code, specifications, and execution workflow.
9. Add a new feature to an existing project through a guided feature intent without regenerating approved specifications.

## 13. Clarified decisions

The following decisions resolve open questions in this intent. They are binding input for requirements and design.

All decisions were made by the product owner on 2026-10-13 unless a date is given in the row.

| # | Topic | Decision | Implications |
|---|---|---|---|
| D1 | AI for specification generation (stages 4.2–4.3) | Use the same vendor-neutral agent adapter (e.g. headless Claude Code CLI) as for implementation. SpecForge does not call model APIs directly. | Provider credentials entered by the user (Anthropic API key or cloud provider configuration) are stored only in the OS credential store and injected only into the agent process environment (ADR-007); SpecForge never calls model APIs itself. The adapter must support both specification-generation runs and implementation runs. |
| D2 | State storage | Hybrid: Markdown files in the project workspace are the source of truth for specifications and story status (front-matter, versionable). Execution runs, logs and UI state are stored in a local database (e.g. SQLite) in the application data directory. | SpecForge must detect and reconcile external edits to Markdown artifacts. |
| D3 | Agent permission policy | Interactive relay: permission requests from a running agent are surfaced in the SpecForge UI for live human approval or denial. | A run blocks while awaiting a decision; the UI needs a pending-approvals queue and clear notifications. Highest-risk integration point; must be validated early. |
| D4 | Integration after approval | The user merges manually. Approval marks the story *Done*; the story branch remains for the user to merge with their own tooling. | SpecForge shows the branch/worktree and base branch for each approved story. |
| D5 | Review loop | *Request corrections*: the user provides feedback, the story returns to *In Progress*, and the agent resumes the same session on the same branch. *Reject*: the story returns to *Ready*; the branch is retained and marked rejected; a retry starts a fresh run. | Agent session identifiers must be persisted per run. |
| D6 | Git requirement | Git is optional. In git workspaces each run uses its own branch/worktree. In non-git workspaces runs execute directly in the workspace. | For non-git workspaces SpecForge must snapshot files before a run to compute diffs, and must clearly warn the user that runs are not isolated. |
| D7 | Test results | The agent returns a structured final result (e.g. JSON: tests run/passed/failed, coverage, summary) as part of the agent contract. The raw log remains available. | The result format is part of the vendor-neutral adapter contract. |
| D8 | Interruption and recovery | Agent processes are tied to the application. Closing during an active run shows a warning and terminates the run. On restart, runs left in a running state are marked *Interrupted* with logs preserved; the user can retry, resume, or cancel. | Run state must be persisted continuously. |
| D9 | Supported platforms | Windows, macOS and Linux are all MVP release targets. | Strongly influences desktop framework selection, installers, process handling and CLI path discovery; cross-platform testing is required. |
| D10 | Parallel multi-agent execution (supersedes the original §5.5 statement on one story at a time) | Multiple stories can be implemented in parallel by separate agent runs. The maximum number of parallel runs is configurable per project, default 3. | Scheduler and run management must handle concurrent runs, concurrent permission prompts and concurrent reviews. |
| D11 | Story dependencies | Stories can declare blocking ("strong") dependencies and non-blocking ("related") dependencies. Dependencies are visualised on the Kanban board and included in the agent's context. A story moved to *In Progress* whose blocking predecessors are not yet *Done* is queued and starts automatically once they are *Done*. Its branch is stacked on the predecessor branch(es) when these are not yet merged into the base branch. | The human move to *In Progress* is the authorisation; an automatic start from the queue is not an autonomous agent decision. Requires dependency cycle detection and stacked-branch handling. |
| D12 | Parallelism without Git | In non-git workspaces the concurrency limit is forced to 1; the UI explains that parallel execution requires Git. | Parallel isolation relies on Git worktrees only. |
| D13 | First-start setup | On first start SpecForge runs a setup wizard: agent runtime detection/verification, AI provider credentials, Git detection, global default approval rules (tools allowed without prior approval), execution defaults, health check. Setup can be skipped; SpecForge then runs in a limited mode (manual editing and planning only, AI functions disabled with a "Complete setup" prompt). | Global default rules are inherited by new projects; setup can be re-opened from Settings. |
| D14 | Start wizard | After setup, a start wizard offers: open an existing SpecForge project (folder with `.specforge` metadata), create a new project (new folder, Git initialised by default), adopt an existing code folder without SpecForge metadata (brownfield onboarding: AI analyses the codebase and drafts intent and current-state specifications), and recent projects. | Brownfield analysis is a specification run. |
| D15 | Guided phase process | New projects are guided through phases Intent → Requirements → Design → User stories → Kanban. Each phase follows the loop generate → AI quality check → review/refine → approve. Gates are soft: the recommended order is shown; starting a phase with unapproved inputs warns but is allowed; earlier phases can be revisited at any time. | Phase status is derived from artifact approval states. |
| D16 | Project dashboard | The dashboard is the project home: current phase, recommended next step, story counts per state, implementation progress, active/queued runs, pending decisions, usage & cost, recent activity, links to all artifacts (with approval state) and to the Kanban board. The Kanban link is disabled until at least one user story exists. | — |
| D17 | Project chat (full agent) | The dashboard offers a chat with the configured agent in multiple resumable threads. The chat agent may read the project and edit specifications **and code in the main workspace**; every write goes through the permission relay (D3). It can never move stories or start implementation runs. | Deliberate exception to "code is built via Kanban stories": chat edits are tracked and shown as diffs per thread but are not isolated in worktrees nor reviewed via the Review state. In non-git workspaces chat writes are blocked while an implementation run is active. |
| D18 | Decision review mode | Open questions, assumptions and proposed ADRs can be walked through one by one, each with options and a recommendation; decisions are written back to the artifacts. | — |
| D19 | Implementation plan view | After story generation SpecForge shows the dependency graph with suggested waves of stories that can run in parallel and the critical path. | — |
| D20 | Usage & cost | Token usage and cost reported by the agent are shown per run, per phase and per project. | Depends on what the adapter reports. |
| D21 | Epics | Epics group user stories that together form a bigger feature. An epic is a Markdown artifact with goal, business value, linked requirements and epic-level acceptance criteria; each story belongs to at most one epic. In the story phase the AI first proposes epics (user approves the structure), then generates stories per epic. Epic status is derived from its stories; epics are never executed by agents. The Kanban board shows swimlanes per epic (toggle to flat board). Story branches are still merged individually (D4 unchanged). When all stories of an epic are Done, an optional epic review (combined changes, epic acceptance criteria, AI completeness check) lets the user confirm the epic or add follow-up stories. | Traceability becomes requirement → epic → story → run → code. |
| D22 | Adding features to an existing project | New features enter through **feature intents** (FI-xxx): delta intents stored as Markdown beside the main intent in `spec/01_intent/`. A prominent *Add feature* action on the dashboard opens a guided feature wizard: the user describes the idea, the AI reviews and enhances it, asks clarification questions and checks it against the existing specifications (overlaps, conflicts); the result is saved as a feature intent. The user is then guided through feature-scoped phases: impact analysis → delta requirements → delta design → epic & story breakdown → Kanban → epic review. Approved artifacts are changed only via reviewed diffs with stable IDs. Done stories are never reopened; affected implemented functionality gets new rework stories. Accepting deltas that affect queued, running or in-review stories requires an explicit per-story decision (in-flight protection). An idea inbox captures quick ideas for later triage; completing a feature offers a spec baseline (Git tag). Small corrections may still be edited directly in existing specs. | Traceability: feature intent → changed/new requirements → design → epic → stories → code. |
| D23 | Agent SDK in the installers (2026-10-21) | The installers bundle the JavaScript of the Claude Agent SDK (`@anthropic-ai/claude-agent-sdk`, Anthropic's terms, no open-source license) so SpecForge runs without extra installation; its optional Claude Code binary is never bundled (the user's installation is used, ADR-006). THIRD_PARTY_NOTICES lists the SDK as proprietary and not covered by Apache-2.0. **Condition:** legal confirmation of Anthropic's terms is required before any public release (GitHub Releases, signed installers in US-067). | Unsigned R1 installers may be built and shared internally; public distribution is gated on the confirmation (CON-015). |
| D24 | Folder-first project creation (2026-11-18) | *Create new project* starts with the native folder picker: the user picks or creates an empty folder; the project name defaults to the folder name (editable); *Initialise Git* stays checked by default. There is no separate parent-location / folder-name entry. A folder that already holds `.specforge/project.yaml` is opened instead; a non-empty folder without metadata is rejected with a hint that adopting existing code arrives in Release 2 (D14, FR-079). *Open existing project* on an empty folder offers *Create new project here*. | Refines D14; brownfield adoption stays Release 2. |
| D25 | UI design concept (2026-11-18) | The UI follows a **modern developer-tool style** (in the manner of Linear, Vercel, GitHub's current UI, shadcn/ui): neutral greys with one accent colour, cards, 6–12 px radii, subtle borders and shadows, system fonts, Lucide icons. Styling is built on **design tokens as CSS custom properties with plain CSS in cascade layers** (Radix primitives only where behaviour matters — dialogs, menus, tooltips); Tailwind is not adopted. **Light and dark themes** both meet WCAG AA; the default follows the OS, with a *System / Light / Dark* override in Settings. Concept: `spec/03_design/functional_design/ui_design_concept.md`. | Refines §6 "modern, responsive desktop application"; NFR-033, FR-117, ADR-023. |
| D26 | Release 2 scope and order (2026-11-19) | Release 2 contains **all** requirements attributed to R2 (27 FRs, 2 NFRs; no further cut to R2.x). Delivery order: (1) brownfield onboarding — adopt an existing folder / codebase (FR-079); (2) the feature workflow (FR-102–FR-110, FR-113, with FR-111 idea inbox and FR-112 spec baselines where they support it); (3) chat writes to specifications and code (FR-091, NFR-031); (4) the remaining R2 Should-haves (epic review and start, derived epic dependencies, plan view, decision review, usage and cost, impact and cascade, versioning, test concepts, setup re-run, execution boundaries, overlap detection). R2 development may start before the R1 public release (US-066 acceptance, US-067 signing) is complete. |
| D27 | Selectable specification folder (2026-11-19) | The specification root is stored per project in `.specforge/project.yaml` (`specRoot`, default `spec`). New projects keep `spec/`. When an existing folder is adopted (FR-079), SpecForge proposes `spec/` — or `docs/spec/` when `spec/` already exists for another purpose (e.g. RSpec tests) — and the user may edit it: a relative path inside the workspace, not inside `.specforge/`, and not an existing non-empty folder. The folder is fixed after creation in R2. All specification paths (`01_intent/…`, `04_user_stories/…`) are relative to the specification root. |
| D28 | Intent workshop (2026-11-29) | Besides writing the intent directly as Markdown (unchanged), the user can **develop the intent together with the AI** in an *intent workshop*: a dedicated view with a dialogue on one side and a live draft of the intent on the other. The AI works through the key points defined by the intent skill (D29; base set: problem, target users, goals, scope and non-goals, constraints, success criteria, risks, open questions), asks one question at a time with suggested answers, summarises, and updates the draft after each round — writing only the intent file, through the permission relay. A coverage indicator shows which key points are covered; a workshop session can be paused and resumed. The result is a draft that goes through the existing quality check and human approval. For adopted codebases the workshop starts from the current-state intent of the analysis (its *Desired change* section). Both entry points — start wizard and intent phase — offer *Write intent myself* and *Develop with AI*. A **project setup checklist** guides the configuration of new and existing projects (specification root, skills, definition of done, approval rules) with status and links to the settings. | New R3 requirements and use case; reuses clarification, chat writes (permission relay, revert) and resumable drafts. |
| D29 | Artifact skills (2026-11-29) | Every artifact-producing run uses a **skill**: a prompt that records the standards the artifact must meet (format, sections, conventions), similar to Claude skills. SpecForge ships **base skills** per artifact type (intent, requirements, design, epics, stories, test concepts, implementation, quality check, codebase analysis); they are read-only and replace the conventions currently built into the prompts. **Project skills** live in the repository under `.specforge/skills/<name>/SKILL.md` (Claude skill format: front-matter `name`, `description` plus SpecForge fields such as `artifact`, `mode`, required sections and fields, checks). Two levels only (base, project — no per-user level); each project skill either **extends** the base skill (default; base improvements keep arriving) or **replaces** it. Existing Claude skills from `.claude/skills/` can be imported once as copies (with preview). SpecForge injects the resolved skill into the prompt itself; the agent's own setting sources stay disabled so the permission relay cannot be bypassed (spike S1). Required sections and fields declared in a skill are checked by the validation after the run (fix run on failure). Every run records the skill versions it used. | New R3 requirements; settings UI for skills (editor, diff against base, reset to default, import). Replaces the fixed guidance in spec runs and the context assembly. |
| D30 | Definition of done (2026-11-29) | The implementation skill holds the project's **definition of done** (DoD). The agent reports the status of every DoD item in its structured result; in addition, SpecForge itself runs the **check commands** declared in the skill (e.g. tests, lint, coverage) in the run's worktree after the run, so the result does not rest on the agent's statement alone. The review shows both (agent report and command results); a failed item does not block — the human decides on approval or corrections. Check commands come from the repository and are therefore confirmed by the user before first use and after every change. | New R3 requirements; structured result and review screen extended; execution runs check commands after the agent. |
| D31 | Guided AI provider setup (2026-11-29) | Anthropic's Admin API cannot create API keys, so SpecForge cannot create a key automatically. Instead, the setup wizard and Settings → Environment **guide** the user: open the Claude Console directly at the API key page, step-by-step instructions (workspace, key name such as `specforge-<machine>`, spend limit), paste with immediate verification and storage in the OS credential store, help for typical errors (no credit, invalid key), and equivalent guides for Amazon Bedrock, Google Vertex AI and Microsoft Foundry that detect existing credentials (AWS profile, gcloud application-default login). A **spike** clarifies whether a Claude Console login via OAuth (API billing, not a claude.ai subscription) is permitted and feasible for third-party applications; any adoption is a separate decision. The rule "no claude.ai subscription login" stays. | Refines FR setup steps (provider); new spike before any OAuth requirement. |
| D32 | Release 3 scope and order (2026-11-29) | Release 3 contains the three building blocks of D28–D31. Delivery order: (1) artifact skills incl. definition of done and check commands (D29, D30) — the workshop depends on the intent skill; (2) intent workshop and project setup checklist (D28); (3) guided AI provider setup and the OAuth spike (D31). FR-059–FR-061 stay *Later*. | New R3 requirements and stories in this order. |
| D33 | Console OAuth login not adopted (2026-12-02) | Spike S4 (US-135, `docs/spikes/S4-console-oauth.md`): Anthropic's terms allow a Claude Console login only through the user's own, unmodified Claude Code (`claude auth login --console`, billed to the user's Console organisation); Claude Platform OAuth apps (Linked billing) need a client assertion from the publisher's identity provider — i.e. a backend — and are a beta, so they do not fit SpecForge. Claude Code keeps a Console profile token in a plaintext file and rotates it on refresh, and a missing profile silently falls back to a subscription login. SpecForge therefore **does not offer a Console OAuth login now**; provider access stays the guided API key and the cloud provider guides (D31). Re-evaluate when Claude Code can read profile credentials from the OS credential store (or a credential helper returning an OAuth token), or when Claude Platform OAuth supports public desktop clients. | No new requirement; CON-016 and ADR-030 record the result. |
| D34 | Focused dashboard and chat area (2026-12-02) | The dashboard stacked about ten full-width blocks (features, ideas, baselines, drafts, stepper, setup checklist, workshop, chat, next step, decisions) before its widgets and was hard to read. It is rearranged for overview: (1) a **focus zone** below the header and stepper — the next step plus compact chips for items waiting on the user (pending decisions, open workshop, draft features, open setup items); (2) **two columns** — progress (stories, active features, epics, runs) and context (project chat card, idea inbox, usage, spec baselines); (3) artifacts and recent activity at the bottom; one column below 1280 px. The **project chat moves out of the dashboard into its own navigation area *Chat*** (thread list and conversation at full width); the dashboard keeps a chat card with the latest thread and *Open chat*. Delivered as a Release 3 refinement. | FR-135 added; FR-054, FR-085 and FR-089 refer to it. |
| D35 | Faster start and splash screen (2026-12-02) | The first start feels slow, and the window stays empty for several seconds. Measured on a Windows development machine with a 200-story project (three runs, without a test driver): starting the renderer and core processes takes about 5 s there — a bare Electron window needs 5.8–7.1 s as well, so this is the machine (on-access scanning), not SpecForge. SpecForge's own share is the core start: loading modules 0.8–1.4 s, the environment check about 1 s (Git version), reopening the last project 2.6–2.7 s, and then about 1 s until the project screen is interactive (≈ 10 s in total). Decisions: (1) a **splash screen** in the main window from its first frame until the first screen is interactive — the animation *Forge sparks*: the SpecForge mark (an anvil with a spec sheet) draws itself, sparks fly with every hammer blow, the mark glows in the accent colour, the lettering shimmers, and the start steps (core, environment, project) tick off on a progress line; light/dark themes, static with reduced motion, cross-fade into the app; the taskbar/dock shows indeterminate progress meanwhile. (2) a **staged start**: the core is ready once its database is open; the environment check and reopening the last project continue in the background and report their progress; Git, watcher and merge work starts after the first screen; the environment state of the last start is shown at once and re-checked; heavy modules load on demand, and the renderer bundle is split by area. Delivered as a Release 3 refinement. | FR-136 and NFR-036 added; ADR-031; NFR-003 unchanged. |
| D36 | Configurable story pipeline (2026-12-08) | The story lifecycle on the Kanban board becomes a **project-specific pipeline**: between the fixed states *Backlog*, *Ready*, *Review* and *Done* the user configures **work stages** (e.g. *Design*, *Build*, *Test*) and the transitions between them in Settings → Pipeline. **Every transition into a work stage names a skill that is executed** as an agent run for the story; each transition has a **gate** — *human* (the user moves the card) or *automatic after success* (the next stage starts once the previous run completed and its checks passed). The first transition out of *Ready* is always human (the authorisation, D11) and only a human accepts *Done* (FR-025); agents still only recommend. The configuration is stored in the repository as `.specforge/pipeline.yaml` (versioned and shared like project skills; no agent run may write it). The spec phases (intent → requirements → design → stories) are not part of the pipeline. | New R4 requirements; the fixed state table of §5.4 becomes the *Classic* pipeline; board, scheduler, review and settings are extended. |
| D37 | Stage runs on one story branch (2026-12-08) | All stages of a story work on the **same worktree and branch** (stacked bases as before, D11). Each stage is **its own run with a fresh agent session** that receives its stage skill plus a **handover** from the earlier stages (their result summaries, decisions, answered questions, confirmed assumptions and diff statistics), so every run is attributable to exactly one skill. Each completed stage ends with a commit on the story branch. Corrections from *Review* return to a stage chosen by the user (default: the last stage that changed code) and resume that stage's session where possible; later stages run again afterwards according to their gates. | Run records carry the stage; slot and queue rules (FR-027) apply per stage run. |
| D38 | Questions raised by the AI (2026-12-08) | Agents may raise questions in every agent run except the chat (which asks within the conversation). The skill and the agent mark each question as **blocking** or **non-blocking**. A **blocking question** pauses the run (slot held, timeouts paused like permission waits) and is shown as a **question card** — context, why it is asked (citing the skill rule), options with a recommended option and trade-offs, own answer — in the pending-decisions queue, on the board card, in the run panel and as an OS notification; several questions of one run are **batched** into one card with *Answer all recommended*. The answer goes back into the same agent session. A **non-blocking question** does not stop the run: the agent proceeds with its recommended option and records it as an **assumption**; all assumptions of a stage are confirmed or overridden at once in the review, and an override becomes the feedback of a correction run. Claude Code's own question tool is relayed through the same mechanism instead of the permission prompt. | Closes the gap that mid-run questions reached the user only as a permission prompt without an answer path; new sub-state *awaiting answer*. |
| D39 | Decisions follow skill rules (2026-12-08) | To make AI decisions understandable as following the skill definitions, skills declare **numbered rules** (front-matter `rules`, like the DoD items of D30). Every stage run reports its **decisions** in the structured result — each citing the rule(s) it followed with a rationale, and declaring any **deviation** from a rule with its reason. The review shows a **decision log** grouped by rule; decisions without a rule and declared deviations are highlighted. Deterministic verification stays with the check commands (D30); no additional AI audit run. | Structured result, skill format and review extended; decision logs are stored per run. |
| D40 | Default pipeline (2026-12-08) | SpecForge works **without any pipeline configuration**: new projects start with the pipeline **Backlog → Ready → Design → Build → Test → Review → Done** and shipped stage skills — *Design* plans the story without changing code and raises the questions it needs answered, *Build* implements it test-first, *Test* verifies every acceptance criterion, coverage and the check commands; Ready → Design is human, Design → Build and Build → Test are automatic after success, Test → Review is automatic. **Existing projects keep the *Classic* pipeline** (one *In Progress* stage with the implementation skill — today's behaviour) and can switch to the default pipeline with one action in Settings → Pipeline. | No migration of stories in flight; pipeline templates *Design / Build / Test* and *Classic*. |
| D41 | Shipped skills from SpecForge's own workflow (2026-12-08) | The base skills shipped with SpecForge adopt the method of the skills SpecForge itself is built with (`.claude/skills/` of this repository: generate-requirements, generate-design, generate-userstories, implement-userstories) in a **SpecForge edition**: specification paths via the layout placeholders, one story per run, no writes to the specification or `.specforge/`, no status changes (only humans approve and accept *Done*), questions through the question channel (D38), rules (D39) and definition of done and check commands in the front matter (D30). New stage skills *design-story* and *test*; the implementation skill becomes the *Build* skill (strict TDD, coverage target 75 %). *generate-startscript* is not shipped (no artifact type). | Base skills of FR-123 replaced by the adapted content; base skill version raised. |
| D42 | Release 4 scope and order (2026-12-08) | Release 4 contains D36–D41. Delivery order: (1) skill rules and the decision log (D39) and the adapted base skills (D41); (2) the question channel (D38) — it improves the existing runs on its own; (3) the pipeline model, stage runs and the board (D36, D37); (4) the pipeline editor and the default pipeline for new projects (D36, D40). | New R4 requirements and stories in this order. |
| D43 | Import an existing specification (2026-12-15) | A repository that already holds a specification written outside SpecForge (for example with Claude Code skills such as generate-requirements / generate-userstories) can be brought under SpecForge without rewriting it: (1) the user chooses the folder where the existing specification resides; SpecForge suggests a detected one and uses it as the project's specification root as it is; (2) a **configurable mapping** per project (folder/file patterns → artifact type, foreign story status values → board columns, the sections holding dependencies and blockers), edited in the import dialog and in the settings and pre-filled with SpecForge's standard layout, decides what each file is when it has no `kind:` front matter — an explicit `kind:` always wins; (3) a story whose status means *blocked* sits in **Backlog with a Blocked marker** and the reason from its blocker section; it cannot be moved to Ready until a human clears the marker; (4) the import **asks once** whether the existing artifacts count as approved (per artifact type) — the answer is stored with the mapping, the files stay untouched; (5) SpecForge **writes back in the file's own format**: the status through the reverse mapping, only the changed key, `approval:` only on an explicit approval, so the project's own skills keep working; (6) dependencies listed in a Markdown section (`- US-xxx …`) become blocking dependencies (`depends_on:` wins); (7) free epic names (`epic: plattform`) group stories into swimlanes, and the import summary offers to create epic files for them as a reviewed change. The import writes nothing but `.specforge/`. Added to Release 4 (after D42's waves). | Replaces the refusal of a non-empty specification folder in the adopt dialog (D24/D27, US-079 AC-3) by an import mode; implements UC-001 alternative 3a. |
| D44 | Import refinements after the pmd trial (2026-12-16) | Importing the brownfield repository `../pmd` with D43 showed where the import still changes the project's language or hides its intent: (1) **written-back status values are asked at import**: per board column the dialog shows the value SpecForge will write, pre-filled from the values in the files, else from the status values the project declares (its story skill in `.claude/skills/` or an index/backlog file in the specification, e.g. `ready for development`), else SpecForge's own word marked *not used by the project*; a written value must read back into the same column; (2) **blocker lines that only wait for stories** (they name story ids only, or stories as a whole while the story has dependencies) are not a Blocked reason — SpecForge's dependencies already cover them; a story without any other blocker line gets no Blocked marker; the file is unchanged; (3) *Clear blocked* of a story whose file has a blocker section asks **Also remove the Blockers section** (checked by default) — the only write beyond the changed key, and only on that explicit choice; (4) the import dialog asks for the **board workflow**: *Classic (In Progress)* pre-selected, or *Default (Design → Build → Test)*; Classic is pinned in `.specforge/pipeline.yaml`; (5) import results stay readable: several blocker lines are shown as a list, the Backlog's blocked count fits narrow columns, supporting files are listed apart from artifacts, the import dialog keeps its actions in view. Added to Release 4. | Refines D43 (3), (5) and the import dialog of D43 (1); the pipeline default for new projects (D40) is unchanged. |
| D45 | Second pmd trial: status words, impact noise, index files, next step (2026-12-16) | Re-importing `../pmd` after D44 showed four more places where SpecForge speaks its own language or creates noise: (1) **clearing a blocker in a vocabulary without a Backlog value** — when the project has no own status value for Backlog (no file uses one, none is declared or written), *Clear blocked* asks what follows: **Move to Ready** (pre-selected, writes the project's Ready value) or *Keep in Backlog* (writes SpecForge's word, marked *not used by the project*); (2) **status and blocker edits are no content change**: a story's Blockers section does not count for *Potentially impacted* (the status was already front matter and never counted); (3) **index files stay in step**: when SpecForge writes an imported story's status, it also updates that story's status cell in the tables of the specification's supporting files (index, backlog) and the matching *Status / Count* rows — only cells that held the old value, through the same minimal line edits; (4) **the next step respects later phases**: an earlier specification phase without artifacts is not recommended when a later phase already has artifacts (an imported project with stories but no requirements is not told to generate requirements). Added to Release 4. | Refines D43 (3)/(6) and D44 (3); SpecForge's own format is unchanged (its index tables are not touched). |
| D46 | Third pmd trial: SpecForge's words in imported files (2026-12-16) | Re-importing `../pmd` (26 stories) after D45 showed where SpecForge's own words still reach an imported project: (1) **dependency waits are no own Backlog value** — a story whose file says `blocked` but only waits for its dependencies (D44 (2), no Blocked marker) does not count as "a story using a Backlog value", so *Clear blocked* still asks *Then* (D45 (1)); (2) **SpecForge's words in the project's spelling** — for a column the project has no value for (pmd has none for In Progress and Review), SpecForge writes its own word in the project's spelling: with a space when the project's status values use spaces (`in progress`), with a hyphen when they use hyphens, otherwise as is (`review`); every spelling reads back into its column; the import keeps such a declared word as the project's own; (3) **no empty rows of SpecForge's words** — a *Status / Count* row of a two-column table whose value is not part of the project's vocabulary (mapping or write entries) is removed when its count drops to 0; the project's own rows stay at 0; (4) the `branch:` key SpecForge adds to an imported story while it is worked on **stays** (merge detection reads it), documented as the one key SpecForge adds besides the status; (5) a blocker line naming a decision (e.g. ADR-001) stays a real Blocked reason. Added to Release 4. | Refines D44 (2) and D45 (1)/(3); SpecForge's own format is unchanged. |
| D47 | Fourth pmd trial: what runs see, committed work, settled blockers, wide count tables (2026-12-16) | Re-importing the current `../pmd` — whose `spec/` and `.claude/` were never committed and whose working copy had 31 changed files — showed: (1) **runs only see committed work**: a run's worktree starts from the last commit of the current branch, so SpecForge names on the board (and in the import summary) what runs would not see — specification files never committed, new or changed Claude skills (`.claude/skills/`), changed code — and offers **Commit specification** (the uncommitted files under the specification root, `.specforge/` and `.claude/skills/`; never other `.claude/` files or code); the notice can be dismissed for the session; (2) **the work is on the branch**: after a completed Classic implementation or correction run SpecForge commits the run's remaining changes on the story branch (`<story>: Implementation` / `<story>: Corrections`, like stage commits), so the branch the merge instructions name holds the work; (3) **settled blocker sections**: moving an imported story from Backlog to Ready offers to remove its blocker section (checked) when every line only waits for stories and all of them are Done; (4) **wide count tables**: a *Status / Count* column pair inside a wider table also gets a row for a new value (only Status and Count filled, before the row holding the total) and loses it again at 0 (other cells empty, value not the project's). Added to Release 4. | Refines D45 (3), D46 (3) and the run execution of ADR-010; the Git warning in the run log stays. |
| D48 | Story details on the board (2026-12-17) | Clicking a card opens the story drawer JIRA-style with the **story's content**, editable, plus AI actions: (1) **layout** — the drawer slides in from the right at 640 px, resizable by dragging its left edge (480 px to 75 % of the window, remembered), with a header (ID, title, status, approval, actions) and tabs *Details* (the story's sections and properties), *Activity* (runs, stage timeline, review) and *Trace*; stories in Review open on *Activity*; **Maximize** shows the same content as a full page over the board; (2) **reading and editing per section** — the story's sections (description, acceptance criteria, technical notes, …, in the file's own headings) are rendered; clicking a section (or its edit icon) opens it inline as a Markdown editor and saving writes only that section (and the title only the title); (3) **editable only in Backlog and Ready** — In Progress and Review are read-only with the hint that changes would not reach the running agent (steer through *Request corrections*), Done is read-only with *Create rework story*; (4) **approval as before, with a Ready guard** — manual edits keep the approval; AI changes that are kept make the story Draft, and for a story in Ready the confirmation says it goes back to Backlog until it is approved again (Draft + Backlog in one write); (5) **AI actions** in Backlog and Ready: *Refine with AI* (whole story or one section, free instruction), *AI review* (quality check with findings, *Apply fix* / *Dismiss*), *Split story* (2–4 proposed stories) and *Ask in chat* (opens the project chat with the story as context); every proposal is reviewed with diff and *Keep* / *Discard*; (6) **splitting keeps ids stable** — the parts get new ids (Draft, Backlog, same epic, the original's dependencies, `split_from:`), the original stays as a file with `superseded_by: [..]`, leaves the board and shows *Split into …* in search and trace; stories that depended on the original depend on all parts. Added to Release 4. | Extends FR-012 (artifact editing), FR-019 (board; the story drawer), FR-014 / FR-082 (refine, quality check), FR-089 / FR-091 (chat) and FR-114 (direct edits); Done stories stay immutable (rework stories, FR-109). |
| D49 | Rendered Markdown editing (2026-12-17) | Markdown documents are no longer shown as source and preview side by side: (1) **rendered and editable by default** — every Markdown editor (intent, specifications, the intent workshop's draft editor, the story drawer's sections (D48) and the skill text in Settings) opens in a rendered view that can be edited directly (headings, emphasis, lists, task checkboxes, links, tables, code blocks, quotes, images), built with **Milkdown** (ProseMirror + remark, MIT); the split view is removed; (2) **tabs at the bottom** — a tab bar at the bottom of the editor switches between *Rendered* and *Source* (CodeMirror, as today), also with Ctrl/Cmd+/; every document opens rendered, a switch holds while the document is open; (3) **only changed blocks are rewritten** — Milkdown serialises the whole document, so SpecForge compares the edited document block by block (paragraphs, lists, tables, headings, code blocks) with the original and writes Milkdown's Markdown only for blocks the user changed; unchanged blocks keep their original bytes, so diffs stay small and imported files keep their format; content the rendered view cannot represent without loss (raw HTML, unknown syntax such as `{{placeholders}}`) is shown as a protected source block; (4) **front matter as a read-only properties bar** in the rendered view (status, approval, size, epic, links); it is edited only in *Source*. Delivered in Release 4 before the story drawer's section editing (US-205), after a spike on Milkdown in SpecForge's renderer (CSP, fidelity, bundle size). | Changes the editor of FR-012 / UF and ADR-023's CSP note; keeps NFR-041 (import fidelity) and the minimal-diff principle of ADR-037 / ADR-038. |
| D50 | Light theme colour refresh (2026-12-20) | The light theme gets colour that marks importance (refines D25's "neutral greys with one accent colour"): (1) the **accent changes from indigo to blue** (`#1a6fd1`) in **both themes**; the dark theme keeps its neutral surfaces; (2) in the light theme the **application shell is tinted light blue** — top bar, sidebar, content canvas and board columns — so white cards, dialogs and drawers stand out; (3) **blue marks importance, not decoration**: what waits for the user (the dashboard's *Waiting for you* zone and its chips, the pending-decisions counter, the board's *Awaiting answer* / *Awaiting permission* entry points), where the user is (active sidebar area, current phase step, active tab) and the board's structure (column counts, the selected card, drop targets, gate columns); card headers and dialogs stay neutral; (4) the **informational status** (*Ready / Queued / Running*) moves from blue to **teal**, so blue means "for you / you are here" and teal "in progress"; success, warning, danger and review keep their hues (slightly darker where needed for AA on the tinted surfaces); (5) all text stays WCAG AA (≥ 4.5:1) on every background of both themes. Delivered in Release 4 before the manual acceptance (US-066). | Refines D25 / NFR-033 and `ui_design_concept.md` §1, §2.1, §4; FR-188. |
| D51 | Formatting toolbar in the Markdown editor (2026-12-20) | Every Markdown editor (D49) shows a **formatting toolbar** as soon as it has focus: (1) a **fixed toolbar at the top** of the editor with small icon buttons, each with a tooltip naming the function and its shortcut; active formats are highlighted; it works in the *Rendered* and the *Source* view (in Source it inserts Markdown syntax around the selection); (2) **text**: Normal / Heading 1–4, bold, italic, strikethrough, inline code, link (insert, edit, remove), clear formatting, undo / redo; **blocks and lists**: bullet, numbered and task lists, indent / outdent, quote, code block with language, horizontal rule; (3) **tables**: insert a table with a chosen size and a context toolbar while the cursor is in a table — rows and columns before/after, delete row / column / table, column alignment; **alignment exists only for table columns** (Markdown has none for paragraphs; no HTML is written); (4) **images**: choose a file, paste or drop — SpecForge copies it to `<spec root>/assets/` and inserts a relative link with alt text; the rendered view shows project images; (5) **SpecForge tools**: *Section +* inserts a required section of the effective skill for the document's kind (missing sections first), the section at the cursor moves up / down or is deleted, *Next ID* inserts the next free element ID of the document's scheme, *Reference* searches all element IDs and inserts one. Delivered in Release 4 before the manual acceptance (US-066). | Extends D49 / FR-183 and `ui_design_concept.md` §8.9 (replaces the planned `⋮⋮` block handle); FR-189 – FR-193, ADR-040. |
| D52 | Square corners (2026-12-20) | Boxes and pop-ups are **not rounded**: cards, board columns and cards, panels, callouts, the focus zone, code and protected blocks, images, dialogs, drawers, menus, popovers, tooltips and toasts have **square corners (0 px)**; controls — buttons, inputs, selects, checkboxes, tabs, badges, chips and counts — keep a **2 px** hint of rounding; shapes that are round by nature (radio buttons, status dots, spinners, switches) stay round. Applies to both themes and to third-party views (editors, graph). Delivered in Release 4 before the manual acceptance (US-066). | Replaces D25's "6–12 px radii"; NFR-033, `ui_design_concept.md` §2.3. |
| D53 | Tabs instead of side navigation; architecture decisions at hand (2026-12-21) | (1) **Specifications** shows one **tab per specification type** — *Requirements* · *Design* · *Epics & Stories* · *Test concepts* · *Decisions* · *Supporting files* — instead of the 16 rem artifact list; the *Generate* and *Epics* panels move into their tabs; types without files are greyed out with the reason. Within a tab, up to about 8 files are **file chips** (with a Draft/Approved dot); more files (stories) are chosen in a **searchable picker** (↑/↓/Enter). (2) The right-hand assistance panel (quality check, refine with AI, trace — 22 rem) is **collapsible**, collapsed by default to a narrow rail with icons and counts, toggled in the editor header, the state remembered per user; the same applies to the Intent area. (3) Other areas follow the pattern: **Settings** becomes tabs (Environment · Appearance · Agent · Project · Skills · Pipeline · Mapping …; deep links such as `#settings-pipeline` keep working), the **chat thread list** is collapsible with a thread switcher in the header, and the **setup wizard** shows its steps as a stepper on top. (4) **Architecture decisions** are easy to reach: a *Decisions* tab in Specifications is a **register** of ADRs and the intent decisions D-n (ID, title, status, file; filter chips for type and status Proposed / Accepted / Deprecated / Superseded; search) that opens the file at the heading and offers *New ADR* — a template (Context / Decision / Alternatives / Consequences, status Proposed) with the next ADR number; proposed ADRs link to the decision review, where accepting stays a human decision. A dashboard card *Architecture decisions* shows counts per status, the latest ADRs and the proposed ones; **Go to element** (Ctrl/Cmd+P; Ctrl/Cmd+K stays *Link* in the editor) jumps to any element ID; the story drawer lists the decisions that apply to the story. Delivered in Release 4 before the manual acceptance (US-066). | FR-194 – FR-204, NFR-044, UC-063, UF-31, ADR-041; `ui_design_concept.md` §4, §8.11, §8.12. |
