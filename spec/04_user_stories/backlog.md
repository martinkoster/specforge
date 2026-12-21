# Product Backlog

_Last updated: 2026-12-21_

## Summary

| Status | Count |
|--------|-------|
| ready for development | 1 |
| in progress | 0 |
| blocked | 1 |
| done | 251 |
| **Total** | **253** |

## Stories

| ID | Title | Epic | Size | Status |
|----|-------|------|------|--------|
| US-001 | Spike S1: validate Claude Code integration via Agent SDK | Foundation & spikes | L | done |
| US-002 | Spike S2: validate stacked worktrees and integration merges | Foundation & spikes | M | done |
| US-003 | Spike S3: validate process-tree termination per OS | Foundation & spikes | S | done |
| US-004 | Set up monorepo, tooling and layering rules | Foundation & spikes | M | done |
| US-005 | Create hardened Electron shell with three-process layout | Foundation & spikes | M | done |
| US-006 | Implement typed, validated IPC contract | Foundation & spikes | M | done |
| US-007 | Set up SQLite persistence with migrations | Foundation & spikes | M | done |
| US-008 | Set up CI pipeline on Windows, macOS and Linux | Foundation & spikes | M | done |
| US-009 | Build unsigned installers for all three OSes | Foundation & spikes | M | done |
| US-010 | Detect and verify the Claude Code runtime | Setup & configuration | S | done |
| US-011 | Store secrets in OS credential store and redact them | Setup & configuration | M | done |
| US-012 | First-start setup wizard | Setup & configuration | M | done |
| US-013 | Gate AI features with capabilities (limited mode) | Setup & configuration | S | done |
| US-014 | Manage global and project approval rules | Setup & configuration | M | done |
| US-015 | Configure agent and execution settings | Setup & configuration | M | done |
| US-016 | Configure project settings | Setup & configuration | S | done |
| US-017 | Start wizard with project registry and recent projects | Projects & workspace | M | done |
| US-018 | Create a new project with folder and Git | Projects & workspace | S | done |
| US-019 | Open an existing project and detect VCS mode | Projects & workspace | S | done |
| US-020 | Parse workspace artifacts into the index | Projects & workspace | M | done |
| US-021 | Reconcile external edits to artifacts | Projects & workspace | M | done |
| US-022 | Application shell and primary navigation | Projects & workspace | S | done |
| US-023 | Commit specification changes | Projects & workspace | S | done |
| US-024 | Detect branches merged by the user | Projects & workspace | S | done |
| US-025 | View and edit artifacts | Specification phases | M | done |
| US-026 | Approve artifacts (Draft / Approved) | Specification phases | S | done |
| US-027 | Run specification generation through the agent adapter | Specification phases | L | done |
| US-028 | Write the intent and clarify it with AI | Specification phases | M | done |
| US-029 | Run AI quality checks on artifacts | Specification phases | M | done |
| US-030 | Refine an artifact with AI instructions | Specification phases | S | done |
| US-031 | Generate requirements from the intent | Specification phases | S | done |
| US-032 | Generate the design including ADRs | Specification phases | S | done |
| US-033 | Guide users through phases with a stepper | Specification phases | M | done |
| US-034 | Navigate traceability between artifacts, stories and runs | Specification phases | M | done |
| US-035 | Generate and manage epics | Specification phases | M | done |
| US-036 | Generate user stories per epic with dependencies | Specification phases | M | done |
| US-037 | Implement story state machine and transition rules | Kanban & dependencies | M | done |
| US-038 | Kanban board with drag & drop | Kanban & dependencies | M | done |
| US-039 | Show epics as swimlanes on the board | Kanban & dependencies | M | done |
| US-040 | Manage story dependencies with cycle detection | Kanban & dependencies | M | done |
| US-041 | Visualise dependencies on the board and as a graph | Kanban & dependencies | M | done |
| US-042 | Scheduler: queue, slots and automatic start | Kanban & dependencies | L | done |
| US-043 | Show queued stories and queue controls | Kanban & dependencies | S | done |
| US-044 | Define AgentAdapter port and MockAdapter | Agent execution | M | done |
| US-045 | Implement the Claude Code adapter | Agent execution | M | done |
| US-046 | Prepare isolated worktree execution spaces | Agent execution | L | done |
| US-047 | Snapshots for non-git workspaces | Agent execution | M | done |
| US-048 | Run lifecycle, streaming and persistence | Agent execution | M | done |
| US-049 | Cancel runs and recover after close or crash | Agent execution | M | done |
| US-050 | Assemble agent context for story runs | Agent execution | M | done |
| US-051 | Parse structured results and compute changes | Agent execution | S | done |
| US-052 | Permission broker and policy evaluation | Agent execution | M | done |
| US-053 | Permission prompts, pending decisions and notifications | Agent execution | M | done |
| US-054 | Monitor runs in the execution view | Agent execution | M | done |
| US-055 | Retry, resume or discard failed and interrupted runs | Agent execution | S | done |
| US-056 | Enforce workspace consistency rules | Agent execution | S | done |
| US-057 | Review implementation results and diffs | Review | M | done |
| US-058 | Approve or reject an implementation | Review | S | done |
| US-059 | Request corrections with session resume | Review | S | done |
| US-060 | Rule-based phase status and next-step engine | Dashboard & chat | M | done |
| US-061 | Project dashboard | Dashboard & chat | M | done |
| US-062 | Read-only project chat with threads | Dashboard & chat | M | done |
| US-063 | End-to-end test suite with MockAdapter | Quality & release readiness | L | done |
| US-064 | Fault-injection tests for crash safety | Quality & release readiness | S | done |
| US-065 | Performance and accessibility verification | Quality & release readiness | M | done |
| US-066 | Manual MVP acceptance test with real Claude Code | Quality & release readiness | M | ready for development |
| US-067 | Sign and notarise installers | Quality & release readiness | S | blocked |
| US-068 | Folder-first project creation | Projects & workspace | S | done |
| US-069 | Design tokens, CSS architecture and light/dark foundation | UI design system | M | done |
| US-070 | Core controls, status badges, callouts and icons | UI design system | M | done |
| US-071 | Dialogs, menus, tooltips, toasts and drawers | UI design system | M | done |
| US-072 | Redesign the application shell (sidebar, top bar, page header, phase stepper) | UI design system | M | done |
| US-073 | Redesign start wizard, setup wizard, empty and loading states | UI design system | M | done |
| US-074 | Redesign dashboard, Kanban board and dependency graph | UI design system | M | done |
| US-075 | Redesign intent, specifications, editor and review screens | UI design system | M | done |
| US-076 | Redesign executions, logs, pending decisions, chat and settings | UI design system | M | done |
| US-077 | Choose the colour theme (System / Light / Dark) | UI design system | S | done |
| US-078 | Per-project specification root | Brownfield onboarding | M | done |
| US-079 | Adopt an existing code folder | Brownfield onboarding | M | done |
| US-080 | Analyse an adopted codebase into draft specifications | Brownfield onboarding | M | done |
| US-081 | Feature intent artifact, index and lifecycle | Feature workflow | M | done |
| US-082 | Add feature: entry points and wizard (describe, save, resume) | Feature workflow | M | done |
| US-083 | Feature wizard: AI review and clarification | Feature workflow | M | done |
| US-084 | Feature page with feature-scoped phase stepper | Feature workflow | M | done |
| US-085 | Active features on the dashboard | Feature workflow | S | done |
| US-086 | Potentially impacted flags | Change awareness | M | done |
| US-087 | Feature impact: trace-based analysis and confirmation | Feature workflow | M | done |
| US-088 | Feature impact: AI analysis of specs and code | Feature workflow | S | done |
| US-089 | Delta generation as reviewable change sets | Feature workflow | M | done |
| US-090 | Apply accepted changes with stable IDs and feature links | Feature workflow | M | done |
| US-091 | In-flight protection when applying changes | Feature workflow | M | done |
| US-092 | Rework stories for Done functionality | Feature workflow | S | done |
| US-093 | Feature epic and story breakdown | Feature workflow | M | done |
| US-094 | Feature completion and withdrawal | Feature workflow | S | done |
| US-095 | Idea inbox | Feature workflow | M | done |
| US-096 | Spec baselines | Feature workflow | M | done |
| US-097 | Chat may write through the permission relay | Chat changes | M | done |
| US-098 | Track chat changes per message | Chat changes | M | done |
| US-099 | Revert chat changes | Chat changes | S | done |
| US-100 | Turn chat conversations into features and ideas | Chat changes | S | done |
| US-101 | Derived epic dependencies | Epics & planning | S | done |
| US-102 | Start an epic | Epics & planning | S | done |
| US-103 | Implementation plan view | Epics & planning | M | done |
| US-104 | Epic review | Epics & planning | M | done |
| US-105 | AI completeness check in the epic review | Epics & planning | S | done |
| US-106 | Artifact history and revision compare | Change awareness | M | done |
| US-107 | Overlap warnings between parallel runs | Change awareness | S | done |
| US-108 | Show execution boundaries and model per run | Transparency & environment | S | done |
| US-109 | Usage and cost overview | Transparency & environment | M | done |
| US-110 | Environment status and re-run setup | Transparency & environment | S | done |
| US-111 | Collect open decision items | Decision review | M | done |
| US-112 | Decision review walkthrough and write-back | Decision review | M | done |
| US-113 | Generate test concepts | Specification phases | M | done |
| US-114 | Release 2 end-to-end scenarios and capture-effort checks | Quality & release readiness | M | done |
| US-115 | Projects area with project overview | Projects & workspace | S | done |
| US-116 | Base skills and skill resolver | Artifact skills (Release 3) | M | done |
| US-117 | Runs use the effective skill and record it | Artifact skills (Release 3) | M | done |
| US-118 | Validate skill-declared sections and fields | Artifact skills (Release 3) | S | done |
| US-119 | Manage skills in the settings | Artifact skills (Release 3) | M | done |
| US-120 | Import Claude skills | Artifact skills (Release 3) | S | done |
| US-121 | Show used skills per run | Artifact skills (Release 3) | S | done |
| US-122 | Definition of done in prompt and structured result | Definition of done (Release 3) | M | done |
| US-123 | Run check commands after implementation runs | Definition of done (Release 3) | M | done |
| US-124 | Confirm check commands | Definition of done (Release 3) | S | done |
| US-125 | Definition-of-done checklist in the review | Definition of done (Release 3) | M | done |
| US-126 | Security tests: skills and check commands cannot weaken permissions | Definition of done (Release 3) | S | done |
| US-127 | Intent workshop sessions in the core | Intent workshop (Release 3) | M | done |
| US-128 | Intent workshop view | Intent workshop (Release 3) | M | done |
| US-129 | Pause and resume the workshop | Intent workshop (Release 3) | S | done |
| US-130 | Workshop on an adopted codebase | Intent workshop (Release 3) | S | done |
| US-131 | Workshop entry points in start wizard and intent phase | Intent workshop (Release 3) | S | done |
| US-132 | Project setup checklist | Intent workshop (Release 3) | M | done |
| US-133 | Guided API key setup | Guided setup (Release 3) | M | done |
| US-134 | Guided cloud provider setup | Guided setup (Release 3) | M | done |
| US-135 | Spike S4: Claude Console OAuth for third-party apps | Guided setup (Release 3) | S | done |
| US-136 | Release 3 end-to-end scenarios and workshop effort check | Quality & release readiness (Release 3) | M | done |
| US-137 | Suggest a feature intent for scope-adding direct edits | Feature workflow (Release 3) | S | done |
| US-138 | Open project skills in their editor | Artifact skills (Release 3) | XS | done |
| US-139 | Project chat as its own navigation area | Dashboard and chat (Release 3) | M | done |
| US-140 | Chat card on the dashboard | Dashboard and chat (Release 3) | S | done |
| US-141 | Focus zone for what needs the user | Dashboard and chat (Release 3) | S | done |
| US-142 | Two-column dashboard layout | Dashboard and chat (Release 3) | M | done |
| US-143 | Animated splash screen from the first frame | Startup (Release 3) | M | done |
| US-144 | Start steps and taskbar progress on the splash screen | Startup (Release 3) | S | done |
| US-145 | Core ready after the database; reopen and environment check in the background | Startup (Release 3) | M | done |
| US-146 | Faster project reopen | Startup (Release 3) | M | done |
| US-147 | Load code on demand in the core and the renderer | Startup (Release 3) | M | done |
| US-148 | Startup time budget test | Startup (Release 3) | S | done |
| US-149 | Skill rules in skill files and prompts | Skill rules and decision log (Release 4) | M | done |
| US-150 | Edit skill rules in the settings | Skill rules and decision log (Release 4) | S | done |
| US-151 | Decision log in the structured result | Skill rules and decision log (Release 4) | M | done |
| US-152 | Decision log in the review and run panel | Skill rules and decision log (Release 4) | M | done |
| US-153 | SpecForge-edition base skills for requirements, design and stories | Shipped skills (Release 4) | M | done |
| US-154 | Build skill: implementation base skill with TDD rules | Shipped skills (Release 4) | S | done |
| US-155 | Stage skills: artifact type `stage`, design-story and test | Shipped skills (Release 4) | M | done |
| US-156 | Question broker and the awaiting-answer state | Questions from the AI (Release 4) | M | done |
| US-157 | Relay Claude Code questions and the question block | Questions from the AI (Release 4) | M | done |
| US-158 | Batched question cards | Questions from the AI (Release 4) | M | done |
| US-159 | Open questions survive a restart | Questions from the AI (Release 4) | S | done |
| US-160 | Questions in specification and analysis runs | Questions from the AI (Release 4) | S | done |
| US-161 | Non-blocking questions recorded as assumptions | Questions from the AI (Release 4) | M | done |
| US-162 | Confirm or override assumptions in the review | Questions from the AI (Release 4) | S | done |
| US-163 | Pipeline model, templates and validation | Story pipeline (Release 4) | M | done |
| US-164 | Story state machine with pipeline stages | Story pipeline (Release 4) | M | done |
| US-165 | Load, watch and save the project pipeline | Story pipeline (Release 4) | M | done |
| US-166 | Stage runs on a shared story branch with handover | Story pipeline (Release 4) | L | done |
| US-167 | Transition gates and automatic stage starts | Story pipeline (Release 4) | M | done |
| US-168 | Board columns from the pipeline | Story pipeline (Release 4) | M | done |
| US-169 | Grouped board view for long pipelines | Story pipeline (Release 4) | S | done |
| US-170 | Corrections and retries per stage | Story pipeline (Release 4) | M | done |
| US-171 | Stage timeline in the review and story drawer | Story pipeline (Release 4) | M | done |
| US-172 | Pipeline changes with stories in flight | Story pipeline (Release 4) | S | done |
| US-173 | Pipeline editor in the settings | Pipeline editor and default (Release 4) | M | done |
| US-174 | Save the pipeline with diff preview and templates | Pipeline editor and default (Release 4) | S | done |
| US-175 | Security tests: the pipeline cannot weaken product rules | Pipeline editor and default (Release 4) | S | done |
| US-176 | Release 4 end-to-end journeys and zero-configuration check | Pipeline editor and default (Release 4) | M | done |
| US-177 | Specification mapping model and mapping file | Import an existing specification (Release 4) | M | done |
| US-178 | Index specification files through the mapping | Import an existing specification (Release 4) | M | done |
| US-179 | Import an existing specification in the adopt dialog | Import an existing specification (Release 4) | M | done |
| US-180 | Write back in the file's own format | Import an existing specification (Release 4) | M | done |
| US-181 | Blocked marker on the board | Import an existing specification (Release 4) | S | done |
| US-182 | Edit the specification mapping in the settings | Import an existing specification (Release 4) | M | done |
| US-183 | Epic names as swimlanes and epic files from names | Import an existing specification (Release 4) | S | done |
| US-184 | Import journeys end to end and fidelity checks | Import an existing specification (Release 4) | M | done |
| US-185 | Written-back status values asked at import | Import an existing specification (Release 4) | M | done |
| US-186 | Blocker lines that only wait for stories | Import an existing specification (Release 4) | S | done |
| US-187 | Remove the Blockers section with Clear blocked | Import an existing specification (Release 4) | S | done |
| US-188 | Board workflow chosen at import | Import an existing specification (Release 4) | S | done |
| US-189 | Readable blocked reasons and blocked count | Import an existing specification (Release 4) | S | done |
| US-190 | Supporting files apart and import actions in view | Import an existing specification (Release 4) | S | done |
| US-191 | Import refinements end to end | Import an existing specification (Release 4) | S | done |
| US-192 | Clear blocked without a Backlog status value | Import an existing specification (Release 4) | S | done |
| US-193 | Blocker edits do not flag impact | Import an existing specification (Release 4) | S | done |
| US-194 | Index files kept in step with written statuses | Import an existing specification (Release 4) | M | done |
| US-195 | Next step respects later phases | Import an existing specification (Release 4) | S | done |
| US-196 | Dependency waits are no own Backlog value | Import an existing specification (Release 4) | S | done |
| US-197 | SpecForge's words in the project's spelling | Import an existing specification (Release 4) | S | done |
| US-198 | No empty count rows of SpecForge's words | Import an existing specification (Release 4) | S | done |
| US-199 | What runs do not see | Import an existing specification (Release 4) | M | done |
| US-200 | Classic runs commit their work | Import an existing specification (Release 4) | S | done |
| US-201 | Settled blocker sections on Move to Ready | Import an existing specification (Release 4) | S | done |
| US-202 | Count rows in wide tables | Import an existing specification (Release 4) | XS | done |
| US-203 | Resizable story drawer with header and tabs | Story details on the board (Release 4) | M | done |
| US-204 | Story content in the Details tab | Story details on the board (Release 4) | M | done |
| US-205 | Edit a story section in the drawer | Story details on the board (Release 4) | M | done |
| US-206 | Read-only states and unsaved edits in the drawer | Story details on the board (Release 4) | S | done |
| US-207 | Refine a story with AI from the drawer | Story details on the board (Release 4) | M | done |
| US-208 | AI review of a story from the drawer | Story details on the board (Release 4) | S | done |
| US-209 | Split a story: proposal run and Keep | Story details on the board (Release 4) | M | done |
| US-210 | Split a story in the drawer | Story details on the board (Release 4) | S | done |
| US-211 | Ask the chat about a story | Story details on the board (Release 4) | S | done |
| US-212 | Full view of a story | Story details on the board (Release 4) | S | done |
| US-213 | Story drawer end to end and accessibility | Story details on the board (Release 4) | S | done |
| US-214 | Spike S5: Milkdown in SpecForge's renderer | Rendered Markdown editing (Release 4) | M | done |
| US-215 | Block-level splice keeps unchanged Markdown | Rendered Markdown editing (Release 4) | M | done |
| US-216 | Markdown document editor with Rendered and Source tabs | Rendered Markdown editing (Release 4) | M | done |
| US-217 | Protected source blocks | Rendered Markdown editing (Release 4) | S | done |
| US-218 | Properties bar for front matter | Rendered Markdown editing (Release 4) | S | done |
| US-219 | Intent and specifications edited in the rendered view | Rendered Markdown editing (Release 4) | S | done |
| US-220 | Skill text edited in the rendered view | Rendered Markdown editing (Release 4) | XS | done |
| US-221 | Rendered editing end to end, fidelity and speed | Rendered Markdown editing (Release 4) | S | done |
| US-222 | Blue accent palette and teal info status in the tokens | Light theme colour refresh (Release 4, D50) | S | done |
| US-223 | Light-blue tinted application shell | Light theme colour refresh (Release 4, D50) | S | done |
| US-224 | Blue emphasis on what waits for the user | Light theme colour refresh (Release 4, D50) | S | done |
| US-225 | Blue emphasis on where the user is | Light theme colour refresh (Release 4, D50) | XS | done |
| US-226 | Blue emphasis in the board structure | Light theme colour refresh (Release 4, D50) | XS | done |
| US-227 | Colour refresh end to end in both themes | Light theme colour refresh (Release 4, D50) | S | done |
| US-228 | Formatting toolbar with text formats | Markdown formatting toolbar (Release 4, D51) | M | done |
| US-229 | Lists, blocks and links in the toolbar | Markdown formatting toolbar (Release 4, D51) | S | done |
| US-230 | The toolbar in the Source view | Markdown formatting toolbar (Release 4, D51) | M | done |
| US-231 | Table tools in the toolbar | Markdown formatting toolbar (Release 4, D51) | S | done |
| US-232 | Project images: store and show | Markdown formatting toolbar (Release 4, D51) | M | done |
| US-233 | Insert images from the toolbar, clipboard and drag and drop | Markdown formatting toolbar (Release 4, D51) | S | done |
| US-234 | Section tools: insert required sections, move and delete | Markdown formatting toolbar (Release 4, D51) | M | done |
| US-235 | Next element ID and element references | Markdown formatting toolbar (Release 4, D51) | M | done |
| US-236 | Toolbar in every Markdown editor, also when narrow | Markdown formatting toolbar (Release 4, D51) | S | done |
| US-237 | Formatting toolbar end to end and accessibility | Markdown formatting toolbar (Release 4, D51) | S | done |
| US-238 | Square boxes and pop-ups through three radius tokens | Square corners (Release 4, D52) | M | done |
| US-239 | Square corners in third-party views and end to end | Square corners (Release 4, D52) | S | done |
| US-240 | Shared area tabs with remembered selection | Tabbed layouts and decisions (Release 4, D53) | S | done |
| US-241 | Specifications: one tab per specification type | Tabbed layouts and decisions (Release 4, D53) | M | done |
| US-242 | File chips and a searchable file picker within a tab | Tabbed layouts and decisions (Release 4, D53) | M | done |
| US-243 | Collapsible assistance panel in Specifications and Intent | Tabbed layouts and decisions (Release 4, D53) | M | done |
| US-244 | Settings as tabs | Tabbed layouts and decisions (Release 4, D53) | M | done |
| US-245 | Collapsible chat thread list and thread switcher | Tabbed layouts and decisions (Release 4, D53) | S | done |
| US-246 | Setup wizard steps as a stepper on top | Tabbed layouts and decisions (Release 4, D53) | S | done |
| US-247 | Index decision status, intent decisions and heading lines | Tabbed layouts and decisions (Release 4, D53) | M | done |
| US-248 | Decisions tab: register with filters, search and open at heading | Tabbed layouts and decisions (Release 4, D53) | M | done |
| US-249 | New ADR from the register | Tabbed layouts and decisions (Release 4, D53) | S | done |
| US-250 | Dashboard card Architecture decisions | Tabbed layouts and decisions (Release 4, D53) | S | done |
| US-251 | Go to element with Ctrl/Cmd+P | Tabbed layouts and decisions (Release 4, D53) | M | done |
| US-252 | Decisions that apply to a story in the drawer | Tabbed layouts and decisions (Release 4, D53) | S | done |
| US-253 | Tabbed layouts and decisions end to end | Tabbed layouts and decisions (Release 4, D53) | S | done |
