# SpecForge — Non-Functional Requirements

**Source:** `spec/01_intent/intent.md` v0.2 incl. §13 Clarified decisions (D1–D47)  
**Last updated:** 2026-12-15

> The intent states quality goals qualitatively ("responsive", "reliably", "secure by default"). The quantitative **Measures** below are proposed targets derived by the analyst and should be confirmed by the product owner.

Reference hardware for measures: a mid-range developer laptop (4+ cores, 16 GB RAM, SSD) on Windows 11, macOS 14+, or Ubuntu 22.04+.

---

## Performance

### NFR-001: UI responsiveness during agent execution
**Category**: Performance
**Description**: The UI must never block on agent execution, file I/O, or generation tasks; all long-running work runs outside the UI thread.
**Source**: §5.5 "while keeping the desktop UI responsive"; §6 "Long-running agent tasks must not block navigation or interaction".
**Measure**: While 3 parallel runs each stream output at ≥100 lines/s, user interactions (navigation, typing, dragging a card) receive visual feedback in < 100 ms (p95) and no UI freeze > 250 ms occurs.
**Priority**: Must Have
**Release**: R1

### NFR-002: Streaming latency
**Category**: Performance
**Description**: Agent output and status changes are displayed promptly.
**Source**: Goal 8 "real-time visibility into agent execution".
**Measure**: Output emitted by the agent process appears in the execution view in < 1 s (p95); permission requests appear in < 1 s.
**Priority**: Must Have
**Release**: R1

### NFR-003: Application startup
**Category**: Performance
**Description**: The application starts and restores the last project quickly.
**Source**: §6 "modern, responsive desktop application".
**Measure**: Cold start to an interactive project screen in < 5 s for a project with 200 stories and 50 runs. Measured as SpecForge's share: main-process start → interactive project screen, minus the same span of a bare Electron window on the same machine and test driver (process-start overhead of the OS, on-access scanning and the test driver is excluded; product-owner decision 2026-10-18).
**Priority**: Should Have
**Release**: R1

### NFR-004: Run start latency
**Category**: Performance
**Description**: Starting execution after the Ready → In Progress transition is fast, excluding agent-side model latency.
**Source**: §5.4; FR-022.
**Measure**: Branch/worktree creation (or the incremental pre-run snapshot for non-git workspaces ≤ 5,000 files / 500 MB) and agent process launch complete in < 5 s. The initial (cold) snapshot of a non-git workspace is a one-time background preparation when the project is opened, with progress and without a hard limit (product-owner decision 2026-10-15).
**Priority**: Should Have
**Release**: R1

### NFR-005: Large log handling
**Category**: Performance
**Description**: Long runs with large logs remain viewable without degrading the UI.
**Source**: Goal 8.
**Measure**: A run log of 100 MB / 1,000,000 lines can be opened and scrolled smoothly (virtualised rendering), and searched in < 2 s.
**Priority**: Should Have
**Release**: R1

### NFR-030: Dashboard freshness and performance
**Category**: Performance
**Description**: The dashboard reflects project state promptly without blocking the UI.
**Source**: D16.
**Measure**: Dashboard renders in < 1 s for 1,000 stories and 1,000 runs; counts and recommended next step update within 2 s of any state change (story move, run end, artifact change).
**Priority**: Should Have
**Release**: R1

---

## Security

### NFR-006: No plaintext secrets in artifacts or logs
**Category**: Security
**Description**: Credentials and secrets (API keys, tokens, environment secrets configured in SpecForge) are stored only in the OS credential store (Windows Credential Manager, macOS Keychain, Linux Secret Service). They are never written to workspace artifacts or the local database in plaintext and are redacted from run logs and displayed output.
**Source**: §5.7 "Credentials and secrets must not be stored in plaintext project artifacts or exposed in agent execution logs."
**Measure**: Automated test: a configured secret value injected into a run's environment and echoed by the agent does not appear in the stored log, the UI, the database file, or any workspace file (appears as `***`).
**Priority**: Must Have
**Release**: R1

### NFR-007: Deny-by-default execution permissions
**Category**: Security
**Description**: Without an explicit allow rule (FR-051) or a live human approval (FR-032), an agent action requiring permission is not executed. Unanswered requests never default to *allow*.
**Source**: §7 "Secure by default — Restrict execution permissions"; D3.
**Measure**: 100% of permission-requiring agent actions in the test suite are either matched by an explicit rule or relayed; a dismissed prompt, or a prompt pending when the run is cancelled or SpecForge shuts down, results in *deny*; there is no prompt timeout (FR-042).
**Priority**: Must Have
**Release**: R1

### NFR-008: Workspace confinement
**Category**: Security
**Description**: Agent runs are started with their working directory set to the run's worktree (git mode) or workspace (non-git mode); file-write permission requests outside that directory are always relayed to the human and visually flagged as *outside workspace*, and cannot be covered by an auto-allow rule.
**Source**: §7 "Secure by default"; §5.6 "reducing the risk of overwriting unrelated changes".
**Measure**: Test: an agent attempting to write outside the worktree triggers a flagged prompt; no allow rule can suppress it.
**Priority**: Must Have
**Release**: R1

### NFR-009: No SpecForge cloud and no hidden telemetry
**Category**: Security
**Description**: SpecForge itself makes no network connections except those explicitly enabled by the user (e.g. update checks). Network traffic of agent runtimes is outside SpecForge's control and is disclosed (FR-057).
**Source**: §2 Goal 11 "local-first operation without requiring a SpecForge-hosted cloud backend"; §10 "must not introduce … dependencies on externally hosted services."
**Measure**: With update checks disabled, network monitoring of the SpecForge process (excluding spawned agent processes) shows zero outbound connections during the MVP acceptance scenario.
**Priority**: Must Have
**Release**: R1

### NFR-010: Protection of local application data
**Category**: Security
**Description**: The local database, logs, and snapshots are stored in the per-user application data directory with access restricted to the current OS user.
**Source**: §7 "protect local data".
**Measure**: On each OS, files in the app data directory are not readable by other non-admin users (verified by permission check).
**Priority**: Must Have
**Release**: R1

### NFR-011: Safe process invocation
**Category**: Security
**Description**: Agent executables are invoked with argument arrays (no shell string interpolation of user or AI content), preventing command injection via story text, prompts or paths.
**Source**: §7 "Secure by default".
**Measure**: Test: a story title containing shell metacharacters (`"; rm -rf ~ #`, `& del`, `$(…)`) is passed verbatim to the agent and causes no command execution.
**Priority**: Must Have
**Release**: R1

### NFR-012: Auditability of agent actions
**Category**: Security
**Description**: Every permission request, decision (human or rule), decider, and timestamp is recorded in the run record and cannot be edited through the UI.
**Source**: §7 "Transparent"; Goal 10.
**Measure**: For every permission-requiring action in a run, the run record contains a corresponding request/decision entry (incl. rule-based decisions with rule and scope); read-only tool use is visible in the run log.
**Priority**: Must Have
**Release**: R1

### NFR-031: Traceability of chat changes
**Category**: Security
**Description**: Every file change made through the chat is attributable and reversible.
**Source**: D17.
**Measure**: 100 % of chat-made file changes are recorded with thread, message, permission decision and diff, and can be reverted from the thread.
**Priority**: Must Have
**Release**: R2

### NFR-034: Skills and check commands cannot weaken permissions
**Category**: Security
**Description**: Artifact skills (D29) are prompt content only: SpecForge resolves them and adds them to the prompt itself, while the agent's own setting sources (project or user Claude settings, `.claude/skills`) stay disabled, so no skill or repository file can pre-approve tools or bypass the permission relay. Check commands (D30) run only after the user's confirmation for the exact command list, only inside the run's worktree or snapshot workspace, without a shell and with secrets redacted from their output.
**Source**: D29 "the agent's own setting sources stay disabled so the permission relay cannot be bypassed"; D30 "confirmed by the user before first use and after every change"; D3.
**Measure**: Automated tests: (1) a project skill and a `.claude/settings.json` that ask to allow all tools do not change any permission decision of a run; (2) an unconfirmed or changed check command is never executed; (3) a check command containing shell operators is executed as a plain argument list, not interpreted; (4) a secret echoed by a check command appears as `***` in the stored output.
**Priority**: Must Have
**Release**: R3

### NFR-037: Pipeline configuration cannot weaken the product rules
**Category**: Security
**Description**: The project pipeline (D36) is configuration from the repository and can shape the workflow but never weaken SpecForge's rules: no pipeline, gate or stage skill can let an agent move a story, start a stage without the human authorisation out of *Ready*, move a story to *Done*, widen a stage's write scope beyond the implementation rules (never the specification root or `.specforge/**`), or bypass the permission relay. Agent answers to questions are never treated as human answers, and no agent run can write `.specforge/pipeline.yaml`.
**Source**: D36 "agents still only recommend … no agent run may write it"; D3; FR-023; FR-025.
**Measure**: Automated tests: (1) a pipeline file declaring an automatic gate out of *Ready*, an automatic gate to *Done* or a write scope covering the specification root is rejected as invalid; (2) a stage run attempting to write `.specforge/pipeline.yaml` is denied by the built-in rules; (3) a structured result or question block that asks to move the story leaves the story state unchanged; (4) a write-scope *none* stage gets every write denied without a permission prompt.
**Priority**: Must Have
**Release**: R4

---

## Scalability

### NFR-013: Project size limits
**Category**: Scalability
**Description**: SpecForge remains usable for realistically sized projects.
**Source**: §5.1 "multiple software projects".
**Measure**: Supports ≥ 20 registered projects, ≥ 1,000 stories and ≥ 2,000 requirement/design elements per project, and ≥ 1,000 stored runs per project, with board rendering < 1 s and artifact search < 2 s.
**Priority**: Should Have
**Release**: R1

### NFR-014: Concurrent execution capacity and isolation
**Category**: Scalability
**Description**: The execution subsystem runs multiple agent runs concurrently without interference: run state, logs, permission prompts, worktrees and processes are strictly isolated per run, and the scheduler is safe against races (e.g. two slots freeing simultaneously, approval and cancellation at the same moment).
**Source**: D10; D11.
**Measure**: Automated tests run 10 concurrent mock-adapter runs (limit raised for the test) with no cross-run state, log or file interference; scheduler property tests over random sequences of queue/approve/cancel/complete events never exceed the limit, never start a story with an open blocking predecessor, and never lose a queued story. Manual test: 3 parallel Claude Code runs on each OS.
**Priority**: Must Have
**Release**: R1

### NFR-028: Dependency graph performance and correctness
**Category**: Scalability
**Description**: Dependency validation and visualisation remain fast and correct for large backlogs.
**Source**: D11.
**Measure**: Cycle detection and blocked-state computation for 1,000 stories with 3,000 dependencies completes in < 100 ms; board highlighting of predecessors/successors responds in < 100 ms.
**Priority**: Should Have
**Release**: R1

---

## Availability / Reliability

### NFR-015: Durable state and crash safety
**Category**: Availability
**Description**: Persisted state survives application crashes and power loss; writes to artifacts and the database are atomic (no half-written files or corrupt records).
**Source**: §5.1 "without losing planning or execution state"; §7 "Recoverable"; D8.
**Measure**: Fault-injection test: killing the process at random points during 100 save/run operations produces no corrupt artifact files and no unreadable database; at most the last 1 s of streamed log output may be lost.
**Priority**: Must Have
**Release**: R1

### NFR-016: End-to-end workflow reliability
**Category**: Availability
**Description**: The MVP acceptance scenario completes reliably without manual Claude Code invocation.
**Source**: §8 "The MVP is successful when this workflow can be completed reliably without manually invoking Claude Code outside SpecForge."
**Measure**: The MVP acceptance scenario completes successfully in ≥ 9 of 10 consecutive attempts on each supported OS, where failures attributable to SpecForge (not to agent/model output quality) count as failures.
**Priority**: Must Have
**Release**: R1

### NFR-017: Graceful degradation on agent failure
**Category**: Availability
**Description**: Agent crashes, invalid output, missing executable, or authentication failures of the agent runtime never crash SpecForge; they result in a Failed run with a diagnostic message.
**Source**: §5.4 "Failed or interrupted executions must remain visible"; §6 "clear feedback about … errors".
**Measure**: Tests for each failure type (exit code ≠ 0, malformed stream, killed process, missing binary) produce a Failed run with a human-readable reason; SpecForge stays running.
**Priority**: Must Have
**Release**: R1

---

## Usability

### NFR-018: Discoverable end-to-end workflow
**Category**: Usability
**Description**: Users, including those with limited coding experience, can complete the core workflow guided by the UI, with the next recommended step always visible.
**Source**: §3 "support both experienced engineers and users with limited coding experience"; §6.
**Measure**: In a usability test, ≥ 4 of 5 first-time users complete the MVP acceptance scenario without external documentation in ≤ 60 min (excluding agent run time).
**Priority**: Should Have
**Release**: R1

### NFR-019: Transparency of AI output
**Category**: Usability
**Description**: AI-generated content is visibly distinguished (Draft badge, generating run reference) until approved, and every change made by an agent is reviewable as a diff.
**Source**: §3 "making architectural decisions and generated changes transparent and reviewable"; §7 "Transparent".
**Measure**: 100% of agent-modified files and artifacts can be traced to a run and displayed as a diff.
**Priority**: Must Have
**Release**: R1

### NFR-020: Accessibility basics
**Category**: Usability
**Description**: The application is operable by keyboard (including moving cards between columns), supports OS scaling, and meets WCAG 2.1 AA colour contrast; status is not conveyed by colour alone.
**Source**: §6 "modern, responsive desktop application".
**Measure**: All primary workflows completable with keyboard only; automated contrast check passes AA (in the light and the dark theme, D25).
**Priority**: Should Have
**Release**: R1

### NFR-029: Time to first productive use
**Category**: Usability
**Description**: A new user can complete setup and reach a first generated artifact quickly, guided only by the setup wizard, start wizard and phase stepper.
**Source**: D13–D16.
**Measure**: With Claude Code installed and an API key at hand, ≥ 4 of 5 first-time users complete the setup wizard in ≤ 10 min and reach generated requirements for the MVP acceptance intent in ≤ 30 min (excluding agent run time), without external documentation.
**Priority**: Should Have
**Release**: R1

### NFR-032: Feature capture effort
**Category**: Usability
**Description**: Bringing a new idea into the workflow is fast and low-friction.
**Source**: D22.
**Measure**: Capturing an idea in the inbox takes ≤ 2 interactions from any screen; from *Add feature* to a saved Draft feature intent takes ≤ 5 min of user time for a typical idea (excluding agent time); trace-based part of the impact analysis is shown in < 2 s while the AI part continues in the background.
**Priority**: Should Have
**Release**: R2

### NFR-033: Consistent modern visual design
**Category**: Usability
**Description**: The UI follows one visual design system — the UI design concept (D25, `ui_design_concept.md`): modern developer-tool style (with D50's blue accent and light-blue tinted shell in the light theme, and D52's square boxes and pop-ups), design tokens for all colours, type sizes, spacing, radii and shadows, a shared component set (buttons, fields, badges, callouts, cards, dialogs, menus, toasts) and icons with text for status. Light and dark themes are equally complete.
**Source**: D25; §6 "modern, responsive desktop application … usability of modern development tools".
**Measure**: No colour, shadow or font-size literal outside the token file and no corner radius other than the three radius tokens (automated check); every primary area and dialog uses only the shared components (no unstyled native buttons, inputs or plain-text status); the automated WCAG 2.1 AA contrast check (NFR-020) passes in both themes for all primary areas; in a usability check, ≥ 4 of 5 developers rate the UI as "modern" and "easy to scan" (≥ 4 on a 5-point scale).
**Priority**: Should Have
**Release**: R1

### NFR-035: Intent workshop effort
**Category**: Usability
**Description**: Developing an intent in the workshop (D28) is a guided, low-friction conversation that produces a usable draft quickly and keeps the draft visibly in step with the dialogue.
**Source**: D28; §5.2.
**Measure**: For a typical product idea, a draft covering all base key points is reached in ≤ 20 min of user time (excluding agent time) in a usability check with ≥ 4 of 5 participants; the draft and coverage indicator update within 1 s after the agent's turn has been applied; every AI turn asks at most one question.
**Priority**: Should Have
**Release**: R3

### NFR-036: Startup time budget
**Category**: Performance
**Description**: SpecForge's own part of the start — after the operating system has started its processes — stays small, so that the splash screen (FR-136) is shown only briefly. Complements NFR-003, whose total target is unchanged.
**Source**: D35 (measured 2026-12-02: core process spawned → ready 3.3–4.1 s, → project screen interactive 4.3–5.4 s on a Windows development machine, development build).
**Measure**: For the NFR-003 project (200 stories, 50 runs) in the packaged app on the CI runners: core process spawned → core ready ≤ 1.0 s; core process spawned → project screen interactive ≤ 2.5 s; the renderer's first contentful paint shows the splash. Measured with in-app marks (core and renderer), so the OS process start is excluded.
**Priority**: Should Have
**Release**: R3

### NFR-038: Question handling effort
**Category**: Usability
**Description**: Questions raised by the AI (D38) cost the user as little attention as possible: they arrive in one place, batched per run, with a recommendation the user can accept in one action, and a waiting run is never missed.
**Source**: D38; §6 "clear feedback about … pending human decisions".
**Measure**: Answering a batch of three questions with the recommended options takes one action (Ctrl/Cmd+Enter or *Answer all recommended*); a blocking question raises the OS notification and the pending counter update within 1 s; the run continues within 2 s after the last answer; in a usability check ≥ 4 of 5 developers find and answer a waiting question without help in ≤ 30 s from any screen.
**Priority**: Should Have
**Release**: R4

### NFR-039: Zero-configuration pipeline start
**Category**: Usability
**Description**: A new project can be developed through the default pipeline (D40) without opening the pipeline or skill settings.
**Source**: D40 "SpecForge works without any pipeline configuration".
**Measure**: E2E journey with the scripted test agent: create project → approved story → move to *Design* → answer a question → *Review*, with no settings opened and no pipeline or skill file written by the user; the board of the new project shows the default pipeline at first open.
**Priority**: Should Have
**Release**: R4

---

## Maintainability

### NFR-021: Modular architecture
**Category**: Maintainability
**Description**: UI, domain logic, persistence, and agent adapters are separate modules with defined interfaces; domain logic has no dependency on UI framework or specific adapters.
**Source**: §7 "Modular — Separate UI, domain logic, persistence, and agent adapters".
**Measure**: Dependency analysis in CI shows no imports from domain to UI or adapter-implementation modules.
**Priority**: Must Have
**Release**: R1

### NFR-022: Extensible agent adapters
**Category**: Maintainability
**Description**: A new agent runtime can be supported by adding an adapter module implementing the adapter interface (FR-028), without modifying core modules.
**Source**: §7 "Extensible — Support additional coding agents without redesigning the core"; Success criterion 7.
**Measure**: A mock/test adapter is implemented as a separate module using only the public adapter interface and passes the same workflow tests as the Claude Code adapter.
**Priority**: Must Have
**Release**: R1

### NFR-023: Test coverage and automated testing
**Category**: Maintainability
**Description**: SpecForge is developed test-first; domain logic and adapters have automated unit and integration tests, and the end-to-end workflow has automated tests using a mock adapter.
**Source**: §10 "testable acceptance criteria"; project development process (stage 5 TDD).
**Measure**: ≥ 75% line coverage overall and ≥ 90% for domain logic (state transitions, permission policy); CI runs on Windows, macOS and Linux.
**Priority**: Must Have
**Release**: R1

### NFR-024: Specification-driven traceability of SpecForge itself
**Category**: Maintainability
**Description**: SpecForge's own code is traceable to its stories, requirements and ADRs (stored in this repository's `spec/` folder).
**Source**: §10 "SpecForge itself shall initially be developed using Claude Code, following a specification-driven development process."
**Measure**: Every implemented user story references its requirement IDs, and every architecture decision is recorded as an ADR.
**Priority**: Should Have
**Release**: R1

### NFR-040: Traceability of stage decisions
**Category**: Maintainability
**Description**: Every AI decision in a stage run can be traced to the skill version and rule it followed (D39), and the record survives restarts and later skill changes.
**Source**: D39 "decisions by AI understood as following the skill definitions"; NFR-024.
**Measure**: For every stage run the run record holds the stage, transition, skill hash, rule ids and texts of that skill version, the decision log, questions with answers and assumptions with their confirmation; after editing the skill and restarting SpecForge the review still shows the rule texts of the version used; automated tests cover unknown rule ids and missing decision lists.
**Priority**: Should Have
**Release**: R4

### NFR-041: Import fidelity
**Category**: Reliability
**Description**: Importing an existing specification (D43) never changes the user's files, and SpecForge's later writes to imported files change only what the user's action changed.
**Source**: D43 "The import writes nothing but `.specforge/`"; D43 (5) "writes back in the file's own format … only the changed key".
**Measure**: After importing a repository with 500 Markdown files, every file outside `.specforge/` is byte-identical (hash comparison) and the index is complete in under 5 s (project size as NFR-013); after a board move, a Blocked-marker change and an approval on imported files, `git diff` shows exactly one changed front-matter line per action; automated tests cover files without front matter, CRLF line endings, comments and unusual key order.
**Priority**: Must Have
**Release**: R4


### NFR-042: Story drawer responsiveness and keyboard access
**Category**: Usability
**Description**: The story drawer (D48) opens quickly and can be used completely without a mouse.
**Source**: D48 (1) "JIRA-style … slides in from the right"; NFR-020 accessibility basics.
**Measure**: On the NFR-013 project (200 stories) the drawer shows the story's rendered content within 300 ms after the click (95th percentile, measured in the renderer); resizing works with the keyboard (focused edge, ←/→ in 16 px steps), tabs, section editing, *Save* / *Cancel*, AI actions and *Maximize* are reachable by Tab and operable with Enter/Space/Esc; axe-core reports no violations (including `color-contrast` in light and dark); the slide-in respects reduced motion.
**Priority**: Should Have
**Release**: R4

### NFR-043: Rendered editing fidelity and speed
**Category**: Reliability
**Description**: The rendered Markdown editor (D49) never changes what the user did not edit and opens documents quickly.
**Source**: D49 (3) "unchanged blocks keep their original bytes, so diffs stay small and imported files keep their format"; NFR-041.
**Measure**: Opening and saving every Markdown file of this repository's `spec/` and `.claude/skills/` and of the pmd import fixture without edits changes 0 bytes (automated test); after editing one block, only that block's lines differ (property tests over generated documents: CRLF/LF, `*`/`-`/`+` bullets, loose/tight lists, tables with alignment, nested lists, code fences); a specification file of up to 50 KB is editable in the rendered view within 500 ms after selection and one of up to 200 KB within 2 s (95th percentile, renderer marks; budget split on 2026-12-17 after measuring ≈ 0.27 s for 50 KB and ≈ 1.5 s for 200 KB); Milkdown loads as a lazy chunk and the renderer's start chunk stays within the US-147 budget.
**Priority**: Must Have
**Release**: R4

### NFR-044: Editor space and tab navigation
**Category**: Usability
**Description**: Tabbed layouts (D53) give the document the space and stay fast and keyboard-operable.
**Source**: D53 (1)–(3) "the markdown editor … is very small".
**Measure**: At a 1280 × 800 window with the sidebar expanded and the assistance panel collapsed, the document column of the Specifications and Intent areas is at least 860 px wide (E2E layout check); switching a specification tab or a file chip shows the document within 300 ms (95th percentile, renderer marks, NFR-013 project); every tablist, file picker, rail and *Go to element* is operable by keyboard only (arrow keys, Home/End, Enter, Esc) with visible focus; axe-core reports no violations (incl. `color-contrast`, light and dark).
**Priority**: Should Have
**Release**: R4
---

## Portability and installation

### NFR-025: Cross-platform feature parity
**Category**: Maintainability
**Description**: All MVP features work identically on Windows, macOS and Linux, including process spawning and termination of process trees, path handling, executable discovery, file watching, notifications, and credential storage.
**Source**: D9; §7 "Portable — Avoid unnecessary platform-specific dependencies".
**Measure**: The automated end-to-end suite (mock adapter) passes on all three OSes in CI; the manual MVP acceptance scenario (NFR-016) passes on each OS before release.
**Priority**: Must Have
**Release**: R1

### NFR-026: Installation footprint
**Category**: Usability
**Description**: SpecForge installs per-user without administrator rights where the OS allows, and requires no additional runtime installation beyond the agent CLI (and Git, if used).
**Source**: §8 "locally installable desktop application"; §10 "must not introduce unnecessary infrastructure".
**Measure**: Installer runs without admin rights on Windows and Linux (AppImage or equivalent); no separate database server, language runtime or container is required.
**Priority**: Should Have
**Release**: R1

---

## Compliance

### NFR-027: Licensing and data handling
**Category**: Compliance
**Description**: No regulatory regime is named in the intent. SpecForge is licensed under Apache-2.0 (CON-015) and must use only dependencies with licenses compatible with Apache-2.0 distribution, must not transmit user code or data itself (NFR-009), and must respect the terms of use of integrated agent runtimes (it invokes the user's own installed and authenticated CLI).
**Source**: §7 "Local-first"; §5.5.
**Measure**: Automated license scan in CI fails on GPL/AGPL (and unknown) licenses in production dependencies and flags weak-copyleft/proprietary ones for review; every installer ships a third-party notices file; provider credentials entered by the user are stored only in the OS credential store, injected only into the agent process and never transmitted by SpecForge itself (ADR-007, ADR-012).
**Priority**: Should Have
**Release**: R1
