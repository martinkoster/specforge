# User Stories — SpecForge

_Last updated: 2026-12-21_

Scope: **Release 1 (MVP)** (US-001 – US-077, plus US-115 closing an FR-003 gap) and **Release 2** (US-078 – US-114, intent D26: all R2 requirements; delivery order brownfield onboarding → feature workflow → chat changes → remaining Should-haves) and **Release 3** (US-116 – US-148, intent D32: artifact skills incl. definition of done → intent workshop and setup checklist → guided provider setup) and **Release 4** (US-149 – US-221, intent D42 and D43 (import an existing specification, US-177 – US-184) and D44 (import refinements, US-185 – US-191) and D45 (second pmd trial, US-192 – US-195) and D46 (third pmd trial, US-196 – US-198) and D47 (fourth pmd trial, US-199 – US-202) and D48 (story details on the board, US-203 – US-213) and D49 (rendered Markdown editing, US-214 – US-221) and D50 – D52 (colour refresh, formatting toolbar, square corners, US-222 – US-239) and D53 (tabbed layouts and decisions, US-240 – US-253): skill rules, decision log and shipped skills → questions from the AI → pipeline model, stage runs and board → pipeline editor and default pipeline) per `spec/02_requirements/requirements_summary.md`.

Status values: `ready for development`, `in progress`, `blocked`, `done`.

## Index by epic

### Foundation & spikes

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-001](US-001-spike-claude-code-adapter.md) | Spike S1: validate Claude Code integration via Agent SDK | L | done |
| [US-002](US-002-spike-stacked-worktrees.md) | Spike S2: validate stacked worktrees and integration merges | M | done |
| [US-003](US-003-spike-process-trees.md) | Spike S3: validate process-tree termination per OS | S | done |
| [US-004](US-004-monorepo-scaffold.md) | Set up monorepo, tooling and layering rules | M | done |
| [US-005](US-005-electron-three-process-shell.md) | Create hardened Electron shell with three-process layout | M | done |
| [US-006](US-006-typed-ipc-contract.md) | Implement typed, validated IPC contract | M | done |
| [US-007](US-007-sqlite-persistence-foundation.md) | Set up SQLite persistence with migrations | M | done |
| [US-008](US-008-ci-pipeline.md) | Set up CI pipeline on Windows, macOS and Linux | M | done |
| [US-009](US-009-installers-per-os.md) | Build unsigned installers for all three OSes | M | done |

### Setup & configuration

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-010](US-010-agent-runtime-detection.md) | Detect and verify the Claude Code runtime | S | done |
| [US-011](US-011-secret-vault-and-redaction.md) | Store secrets in OS credential store and redact them | M | done |
| [US-012](US-012-setup-wizard.md) | First-start setup wizard | M | done |
| [US-013](US-013-capabilities-limited-mode.md) | Gate AI features with capabilities (limited mode) | S | done |
| [US-014](US-014-approval-rules-engine-and-defaults.md) | Manage global and project approval rules | M | done |
| [US-015](US-015-runtime-and-execution-settings.md) | Configure agent and execution settings | M | done |
| [US-016](US-016-project-settings.md) | Configure project settings | S | done |

### Projects & workspace

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-017](US-017-start-wizard-and-registry.md) | Start wizard with project registry and recent projects | M | done |
| [US-018](US-018-create-new-project.md) | Create a new project with folder and Git | S | done |
| [US-019](US-019-open-existing-project.md) | Open an existing project and detect VCS mode | S | done |
| [US-068](US-068-folder-first-project-creation.md) | Folder-first project creation | S | done |
| [US-020](US-020-artifact-parser-and-index.md) | Parse workspace artifacts into the index | M | done |
| [US-021](US-021-file-watcher-reconciliation.md) | Reconcile external edits to artifacts | M | done |
| [US-022](US-022-app-shell-navigation.md) | Application shell and primary navigation | S | done |
| [US-023](US-023-commit-spec-changes.md) | Commit specification changes | S | done |
| [US-024](US-024-merge-detection.md) | Detect branches merged by the user | S | done |
| [US-115](US-115-projects-area.md) | Projects area with project overview | S | done |

### Specification phases

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-025](US-025-artifact-viewer-editor.md) | View and edit artifacts | M | done |
| [US-026](US-026-artifact-approval.md) | Approve artifacts (Draft / Approved) | S | done |
| [US-027](US-027-spec-run-infrastructure.md) | Run specification generation through the agent adapter | L | done |
| [US-028](US-028-intent-editor-and-clarification.md) | Write the intent and clarify it with AI | M | done |
| [US-029](US-029-ai-quality-check.md) | Run AI quality checks on artifacts | M | done |
| [US-030](US-030-refine-with-ai.md) | Refine an artifact with AI instructions | S | done |
| [US-031](US-031-generate-requirements.md) | Generate requirements from the intent | S | done |
| [US-032](US-032-generate-design.md) | Generate the design including ADRs | S | done |
| [US-033](US-033-phase-stepper.md) | Guide users through phases with a stepper | M | done |
| [US-034](US-034-traceability-panel.md) | Navigate traceability between artifacts, stories and runs | M | done |
| [US-035](US-035-generate-and-manage-epics.md) | Generate and manage epics | M | done |
| [US-036](US-036-generate-stories-per-epic.md) | Generate user stories per epic with dependencies | M | done |

### Kanban & dependencies

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-037](US-037-story-state-machine.md) | Implement story state machine and transition rules | M | done |
| [US-038](US-038-kanban-board-ui.md) | Kanban board with drag & drop | M | done |
| [US-039](US-039-epic-swimlanes.md) | Show epics as swimlanes on the board | M | done |
| [US-040](US-040-story-dependencies.md) | Manage story dependencies with cycle detection | M | done |
| [US-041](US-041-dependency-visualisation.md) | Visualise dependencies on the board and as a graph | M | done |
| [US-042](US-042-scheduler-queue.md) | Scheduler: queue, slots and automatic start | L | done |
| [US-043](US-043-queue-ui.md) | Show queued stories and queue controls | S | done |

### Agent execution

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-044](US-044-agent-adapter-port-and-mock.md) | Define AgentAdapter port and MockAdapter | M | done |
| [US-045](US-045-claude-code-adapter.md) | Implement the Claude Code adapter | M | done |
| [US-046](US-046-worktree-execution-spaces.md) | Prepare isolated worktree execution spaces | L | done |
| [US-047](US-047-non-git-snapshots.md) | Snapshots for non-git workspaces | M | done |
| [US-048](US-048-run-lifecycle-and-persistence.md) | Run lifecycle, streaming and persistence | M | done |
| [US-049](US-049-cancel-and-recovery.md) | Cancel runs and recover after close or crash | M | done |
| [US-050](US-050-context-assembler.md) | Assemble agent context for story runs | M | done |
| [US-051](US-051-result-parsing-and-changed-files.md) | Parse structured results and compute changes | S | done |
| [US-052](US-052-permission-broker.md) | Permission broker and policy evaluation | M | done |
| [US-053](US-053-permission-prompts-and-pending-decisions.md) | Permission prompts, pending decisions and notifications | M | done |
| [US-054](US-054-execution-view.md) | Monitor runs in the execution view | M | done |
| [US-055](US-055-retry-resume-runs.md) | Retry, resume or discard failed and interrupted runs | S | done |
| [US-056](US-056-workspace-consistency-guards.md) | Enforce workspace consistency rules | S | done |

### Review

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-057](US-057-review-screen.md) | Review implementation results and diffs | M | done |
| [US-058](US-058-approve-or-reject.md) | Approve or reject an implementation | S | done |
| [US-059](US-059-request-corrections.md) | Request corrections with session resume | S | done |

### Dashboard & chat

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-060](US-060-next-step-engine.md) | Rule-based phase status and next-step engine | M | done |
| [US-061](US-061-dashboard.md) | Project dashboard | M | done |
| [US-062](US-062-read-only-project-chat.md) | Read-only project chat with threads | M | done |

### Quality & release readiness

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-063](US-063-e2e-mock-suite.md) | End-to-end test suite with MockAdapter | L | done |
| [US-064](US-064-fault-injection-crash-safety.md) | Fault-injection tests for crash safety | S | done |
| [US-065](US-065-performance-accessibility-checks.md) | Performance and accessibility verification | M | done |
| [US-066](US-066-real-agent-acceptance.md) | Manual MVP acceptance test with real Claude Code | M | ready for development |
| [US-067](US-067-code-signing.md) | Sign and notarise installers | S | blocked |

### UI design system

Visual concept: `spec/03_design/functional_design/ui_design_concept.md` (intent D25, ADR-023).

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-069](US-069-design-tokens-and-css-foundation.md) | Design tokens, CSS architecture and light/dark foundation | M | done |
| [US-070](US-070-core-controls-and-icons.md) | Core controls, status badges, callouts and icons | M | done |
| [US-071](US-071-overlays-dialogs-menus-toasts.md) | Dialogs, menus, tooltips, toasts and drawers | M | done |
| [US-072](US-072-app-shell-redesign.md) | Redesign the application shell (sidebar, top bar, page header, phase stepper) | M | done |
| [US-073](US-073-start-and-setup-screens-redesign.md) | Redesign start wizard, setup wizard, empty and loading states | M | done |
| [US-074](US-074-dashboard-kanban-graph-redesign.md) | Redesign dashboard, Kanban board and dependency graph | M | done |
| [US-075](US-075-specs-editor-review-redesign.md) | Redesign intent, specifications, editor and review screens | M | done |
| [US-076](US-076-executions-settings-decisions-redesign.md) | Redesign executions, logs, pending decisions, chat and settings | M | done |
| [US-077](US-077-theme-setting.md) | Choose the colour theme (System / Light / Dark) | S | done |

## Release 2 index by epic

Design refresh for Release 2: intent D26/D27, ADR-024 – ADR-026 (`spec/03_design/technical_design/c4_architecture.md`).

### Brownfield onboarding (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-078](US-078-specification-root.md) | Per-project specification root | M | done |
| [US-079](US-079-adopt-existing-folder.md) | Adopt an existing code folder | M | done |
| [US-080](US-080-codebase-analysis-run.md) | Analyse an adopted codebase into draft specifications | M | done |

### Feature workflow (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-081](US-081-feature-intent-artifact.md) | Feature intent artifact, index and lifecycle | M | done |
| [US-082](US-082-feature-wizard-describe-save.md) | Add feature: entry points and wizard (describe, save, resume) | M | done |
| [US-083](US-083-feature-wizard-ai-review.md) | Feature wizard: AI review and clarification | M | done |
| [US-084](US-084-feature-page-stepper.md) | Feature page with feature-scoped phase stepper | M | done |
| [US-085](US-085-active-features-dashboard.md) | Active features on the dashboard | S | done |
| [US-087](US-087-feature-trace-impact.md) | Feature impact: trace-based analysis and confirmation | M | done |
| [US-088](US-088-feature-ai-impact.md) | Feature impact: AI analysis of specs and code | S | done |
| [US-089](US-089-delta-change-sets.md) | Delta generation as reviewable change sets | M | done |
| [US-090](US-090-apply-change-sets.md) | Apply accepted changes with stable IDs and feature links | M | done |
| [US-091](US-091-in-flight-protection.md) | In-flight protection when applying changes | M | done |
| [US-092](US-092-rework-stories.md) | Rework stories for Done functionality | S | done |
| [US-093](US-093-feature-epic-stories.md) | Feature epic and story breakdown | M | done |
| [US-094](US-094-feature-completion-withdrawal.md) | Feature completion and withdrawal | S | done |
| [US-095](US-095-idea-inbox.md) | Idea inbox | M | done |
| [US-096](US-096-spec-baselines.md) | Spec baselines | M | done |

### Change awareness (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-086](US-086-potentially-impacted-flags.md) | Potentially impacted flags | M | done |
| [US-106](US-106-artifact-history.md) | Artifact history and revision compare | M | done |
| [US-107](US-107-overlap-detection.md) | Overlap warnings between parallel runs | S | done |

### Chat changes (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-097](US-097-chat-write-permissions.md) | Chat may write through the permission relay | M | done |
| [US-098](US-098-chat-change-tracking.md) | Track chat changes per message | M | done |
| [US-099](US-099-chat-change-revert.md) | Revert chat changes | S | done |
| [US-100](US-100-chat-feature-suggestions.md) | Turn chat conversations into features and ideas | S | done |

### Epics & planning (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-101](US-101-derived-epic-dependencies.md) | Derived epic dependencies | S | done |
| [US-102](US-102-start-epic.md) | Start an epic | S | done |
| [US-103](US-103-implementation-plan-view.md) | Implementation plan view | M | done |
| [US-104](US-104-epic-review.md) | Epic review | M | done |
| [US-105](US-105-epic-ai-completeness-check.md) | AI completeness check in the epic review | S | done |

### Transparency & environment (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-108](US-108-execution-boundaries.md) | Show execution boundaries and model per run | S | done |
| [US-109](US-109-usage-cost-overview.md) | Usage and cost overview | M | done |
| [US-110](US-110-environment-status.md) | Environment status and re-run setup | S | done |

### Decision review (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-111](US-111-decision-items.md) | Collect open decision items | M | done |
| [US-112](US-112-decision-review-walkthrough.md) | Decision review walkthrough and write-back | M | done |

### Specification phases (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-113](US-113-test-concepts.md) | Generate test concepts | M | done |

### Quality & release readiness (Release 2)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-114](US-114-r2-e2e-suite.md) | Release 2 end-to-end scenarios and capture-effort checks | M | done |

## Release 3 index by epic

Design for Release 3: intent D28–D32, ADR-027 – ADR-030 (`spec/03_design/technical_design/c4_architecture.md`).

### Artifact skills (Release 3)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-116](US-116-base-skills-and-resolver.md) | Base skills and skill resolver | M | done |
| [US-117](US-117-runs-use-effective-skill.md) | Runs use the effective skill and record it | M | done |
| [US-118](US-118-skill-declared-artifact-checks.md) | Validate skill-declared sections and fields | S | done |
| [US-119](US-119-skills-settings.md) | Manage skills in the settings | M | done |
| [US-120](US-120-import-claude-skills.md) | Import Claude skills | S | done |
| [US-121](US-121-skill-versions-in-run-panel.md) | Show used skills per run | S | done |
| [US-138](US-138-skill-editor-discoverability.md) | Open project skills in their editor | XS | done |

### Definition of done (Release 3)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-122](US-122-dod-in-structured-result.md) | Definition of done in prompt and structured result | M | done |
| [US-123](US-123-check-runner.md) | Run check commands after implementation runs | M | done |
| [US-124](US-124-confirm-check-commands.md) | Confirm check commands | S | done |
| [US-125](US-125-dod-checklist-in-review.md) | Definition-of-done checklist in the review | M | done |
| [US-126](US-126-nfr-034-security-tests.md) | Security tests: skills and check commands cannot weaken permissions | S | done |

### Intent workshop (Release 3)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-127](US-127-workshop-core.md) | Intent workshop sessions in the core | M | done |
| [US-128](US-128-workshop-view.md) | Intent workshop view | M | done |
| [US-129](US-129-workshop-pause-resume.md) | Pause and resume the workshop | S | done |
| [US-130](US-130-workshop-adopted-codebase.md) | Workshop on an adopted codebase | S | done |
| [US-131](US-131-workshop-entry-points.md) | Workshop entry points in start wizard and intent phase | S | done |
| [US-132](US-132-project-setup-checklist.md) | Project setup checklist | M | done |

### Guided setup (Release 3)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-133](US-133-guided-api-key-setup.md) | Guided API key setup | M | done |
| [US-134](US-134-guided-cloud-provider-setup.md) | Guided cloud provider setup | M | done |
| [US-135](US-135-spike-s4-console-oauth.md) | Spike S4: Claude Console OAuth for third-party apps | S | done |

### Quality & release readiness (Release 3)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-136](US-136-r3-e2e-suite.md) | Release 3 end-to-end scenarios and workshop effort check | M | done |

### Feature workflow (Release 3)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-137](US-137-direct-edit-feature-hint.md) | Suggest a feature intent for scope-adding direct edits | S | done |

### Dashboard and chat (Release 3)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-139](US-139-chat-area.md) | Project chat as its own navigation area | M | done |
| [US-140](US-140-dashboard-chat-card.md) | Chat card on the dashboard | S | done |
| [US-141](US-141-dashboard-focus-zone.md) | Focus zone for what needs the user | S | done |
| [US-142](US-142-dashboard-two-column-layout.md) | Two-column dashboard layout | M | done |

### Startup (Release 3)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-143](US-143-splash-screen.md) | Animated splash screen from the first frame | M | done |
| [US-144](US-144-startup-steps.md) | Start steps and taskbar progress on the splash screen | S | done |
| [US-145](US-145-staged-core-start.md) | Core ready after the database; reopen and environment check in the background | M | done |
| [US-146](US-146-fast-project-reopen.md) | Faster project reopen | M | done |
| [US-147](US-147-lazy-loading.md) | Load code on demand in the core and the renderer | M | done |
| [US-148](US-148-startup-budget-test.md) | Startup time budget test | S | done |

## Release 4 index by epic

Design for Release 4: intent D36–D42, ADR-032 – ADR-036 (`spec/03_design/technical_design/c4_architecture.md`), UC-055 – UC-059, BP-10/BP-11, UF-26 – UF-28.

### Skill rules and decision log (Release 4)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-149](US-149-skill-rules.md) | Skill rules in skill files and prompts | M | done |
| [US-150](US-150-skill-rules-settings.md) | Edit skill rules in the settings | S | done |
| [US-151](US-151-decision-log-result.md) | Decision log in the structured result | M | done |
| [US-152](US-152-decision-log-ui.md) | Decision log in the review and run panel | M | done |

### Shipped skills (Release 4)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-153](US-153-spec-base-skills.md) | SpecForge-edition base skills for requirements, design and stories | M | done |
| [US-154](US-154-build-skill-tdd.md) | Build skill: implementation base skill with TDD rules | S | done |
| [US-155](US-155-stage-skills.md) | Stage skills: artifact type `stage`, design-story and test | M | done |

### Questions from the AI (Release 4)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-156](US-156-question-broker.md) | Question broker and the awaiting-answer state | M | done |
| [US-157](US-157-claude-question-relay.md) | Relay Claude Code questions and the question block | M | done |
| [US-158](US-158-question-card.md) | Batched question cards | M | done |
| [US-159](US-159-questions-restart.md) | Open questions survive a restart | S | done |
| [US-160](US-160-questions-other-runs.md) | Questions in specification and analysis runs | S | done |
| [US-161](US-161-assumptions-record.md) | Non-blocking questions recorded as assumptions | M | done |
| [US-162](US-162-assumptions-review.md) | Confirm or override assumptions in the review | S | done |

### Story pipeline (Release 4)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-163](US-163-pipeline-model.md) | Pipeline model, templates and validation | M | done |
| [US-164](US-164-stage-state-machine.md) | Story state machine with pipeline stages | M | done |
| [US-165](US-165-pipeline-service.md) | Load, watch and save the project pipeline | M | done |
| [US-166](US-166-stage-runs.md) | Stage runs on a shared story branch with handover | L | done |
| [US-167](US-167-transition-gates.md) | Transition gates and automatic stage starts | M | done |
| [US-168](US-168-board-stage-columns.md) | Board columns from the pipeline | M | done |
| [US-169](US-169-board-grouped-view.md) | Grouped board view for long pipelines | S | done |
| [US-170](US-170-corrections-per-stage.md) | Corrections and retries per stage | M | done |
| [US-171](US-171-stage-timeline.md) | Stage timeline in the review and story drawer | M | done |
| [US-172](US-172-pipeline-in-flight.md) | Pipeline changes with stories in flight | S | done |

### Pipeline editor and default (Release 4)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-173](US-173-pipeline-editor.md) | Pipeline editor in the settings | M | done |
| [US-174](US-174-pipeline-save-templates.md) | Save the pipeline with diff preview and templates | S | done |
| [US-175](US-175-nfr-037-security-tests.md) | Security tests: the pipeline cannot weaken product rules | S | done |
| [US-176](US-176-r4-e2e-suite.md) | Release 4 end-to-end journeys and zero-configuration check | M | done |

### Import an existing specification (Release 4, D43)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-177](US-177-specification-mapping-model.md) | Specification mapping model and mapping file | M | done |
| [US-178](US-178-index-through-mapping.md) | Index specification files through the mapping | M | done |
| [US-179](US-179-import-existing-specification.md) | Import an existing specification in the adopt dialog | M | done |
| [US-180](US-180-minimal-front-matter-writes.md) | Write back in the file's own format | M | done |
| [US-181](US-181-blocked-marker-board.md) | Blocked marker on the board | S | done |
| [US-182](US-182-mapping-settings-editor.md) | Edit the specification mapping in the settings | M | done |
| [US-183](US-183-epic-files-from-names.md) | Epic names as swimlanes and epic files from names | S | done |
| [US-184](US-184-import-e2e-fidelity.md) | Import journeys end to end and fidelity checks | M | done |
| [US-185](US-185-written-back-status-values.md) | Written-back status values asked at import | M | done |
| [US-186](US-186-dependency-only-blockers.md) | Blocker lines that only wait for stories | S | done |
| [US-187](US-187-clear-blocked-removes-section.md) | Remove the Blockers section with Clear blocked | S | done |
| [US-188](US-188-workflow-choice-at-import.md) | Board workflow chosen at import | S | done |
| [US-189](US-189-readable-blocked-reasons.md) | Readable blocked reasons and blocked count | S | done |
| [US-190](US-190-supporting-files-apart.md) | Supporting files apart and import actions in view | S | done |
| [US-191](US-191-import-refinements-e2e.md) | Import refinements end to end | S | done |
| [US-192](US-192-clear-blocked-then-ready.md) | Clear blocked without a Backlog status value | S | done |
| [US-193](US-193-blocker-edits-no-impact.md) | Blocker edits do not flag impact | S | done |
| [US-194](US-194-index-tables-in-step.md) | Index files kept in step with written statuses | M | done |
| [US-195](US-195-next-step-later-phases.md) | Next step respects later phases | S | done |
| [US-196](US-196-dependency-waits-no-backlog-value.md) | Dependency waits are no own Backlog value | S | done |
| [US-197](US-197-words-in-project-spelling.md) | SpecForge's words in the project's spelling | S | done |
| [US-198](US-198-no-empty-count-rows.md) | No empty count rows of SpecForge's words | S | done |
| [US-199](US-199-what-runs-do-not-see.md) | What runs do not see | M | done |
| [US-200](US-200-classic-runs-commit.md) | Classic runs commit their work | S | done |
| [US-201](US-201-settled-blockers-on-ready.md) | Settled blocker sections on Move to Ready | S | done |
| [US-202](US-202-count-rows-wide-tables.md) | Count rows in wide tables | XS | done |

### Story details on the board (Release 4, D48)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-203](US-203-story-drawer-layout.md) | Resizable story drawer with header and tabs | M | done |
| [US-204](US-204-story-content-details.md) | Story content in the Details tab | M | done |
| [US-205](US-205-edit-story-section.md) | Edit a story section in the drawer | M | done |
| [US-206](US-206-story-read-only-states.md) | Read-only states and unsaved edits in the drawer | S | done |
| [US-207](US-207-refine-story-with-ai.md) | Refine a story with AI from the drawer | M | done |
| [US-208](US-208-ai-review-story.md) | AI review of a story from the drawer | S | done |
| [US-209](US-209-split-story-core.md) | Split a story: proposal run and Keep | M | done |
| [US-210](US-210-split-story-drawer.md) | Split a story in the drawer | S | done |
| [US-211](US-211-ask-chat-about-story.md) | Ask the chat about a story | S | done |
| [US-212](US-212-story-full-view.md) | Full view of a story | S | done |
| [US-213](US-213-story-drawer-e2e.md) | Story drawer end to end and accessibility | S | done |

### Rendered Markdown editing (Release 4, D49)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-214](US-214-spike-s5-milkdown.md) | Spike S5: Milkdown in SpecForge's renderer | M | done |
| [US-215](US-215-block-splice.md) | Block-level splice keeps unchanged Markdown | M | done |
| [US-216](US-216-markdown-document-editor.md) | Markdown document editor with Rendered and Source tabs | M | done |
| [US-217](US-217-protected-source-blocks.md) | Protected source blocks | S | done |
| [US-218](US-218-front-matter-properties-bar.md) | Properties bar for front matter | S | done |
| [US-219](US-219-artifact-editor-rendered.md) | Intent and specifications edited in the rendered view | S | done |
| [US-220](US-220-skill-text-rendered.md) | Skill text edited in the rendered view | XS | done |
| [US-221](US-221-rendered-editing-e2e.md) | Rendered editing end to end, fidelity and speed | S | done |

### Light theme colour refresh (Release 4, D50)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-222](US-222-blue-palette-tokens.md) | Blue accent palette and teal info status in the tokens | S | done |
| [US-223](US-223-tinted-shell.md) | Light-blue tinted application shell | S | done |
| [US-224](US-224-waiting-for-you-emphasis.md) | Blue emphasis on what waits for the user | S | done |
| [US-225](US-225-where-you-are-emphasis.md) | Blue emphasis on where the user is | XS | done |
| [US-226](US-226-board-structure-emphasis.md) | Blue emphasis in the board structure | XS | done |
| [US-227](US-227-colour-refresh-e2e.md) | Colour refresh end to end in both themes | S | done |

### Markdown formatting toolbar (Release 4, D51)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-228](US-228-formatting-toolbar.md) | Formatting toolbar with text formats | M | done |
| [US-229](US-229-toolbar-lists-blocks-links.md) | Lists, blocks and links in the toolbar | S | done |
| [US-230](US-230-toolbar-source-view.md) | The toolbar in the Source view | M | done |
| [US-231](US-231-table-tools.md) | Table tools in the toolbar | S | done |
| [US-232](US-232-project-image-assets.md) | Project images: store and show | M | done |
| [US-233](US-233-insert-image.md) | Insert images from the toolbar, clipboard and drag and drop | S | done |
| [US-234](US-234-section-tools.md) | Section tools: insert required sections, move and delete | M | done |
| [US-235](US-235-element-ids-references.md) | Next element ID and element references | M | done |
| [US-236](US-236-toolbar-in-every-editor.md) | Toolbar in every Markdown editor, also when narrow | S | done |
| [US-237](US-237-formatting-toolbar-e2e.md) | Formatting toolbar end to end and accessibility | S | done |

### Square corners (Release 4, D52)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-238](US-238-square-corner-tokens.md) | Square boxes and pop-ups through three radius tokens | M | done |
| [US-239](US-239-square-corners-third-party-e2e.md) | Square corners in third-party views and end to end | S | done |

### Tabbed layouts and decisions (Release 4, D53)

| ID | Title | Size | Status |
|----|-------|------|--------|
| [US-240](US-240-area-tabs-component.md) | Shared area tabs with remembered selection | S | done |
| [US-241](US-241-specifications-type-tabs.md) | Specifications: one tab per specification type | M | done |
| [US-242](US-242-file-chips-and-picker.md) | File chips and a searchable file picker within a tab | M | done |
| [US-243](US-243-collapsible-assistance-rail.md) | Collapsible assistance panel in Specifications and Intent | M | done |
| [US-244](US-244-settings-tabs.md) | Settings as tabs | M | done |
| [US-245](US-245-chat-thread-rail.md) | Collapsible chat thread list and thread switcher | S | done |
| [US-246](US-246-setup-wizard-stepper.md) | Setup wizard steps as a stepper on top | S | done |
| [US-247](US-247-decision-index.md) | Index decision status, intent decisions and heading lines | M | done |
| [US-248](US-248-decision-register-tab.md) | Decisions tab: register with filters, search and open at heading | M | done |
| [US-249](US-249-new-adr.md) | New ADR from the register | S | done |
| [US-250](US-250-dashboard-decisions-card.md) | Dashboard card Architecture decisions | S | done |
| [US-251](US-251-go-to-element.md) | Go to element with Ctrl/Cmd+P | M | done |
| [US-252](US-252-story-drawer-decisions.md) | Decisions that apply to a story in the drawer | S | done |
| [US-253](US-253-tabbed-layouts-e2e.md) | Tabbed layouts and decisions end to end | S | done |

## Dependency summary

| Story | Depends on |
|---|---|
| US-005 Create hardened Electron shell with three-process layout | US-004 |
| US-006 Implement typed, validated IPC contract | US-005 |
| US-007 Set up SQLite persistence with migrations | US-004 |
| US-008 Set up CI pipeline on Windows, macOS and Linux | US-004 |
| US-009 Build unsigned installers for all three OSes | US-005, US-008 |
| US-010 Detect and verify the Claude Code runtime | US-006, US-007 |
| US-011 Store secrets in OS credential store and redact them | US-005, US-007 |
| US-012 First-start setup wizard | US-010, US-011, US-014 |
| US-013 Gate AI features with capabilities (limited mode) | US-012 |
| US-014 Manage global and project approval rules | US-006, US-007 |
| US-015 Configure agent and execution settings | US-010, US-011 |
| US-016 Configure project settings | US-019 |
| US-017 Start wizard with project registry and recent projects | US-006, US-007 |
| US-018 Create a new project with folder and Git | US-017 |
| US-019 Open an existing project and detect VCS mode | US-017, US-020 |
| US-068 Folder-first project creation | US-018, US-019 |
| US-020 Parse workspace artifacts into the index | US-007 |
| US-021 Reconcile external edits to artifacts | US-020 |
| US-022 Application shell and primary navigation | US-006 |
| US-023 Commit specification changes | US-019 |
| US-024 Detect branches merged by the user | US-019, US-046 |
| US-025 View and edit artifacts | US-020, US-022 |
| US-026 Approve artifacts (Draft / Approved) | US-025 |
| US-027 Run specification generation through the agent adapter | US-044, US-047, US-052, US-025 |
| US-028 Write the intent and clarify it with AI | US-027 |
| US-029 Run AI quality checks on artifacts | US-027 |
| US-030 Refine an artifact with AI instructions | US-027 |
| US-031 Generate requirements from the intent | US-027 |
| US-032 Generate the design including ADRs | US-027 |
| US-033 Guide users through phases with a stepper | US-026 |
| US-034 Navigate traceability between artifacts, stories and runs | US-020, US-025 |
| US-035 Generate and manage epics | US-027 |
| US-036 Generate user stories per epic with dependencies | US-035, US-040 |
| US-037 Implement story state machine and transition rules | US-004 |
| US-038 Kanban board with drag & drop | US-037, US-021, US-022 |
| US-039 Show epics as swimlanes on the board | US-038, US-035 |
| US-040 Manage story dependencies with cycle detection | US-020 |
| US-041 Visualise dependencies on the board and as a graph | US-038, US-040 |
| US-042 Scheduler: queue, slots and automatic start | US-037, US-040, US-007 |
| US-043 Show queued stories and queue controls | US-042, US-038 |
| US-044 Define AgentAdapter port and MockAdapter | US-004 |
| US-045 Implement the Claude Code adapter | US-001, US-044, US-011 |
| US-046 Prepare isolated worktree execution spaces | US-002, US-007 |
| US-047 Snapshots for non-git workspaces | US-007 |
| US-048 Run lifecycle, streaming and persistence | US-044, US-042, US-011 |
| US-049 Cancel runs and recover after close or crash | US-048, US-003 |
| US-050 Assemble agent context for story runs | US-020, US-048 |
| US-051 Parse structured results and compute changes | US-048, US-046, US-047 |
| US-052 Permission broker and policy evaluation | US-014, US-044 |
| US-053 Permission prompts, pending decisions and notifications | US-052, US-022 |
| US-054 Monitor runs in the execution view | US-048, US-022 |
| US-055 Retry, resume or discard failed and interrupted runs | US-049, US-042 |
| US-056 Enforce workspace consistency rules | US-042, US-052 |
| US-057 Review implementation results and diffs | US-051, US-038 |
| US-058 Approve or reject an implementation | US-057, US-042 |
| US-059 Request corrections with session resume | US-057, US-042, US-045 |
| US-060 Rule-based phase status and next-step engine | US-037, US-026 |
| US-061 Project dashboard | US-060, US-022, US-039 |
| US-062 Read-only project chat with threads | US-052, US-048, US-061 |
| US-063 End-to-end test suite with MockAdapter | US-061, US-058, US-043, US-031 |
| US-064 Fault-injection tests for crash safety | US-048, US-020 |
| US-065 Performance and accessibility verification | US-054, US-061, US-038 |
| US-066 Manual MVP acceptance test with real Claude Code | US-063, US-045, US-009 |
| US-067 Sign and notarise installers | US-009 |
| US-070 Core controls, status badges, callouts and icons | US-069 |
| US-071 Dialogs, menus, tooltips, toasts and drawers | US-070 |
| US-072 Redesign the application shell (sidebar, top bar, page header, phase stepper) | US-070, US-071 |
| US-073 Redesign start wizard, setup wizard, empty and loading states | US-072 |
| US-074 Redesign dashboard, Kanban board and dependency graph | US-072 |
| US-075 Redesign intent, specifications, editor and review screens | US-072 |
| US-076 Redesign executions, logs, pending decisions, chat and settings | US-072, US-077 |
| US-077 Choose the colour theme (System / Light / Dark) | US-069 |

| US-079 Adopt an existing code folder | US-078 |
| US-080 Analyse an adopted codebase into draft specifications | US-079 |
| US-081 Feature intent artifact, index and lifecycle | US-078 |
| US-082 Add feature: entry points and wizard (describe, save, resume) | US-081 |
| US-083 Feature wizard: AI review and clarification | US-082 |
| US-084 Feature page with feature-scoped phase stepper | US-081 |
| US-085 Active features on the dashboard | US-084 |
| US-086 Potentially impacted flags | US-078 |
| US-087 Feature impact: trace-based analysis and confirmation | US-084 |
| US-088 Feature impact: AI analysis of specs and code | US-087 |
| US-089 Delta generation as reviewable change sets | US-087 |
| US-090 Apply accepted changes with stable IDs and feature links | US-089, US-086 |
| US-091 In-flight protection when applying changes | US-090 |
| US-092 Rework stories for Done functionality | US-081 |
| US-093 Feature epic and story breakdown | US-090, US-092 |
| US-094 Feature completion and withdrawal | US-090 |
| US-095 Idea inbox | US-082 |
| US-096 Spec baselines | US-094 |
| US-097 Chat may write through the permission relay | US-078 |
| US-098 Track chat changes per message | US-097, US-086 |
| US-099 Revert chat changes | US-098 |
| US-100 Turn chat conversations into features and ideas | US-082, US-095 |
| US-103 Implementation plan view | US-101, US-102 |
| US-105 AI completeness check in the epic review | US-104 |
| US-106 Artifact history and revision compare | US-078 |
| US-111 Collect open decision items | US-078 |
| US-112 Decision review walkthrough and write-back | US-111 |
| US-113 Generate test concepts | US-078 |
| US-114 Release 2 end-to-end scenarios and capture-effort checks | US-080, US-094, US-099, US-095 |
| US-115 Projects area with project overview | US-017, US-022 |
| US-116 Base skills and skill resolver | US-078 |
| US-117 Runs use the effective skill and record it | US-116 |
| US-118 Validate skill-declared sections and fields | US-116 |
| US-119 Manage skills in the settings | US-116 |
| US-120 Import Claude skills | US-119 |
| US-121 Show used skills per run | US-117 |
| US-122 Definition of done in prompt and structured result | US-117 |
| US-123 Run check commands after implementation runs | US-116 |
| US-124 Confirm check commands | US-123 |
| US-125 Definition-of-done checklist in the review | US-122, US-123 |
| US-126 Security tests: skills and check commands cannot weaken permissions | US-117, US-124 |
| US-127 Intent workshop sessions in the core | US-116 |
| US-128 Intent workshop view | US-127 |
| US-129 Pause and resume the workshop | US-127 |
| US-130 Workshop on an adopted codebase | US-127, US-080 |
| US-131 Workshop entry points in start wizard and intent phase | US-128 |
| US-132 Project setup checklist | US-119, US-124 |
| US-133 Guided API key setup | US-110 |
| US-134 Guided cloud provider setup | US-133 |
| US-136 Release 3 end-to-end scenarios and workshop effort check | US-118, US-125, US-129, US-133 |
| US-137 Suggest a feature intent for scope-adding direct edits | US-082 |
| US-138 Open project skills in their editor | US-119 |
| US-139 Project chat as its own navigation area | US-062, US-097 |
| US-140 Chat card on the dashboard | US-139 |
| US-142 Two-column dashboard layout | US-140, US-141 |
| US-144 Start steps and taskbar progress on the splash screen | US-143 |
| US-145 Core ready after the database; reopen and environment check in the background | US-144 |
| US-146 Faster project reopen | US-145 |
| US-148 Startup time budget test | US-143, US-146, US-147 |
| US-149 Skill rules in skill files and prompts | US-116, US-117 |
| US-150 Edit skill rules in the settings | US-149, US-119 |
| US-151 Decision log in the structured result | US-149 |
| US-152 Decision log in the review and run panel | US-151, US-125 |
| US-153 SpecForge-edition base skills for requirements, design and stories | US-149 |
| US-154 Build skill: implementation base skill with TDD rules | US-149 |
| US-155 Stage skills: artifact type `stage`, design-story and test | US-149 |
| US-156 Question broker and the awaiting-answer state | US-052, US-037 |
| US-157 Relay Claude Code questions and the question block | US-156 |
| US-158 Batched question cards | US-157, US-053 |
| US-159 Open questions survive a restart | US-156, US-055 |
| US-160 Questions in specification and analysis runs | US-158 |
| US-161 Non-blocking questions recorded as assumptions | US-156 |
| US-162 Confirm or override assumptions in the review | US-161, US-125 |
| US-163 Pipeline model, templates and validation | US-155 |
| US-164 Story state machine with pipeline stages | US-163, US-156 |
| US-165 Load, watch and save the project pipeline | US-163 |
| US-166 Stage runs on a shared story branch with handover | US-164, US-165, US-046, US-050 |
| US-167 Transition gates and automatic stage starts | US-166, US-042 |
| US-168 Board columns from the pipeline | US-164, US-038 |
| US-169 Grouped board view for long pipelines | US-168 |
| US-170 Corrections and retries per stage | US-167, US-059 |
| US-171 Stage timeline in the review and story drawer | US-166, US-152, US-162 |
| US-172 Pipeline changes with stories in flight | US-165, US-166 |
| US-173 Pipeline editor in the settings | US-165, US-155 |
| US-174 Save the pipeline with diff preview and templates | US-173, US-172, US-132 |
| US-175 Security tests: the pipeline cannot weaken product rules | US-164, US-165, US-157 |
| US-176 Release 4 end-to-end journeys and zero-configuration check | US-167, US-158, US-170, US-171, US-174, US-159 |
| US-177 Specification mapping model and mapping file | US-020, US-165 |
| US-178 Index specification files through the mapping | US-177 |
| US-179 Import an existing specification in the adopt dialog | US-178, US-079 |
| US-180 Write back in the file's own format | US-177, US-037 |
| US-181 Blocked marker on the board | US-178, US-180, US-038 |
| US-182 Edit the specification mapping in the settings | US-178, US-016 |
| US-183 Epic names as swimlanes and epic files from names | US-178, US-039, US-023 |
| US-184 Import journeys end to end and fidelity checks | US-179, US-181, US-182, US-183 |
| US-185 Written-back status values asked at import | US-179, US-180, US-182 |
| US-186 Blocker lines that only wait for stories | US-178, US-181 |
| US-187 Remove the Blockers section with Clear blocked | US-181, US-180 |
| US-188 Board workflow chosen at import | US-179, US-165 |
| US-189 Readable blocked reasons and blocked count | US-181 |
| US-190 Supporting files apart and import actions in view | US-178, US-179 |
| US-191 Import refinements end to end | US-185, US-186, US-187, US-188, US-189, US-190 |
| US-192 Clear blocked without a Backlog status value | US-187, US-185 |
| US-193 Blocker edits do not flag impact | US-086, US-187 |
| US-194 Index files kept in step with written statuses | US-180, US-178 |
| US-195 Next step respects later phases | US-060 |
| US-196 Dependency waits are no own Backlog value | US-192, US-186 |
| US-197 SpecForge's words in the project's spelling | US-185, US-180 |
| US-198 No empty count rows of SpecForge's words | US-194, US-197 |
| US-199 What runs do not see | US-023, US-179 |
| US-200 Classic runs commit their work | US-166 |
| US-201 Settled blocker sections on Move to Ready | US-186, US-187 |
| US-202 Count rows in wide tables | US-198 |
| US-204 Story content in the Details tab | US-203 |
| US-205 Edit a story section in the drawer | US-204, US-216 |
| US-206 Read-only states and unsaved edits in the drawer | US-205 |
| US-207 Refine a story with AI from the drawer | US-204 |
| US-208 AI review of a story from the drawer | US-207 |
| US-209 Split a story: proposal run and Keep | US-180 |
| US-210 Split a story in the drawer | US-209, US-207 |
| US-211 Ask the chat about a story | US-203 |
| US-212 Full view of a story | US-206 |
| US-213 Story drawer end to end and accessibility | US-205, US-206, US-207, US-208, US-210, US-211, US-212 |
| US-215 Block-level splice keeps unchanged Markdown | US-214 |
| US-216 Markdown document editor with Rendered and Source tabs | US-215 |
| US-217 Protected source blocks | US-216 |
| US-218 Properties bar for front matter | US-216 |
| US-219 Intent and specifications edited in the rendered view | US-216, US-218 |
| US-220 Skill text edited in the rendered view | US-217 |
| US-221 Rendered editing end to end, fidelity and speed | US-219, US-220 |
| US-223 Light-blue tinted application shell | US-222 |
| US-224 Blue emphasis on what waits for the user | US-222 |
| US-225 Blue emphasis on where the user is | US-222 |
| US-226 Blue emphasis in the board structure | US-222 |
| US-227 Colour refresh end to end in both themes | US-223, US-224, US-225, US-226 |
| US-229 Lists, blocks and links in the toolbar | US-228 |
| US-230 The toolbar in the Source view | US-229, US-231 |
| US-231 Table tools in the toolbar | US-228 |
| US-233 Insert images from the toolbar, clipboard and drag and drop | US-228, US-232 |
| US-234 Section tools: insert required sections, move and delete | US-228 |
| US-235 Next element ID and element references | US-228 |
| US-236 Toolbar in every Markdown editor, also when narrow | US-228 |
| US-237 Formatting toolbar end to end and accessibility | US-230, US-233, US-234, US-235, US-236 |
| US-239 Square corners in third-party views and end to end | US-238 |
| US-241 Specifications: one tab per specification type | US-240 |
| US-242 File chips and a searchable file picker within a tab | US-241 |
| US-243 Collapsible assistance panel in Specifications and Intent | US-241 |
| US-244 Settings as tabs | US-240 |
| US-245 Collapsible chat thread list and thread switcher | US-240 |
| US-246 Setup wizard steps as a stepper on top | US-240 |
| US-248 Decisions tab: register with filters, search and open at heading | US-241, US-247 |
| US-249 New ADR from the register | US-248 |
| US-250 Dashboard card Architecture decisions | US-247 |
| US-251 Go to element with Ctrl/Cmd+P | US-241, US-247 |
| US-252 Decisions that apply to a story in the drawer | US-247 |
| US-253 Tabbed layouts and decisions end to end | US-242, US-243, US-244, US-245, US-246, US-249, US-250, US-251, US-252 |

**Longest dependency chain (critical path, 11 stories):** US-004 → US-005 → US-006 → US-014 → US-052 → US-027 → US-035 → US-039 → US-061 → US-063 → US-066

**Release 2 longest chain (8 stories):** US-078 → US-081 → US-084 → US-087 → US-089 → US-090 → US-094 → US-096

**Release 3 longest chain (5 stories):** US-116 → US-117 → US-122 → US-125 → US-136

**Release 4 longest chain (8 stories):** US-149 → US-155 → US-163 → US-164 → US-166 → US-167 → US-170 → US-176 (US-164 also waits for US-156 from the question wave)

**Rendered Markdown editing (D49) longest chain (6 stories):** US-214 → US-215 → US-216 → US-217 → US-220 → US-221 (US-221 also waits for US-219)

**Story details on the board (D48) longest chain (8 stories, with D49):** US-214 → US-215 → US-216 → US-205 → US-206 → US-212 → US-213 (US-205 also waits for US-203 → US-204; US-213 also for US-208, US-210, US-211; US-209 can start at once)

**Light theme colour refresh (D50) longest chain (3 stories):** US-222 → US-223 (or US-224, US-225, US-226 in parallel) → US-227

**Markdown formatting toolbar (D51) longest chain (4 stories):** US-228 → US-229 → US-230 → US-237 (US-230 also waits for US-231; US-237 also for US-233 (after US-232), US-234, US-235, US-236; US-232 can start at once)

**Tabbed layouts and decisions (D53) longest chain (4 stories):** US-240 → US-241 → US-242 → US-253 (US-253 also waits for US-243 – US-246, US-249 (after US-247 → US-248), US-250, US-251, US-252; US-247 can start at once)

**Import of an existing specification (D43) longest chain (4 stories):** US-177 → US-178 → US-181 → US-184 (US-181 also waits for US-180; US-184 for US-179, US-182, US-183)

## Implementation waves (by dependency depth)

| Wave | Stories |
|---|---|
| 1 | US-001, US-002, US-003, US-004, US-069 |
| 2 | US-005, US-007, US-008, US-037, US-044, US-070, US-077 |
| 3 | US-006, US-009, US-011, US-020, US-046, US-047, US-071 |
| 4 | US-010, US-014, US-017, US-021, US-022, US-040, US-045, US-067, US-072 |
| 5 | US-012, US-015, US-018, US-019, US-025, US-038, US-042, US-052, US-073, US-074, US-075, US-076 |
| 6 | US-013, US-016, US-068, US-023, US-026, US-034, US-041, US-043, US-024, US-048, US-027, US-053, US-056 |
| 7 | US-033, US-049, US-050, US-051, US-028, US-029, US-030, US-031, US-032, US-035, US-054, US-060, US-064 |
| 8 | US-036, US-039, US-055, US-057 |
| 9 | US-058, US-059, US-061 |
| 10 | US-062, US-063, US-065 |
| 11 | US-066 |

## Release 2 delivery order (intent D26)

| Wave | Theme | Stories |
|---|---|---|
| R2-1 | Brownfield onboarding | US-078 → US-079 → US-080 |
| R2-2 | Feature workflow (incl. impact flags, idea inbox, baselines) | US-081, US-082, US-083, US-084, US-085, US-086, US-087, US-088, US-089, US-090, US-091, US-092, US-093, US-094, US-095, US-096 |
| R2-3 | Chat changes | US-097, US-098, US-099, US-100 |
| R2-4 | Remaining Should-haves | US-101 – US-113 |
| R2-5 | Release 2 end-to-end checks | US-114 |

US-086 (*Potentially impacted* flags, FR-017/FR-071) is a Should-have of wave 4 by D26 but is pulled into wave 2 because delta application (FR-107) and in-flight protection (FR-110) set these flags. Within a wave, respect the dependency summary; stories without dependencies in wave 4 can run in parallel.

## Release 3 delivery order (intent D32)

| Wave | Theme | Stories |
|---|---|---|
| R3-1 | Artifact skills | US-116 → US-117, US-118, US-119 → US-120, US-121 |
| R3-2 | Definition of done and check commands | US-122, US-123 → US-124 → US-125, US-126 |
| R3-3 | Intent workshop and project setup checklist | US-127 → US-128, US-129, US-130 → US-131; US-132 |
| R3-4 | Guided provider setup and OAuth spike | US-133 → US-134; US-135 (independent, can start any time) |
| R3-5 | Release 3 end-to-end checks and refinement | US-136; US-137 (Could Have, last); US-138 (refinement of US-119 after review); dashboard and chat (D34): US-139 → US-140, US-141 → US-142; startup (D35): US-143 → US-144 → US-145 → US-146, US-147 → US-148 |

Skills come first because the workshop takes its key points from the intent skill (D32). US-135 has no dependencies and can run in parallel with R3-1.

## Release 4 delivery order (intent D42)

| Wave | Theme | Stories |
|---|---|---|
| R4-1 | Skill rules, decision log and shipped skills | US-149 → US-150, US-151 → US-152; US-153, US-154, US-155 |
| R4-2 | Questions from the AI | US-156 → US-157 → US-158 → US-160; US-159; US-161 → US-162 |
| R4-3 | Pipeline model, stage runs and board | US-163 → US-164, US-165 → US-166 → US-167 → US-170; US-168 → US-169; US-171; US-172 |
| R4-4 | Pipeline editor, default pipeline and release checks | US-173 → US-174; US-175; US-176 |
| R4-5 | Import an existing specification (D43) | US-177 → US-178 → US-179; US-180 → US-181; US-182; US-183; US-184 |
| R4-6 | Import refinements (D44) | US-185; US-186 → US-189; US-187; US-188; US-190; US-191 |
| R4-7 | Second pmd trial (D45) | US-192; US-193; US-194; US-195 |
| R4-8 | Third pmd trial (D46) | US-196; US-197 → US-198 |
| R4-9 | Fourth pmd trial (D47) | US-199; US-200; US-201; US-202 |
| R4-10 | Rendered Markdown editing (D49) — before US-205 | US-214 → US-215 → US-216 → US-217 → US-220; US-216 → US-218 → US-219; US-221 |
| R4-11 | Story details on the board (D48) | US-203 → US-204 → US-205 (after US-216) → US-206 → US-212; US-204 → US-207 → US-208; US-209 → US-210; US-211; US-213 |
| R4-12 | Light theme colour refresh (D50) — before the manual acceptance US-066 | US-222 → US-223, US-224, US-225, US-226 → US-227 |
| R4-13 | Markdown formatting toolbar (D51) — before the manual acceptance US-066 | US-228 → US-229, US-231 → US-230; US-232 → US-233; US-234; US-235; US-236; US-237 |
| R4-14 | Square corners (D52) — before the manual acceptance US-066 | US-238 → US-239 |
| R4-15 | Tabbed layouts and decisions (D53) — before the manual acceptance US-066 | US-240 → US-241 → US-242, US-243; US-240 → US-244, US-245, US-246; US-247 → US-248 → US-249; US-250; US-251; US-252; US-253 |

The question channel (R4-2) improves the existing implementation and spec runs on its own and ships before the pipeline; US-164 needs its *awaiting answer* sub-state. US-166 is sized L (execution space reuse, handover and per-stage commit belong together; split candidate noted in the story).

## Totals

| Size | Count |
|---|---|
| XS | 5 |
| S | 102 |
| M | 140 |
| L | 6 |
| XL | 0 |
| **Total** | **253** |

| Status | Count |
|---|---|
| blocked | 1 |
| done | 251 |
| in progress | 0 |
| ready for development | 1 |

## Requirement coverage (Release 1)

All 86 Release 1 functional requirements are referenced by at least one story (FR-117 by US-077; NFR-033 by US-069 – US-076).

## Requirement coverage (Release 2)

All 27 Release 2 functional requirements and both Release 2 NFRs are referenced by at least one story.

| Requirement | Stories |
|---|---|
| FR-011 | US-113 |
| FR-015 | US-106 |
| FR-017 | US-086, US-090 |
| FR-057 | US-108 |
| FR-070 | US-107 |
| FR-071 | US-086 |
| FR-075 | US-110 |
| FR-079 | US-078, US-079, US-080, US-114 |
| FR-083 | US-111, US-112 |
| FR-084 | US-103 |
| FR-090 | US-109 |
| FR-091 | US-097, US-098, US-099, US-114 |
| FR-097 | US-101 |
| FR-098 | US-102 |
| FR-100 | US-104, US-105 |
| FR-102 | US-082, US-100 |
| FR-103 | US-082, US-083, US-114 |
| FR-104 | US-081, US-090, US-094 |
| FR-105 | US-084 |
| FR-106 | US-087, US-088 |
| FR-107 | US-089, US-090 |
| FR-108 | US-093 |
| FR-109 | US-092 |
| FR-110 | US-091 |
| FR-111 | US-095, US-100 |
| FR-112 | US-096 |
| FR-113 | US-085 |
| NFR-031 | US-098, US-099, US-114 |
| NFR-032 | US-082, US-087, US-095, US-114 |

## Requirement coverage (Release 3)

All 20 Release 3 functional requirements (FR-114, FR-118 – FR-136) and all three Release 3 NFRs are referenced by at least one story; CON-016 is addressed by the spike US-135.

| Requirement | Stories |
|---|---|
| FR-114 | US-137 |
| FR-118 | US-127, US-128, US-131, US-136 |
| FR-119 | US-127, US-128 |
| FR-120 | US-129 |
| FR-121 | US-130 |
| FR-122 | US-132 |
| FR-123 | US-116, US-117 |
| FR-124 | US-116, US-117 |
| FR-125 | US-118, US-136 |
| FR-126 | US-119, US-138 |
| FR-127 | US-120 |
| FR-128 | US-117, US-121 |
| FR-129 | US-122 |
| FR-130 | US-123 |
| FR-131 | US-123, US-124 |
| FR-132 | US-125, US-136 |
| FR-133 | US-133, US-136 |
| FR-134 | US-134 |
| FR-135 | US-139, US-140, US-141, US-142 |
| FR-136 | US-143, US-144, US-145 |
| CON-016 | US-135 |
| NFR-034 | US-117, US-123, US-126 |
| NFR-035 | US-128, US-136 |
| NFR-036 | US-145, US-146, US-147, US-148 |

## Requirement coverage (Release 4)

All 68 Release 4 functional requirements (FR-137 – FR-204) and all eight Release 4 NFRs (NFR-037 – NFR-044) are referenced by at least one story.

| Requirement | Stories |
|---|---|
| FR-137 | US-163, US-165 |
| FR-138 | US-163, US-165, US-174, US-176 |
| FR-139 | US-173, US-174 |
| FR-140 | US-155, US-166 |
| FR-141 | US-166 |
| FR-142 | US-164, US-167 |
| FR-143 | US-168, US-169 |
| FR-144 | US-170 |
| FR-145 | US-172, US-174 |
| FR-146 | US-156, US-157, US-159, US-160, US-176 |
| FR-147 | US-158, US-160, US-176 |
| FR-148 | US-161, US-162 |
| FR-149 | US-149, US-150 |
| FR-150 | US-151, US-152 |
| FR-151 | US-171, US-176 |
| FR-152 | US-153, US-154, US-155 |
| FR-153 | US-179, US-184 |
| FR-154 | US-177, US-178, US-182 |
| FR-155 | US-177, US-178, US-181, US-182, US-184 |
| FR-156 | US-178, US-179, US-182 |
| FR-157 | US-180, US-181, US-184 |
| FR-158 | US-178 |
| FR-159 | US-178, US-183 |
| FR-160 | US-185, US-191 |
| FR-161 | US-186, US-191 |
| FR-162 | US-187, US-191 |
| FR-163 | US-188, US-191 |
| FR-164 | US-189, US-190, US-191 |
| FR-165 | US-192 |
| FR-166 | US-193 |
| FR-167 | US-194 |
| FR-168 | US-195 |
| FR-169 | US-196 |
| FR-170 | US-197 |
| FR-171 | US-198 |
| FR-172 | US-199 |
| FR-173 | US-200 |
| FR-174 | US-201 |
| FR-175 | US-202 |
| FR-176 | US-203, US-204, US-213 |
| FR-177 | US-205, US-206, US-213 |
| FR-178 | US-207, US-213 |
| FR-179 | US-208, US-213 |
| FR-180 | US-209, US-210, US-213 |
| FR-181 | US-211, US-213 |
| FR-182 | US-212, US-213 |
| FR-183 | US-214, US-216, US-219, US-220, US-205, US-221 |
| FR-184 | US-216, US-219, US-221 |
| FR-185 | US-214, US-215, US-221 |
| FR-186 | US-218, US-221 |
| FR-187 | US-217, US-220, US-221 |
| FR-188 | US-222, US-223, US-224, US-225, US-226, US-227 |
| FR-189 | US-228, US-229, US-230, US-236, US-237 |
| FR-190 | US-231, US-237 |
| FR-191 | US-232, US-233, US-237 |
| FR-192 | US-234, US-237 |
| FR-193 | US-235, US-237 |
| FR-194 | US-240, US-241, US-253 |
| FR-195 | US-242, US-253 |
| FR-196 | US-243, US-253 |
| FR-197 | US-240, US-244, US-253 |
| FR-198 | US-245, US-253 |
| FR-199 | US-246, US-253 |
| FR-200 | US-247, US-248, US-253 |
| FR-201 | US-249, US-253 |
| FR-202 | US-247, US-250, US-253 |
| FR-203 | US-247, US-251, US-253 |
| FR-204 | US-247, US-252, US-253 |
| NFR-037 | US-156, US-163, US-164, US-165, US-175 |
| NFR-038 | US-158, US-176 |
| NFR-039 | US-176 |
| NFR-040 | US-149, US-151, US-152 |
| NFR-041 | US-177, US-178, US-179, US-180, US-184, US-191 |
| NFR-042 | US-203, US-204, US-213 |
| NFR-043 | US-214, US-215, US-217, US-221 |
| NFR-044 | US-240, US-241, US-242, US-243, US-248, US-251, US-253 |
| NFR-033 (D50, D52 refinements) | US-222, US-223, US-238, US-239 |
