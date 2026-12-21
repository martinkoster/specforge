# Requirements Summary

Last updated: 2026-12-21

## Releases

| Release | Scope | Must | Should | Could | Won't |
|---|---|---|---|---|---|
| R1 | MVP — end-to-end workflow: setup, start wizard, guided phases, dashboard + read-only chat, epics (basics), Kanban with dependencies, queue and parallel runs, review | 83 | 3 | 0 | 0 |
| R2 | Evolution & depth — feature intents, chat writes, epic review, plan view, decision review, brownfield onboarding, usage & cost, impact analysis, versioning, test concepts | 11 | 16 | 0 | 0 |
| R3 | Guided project start and artifact skills — intent workshop, project setup checklist, base and project skills, definition of done with check commands, guided provider setup; refinements (direct-edit feature hint, focused dashboard and chat area, faster start with splash screen) | 10 | 9 | 1 | 0 |
| R4 | Configurable story pipeline — project-specific work stages and transitions with a skill per transition and gates, default *Design → Build → Test* pipeline, questions from the AI with batched question cards and assumptions, skill rules with decision logs, shipped base skills from SpecForge's own spec-driven workflow; import of an existing specification with a configurable mapping; story details with editing and AI actions in the board drawer; rendered Markdown editing; light-theme colour refresh; formatting toolbar in the Markdown editor; tabbed layouts and an architecture decision register | 29 | 29 | 11 | 0 |
| Later | Deferred capabilities (other runtimes, cross-runtime parallelism, collaboration) | 0 | 0 | 0 | 3 |

Priorities are MoSCoW within the release they belong to.

## Functional Requirements

| ID | Title | Priority | Release | Status |
|----|-------|----------|---------|--------|
| FR-001 | Create a project linked to a local workspace | Must Have | R1 | Active |
| FR-002 | Reopen projects with full state across restarts | Must Have | R1 | Active |
| FR-003 | Manage multiple projects | Must Have | R1 | Active |
| FR-004 | Detect workspace version-control mode | Must Have | R1 | Active |
| FR-005 | Create and edit intents | Must Have | R1 | Active |
| FR-006 | AI-assisted intent clarification | Must Have | R1 | Active |
| FR-007 | Generate requirements from the intent | Must Have | R1 | Active |
| FR-008 | Generate the design | Must Have | R1 | Active |
| FR-009 | Generate and record architecture decision records | Should Have | R1 | Active |
| FR-010 | Generate user stories with acceptance criteria | Must Have | R1 | Active |
| FR-011 | Generate test concepts | Should Have | R2 | Active |
| FR-012 | View and edit all artifacts in the application | Must Have | R1 | Active |
| FR-013 | Human approval of generated artifacts | Must Have | R1 | Active |
| FR-014 | Iterative refinement of artifacts | Must Have | R1 | Active |
| FR-015 | Artifact versioning | Should Have | R2 | Active |
| FR-016 | Traceability between artifacts | Must Have | R1 | Active |
| FR-017 | Downstream impact analysis | Should Have | R2 | Active |
| FR-018 | Detect and reconcile external edits | Must Have | R1 | Active |
| FR-019 | Kanban board with five states | Must Have | R1 | Active |
| FR-020 | Persist story status in story files | Must Have | R1 | Active |
| FR-021 | Enforce allowed state transitions | Must Have | R1 | Active |
| FR-022 | Start execution when a story is moved to In Progress | Must Have | R1 | Active |
| FR-023 | Agents cannot initiate implementation work | Must Have | R1 | Active |
| FR-024 | Move completed runs to Review | Must Have | R1 | Active |
| FR-025 | Never mark a story Done automatically | Must Have | R1 | Active |
| FR-026 | Visible failed and interrupted runs with recovery actions | Must Have | R1 | Active |
| FR-027 | Parallel implementation runs with a configurable limit | Must Have | R1 | Active |
| FR-028 | Vendor-neutral agent adapter interface | Must Have | R1 | Active |
| FR-029 | Claude Code adapter | Must Have | R1 | Active |
| FR-030 | Background execution | Must Have | R1 | Active |
| FR-031 | Live execution view | Must Have | R1 | Active |
| FR-032 | Interactive permission relay | Must Have | R1 | Active |
| FR-033 | Pending-decisions queue and notifications | Must Have | R1 | Active |
| FR-034 | Cancel a run | Must Have | R1 | Active |
| FR-035 | Retry a run | Must Have | R1 | Active |
| FR-036 | Structured run result | Must Have | R1 | Active |
| FR-037 | Assemble agent context for a story | Must Have | R1 | Active |
| FR-038 | Isolated branch/worktree per run (git mode) | Must Have | R1 | Active |
| FR-039 | Pre-run snapshot and warning (non-git mode) | Must Have | R1 | Active |
| FR-040 | Persist run records | Must Have | R1 | Active |
| FR-041 | Handle application close and crash during a run | Must Have | R1 | Active |
| FR-042 | Run timeouts | Must Have | R1 | Active |
| FR-043 | Review changed files and diffs | Must Have | R1 | Active |
| FR-044 | Approve an implementation | Must Have | R1 | Active |
| FR-045 | Request corrections | Must Have | R1 | Active |
| FR-046 | Reject an implementation | Must Have | R1 | Active |
| FR-047 | Show execution results in review | Must Have | R1 | Active |
| FR-048 | Configure agent runtime executables | Must Have | R1 | Active |
| FR-049 | Configure agent execution settings | Must Have | R1 | Active |
| FR-050 | Project instructions and reusable conventions | Must Have | R1 | Active |
| FR-051 | Approval policies | Must Have | R1 | Active |
| FR-052 | Execution and logging preferences | Must Have | R1 | Active |
| FR-053 | Configure workspace and repository settings | Must Have | R1 | Active |
| FR-054 | Primary navigation | Must Have | R1 | Active |
| FR-055 | Cross-navigation between story, specification, execution and code | Must Have | R1 | Active |
| FR-056 | Activity and status feedback | Must Have | R1 | Active |
| FR-057 | Show execution boundaries | Should Have | R2 | Active |
| FR-058 | Install and launch as a desktop application | Must Have | R1 | Active |
| FR-059 | Additional agent adapters (OpenCode, Cline, others) | Won't Have (MVP) | Later | Active |
| FR-060 | Parallel execution across different agent runtimes | Won't Have (MVP) | Later | Active |
| FR-061 | Advanced and collaborative capabilities | Won't Have (MVP) | Later | Active |
| FR-062 | Story dependency model | Must Have | R1 | Active |
| FR-063 | Propose, edit and validate dependencies | Must Have | R1 | Active |
| FR-064 | Visualise dependencies on the Kanban board | Must Have | R1 | Active |
| FR-065 | Queue stories with unmet blocking dependencies | Must Have | R1 | Active |
| FR-066 | Automatic start from the queue | Must Have | R1 | Active |
| FR-067 | Stacked branches for dependent stories | Must Have | R1 | Active |
| FR-068 | Dependency awareness of agents | Must Have | R1 | Active |
| FR-069 | Monitor and control multiple concurrent runs | Must Have | R1 | Active |
| FR-070 | Detect overlapping changes between parallel runs | Should Have | R2 | Active |
| FR-071 | Cascade information to dependents | Should Have | R2 | Active |
| FR-072 | Offer to commit specification changes | Should Have | R1 | Active |
| FR-073 | First-start setup wizard | Must Have | R1 | Active |
| FR-074 | Limited mode when setup is incomplete | Must Have | R1 | Active |
| FR-075 | Re-run setup and environment status | Should Have | R2 | Active |
| FR-076 | Start wizard | Must Have | R1 | Active |
| FR-077 | Open an existing SpecForge project | Must Have | R1 | Active |
| FR-078 | Create a new project in an empty folder | Must Have | R1 | Active |
| FR-079 | Brownfield onboarding (adopt existing code) | Should Have | R2 | Active |
| FR-080 | Guided phase process (stepper) | Must Have | R1 | Active |
| FR-081 | Uniform phase loop | Must Have | R1 | Active |
| FR-082 | AI quality check of artifacts | Must Have | R1 | Active |
| FR-083 | Decision review mode | Should Have | R2 | Active |
| FR-084 | Implementation plan view | Should Have | R2 | Active |
| FR-085 | Project dashboard | Must Have | R1 | Active |
| FR-086 | Recommended next step | Must Have | R1 | Active |
| FR-087 | Artifact links on the dashboard | Must Have | R1 | Active |
| FR-088 | Kanban link on the dashboard | Must Have | R1 | Active |
| FR-089 | Project chat with the AI agent | Must Have | R1 | Active |
| FR-090 | Usage and cost overview | Should Have | R2 | Active |
| FR-091 | Chat agent may edit specifications and code | Must Have | R2 | Active |
| FR-092 | Chat restrictions | Must Have | R1 | Active |
| FR-093 | Epic artifact | Must Have | R1 | Active |
| FR-094 | Epic-first story generation | Must Have | R1 | Active |
| FR-095 | Derived epic status and progress | Must Have | R1 | Active |
| FR-096 | Kanban swimlanes per epic | Must Have | R1 | Active |
| FR-097 | Derived epic dependencies | Should Have | R2 | Active |
| FR-098 | Start an epic | Should Have | R2 | Active |
| FR-099 | Epic context for agents | Must Have | R1 | Active |
| FR-100 | Epic review | Should Have | R2 | Active |
| FR-101 | Epics on the dashboard | Must Have | R1 | Active |
| FR-102 | "Add feature" entry points | Must Have | R2 | Active |
| FR-103 | Feature wizard with AI review, enhancement and clarification | Must Have | R2 | Active |
| FR-104 | Feature intent artifact and lifecycle | Must Have | R2 | Active |
| FR-105 | Feature-scoped guided phases | Must Have | R2 | Active |
| FR-106 | Impact analysis for a feature | Must Have | R2 | Active |
| FR-107 | Delta specification generation | Must Have | R2 | Active |
| FR-108 | Feature epic and story breakdown | Must Have | R2 | Active |
| FR-109 | Rework stories for implemented functionality | Must Have | R2 | Active |
| FR-110 | In-flight protection | Must Have | R2 | Active |
| FR-111 | Idea inbox | Should Have | R2 | Active |
| FR-112 | Spec baselines | Should Have | R2 | Active |
| FR-113 | Active features on the dashboard | Must Have | R2 | Active |
| FR-114 | Direct edits remain possible | Could Have | R3 | Active |
| FR-115 | Merge detection | Must Have | R1 | Active |
| FR-116 | Workspace consistency rules | Must Have | R1 | Active |
| FR-117 | Colour theme selection | Should Have | R1 | Active |
| FR-118 | Develop the intent with the AI (intent workshop) | Must Have | R3 | Active |
| FR-119 | Workshop key points and coverage | Must Have | R3 | Active |
| FR-120 | Pause and resume workshop sessions | Should Have | R3 | Active |
| FR-121 | Workshop on an adopted codebase | Should Have | R3 | Active |
| FR-122 | Project setup checklist | Should Have | R3 | Active |
| FR-123 | Base skills per artifact type | Must Have | R3 | Active |
| FR-124 | Project skills extend or replace base skills | Must Have | R3 | Active |
| FR-125 | Skill-declared artifact checks | Must Have | R3 | Active |
| FR-126 | Manage skills in the settings | Should Have | R3 | Active |
| FR-127 | Import Claude skills | Should Have | R3 | Active |
| FR-128 | Record skill versions per run | Should Have | R3 | Active |
| FR-129 | Definition of done in the implementation skill | Must Have | R3 | Active |
| FR-130 | Check commands after implementation runs | Must Have | R3 | Active |
| FR-131 | Confirm check commands | Must Have | R3 | Active |
| FR-132 | Definition-of-done results in the review | Must Have | R3 | Active |
| FR-133 | Guided API key setup | Must Have | R3 | Active |
| FR-134 | Guided cloud provider setup | Should Have | R3 | Active |
| FR-135 | Focused dashboard and chat area | Should Have | R3 | Active |
| FR-136 | Startup splash screen | Should Have | R3 | Active |
| FR-137 | Project-specific story pipeline | Must Have | R4 | Active |
| FR-138 | Default and Classic pipelines | Must Have | R4 | Active |
| FR-139 | Pipeline editor in the settings | Must Have | R4 | Active |
| FR-140 | A skill per transition | Must Have | R4 | Active |
| FR-141 | Stage runs on a shared story branch | Must Have | R4 | Active |
| FR-142 | Transition gates | Must Have | R4 | Active |
| FR-143 | Board with configured stages | Must Have | R4 | Active |
| FR-144 | Corrections and retries per stage | Should Have | R4 | Active |
| FR-145 | Pipeline changes with stories in flight | Should Have | R4 | Active |
| FR-146 | Questions from the agent during a run | Must Have | R4 | Active |
| FR-147 | Efficient question cards | Must Have | R4 | Active |
| FR-148 | Non-blocking questions as assumptions | Must Have | R4 | Active |
| FR-149 | Skill rules | Must Have | R4 | Active |
| FR-150 | Decision log per run | Must Have | R4 | Active |
| FR-151 | Stage timeline in the review | Should Have | R4 | Active |
| FR-152 | Shipped base skills from SpecForge's spec-driven workflow | Must Have | R4 | Active |
| FR-153 | Import an existing specification folder | Must Have | R4 | Active |
| FR-154 | Configurable artifact mapping | Must Have | R4 | Active |
| FR-155 | Status mapping and the Blocked marker | Must Have | R4 | Active |
| FR-156 | Approval of imported artifacts | Must Have | R4 | Active |
| FR-157 | Write-back in the file's own format | Must Have | R4 | Active |
| FR-158 | Dependencies from a Markdown section | Should Have | R4 | Active |
| FR-159 | Epic names without epic files | Should Have | R4 | Active |
| FR-160 | Written-back status values asked at import | Must Have | R4 | Active |
| FR-161 | Blocker lines that only wait for stories | Should Have | R4 | Active |
| FR-162 | Removing the blocker section with Clear blocked | Should Have | R4 | Active |
| FR-163 | Board workflow chosen at import | Should Have | R4 | Active |
| FR-164 | Readable import results | Could Have | R4 | Active |
| FR-165 | Clearing a blocker without a Backlog status value | Should Have | R4 | Active |
| FR-166 | Status and blocker edits do not flag impact | Should Have | R4 | Active |
| FR-167 | Index files kept in step with written statuses | Should Have | R4 | Active |
| FR-168 | Next step respects later phases | Could Have | R4 | Active |
| FR-169 | Dependency waits are no own Backlog value | Should Have | R4 | Active |
| FR-170 | SpecForge's words in the project's spelling | Should Have | R4 | Active |
| FR-171 | No empty count rows of SpecForge's words | Could Have | R4 | Active |
| FR-172 | What runs do not see | Should Have | R4 | Active |
| FR-173 | Classic runs commit their work | Must Have | R4 | Active |
| FR-174 | Settled blocker sections on Move to Ready | Should Have | R4 | Active |
| FR-175 | Count rows in wide tables | Could Have | R4 | Active |
| FR-176 | Story details in the board drawer | Must Have | R4 | Active |
| FR-177 | Edit a story section in the drawer | Must Have | R4 | Active |
| FR-178 | Refine a story with AI from the drawer | Should Have | R4 | Active |
| FR-179 | AI review of a story from the drawer | Should Have | R4 | Active |
| FR-180 | Split a story with AI | Could Have | R4 | Active |
| FR-181 | Ask the chat about a story | Could Have | R4 | Active |
| FR-182 | Full view of a story | Could Have | R4 | Active |
| FR-183 | Rendered Markdown editing by default | Must Have | R4 | Active |
| FR-184 | Switch between rendered and source view | Must Have | R4 | Active |
| FR-185 | Only changed blocks are rewritten | Must Have | R4 | Active |
| FR-186 | Properties bar for front matter | Should Have | R4 | Active |
| FR-187 | Protected source blocks | Should Have | R4 | Active |
| FR-188 | Colour that marks importance in the light theme | Should Have | R4 | Active |
| FR-189 | Formatting toolbar in the Markdown editor | Must Have | R4 | Active |
| FR-190 | Table tools | Should Have | R4 | Active |
| FR-191 | Images in the specification | Should Have | R4 | Active |
| FR-192 | Section tools | Should Have | R4 | Active |
| FR-193 | Element IDs and references | Could Have | R4 | Active |
| FR-194 | Specification types as tabs | Must Have | R4 | Active |
| FR-195 | File choice within a specification tab | Must Have | R4 | Active |
| FR-196 | Collapsible assistance panel | Should Have | R4 | Active |
| FR-197 | Settings as tabs | Should Have | R4 | Active |
| FR-198 | Collapsible chat thread list and thread switcher | Could Have | R4 | Active |
| FR-199 | Setup wizard steps on top | Could Have | R4 | Active |
| FR-200 | Decision register | Must Have | R4 | Active |
| FR-201 | New ADR from the register | Should Have | R4 | Active |
| FR-202 | Architecture decisions on the dashboard | Should Have | R4 | Active |
| FR-203 | Go to element | Should Have | R4 | Active |
| FR-204 | Decisions in the story drawer | Could Have | R4 | Active |

## Non-Functional Requirements

| ID | Title | Category | Priority | Release | Status |
|----|-------|----------|----------|---------|--------|
| NFR-001 | UI responsiveness during agent execution | Performance | Must Have | R1 | Active |
| NFR-002 | Streaming latency | Performance | Must Have | R1 | Active |
| NFR-003 | Application startup | Performance | Should Have | R1 | Active |
| NFR-004 | Run start latency | Performance | Should Have | R1 | Active |
| NFR-005 | Large log handling | Performance | Should Have | R1 | Active |
| NFR-006 | No plaintext secrets in artifacts or logs | Security | Must Have | R1 | Active |
| NFR-007 | Deny-by-default execution permissions | Security | Must Have | R1 | Active |
| NFR-008 | Workspace confinement | Security | Must Have | R1 | Active |
| NFR-009 | No SpecForge cloud and no hidden telemetry | Security | Must Have | R1 | Active |
| NFR-010 | Protection of local application data | Security | Must Have | R1 | Active |
| NFR-011 | Safe process invocation | Security | Must Have | R1 | Active |
| NFR-012 | Auditability of agent actions | Security | Must Have | R1 | Active |
| NFR-013 | Project size limits | Scalability | Should Have | R1 | Active |
| NFR-014 | Concurrent execution capacity and isolation | Scalability | Must Have | R1 | Active |
| NFR-015 | Durable state and crash safety | Availability | Must Have | R1 | Active |
| NFR-016 | End-to-end workflow reliability | Availability | Must Have | R1 | Active |
| NFR-017 | Graceful degradation on agent failure | Availability | Must Have | R1 | Active |
| NFR-018 | Discoverable end-to-end workflow | Usability | Should Have | R1 | Active |
| NFR-019 | Transparency of AI output | Usability | Must Have | R1 | Active |
| NFR-020 | Accessibility basics | Usability | Should Have | R1 | Active |
| NFR-021 | Modular architecture | Maintainability | Must Have | R1 | Active |
| NFR-022 | Extensible agent adapters | Maintainability | Must Have | R1 | Active |
| NFR-023 | Test coverage and automated testing | Maintainability | Must Have | R1 | Active |
| NFR-024 | Specification-driven traceability of SpecForge itself | Maintainability | Should Have | R1 | Active |
| NFR-025 | Cross-platform feature parity | Maintainability | Must Have | R1 | Active |
| NFR-026 | Installation footprint | Usability | Should Have | R1 | Active |
| NFR-027 | Licensing and data handling | Compliance | Should Have | R1 | Active |
| NFR-028 | Dependency graph performance and correctness | Scalability | Should Have | R1 | Active |
| NFR-029 | Time to first productive use | Usability | Should Have | R1 | Active |
| NFR-030 | Dashboard freshness and performance | Performance | Should Have | R1 | Active |
| NFR-031 | Traceability of chat changes | Security | Must Have | R2 | Active |
| NFR-032 | Feature capture effort | Usability | Should Have | R2 | Active |
| NFR-033 | Consistent modern visual design | Usability | Should Have | R1 | Active |
| NFR-034 | Skills and check commands cannot weaken permissions | Security | Must Have | R3 | Active |
| NFR-035 | Intent workshop effort | Usability | Should Have | R3 | Active |
| NFR-036 | Startup time budget | Performance | Should Have | R3 | Active |
| NFR-037 | Pipeline configuration cannot weaken the product rules | Security | Must Have | R4 | Active |
| NFR-038 | Question handling effort | Usability | Should Have | R4 | Active |
| NFR-039 | Zero-configuration pipeline start | Usability | Should Have | R4 | Active |
| NFR-040 | Traceability of stage decisions | Maintainability | Should Have | R4 | Active |
| NFR-041 | Import fidelity | Reliability | Must Have | R4 | Active |
| NFR-042 | Story drawer responsiveness and keyboard access | Usability | Should Have | R4 | Active |
| NFR-043 | Rendered editing fidelity and speed | Reliability | Must Have | R4 | Active |
| NFR-044 | Editor space and tab navigation | Usability | Should Have | R4 | Active |

## Constraints

| ID | Title |
|----|-------|
| CON-001 | Local-first, no SpecForge-hosted backend |
| CON-002 | Claude Code CLI is the first and only MVP agent runtime |
| CON-003 | Vendor-neutral agent abstraction |
| CON-004 | No direct model-API calls by SpecForge (D1) |
| CON-005 | Human-controlled transitions |
| CON-006 | Human-readable Markdown artifacts in the workspace (D2) |
| CON-007 | Git is optional (D6) |
| CON-008 | SpecForge does not merge into user branches (D4) |
| CON-009 | Cross-platform MVP: Windows, macOS, Linux (D9) |
| CON-010 | Parallel execution requires Git worktrees (D10, D12) |
| CON-011 | Technology choices are made in design |
| CON-012 | Minimal infrastructure and dependencies |
| CON-013 | Developed with Claude Code via a specification-driven process |
| CON-014 | MVP scope exclusions |
| CON-015 | SpecForge is licensed under Apache License 2.0 |
| CON-016 | API keys cannot be created programmatically (D31) |

## Open questions / assumptions to confirm
| # | Item | Assumption made |
|---|------|-----------------|
| A1 | Quantitative NFR targets | Proposed by analyst (NFR-001…NFR-044); confirm or adjust |
| A2 | Artifact lifecycle states | Draft → Approved (FR-013); any edit by AI resets to Draft |
| A3 | Board transitions beyond §5.4 | Transition matrix in FR-021 (incl. In Progress → Ready on cancel) |
| A4 | Approval policies vs. interactive relay | Rule-based auto-allow/deny is permitted on top of D3 (FR-051, Must Have); default relays everything |
| A5 | Unanswered permission prompts | Never auto-allowed; run waits (no idle timeout), dismissal = deny (NFR-007) |
| A6 | Reject in non-git mode | User is offered snapshot restore (FR-046) |
| A7 | Spec-generation runs and permissions | Spec-generation runs also use the permission relay and are listed in the execution view, but are not Kanban cards |
| A8 | Tech stack of projects SpecForge builds | Chosen by the generated design within the user's project, not by SpecForge |
| A9 | Representation of queued stories | Shown in the *In Progress* column with a *Queued* sub-state, not a sixth column (FR-019, FR-065) |
| A10 | Queue order | FIFO by time of the human move to In Progress (FR-066); no manual priority reordering in MVP |
| A11 | Predecessor rejected/cancelled | Dependents stay queued; user is notified and decides (FR-065) |
| A12 | Claude Console login via OAuth (D31) | Not offered; a spike clarifies whether it is permitted and feasible for third-party applications — any requirement follows a separate decision |
| A13 | Check command pass conditions (FR-130) | Exit code 0 means passed; an optional pass condition (e.g. a coverage threshold read from the output) is declared per command in the skill — format defined in design |
| A14 | Size of a pipeline (FR-137) | 1–8 work stages; more than five can be shown grouped on the board (FR-143) |
| A15 | Output of a planning stage (FR-138, FR-141) | The *Design* stage writes no files; its plan is part of its structured result and is passed on in the handover and shown in the review |
| A16 | Batching window for questions (FR-147) | Questions of one run raised within 3 s, or before the user opens the card, form one card |

## Changelog
| Date | Change |
|------|--------|
| 2026-10-13 | Initial requirements created from intent v0.1 and clarified decisions D1–D9 (61 FR, 27 NFR, 14 CON) |
| 2026-10-13 | Parallel multi-agent execution and story dependencies brought into MVP scope (intent D10–D12). Changed: FR-010, FR-019, FR-021, FR-022, FR-027, FR-032, FR-033, FR-037, FR-038, FR-043, FR-044, FR-052, FR-060, NFR-001, NFR-014, CON-010, CON-014. Added: FR-062–FR-071, NFR-028. |
| 2026-10-13 | ADR review: added FR-072 (commit spec changes, from ADR-004); FR-051 extended with suggested rules (ADR-013). Auth limited to API key / cloud provider (ADR-007). |
| 2026-10-13 | Product license set to Apache-2.0: added CON-015, NFR-027 updated. |
| 2026-10-13 | User workflow (intent D13–D20): added FR-073–FR-092 (setup wizard, limited mode, start wizard, brownfield onboarding, guided phases, quality check, decision review, plan view, dashboard, next step, chat), NFR-029–NFR-031. Changed: FR-001, FR-051 (global defaults, now Must Have), FR-054 (Dashboard in navigation), CON-005 (chat exception). |
| 2026-10-13 | ADR-017 – ADR-019 accepted. Epics (intent D21): added FR-093–FR-101. |
| 2026-10-13 | Feature intents for evolving projects (intent D22): added FR-102–FR-114, NFR-032. |
| 2026-10-14 | Quality review fixes: credentials wording aligned with ADR-007 (CON-002, CON-004, NFR-027); CON-008 narrowed (temporary integration commits allowed); FR-021 story execution sub-states and single approval rule; FR-027 slot rules; FR-042 permission wait pauses all timeouts; FR-040/NFR-015 aligned; FR-110 no system-initiated transition; FR-095/FR-104 epic and feature edge cases; FR-003 and FR-023 raised to Must; FR-089 read-only chat in R1; added FR-115 (merge detection) and FR-116 (workspace consistency rules); references, ordering and stale entries fixed. **Release attribute introduced** (R1 MVP, R2, R3, Later) for all FRs and NFRs. |
| 2026-10-15 | Decisions after spikes S2 / US-004: CON-007 Git 2.30 minimum, 2.38 recommended (merge-tree, ADR-010 amended); TypeScript pinned to 6.0.x (ADR-022); dependency audit via pnpm in CI (US-008 AC-4). |
| 2026-10-15 | NFR-004 / US-047 AC-4: snapshot target split — initial (cold) snapshot in background with progress, pre-run (incremental) snapshot < 5 s (product-owner decision after measurement). |
| 2026-10-18 | NFR-003 / US-065 AC-2: cold start measured as SpecForge's share (bare-Electron baseline of the same machine and test driver subtracted; product-owner decision after measurement). |
| 2026-10-21 | Intent D23 (US-009): CON-015 notes that the Agent SDK's JavaScript is bundled in the installers and that public releases require legal confirmation of Anthropic's terms. |
| 2026-11-18 | Intent D24 (folder-first project creation): FR-078 renamed "Create a new project in an empty folder" — native folder picker first, project name pre-filled from the folder name, no parent-location / folder-name fields; FR-077 clarified (empty folder without metadata → *Create new project here*; non-empty → explanation, *Adopt this folder* from R2). UC-029 and UF-01b updated; rework story US-068. Brownfield adoption (FR-079) stays R2. |
| 2026-11-18 | Intent D25 (UI design concept: modern developer-tool style, design tokens + plain CSS, light/dark, Lucide icons): added FR-117 (colour theme selection, Should Have, R1) and NFR-033 (consistent modern visual design, Should Have, R1); NFR-020 measure: contrast check in both themes. Design: `ui_design_concept.md`, ADR-023. Stories US-069–US-077. |
| 2026-11-19 | Intent D26 (Release 2 scope and order): all R2 requirements stay in R2; delivery order brownfield onboarding (FR-079) → feature workflow → chat writes (FR-091) → remaining R2 Should-haves. No requirement changes. |
| 2026-11-19 | Intent D27 (selectable specification folder): FR-079 — the specification folder is chosen during adoption (default `spec/`, `docs/spec/` when `spec/` is taken) and stored in `.specforge/project.yaml`; adopting a subfolder of a Git repository is rejected; acceptance extended (RSpec `spec/` folder untouched). R2 design refresh: ADR-024 (specification root), ADR-025 (workflow state outside the rebuildable index), ADR-026 (per-message baseline for chat changes), all accepted. |
| 2026-11-29 | Intent D28–D32 (Release 3: intent workshop, artifact skills, definition of done, guided provider setup, R3 scope and order): added FR-118–FR-134 (new §14 "Guided project start and artifact skills"; deferred capabilities moved to §15), NFR-034 (skills and check commands cannot weaken permissions, Must, R3), NFR-035 (intent workshop effort, Should, R3) and CON-016 (API keys cannot be created programmatically); FR-036 and FR-073 reference the R3 extensions; open questions A12 (Console OAuth spike) and A13 (check command pass conditions). R3: 10 Must, 7 Should, 1 Could. |
| 2026-11-29 | R3 design (ADR-027 artifact skills, ADR-028 definition of done with confirmed check commands, ADR-029 intent workshop runs, ADR-030 guided provider setup; spike S4 Console OAuth; UC-050–UC-054, BP-08/BP-09, UF-20–UF-24): FR-120 — workshop sessions are stored by SpecForge like feature wizard drafts (workflow state, ADR-025), not in the workspace; A13 resolved — pass condition = regex with one numeric group compared with `min`/`max` (data model §1.7). |
| 2026-12-02 | Intent D33 (spike S4: Console OAuth login not adopted): CON-016 impact updated; no requirement added. |
| 2026-12-02 | Intent D34 (focused dashboard and chat area, R3 refinement): added FR-135 (Should, R3); FR-054 (navigation entry *Chat*), FR-085 (dashboard layout) and FR-089 (chat area instead of dashboard panel) refer to it. R3: 10 Must, 8 Should, 1 Could. |
| 2026-12-02 | Intent D35 (faster start and splash screen, R3 refinement): added FR-136 (startup splash screen, Should, R3) and NFR-036 (startup time budget, Should, R3); NFR-003 unchanged. R3: 10 Must, 9 Should, 1 Could. |
| 2026-12-08 | Intent D36–D42 (Release 4: configurable story pipeline, stage runs on one story branch, questions from the AI, decisions follow skill rules, default pipeline, shipped skills from SpecForge's own workflow, R4 scope and order): added FR-137–FR-152 (new §15 "Configurable story pipeline"; deferred capabilities moved to §16) and NFR-037–NFR-040; FR-019, FR-021, FR-022, FR-033, FR-036, FR-042, FR-045, FR-047 and FR-123 refer to the R4 extensions; assumptions A14–A16. R4: 13 Must, 3 Should. |
| 2026-12-15 | Intent D43 (import an existing specification, added to Release 4): added FR-153–FR-159 (new §16 "Import an existing specification"; deferred capabilities moved to §17) and NFR-041; FR-079 references the import mode. R4 counts 18 Must / 5 Should. |
| 2026-12-16 | Intent D44 (import refinements after the pmd trial, Release 4): added FR-160 (written-back status values asked at import, Must), FR-161 (blocker lines that only wait for stories, Should), FR-162 (removing the blocker section with Clear blocked, Should), FR-163 (board workflow chosen at import, Should), FR-164 (readable import results, Could); R4 totals 19 Must / 8 Should / 1 Could. |
| 2026-12-16 | Intent D45 (second pmd trial, Release 4): added FR-165 (clearing a blocker without a Backlog status value, Should), FR-166 (status and blocker edits do not flag impact, Should), FR-167 (index files kept in step with written statuses, Should), FR-168 (next step respects later phases, Could); R4 totals 19 Must / 11 Should / 2 Could. |
| 2026-12-16 | Intent D46 (third pmd trial, Release 4): added FR-169 (dependency waits are no own Backlog value, Should), FR-170 (SpecForge's words in the project's spelling, Should), FR-171 (no empty count rows of SpecForge's words, Could); R4 totals 19 Must / 13 Should / 3 Could. |
| 2026-12-16 | Intent D47 (fourth pmd trial, Release 4): added FR-172 (what runs do not see, Should), FR-173 (Classic runs commit their work, Must), FR-174 (settled blocker sections on Move to Ready, Should), FR-175 (count rows in wide tables, Could); R4 totals 20 Must / 15 Should / 4 Could. |
| 2026-12-17 | Intent D48 (story details on the board, Release 4): added FR-176 (story details in the board drawer, Must), FR-177 (edit a story section in the drawer, Must), FR-178 (refine a story with AI from the drawer, Should), FR-179 (AI review of a story from the drawer, Should), FR-180 (split a story with AI, Could), FR-181 (ask the chat about a story, Could), FR-182 (full view of a story, Could) and NFR-042 (story drawer responsiveness and keyboard access, Should); R4 totals 22 Must / 17 Should / 7 Could. |
| 2026-12-17 | Intent D49 (rendered Markdown editing with Milkdown, Release 4): added FR-183 (rendered Markdown editing by default, Must), FR-184 (switch between rendered and source view, Must), FR-185 (only changed blocks are rewritten, Must), FR-186 (properties bar for front matter, Should), FR-187 (protected source blocks, Should) and NFR-043 (rendered editing fidelity and speed, Must); FR-177's inline editor is the shared editor of FR-183. R4 totals 25 Must / 19 Should / 7 Could. |
| 2026-12-17 | NFR-043 measure adjusted by the product owner after measuring the Milkdown editor (US-221): files up to 50 KB editable within 500 ms, up to 200 KB within 2 s (was: 200 KB within 500 ms; measured p95 ≈ 0.27 s / ≈ 1.5 s). Priority and release unchanged. |
| 2026-12-20 | Intent D50 (light theme colour refresh, Release 4): added FR-188 (colour that marks importance in the light theme, Should) — blue accent instead of indigo in both themes, light-blue tinted shell in the light theme, blue reserved for what waits for the user, where the user is and the board's structure, informational status teal; NFR-033 references D50. R4 totals 25 Must / 20 Should / 7 Could. |
| 2026-12-20 | Intent D51 (formatting toolbar in the Markdown editor, Release 4): added FR-189 (formatting toolbar, Must), FR-190 (table tools, Should), FR-191 (images in the specification, Should), FR-192 (section tools, Should), FR-193 (element IDs and references, Could); alignment only for table columns. R4 totals 26 Must / 23 Should / 8 Could. |
| 2026-12-20 | Intent D52 (square corners, Release 4): NFR-033 description and measure updated — boxes and pop-ups 0 px, controls 2 px, round shapes stay round; only the three radius tokens are allowed. No requirement added; R4 totals unchanged. |
| 2026-12-21 | Intent D53 (tabs instead of side navigation, architecture decisions at hand, Release 4): added FR-194 (specification types as tabs, Must), FR-195 (file choice within a specification tab, Must), FR-196 (collapsible assistance panel, Should), FR-197 (Settings as tabs, Should), FR-198 (collapsible chat thread list and thread switcher, Could), FR-199 (setup wizard steps on top, Could), FR-200 (decision register, Must), FR-201 (new ADR from the register, Should), FR-202 (architecture decisions on the dashboard, Should), FR-203 (go to element, Should), FR-204 (decisions in the story drawer, Could) and NFR-044 (editor space and tab navigation, Should). R4 totals 29 Must / 29 Should / 11 Could. |
