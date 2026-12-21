# SpecForge — C4 Architecture

**Last updated:** 2026-12-17  
**Inputs:** intent v0.2 (D1–D51), FR-001 – FR-193, NFR-001 – NFR-043, CON-001 – CON-016

---

## Level 1 — System Context

```
                         ┌──────────────────────────────┐
   [User: architect /    │                              │
    developer / lead] ──►│          SpecForge           │
     desktop UI          │   (local desktop application)│
                         └──┬──────────┬──────────┬─────┘
                            │          │          │
            spawns/controls │  reads/  │ git CLI  │ OS services
                            ▼  writes  ▼          ▼
               ┌──────────────────┐ ┌────────────┐ ┌────────────────────────┐
               │ Claude Code       │ │ Project    │ │ OS: keychain/credential│
               │ runtime (local,   │ │ workspace  │ │ store, notifications,  │
               │ user-installed)   │ │ + Git repo │ │ file system, processes │
               └────────┬─────────┘ └────────────┘ └────────────────────────┘
                        │ HTTPS (outside SpecForge's control, disclosed – FR-057)
                        ▼
               ┌──────────────────────────────────┐
               │ AI provider configured for the   │
               │ agent (Anthropic API, Bedrock,   │
               │ Vertex AI, Foundry)              │
               └──────────────────────────────────┘
```

- **User** — the only actor authorising work (CON-005).
- **Claude Code runtime** — the coding agent; future: OpenCode, Cline (FR-059).
- **Project workspace / Git** — source code, `spec/` artifacts (source of truth), branches and worktrees.
- **OS services** — credential store for secrets (NFR-006), notifications (FR-033), process management.
- **AI provider** — reached only by the agent process, never by SpecForge itself; SpecForge stores user-entered provider credentials only in the OS credential store and passes them only into the agent process (CON-002, CON-004, NFR-009, NFR-027).

---

## Level 2 — Containers

SpecForge is a single installable Electron application made of three OS processes plus spawned agent processes, and a local SQLite database (ADR-001, ADR-002).

```
┌─────────────────────────────────── SpecForge (Electron app) ───────────────────────────────────┐
│                                                                                                 │
│  ┌──────────────────────────┐   typed IPC (contextBridge,   ┌──────────────────────────────┐   │
│  │ Renderer (UI)            │◄─ zod-validated req/resp + ──►│ Main process (Shell)         │   │
│  │ React + TypeScript       │   event subscriptions)        │ Electron main, TypeScript    │   │
│  │ board, editors, diffs,   │                               │ windows, menus, lifecycle,   │   │
│  │ run streams, settings    │                               │ notifications, safeStorage,  │   │
│  └──────────────────────────┘                               │ IPC broker, close guard      │   │
│                                                             └──────────────┬───────────────┘   │
│                                                    MessagePort (structured │clone, typed)       │
│                                                                            ▼                   │
│                                       ┌───────────────────────────────────────────────────┐    │
│                                       │ Core service (Electron utilityProcess, Node/TS)   │    │
│                                       │ domain, application services, scheduler,          │    │
│                                       │ workspace indexer, git/snapshot, agent adapters,  │    │
│                                       │ permission engine, persistence                    │    │
│                                       └───┬───────────────┬────────────────┬──────────────┘    │
│                                           │ better-sqlite3 │ fs / chokidar  │ child processes  │
└───────────────────────────────────────────┼───────────────┼────────────────┼──────────────────┘
                                            ▼               ▼                ▼
                              ┌──────────────────┐ ┌──────────────┐ ┌────────────────────────────┐
                              │ SQLite DB (WAL)  │ │ Workspace    │ │ Agent processes (1 per run)│
                              │ <appdata>/       │ │ files + Git  │ │ Claude Code via Agent SDK  │
                              │ specforge.db     │ │ worktrees    │ │ (user's executable); git   │
                              │ + logs, snapshots│ │              │ │ CLI invocations            │
                              └──────────────────┘ └──────────────┘ └────────────────────────────┘
```

| Container | Technology | Responsibility | Rationale |
|---|---|---|---|
| Renderer | React 19, TypeScript, Vite, design tokens + plain CSS (ADR-023), Radix UI primitives, Lucide icons, dnd-kit, React Flow, CodeMirror 6 (Markdown source editor, `@codemirror/merge` diffs), Milkdown (rendered Markdown editor, Release 4, ADR-039) | All UI; no Node access (sandboxed, `contextIsolation`) | Rich-client UX (§6), mature components for boards, graphs, diffs |
| Main process | Electron main (TypeScript) | Window/app lifecycle, IPC broker between renderer and core, OS notifications, `safeStorage` encryption, close-with-active-runs guard (FR-041) | Keep thin so it never blocks UI event delivery |
| Core service | Electron `utilityProcess` running Node 22+/TypeScript | All business logic and I/O | Isolates CPU/IO from the UI and from window management (NFR-001); crash of core does not kill the UI (shows "reconnecting") |
| SQLite DB | SQLite 3 via better-sqlite3, WAL, FTS5 | Registry, index, runs, events, permissions, queue | Embedded, zero-admin, transactional, crash-safe (NFR-015, CON-012) |
| Workspace | Markdown/YAML files, Git repo + worktrees | Specs and code (source of truth) | D2, D6 |
| Agent processes | Claude Code runtime launched through `@anthropic-ai/claude-agent-sdk` with `pathToClaudeCodeExecutable` | Execute specification and implementation runs | ADR-006 |

---

## Level 3 — Components of the Core service

```
┌──────────────────────────────────────── Core service ───────────────────────────────────────────┐
│                                                                                                  │
│  IPC API layer (command & query handlers, event publisher)                                       │
│     │                                                                                            │
│  ┌──▼──────────────────────── Application services ─────────────────────────────────────────┐  │
│  │ ProjectService  SpecService  BoardService  ExecutionService  ReviewService  SettingsService│  │
│  │ SetupService  DashboardService  QualityService  DecisionService  PlanService  ChatService │  │
│  │ FeatureService  ImpactService  PipelineService  StageOrchestrator (R4)                   │  │
│  └──┬─────────────┬────────────┬──────────────┬─────────────────┬──────────────┬─────────────┘  │
│     │             │            │              │                 │              │                │
│  ┌──▼─────────────▼────────────▼──────────────▼─────────────────▼──────────────▼─────────────┐  │
│  │ Domain (pure TS): Story state machine · DependencyGraph · SchedulingPolicy ·               │  │
│  │ PermissionPolicy · Artifact/Trace model · RunLifecycle · domain events                      │  │
│  └────────────────────────────────────────────────────────────────────────────────────────────┘  │
│     ▲ ports (interfaces)                                                                         │
│  ┌──┴──────────────┐ ┌───────────────┐ ┌──────────────────┐ ┌───────────────┐ ┌──────────────┐  │
│  │ Scheduler       │ │ Workspace     │ │ ExecutionSpace   │ │ AgentAdapter  │ │ Persistence  │  │
│  │ (single-writer  │ │ Indexer +     │ │ Manager (git     │ │ registry:     │ │ (repositories│  │
│  │ event loop,     │ │ FileWatcher + │ │ worktrees,       │ │ ClaudeCode,   │ │ on SQLite,   │  │
│  │ queue, slots)   │ │ ArtifactStore │ │ stacking,        │ │ Mock          │ │ migrations)  │  │
│  └─────────────────┘ └───────────────┘ │ snapshots, diff) │ └──────┬────────┘ └──────────────┘  │
│                                        └──────────────────┘        │                             │
│  ┌──────────────────┐ ┌───────────────────┐ ┌────────────────┐ ┌───▼─────────────┐               │
│  │ ContextAssembler │ │ PermissionBroker  │ │ ProcessRegistry│ │ ResultParser    │               │
│  │ (prompts, dep    │ │ (rules → relay →  │ │ (pids, tree    │ │ (structured     │               │
│  │ context)         │ │ user, audit)      │ │ kill, orphans) │ │ result, zod)    │               │
│  └──────────────────┘ └───────────────────┘ └────────────────┘ └─────────────────┘               │
│  ┌──────────────────┐ ┌───────────────────┐ ┌────────────────┐                                   │
│  │ SecretRedactor   │ │ NotificationHub   │ │ SnapshotStore  │  (NotificationHub → main process) │
│  └──────────────────┘ └───────────────────┘ └────────────────┘                                   │
│  ┌──────────────────┐                                                                            │
│  │ QuestionBroker   │  (Release 4: agent questions, batches, assumptions)                        │
│  └──────────────────┘                                                                            │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

| Component | Responsibility |
|---|---|
| IPC API layer | Typed commands/queries (zod schemas shared with renderer); pushes domain events and run-stream batches to the UI |
| Application services | Use-case orchestration (see `service_design.md`), incl. workflow services: SetupService (setup wizard, limited mode, health check), DashboardService (dashboard read model, phase status, next step), QualityService (AI quality checks), DecisionService (decision review, Release 2), PlanService (waves, critical path, Release 2), ChatService (threads, chat runs; read-only in Release 1, change tracking/revert in Release 2), FeatureService (feature wizard, feature intents, delta change sets, ideas, baselines — Release 2), ImpactService (trace + AI impact, in-flight detection — Release 2) |
| Domain | Pure, framework-free rules: transitions (FR-021), acyclic blocking graph (FR-063), start conditions (FR-065/066), permission decisions (FR-051, NFR-007/008), artifact approval (FR-013) |
| Scheduler | Single serialised event loop deciding which queued story, correction, retry or resume starts; enforces the concurrency limit and the non-git shared-workspace rule (FR-116b); reacts to domain events (ADR-009) |
| Workspace Indexer / FileWatcher / ArtifactStore | Parse Markdown + front-matter of the main workspace only (run worktrees never indexed, FR-116a), maintain index, atomic writes, external-change reconciliation (FR-018) |
| ExecutionSpace Manager | Branch/worktree creation incl. stacking and integration merges (ADR-010); snapshots for non-git via SnapshotStore (ADR-011); diff computation (FR-043); merge detection `isMerged` (FR-115, driven by ProjectService); working-copy status (FR-116c); cleanup |
| SnapshotStore | Content-addressed snapshots and blob store: non-git runs (ADR-011), spec-run target folders (ADR-014), feature delta scratch copies (ADR-021), chat before-content (ADR-016) |
| AgentAdapter registry | Vendor-neutral `AgentAdapter` port (ADR-008); `ClaudeCodeAdapter` (ADR-006) and `MockAdapter` (tests, NFR-022). From Release 4 the port has an `onQuestion` hook: the Claude Code adapter relays the agent's question tool (`AskUserQuestion`) through it instead of the permission relay; adapters without a question tool use the fenced `specforge-question` block (ADR-034) |
| ContextAssembler | Builds the run prompt from story, specs, instructions, dependency and concurrency context (FR-037, FR-068); from Release 4 for stage runs also the stage skill with its rules and the **handover** of the earlier stages of the pass (ADR-033) |
| PermissionBroker | Receives adapter permission callbacks, applies PermissionPolicy, relays to the user, records audit (FR-032, FR-051, NFR-012) |
| ProcessRegistry | Tracks agent PIDs in DB; cross-platform process-tree termination; orphan cleanup at start (FR-041) |
| ResultParser | Extracts and validates the structured result (FR-036); from Release 4 also `decisions` (rule ids validated against the run's skill version), `assumptions` and `plan` (ADR-035) |
| SecretRedactor | Redacts known secret values from every event before persistence/display (NFR-006) |
| NotificationHub | Pending-decision read model and notification fan-out (FR-033, FR-056) |
| SkillService (Release 3) | Resolves the effective skill per artifact type from bundled base skills and `.specforge/skills/`, validates, imports Claude skills, computes hashes (ADR-027) |
| WorkshopService (Release 3) | Intent workshop sessions: turns, per-turn baselines, coverage, pause/resume (ADR-029) |
| CheckRunner (Release 3) | Runs confirmed check commands in a run's execution space after the agent, evaluates pass conditions (ADR-028) |
| PipelineService (Release 4) | Loads, validates, saves and caches the project pipeline (`.specforge/pipeline.yaml`, templates *default* / *Classic*), pins the stage list per pipeline pass (ADR-032) |
| StageOrchestrator (Release 4) | Evaluates the transition gate after each stage run (domain `nextTransition`) and posts automatic stage starts to the Scheduler; handles *Continue anyway*, *Return to stage* and *Back to Ready* (ADR-032, ADR-033) |
| QuestionBroker (Release 4) | Receives agent questions from the adapters, batches them per run (3 s), holds blocking runs in *awaiting answer*, records non-blocking ones as assumptions, returns answers into the session, recovers open questions after a restart (ADR-034) |

---

## Architecture Decision Records

**Decision log** — reviewed one by one with the product owner on 2026-10-13.

| ADR | Decision | Status |
|---|---|---|
| ADR-001 | Electron + TypeScript | Accepted |
| ADR-002 | Renderer / main / core utilityProcess | Accepted |
| ADR-003 | Modular monolith, hexagonal, CI-enforced layering | Accepted |
| ADR-004 | Workspace Markdown = source of truth; offer "Commit spec changes" | Accepted |
| ADR-005 | SQLite via better-sqlite3 + Kysely | Accepted |
| ADR-006 | Agent SDK with user's executable | Accepted (confirmed by S1 on Windows, macOS and Linux, 2026-11-17) |
| ADR-007 | API key / cloud provider auth only | Accepted |
| ADR-008 | Adapter contract; fenced `specforge-result` JSON | Accepted |
| ADR-009 | Single-writer scheduler; all implementation/correction/retry/resume starts via Scheduler; corrections jump queue; spec runs outside limit | Accepted |
| ADR-010 | Worktree per run in app-data folder; stacked branches; integration via merge-tree (Git ≥ 2.38) with scratch-worktree fallback | Accepted (confirmed by S2, amended 2026-10-15) |
| ADR-011 | Content-addressed snapshots for non-git | Accepted |
| ADR-012 | safeStorage; weak Linux backend → warn + acknowledgement | Accepted |
| ADR-013 | SpecForge-owned permission policy; suggested rules, user enables | Accepted |
| ADR-014 | Spec runs in main workspace, restricted writes, validated diff | Accepted |
| ADR-015 | zod-typed IPC contract | Accepted |
| ADR-016 | Chat agent works in the main workspace; read-only in Release 1; edits specs + code via relay, tracked and revertible from Release 2 | Accepted (from intent D17) |
| ADR-017 | Rule-based (deterministic) next-step and phase-status engine | Accepted |
| ADR-018 | Capability gating for limited mode; active runs fail naturally on capability loss | Accepted |
| ADR-019 | Layered permission rules: live-inherited global defaults + project overrides | Accepted |
| ADR-020 | Epics as planning artifacts with derived status; swimlanes; per-story merges | Accepted (from intent D21) |
| ADR-021 | Feature intents as delta artifacts with change sets, impact analysis and rework stories (Release 2) | Accepted (from intent D22) |
| ADR-022 | TypeScript pinned to 6.0.x (TS 7 lacks the compiler API needed by lint/layering tooling) | Accepted (2026-10-15) |
| ADR-023 | UI styling: design tokens as CSS custom properties + plain CSS in cascade layers; Radix primitives for behaviour only; Lucide icons; theme via `nativeTheme.themeSource` (replaces "Tailwind" in the renderer stack) | Accepted (from intent D25, 2026-11-18) |
| ADR-024 | Specification root per project (`specRoot` in `project.yaml`, default `spec`; chosen during adoption) | Accepted (from intent D27) |
| ADR-025 | Workflow state (impact flags, wizard drafts, change sets, in-flight decisions) in DB tables outside the rebuildable index | Accepted (2026-11-19) |
| ADR-026 | Chat changes captured by a per-message workspace baseline (git temporary-index tree / non-git snapshot) | Accepted (2026-11-19) |
| ADR-027 | Artifact skills: bundled base skills + project `SKILL.md` files, resolved and injected by SpecForge (agent setting sources stay off) | Accepted (from intent D29, 2026-11-29) |
| ADR-028 | Definition of done: DoD item reports in the structured result + confirmed check commands run by SpecForge in the execution space | Accepted (from intent D30, 2026-11-29) |
| ADR-029 | Intent workshop as resumable `workshop` runs with a per-turn baseline of the intent file and a structured turn result | Accepted (from intent D28, 2026-11-29) |
| ADR-030 | Guided provider setup: Console deep link, verification by connection-test run, credential detection by presence only | Accepted (from intent D31, 2026-11-29) |
| ADR-031 | Staged startup with an in-page splash screen: core ready after the database, background reopen and environment check, start steps relayed to the splash | Accepted (from intent D35, 2026-12-02) |
| ADR-032 | Project pipeline: work stages between the fixed Ready and Review states in `.specforge/pipeline.yaml`, pure domain validation and generalised state machine, default and Classic templates, stage list pinned per pass | Accepted (from intent D36, D40, 2026-12-08) |
| ADR-033 | Stage runs share the story's execution space; fresh agent session per stage with a handover; one commit per stage; write scope `none` enforced by built-in deny | Accepted (from intent D37, 2026-12-08) |
| ADR-034 | Question relay: `onQuestion` adapter hook (Claude Code `AskUserQuestion` via `canUseTool`, answers in `updatedInput`), `specforge-question` fallback block, QuestionBroker with batching, blocking / non-blocking, restart recovery | Accepted (from intent D38, 2026-12-08) |
| ADR-035 | Skill rules in the front matter; decision log with cited rules and declared deviations in the structured result; rule snapshot per run | Accepted (from intent D39, 2026-12-08) |
| ADR-036 | Base skills adopted from SpecForge's own `.claude/skills` in a SpecForge edition; new base stage skills `design-story` and `test`; base skill version raised | Accepted (from intent D41, 2026-12-08) |
| ADR-037 | Import of an existing specification through a per-project mapping file (`.specforge/mapping.yaml`) with write-back in the file's own format | Accepted (from intent D43, 2026-12-15; amended by D44, D45, D46 and D47, 2026-12-16) |
| ADR-038 | Story details in the board drawer: heading-addressed section edits, the Ready guard in *Keep*, split as a read-only specification run whose structured proposal SpecForge writes | Accepted (from intent D48, 2026-12-17) |
| ADR-039 | Rendered Markdown editing with Milkdown; block-level splice keeps unchanged blocks byte-identical; protected source blocks; CodeMirror stays the source view | Accepted (from intent D49, 2026-12-17) |
| ADR-040 | Formatting toolbar as one command layer over both editors; images in `<spec root>/assets/` sent as bytes from the renderer and shown as data URLs; element search and next ID from the index | Accepted (from intent D51, 2026-12-20) |
| ADR-041 | Tabbed area layouts with a collapsible assistance rail; decision register and *Go to element* from the element index (status and heading line per element); *New ADR* as an unsaved editor change | Accepted (from intent D53, 2026-12-21) |

### ADR-001: Electron + TypeScript as desktop framework
**Status**: Accepted (2026-10-13)
**Context**: The MVP must ship on Windows, macOS and Linux (D9/CON-009), be a rich client (§6), and drive Claude Code whose official programmatic interface (Agent SDK) is a TypeScript/Node library (ADR-006). Candidates: Electron, Tauri, .NET MAUI/Avalonia, Flutter.
**Decision**: Use Electron with TypeScript end-to-end (renderer, main, core).
**Consequences**:
- (+) One language for UI, core and adapter; the Agent SDK runs natively in the core process — no sidecar.
- (+) Identical Chromium rendering on all OSes (Tauri relies on WebView2 / WKWebView / WebKitGTK, with Linux differences).
- (+) Mature packaging (electron-builder), `safeStorage`, notifications, `utilityProcess`.
- (−) Larger install (~100–150 MB) and memory footprint than Tauri; accepted for a developer tool.
- (−) Electron security hardening required (sandbox, contextIsolation, CSP, no remote content) — see technical_decisions §4.
- Alternative Tauri rejected: would need a bundled Node sidecar for the Agent SDK plus Rust for the backend (two runtimes), uneven WebView behaviour on Linux.

### ADR-002: Three-process layout (renderer / main / core utilityProcess)
**Status**: Accepted (2026-10-13)
**Context**: NFR-001 requires no UI freeze while up to 3+ agents stream output; file indexing, SQLite and git operations are blocking or CPU-bound.
**Decision**: Run all business logic in an Electron `utilityProcess` ("core"). Main process only brokers IPC and owns OS integrations. Renderer is sandboxed and talks to core via main using typed messages over `MessagePort`. Run-stream events are batched (≤ 50 ms) before being pushed to the renderer.
**Consequences**: (+) UI and window handling remain responsive; core can use synchronous better-sqlite3 safely. (+) Core crash is recoverable (main restarts it; runs are marked interrupted). (−) IPC contract must be maintained (zod schemas, versioned). (−) Debugging spans three processes.

### ADR-003: Modular monolith with hexagonal (ports & adapters) structure
**Status**: Accepted (2026-10-13)
**Context**: NFR-021/NFR-022 require separation of UI, domain, persistence and agent adapters, and new agent runtimes without core changes. A local single-user app gains nothing from distributed services (CON-012).
**Decision**: One code base, packages: `domain` (pure), `application`, `adapters/*` (agent, git, fs, sqlite, os), `ipc-contract`, `ui`. Domain depends on nothing; adapters implement domain/application ports. Dependency rules enforced in CI (dependency-cruiser).
**Consequences**: (+) Testable domain with high coverage (NFR-023), mock adapter for E2E. (−) Some boilerplate for ports.

### ADR-004: Workspace Markdown as source of truth, SQLite as rebuildable index
**Status**: Accepted (2026-10-13) (implements D2)
**Context**: Artifacts must be human-readable, versionable, editable externally; execution data is high-volume and machine-local.
**Decision**: Specs, story status, approval and dependencies live in Markdown front-matter of the **main workspace**, which is authoritative: run worktrees are never indexed (FR-116a). The DB indexes them (rebuildable via "Rebuild index") and additionally owns execution data. Writes to workspace files are atomic (write temp + rename) and recorded with a content hash so the watcher can ignore self-writes.
**Consequences**: (+) Git-friendly, tool-independent artifacts. (−) Reconciliation logic needed (FR-018). (−) Status changes make the user's working copy dirty. SpecForge never commits automatically; instead it shows uncommitted changes under `spec/` and `.specforge/` and offers a one-click **"Commit spec changes"** (only those paths, generated message, on the current branch of the main workspace; never code files) (FR-072, FR-116a). (−) Implementation runs are denied writes under `spec/` and `.specforge/` (built-in deny rule) so agent branches never carry status/dependency changes that could conflict on merge.

### ADR-005: SQLite (better-sqlite3) for local persistence
**Status**: Accepted (2026-10-13)
**Context**: Need transactional, crash-safe, embedded storage with full-text search for logs (NFR-005, NFR-015), no server (CON-012).
**Decision**: SQLite in WAL mode via better-sqlite3 (synchronous, in core process) with Kysely as typed query builder and numbered SQL migrations. Large raw outputs spill to sidecar log files.
**Consequences**: (+) Single file, robust, fast. (−) Native module must be rebuilt per Electron version/platform (electron-builder handles it). Alternative: Node's built-in `node:sqlite` — reconsider when stable in Electron's Node.

### ADR-006: Claude Code integration via the Claude Agent SDK, pointing to the user's executable
**Status**: Accepted (2026-10-13); confirmed by spike S1 on Windows (2026-10-14), macOS and Linux (2026-11-17) — `docs/spikes/S1-claude-code-adapter.md`. The CLI + PreToolUse hook fallback is not needed. A completed live run with an API key or cloud provider (ADR-007) is checked in the manual MVP acceptance (US-066; product-owner decision 2026-11-18).
**Context**: The adapter needs streaming events, live permission relay (D3), cancellation, session resume (D5) and per-run configuration. Options:
(a) spawn `claude -p --output-format stream-json` and relay permissions via `--permission-prompt-tool` (MCP) — the flag is documented but its request/response payload is **not documented**;
(b) spawn the CLI and relay via a `PreToolUse` hook that calls back into SpecForge — documented, but hook timeouts (600 s default, fail-open unless `onFailure: "block"`) complicate long human waits;
(c) TypeScript Agent SDK `query()` — documented `canUseTool(toolName, input, {signal, toolUseID, …}) → {behavior: "allow", updatedInput?} | {behavior: "deny", message}`, `abortController`, `resume`, `cwd`, `model`, `permissionMode`, `allowedTools`/`disallowedTools`, `mcpServers`, `systemPrompt` (preset `claude_code` + `append`), `maxTurns`, and `pathToClaudeCodeExecutable`.
**Decision**: Use (c). Each run is one `query()` call in the core process with `cwd` = worktree, `permissionMode: "default"`, `pathToClaudeCodeExecutable` = the configured local executable (CON-002), `abortController` for cancel, `resume` = stored session id for corrections. `canUseTool` routes to PermissionBroker and awaits the user's decision without timeout (the SDK blocks the tool call until answered). Option (b) is kept as documented fallback adapter if S1 fails.
**Consequences**:
- (+) Fully documented, typed, no fragile output parsing; permission relay is first-class.
- (+) One agent process per run → natural isolation for parallel runs (D10).
- (−) Auto-approved calls (via Claude Code's own allow rules/settings) never reach `canUseTool`; SpecForge therefore passes no allow-lists to the agent and keeps all rules in its own PermissionPolicy (ADR-013). Spike S1 verified that project allow rules did not bypass the relay; the adapter nevertheless passes `settingSources: []` (isolation) and supplies project instructions via the ContextAssembler.
- (−) SDK version coupling; adapter pins a tested SDK range and checks the executable's version (minimum version recorded in settings).
- Product must not be branded with "Claude Code" naming (Agent SDK terms).

### ADR-007: Agent authentication is configured by the user; SpecForge offers no claude.ai login
**Status**: Accepted (2026-10-13)
**Context**: Anthropic's Agent SDK guidance: "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK." SpecForge must not violate the runtime's terms (NFR-027).
**Decision**: Supported authentication for the Claude Code adapter in SpecForge is an Anthropic API key or a cloud provider configuration (Bedrock, Vertex AI, Foundry), entered by the user in settings, stored only in the OS credential store (ADR-012) and passed only into the agent process environment; SpecForge never calls model APIs itself (CON-002, CON-004, NFR-027). SpecForge does not implement, proxy or advertise subscription login, and reusing a local Claude Code subscription login is not a supported configuration. Should Anthropic confirm in writing that this is permitted, it may be revisited in a new ADR.
**Consequences**: (+) Compliant by default. (−) Users need an API key or cloud account; agent usage is billed per token — SpecForge shows usage/cost reported by the runtime (RunResult.usage).

### ADR-008: Vendor-neutral AgentAdapter contract
**Status**: Accepted (2026-10-13)
**Context**: CON-003, FR-028, NFR-022.
**Decision**: Port:
```ts
interface AgentAdapter {
  readonly type: string;                       // "claude-code", "mock", later "opencode"
  detect(): Promise<RuntimeInfo>;              // path, version, capabilities
  verify(cfg: RuntimeConfig): Promise<VerifyResult>;
  start(req: RunRequest, hooks: RunHooks): RunHandle;
}
interface RunRequest { runId; kind; cwd; prompt; systemAppend; config: AgentConfig; resumeSessionId?; env }
interface RunHooks {
  onEvent(e: AgentEvent): void;                // output | tool_use | tool_result | status | usage | error
  onPermission(p: PermissionAsk): Promise<PermissionAnswer>;   // allow | deny(+message)
}
interface RunHandle { sessionId: Promise<string>; done: Promise<AgentOutcome>; cancel(reason): Promise<void>; }
```
Structured results (FR-036) are part of the contract: the prompt instructs the agent to end with a fenced block ```` ```specforge-result ```` containing JSON per the published schema; `ResultParser` extracts it from the final result text and validates with zod. Capabilities flag optional features (resume, permission relay) so the core degrades gracefully for future adapters.
**Consequences**: (+) Core is adapter-agnostic; MockAdapter drives the full E2E suite. (−) Fenced-block extraction relies on agent compliance → "result unavailable" path (FR-036) and computed diffs remain authoritative.

### ADR-009: Single-writer, event-driven scheduler
**Status**: Accepted (2026-10-13)
**Context**: Parallel runs (D10) and dependency queuing (D11) create races (two slots freeing, approval and cancel at once). NFR-014 requires the limit never be exceeded and no queued story be lost.
**Decision**: The Scheduler processes domain events (`StoryAuthorised`, `CorrectionRequested`, `RetryRequested`, `ResumeRequested`, `RunFinished`, `StoryApproved`, `DependencyChanged`, `LimitChanged`, `ConflictResolved` (user *Re-check*, `queue.recheck`), `StoryDequeued`, `WorkspaceWriterChanged`) strictly sequentially from an in-process queue. Each evaluation runs in one SQLite transaction: read queue + active runs → pure `SchedulingPolicy.decide()` → persist `preparing` runs → then launch via the `RunLauncher` port. It is the **only** start path for implementation, correction, retry and resume runs (ReviewService and ExecutionService post events, they never launch directly). Slot rules (FR-027): these four kinds count toward the limit; failed, interrupted and cancelled runs free their slot; order: corrections and resumes first, then FIFO by authorisation time. Spec, chat, quality-check, impact, feature-review, analyze, decision_options and connection_test runs are outside the limit. `SchedulingPolicy` queue reasons: `dependency`, `slot`, `workspace` (non-git mode: an implementation run does not start while a write-capable chat or spec run is active — "waiting for workspace", FR-116b), `conflict` (*Blocked (conflict)*, left only by user *Re-check* or removal).
**Consequences**: (+) Deterministic, property-testable (fast-check). (+) Restart-safe: queue lives in DB. (−) Start latency bounded by event processing (target < 5 s, NFR-004).

### ADR-010: One Git worktree per run, stacked branches for blocking dependencies
**Status**: Accepted — confirmed by spike S2 (2026-10-14, `docs/spikes/S2-stacked-worktrees.md`); amended 2026-10-15 (integration via merge-tree) (implements D6, D11, FR-038, FR-067)
**Context**: Parallel runs need isolated working copies; dependent stories need predecessors' unmerged code; SpecForge never merges into the base branch or the user's branches; it may only create temporary integration commits for stacked bases (D4, CON-008, FR-067).
**Decision**:
- Worktree root defaults to a short path under app data (`<appdata>/wt/<projectShortId>/<storyId>`) to avoid Windows path-length issues.
- Base selection: predecessors merged into base branch (`git merge-base --is-ancestor`) are ignored; zero unmerged predecessors → base branch HEAD; one → its branch HEAD; several → a temporary integration commit built **without checkout** via `git merge-tree --write-tree` + `git commit-tree` (Git ≥ 2.38, default); on Git 2.30–2.37 SpecForge automatically falls back to merging in a scratch worktree (`git merge --no-ff`), which is always removed afterwards; conflict (files reported by merge-tree `--name-only`) → `Blocked (conflict)`.
- Branch `specforge/<storyId>` (suffix `-2`, `-3` for retries from fresh base); the run's `base_ref` is recorded so diffs show only the story's own changes.
- All git calls use `execFile` with argument arrays (NFR-011) and `-c core.longpaths=true` (paths > 260 characters on Windows). Minimum Git **2.30**; Git ≥ **2.38** recommended (setup shows an upgrade hint for 2.30–2.37).
- Git invocations are a performance budget on Windows (≈ 0.3–0.5 s per call, S2): batch where possible (e.g. one `git branch --merged <base>` instead of one `merge-base` per predecessor) to keep run start within NFR-004.
- If the main working copy has uncommitted changes when a run is started, the user is warned that these changes are not part of the run's base (FR-116c).
- **Merge detection (FR-115)**: a story branch counts as merged when `git merge-base --is-ancestor <branch> <base>` succeeds; checked on project open, on window focus, after git operations SpecForge performs, periodically (default 60 s) and via manual *Refresh*. It sets the story's `mergedAt`, drives epic *Merged* status, the "merged" count and the "Merge n approved branches" next step, and switches later stacked bases to the base branch.
**Consequences**: (+) Real isolation; reviewable branches; correct stacking. (−) Branch/worktree accumulation → cleanup command; disk usage per worktree. (−) User must merge in order (shown on approval).

### ADR-011: Content-addressed snapshots for non-git workspaces
**Status**: Accepted (2026-10-13) (implements D6, FR-039)
**Context**: Non-git runs operate in place; review needs diffs; reject needs restore.
**Decision**: Before the run, walk the workspace (respecting exclusions, `.gitignore`-style), hash files (xxhash/sha-256) and store new blobs in `<appdata>/snapshots/<project>/objects`. Manifest in DB. Diff = current tree vs. manifest; restore = rewrite changed/deleted files and delete added ones. Concurrency limit forced to 1 (D12). Because the working copy is shared (FR-116b), an implementation run does not start while a write-capable chat or spec run is active (queued, reason `workspace`, ADR-009), and chat/spec writes are denied while an implementation run is active (ADR-013).
Snapshots are incremental: files whose size and modification time match the previous snapshot of the same workspace reuse its entry without being read (like Git's index). The initial snapshot is taken in the background when a non-git project is opened.
**Consequences**: (+) Works without Git; pre-run snapshots of 5,000 files / 500 MB take ≈ 1.3 s (US-047). (−) The cold initial snapshot reads and copies every file once (≈ 7 s Linux, 10–13 s Windows with on-access antivirus for 500 MB); it shows progress and suggests using Git for large workspaces.

### ADR-012: Secrets in the OS credential store, redaction everywhere
**Status**: Accepted (2026-10-13)
**Context**: NFR-006, NFR-010.
**Decision**: Secret values (API keys, secret env vars) are encrypted with Electron `safeStorage` (backed by DPAPI / Keychain / libsecret) by the main process; the core holds only references and requests decryption just-in-time when building a run's environment. SecretRedactor replaces any known secret value (and common key patterns, e.g. `sk-ant-…`) in events before persistence or display. DB and app-data files are created with user-only permissions.
**Consequences**: (+) No plaintext secrets at rest. (−) On Linux without a secret service, `safeStorage` falls back to weak encryption — SpecForge detects this and warns, refusing to store secrets unless the user acknowledges.

### ADR-013: SpecForge-owned permission policy (deny-by-default, relay-first)
**Status**: Accepted (2026-10-13) (implements D3, FR-032, FR-051, NFR-007, NFR-008)
**Context**: Decisions must be auditable and human-controlled; the agent's own allow rules would bypass the relay (ADR-006).
**Decision**: Agent runs start with `permissionMode: "default"` and no agent-side allow-lists; every permission ask reaches `PermissionBroker`:
1. Built-in denies only: writes to `spec/**` and `.specforge/**` in implementation runs (FR-116a); chat/spec writes in non-git mode while an implementation run is active (FR-116b); story status changes by agents (FR-023); in Release 1 all chat writes (FR-089).
2. Outside-workspace actions → always relayed, flagged, never rule-decided.
3. Effective rules (global defaults from setup, minus those disabled in the project, plus project rules; filtered by the `appliesTo` bucket of the run kind, table below) — deny rules → deny; allow rules → allow (logged "by rule", with origin).
4. Otherwise → relay to user; run status `awaiting_approval` (pauses idle and max-duration timeouts, FR-042); no prompt timeout; dismissal/shutdown → deny (`decided_by = default_deny`).
5. New projects get **suggested rules** (e.g. file edits inside the run's worktree, detected test/build commands such as `npm test`, `pytest`, `mvn test`) that the user can enable with one click; none are enabled by default.
Run kind → `appliesTo` bucket:

| Run kind | Bucket |
|---|---|
| implement, correct | `implementation` |
| chat | `chat` |
| clarify, generate, refine, quality_check, decision_options, analyze, feature_review, impact | `spec` |
| connection_test | none — no tools needed; no rules applied, all writes denied |

**Consequences**: (+) Single audited decision point. (−) Many prompts initially; mitigated by "Always allow for this project" and the suggested rules.

### ADR-014: Specification generation as agent runs with validated file output
**Status**: Accepted (2026-10-13) (implements D1, FR-006 – FR-011, FR-014)
**Context**: No direct model-API calls (CON-004).
**Decision**: Specification runs use the same adapter in the **main workspace** with write permission restricted (by PermissionPolicy) to the target `spec/` subfolder. Before the run, SpecForge snapshots the target folder; after it, it validates produced files (front-matter schema, unique IDs, link targets, dependency targets, acyclic dependencies, a rationale per proposed dependency, required sections and requirement links of epics and stories) and shows a diff for Keep/Discard (Discard restores the snapshot). Clarification uses multi-turn sessions (`resume`) with the structured result carrying questions. In non-git mode, spec-run writes are denied while an implementation run is active, and an active write-capable spec run holds back implementation starts (FR-116b, ADR-009/011). The same snapshot mechanism provides the scratch copy for feature delta runs (ADR-021).
**Consequences**: (+) Same infrastructure, same permission model. (−) Generation latency is that of a full agent session.

### ADR-015: Typed IPC contract shared by UI and core
**Status**: Accepted (2026-10-13)
**Decision**: A package `ipc-contract` defines all commands, queries and events as zod schemas with inferred TS types; both sides validate at the boundary; contract version checked on connect.
**Consequences**: (+) Type safety across processes, protection against malformed messages. (−) Schema maintenance.

### ADR-016: Project chat runs in the main workspace with tracked, revertible changes
**Status**: Accepted (2026-10-13, product owner decision D17)
**Context**: The dashboard chat is a full agent that may edit specifications and code (D17). Worktree isolation (ADR-010) is tied to stories; the chat has no story.
**Decision**: Each chat thread is one resumable agent session (`resume`) running with `cwd` = main workspace and `kind = chat`. **Release 1**: the chat is read-only — all write requests are denied by policy with an explanation (FR-089). **Release 2** (FR-091): every permission-requiring action passes PermissionBroker with rules filtered for `appliesTo ∈ {chat, all}`. Before a chat message's run starts, SpecForge records the base state of touched files lazily: on each approved write request it stores the file's prior content (git: `HEAD`/index blob or working-tree content; non-git: snapshot blob) as `ChatChange.beforeRef`; after the run, actual changes are computed per message. *Revert* restores `beforeRef`. Spec files changed → Draft + impact analysis via the normal indexer. Built-in policy additions: deny story `status` changes and any SpecForge-internal paths except spec content; in non-git mode deny writes while an implementation run is active (and a write-capable chat run holds back implementation starts, FR-116b); overlap warning when the file is in `file_touch` of an active/unmerged story.
**Consequences**: (+) Fast conversational changes with full audit and undo. (−) Code changes bypass the Review state and worktree isolation — labelled "outside Kanban flow" in activity; user's working copy becomes dirty (normal for direct edits). (−) Chat runs do not count toward the concurrency limit but consume provider capacity.

### ADR-017: Deterministic phase-status and next-step engine
**Status**: Accepted (2026-10-13)
**Context**: The dashboard must show the current phase and a recommended next step (FR-080, FR-086) that is reliable, instant and explainable.
**Decision**: Implement phase status and next step as pure domain functions over the indexed project state (artifacts, approvals, impact flags, stories, runs, queue, pending decisions) with a fixed priority list (see domain model NextStep). No AI involvement; the chat may add agent suggestions shown separately. Recomputed on every relevant domain event; pushed to the UI via the dashboard read model.
**Consequences**: (+) Predictable, testable, no cost, < 2 s freshness (NFR-030). (−) Rules must be maintained as workflow evolves.

### ADR-018: Capability gating for limited mode
**Status**: Accepted (2026-10-13)
**Context**: Setup may be skipped (D13); AI functions must then be disabled consistently.
**Decision**: SetupService publishes a `Capabilities` object (`agentAvailable`, `providerConfigured`, `gitAvailable`) after each health check. Application services check capabilities before any AI action and return a typed `CapabilityMissing` error; the UI binds button state and tooltips to the same object. Health check runs at startup, after settings changes and on demand.
On capability loss while runs are active, SpecForge does not stop them: active runs continue and, if the agent errors (e.g. revoked key), fail gracefully as *Failed* with the reason (NFR-017) and remain retryable; new AI actions are blocked immediately and the limited-mode banner explains the cause.
**Consequences**: (+) One source of truth for enabled features; no partial failures deep inside runs; no unnecessary interruption of runs that might still succeed. (−) A run may fail late instead of being stopped early.

### ADR-019: Layered permission rules (global defaults + project rules)
**Status**: Accepted (2026-10-13) — live inheritance (global changes apply to all projects immediately; projects store only overrides and own rules)
**Context**: Setup defines tools accepted without prior approval (D13) for all projects; projects need their own rules (FR-051).
**Decision**: `permission_rule` has `scope` (`global` | `project`). Effective rules for a run = global rules not disabled for the project ∪ project rules, filtered by `appliesTo`; deny beats allow; outside-workspace actions are never rule-decided (ADR-013). Changing a global rule affects all projects immediately; the decision log records which rule (and scope) decided each request.
**Consequences**: (+) Configure once, adjust per project. (−) Users must understand inheritance — the settings UI shows origin per rule.

### ADR-020: Epics as planning artifacts with derived status
**Status**: Accepted (2026-10-13, product owner decision D21)
**Context**: Stories forming one bigger feature need grouping for planning, overview and agent coherence, without introducing a second execution workflow.
**Decision**:
- Epics are Markdown artifacts (`spec/04_user_stories/epics/`); stories reference one epic via front-matter. Epics are indexed like other elements (DB table `epic`).
- Epic status and progress are **derived** from stories (view `v_epic_status`); only the epic review outcome is persisted in the epic file. Epics are never cards, never moved on the board and never executed.
- The board renders swimlanes per epic (default) or flat; the domain's transition rules (FR-021) are unchanged — lanes are a projection.
- Epic dependencies are derived from story dependencies (no separate declaration; display Release 2, FR-097).
- Git: unchanged — one branch per story, merged individually by the user (D4, ADR-010); *Merged* epic status is computed from story merge detection (FR-115).
- *Start epic* (Release 2, FR-098) is a batch of individual human authorisations (FR-022) routed through the Scheduler.
- Epic context is added to story runs by the ContextAssembler; the epic review (Release 2, FR-100) AI completeness check is a `quality_check` run with target epic. Adding a story to an epic whose review outcome is confirmed/skipped clears that outcome; the epic returns to *In progress*.
**Consequences** (ADR-020): (+) Feature-level overview and planning with no new state machine; consistent with existing safety rules. (−) No feature-level integration branch — a partially merged epic can exist on the base branch; users who need feature toggling must handle it in code. (−) Derived status depends on correct story–epic assignment; the quality check reports unassigned stories and uncovered requirements.

### ADR-021: Feature intents as delta artifacts (Release 2)
**Status**: Accepted (2026-10-13, product owner decision D22)
**Context**: Existing projects evolve: new ideas must be integrated without regenerating approved specs, without reopening Done work, and without disturbing in-flight stories.
**Decision**:
- New features are **feature intents** (`spec/01_intent/FI-xxx-<slug>.md`, beside the main intent) created via a guided wizard with an AI `feature_review` run (enhance, overlaps/conflicts, questions; multi-turn via session resume).
- Each feature has its own phase stepper (PhaseStatus per feature) reusing the existing phase loop, quality check and decision review.
- **Impact analysis** = immediate trace-graph traversal + asynchronous `impact` agent run; the user-confirmed impact list scopes all delta generation (ContextAssembler passes only the scoped elements in full, the rest as index).
- Delta generation produces **change sets** (new / modified / deprecated items) stored in DB and applied per accepted item to the Markdown files; IDs are never renumbered; deprecation instead of deletion; every item links to the feature (`introduces` / `changes`).
- **Change-set production**: the delta run writes into a scratch copy of the target spec folder (snapshot via SnapshotStore, the ADR-014 mechanism); SpecForge diffs the result against the current files, splits the diff per element (heading with element ID) into change items (`new` / `modified` / `deprecated`, with patch), restores the folder, and applies only accepted items to the real files (optimistic concurrency per file).
- Lifecycle: a feature intent is *Done* when all stories linked to it (`feature: FI-xxx`) are Done. *Withdrawn* is terminal: open change sets are discarded, already-applied delta changes stay (the user may deprecate them manually), linked not-started stories are flagged for a keep/delete decision.
- Done stories are immutable; affected functionality gets **rework stories** (`reworks:`), whose context includes the original story's run summary and changed files.
- **In-flight protection**: applying a change set first computes affected queued/running/in-review stories (via trace links and `file_touch`) and blocks until the user decides per story. *Apply in corrections* pre-fills correction feedback for stories in Review, and for running stories stores it as pending feedback pre-filled into *Request corrections* when the story reaches Review; the user always triggers the correction (no system-initiated Review → In Progress).
- Ideas live in `spec/01_intent/ideas.md`; baselines are annotated Git tags indexed in DB.
**Consequences**: (+) Focused reviews and full traceability per feature; approved work stays stable. (−) More artifacts and states (feature lifecycle, change sets); concurrent features touching the same elements can produce conflicting change sets — applied with optimistic concurrency (a stale change item must be regenerated).

### ADR-022: TypeScript 6.0.x until the tooling supports TypeScript 7
**Status**: Accepted (2026-10-15, product owner decision)
**Context**: TypeScript 7 is the native (Go) compiler and does not expose the JavaScript compiler API. typescript-eslint (supports TypeScript < 6.1) and dependency-cruiser (TypeScript parsing for the layering rules, ADR-003) depend on that API; with TS 7 linting failed and the layering check found no dependencies (US-004).
**Decision**: Pin `typescript` to `~6.0` for the whole workspace (build, type-check, lint, layering). Re-evaluate quarterly, or when typescript-eslint and dependency-cruiser support TypeScript 7; a mixed setup (TS 7 for builds, TS 6 for tooling) is not used, to avoid two compilers disagreeing.
**Consequences**: (+) Working lint and enforced layering. (−) No speed-up from the native compiler for now; a later migration must re-run the full tooling checks.

### ADR-023: UI styling with design tokens and plain CSS
**Status**: Accepted (2026-11-18, from intent D25)
**Context**: The container table (Level 2) and the technology stack named "Tailwind + Radix UI" for the renderer, but neither was adopted during Release 1; the UI grew as one hand-written stylesheet without tokens, and looks dated (no consistent controls, colours or dark theme). The renderer CSP forbids inline styles (`style-src 'self'` + per-session nonce for CodeMirror). The product owner chose a modern developer-tool look with light and dark themes (D25, `ui_design_concept.md`).
**Decision**: (1) All visual values are **design tokens** (CSS custom properties) in `packages/ui/src/styles/tokens.css`, with dark values under `@media (prefers-color-scheme: dark)`. (2) Styles are **plain static CSS** organised in **cascade layers** (`reset, tokens, base, components, areas, utilities`) with component classes and ARIA/data-attribute states; no CSS-in-JS runtime, no Tailwind. (3) **Radix UI primitives** are used only where behaviour and accessibility matter (dialog, dropdown menu, popover, tooltip); they are styled with the same classes. (4) **Lucide** (`lucide-react`, ISC) is the icon set. (5) The theme preference (*System / Light / Dark*, FR-117) is owned by the **main process**: it is stored in a small preferences file in the user-data directory and applied via Electron `nativeTheme.themeSource` before the window is created, so CSS media queries, native controls and the title bar follow one setting; the renderer changes it over the shell bridge. (6) Guardrails: a check rejects colour/shadow/font-size literals outside the token file; the axe contrast check runs in both themes (NFR-020, NFR-033).
**Consequences**: (+) Existing class-based markup can be migrated area by area; CSP stays strict; no utility-class churn across ~40 components; tokens make both themes and third-party views (CodeMirror, React Flow, logs) consistent. (+) Theme switching needs no re-render logic in React. (−) No ready-made utility vocabulary — component CSS must be written and kept disciplined (layers, naming, lint check). (−) Deviates from the originally named Tailwind; the stack tables are updated accordingly.

### ADR-024: Specification root per project
**Status**: Accepted (2026-11-19, from intent D27)
**Context**: Release 1 placed specifications at a fixed `spec/` folder (literal in watcher, indexer, spec-run write scopes, permission denies, spec commits and UI). Adopting existing repositories (FR-079) collides with folders of the same name, e.g. RSpec tests.
**Decision**: `.specforge/project.yaml` gains `specRoot` (relative path; default `spec`; missing = `spec`). It is chosen during adoption (`spec/`, or `docs/spec/` when `spec/` exists) and fixed afterwards. One domain function (`specLayout(root)`) derives every specification path (phase folders, intent, story files) from the root; artifact paths stay **workspace-relative** in the index, IPC, agent prompts and Git (`docs/spec/02_requirements/fr.md`), so only the prefix is configurable. Watcher, indexer, spec-run write scopes, built-in permission denies and spec commits receive the root of the open project; the UI shows paths relative to the root (`02_requirements/fr.md`). (Refined during US-078: root-relative paths everywhere would have required translations at every boundary — agents, Git and the permission relay all see workspace-relative paths.)
**Consequences**: (+) Any repository can be adopted without moving its files. (+) One place defines the location. (−) A one-time refactoring of the ~26 literal `spec/` uses (Release 2, first wave). (−) Changing the root later would require moving files — out of scope.

### ADR-025: Workflow state outside the rebuildable index
**Status**: Accepted (2026-11-19, product owner decision)
**Context**: The design kept impact flags as columns of the `element` index and the feature-wizard draft in the `feature_intent` index table. Index rows are deleted on every re-index of a file and by *Rebuild index* (ADR-004/005), so flags and drafts would disappear on the next edit; a wizard draft also exists before its feature-intent file does.
**Decision**: Human-relevant workflow state that is not in the workspace files lives in dedicated DB tables that indexing never touches: `impact_flag`, `feature_wizard`, `impact_item`, `change_set` / `change_item`, `in_flight_decision`. They reference elements by ID, not by index row; rows whose IDs vanished are shown as orphaned instead of being deleted silently.
**Consequences**: (+) Flags and drafts survive edits, re-index and rebuild. (−) This state is local to the machine (not in Git) — acceptable for a single-user local app; it is not needed to reconstruct the specifications.

### ADR-026: Per-message baseline for chat changes
**Status**: Accepted (2026-11-19, product owner decision)
**Context**: ADR-016 records a file's prior content when a write request is approved. Approved shell commands (formatters, generators, `sed -i`) change files without a write-tool request, so their prior content would be missing and *Revert* incomplete (NFR-031 requires 100 %).
**Decision**: Before each chat agent turn that may write, SpecForge stores a workspace baseline: in git mode a tree written from a temporary index (`GIT_INDEX_FILE` = temp file, `git add -A`, `git write-tree`; respects `.gitignore`; the user's index and working tree are untouched); in non-git mode an incremental SnapshotStore snapshot (ADR-011). After the turn, the workspace is diffed against the baseline; every changed path becomes a `ChatChange` with `beforeRef` = baseline blob. *Revert* restores selected paths from the baseline (3-way diff if the file changed since). This refines ADR-016; its policy rules are unchanged.
**Consequences**: (+) Complete, tool-independent attribution and undo. (−) Two to three extra Git invocations per write-capable turn (~1 s on Windows); ignored files (e.g. build output) are not tracked — stated in the thread.

### ADR-027: Artifact skills resolved and injected by SpecForge
**Status**: Accepted (2026-11-29, implements intent D29)
**Context**: Conventions for generated artifacts are built into the prompts (`targetGuidance`, the context assembler's system append); users cannot adapt them per project, and implementation runs have no definition of done. Claude Code's native skills and settings are loaded only through the agent's setting sources, which stay disabled because project settings could pre-approve tools and bypass the relay (spike S1, ADR-013).
**Decision**: Base skills are Markdown files with front-matter bundled as application resources (package `@specforge/skills`, one `SKILL.md` per artifact type, versioned with SpecForge). Project skills live in `.specforge/skills/<name>/SKILL.md` (Claude skill format: `name`, `description` + SpecForge fields `artifact`, `mode`, `requiredSections`, `requiredFields`, `keyPoints`, `dod`, `checks`; zod-validated). A `SkillResolver` in the application layer produces the effective skill: `extend` appends the project body under "Project rules" and unions list fields, `replace` uses the project skill alone; invalid project skills fall back to the base skill with a reported issue. The ContextAssembler and the spec-run prompt builder take the effective skill instead of built-in conventions; spec validation adds the skill's required sections/fields. The run stores `run_skill` rows (artifact, source, mode, SHA-256 of the effective text, base version). The adapter keeps `settingSources: []`; `.claude/skills` is only read by the import (copy with preview).
**Alternatives**: Enable the agent's project setting source so Claude Code loads skills natively (rejected: re-opens the relay bypass); store skills in the database (rejected: not versioned with the repository, not shareable).
**Consequences**: (+) One mechanism for all artifact standards, adaptable per project, reproducible via hashes. (+) Permissions unaffected (NFR-034). (−) Base skill changes alter prompts across projects — mitigated by recording the base version per run and release notes. (−) Prompt size grows by the skill text (counted in the context budget).

### ADR-028: Definition of done with confirmed check commands
**Status**: Accepted (2026-11-29, implements intent D30)
**Context**: The structured result (ADR-008) carries the agent's own claims about tests and coverage. Commands defined in a repository are untrusted input when a project is cloned.
**Decision**: (1) The implementation skill's `dod` items are part of the prompt; the result schema gains `dod: [{id, status, note}]`; missing items become `not_reported`. (2) After the agent completes, ExecutionService calls `CheckRunner` before the story moves to Review (story sub-state `checking`, slot held): every declared check runs with `execFile`/`spawn` and an argument array (no shell), cwd = the run's worktree or snapshot workspace, environment = the agent environment without provider secrets, per-check timeout (default 600 s), process-tree kill on timeout (ProcessRegistry), output redacted and stored in the run log store. Passed = exit code 0 and, if declared, the pass condition (`pattern` with one numeric capture group compared with `min`/`max`). (3) Checks run only if the project's `check_confirmation.fingerprint` equals SHA-256 of the normalised declared list; otherwise every check is stored as `awaiting_confirmation`. The confirmation is machine-local (DB), so clones never arrive confirmed. *Run checks now* after confirming re-runs them in the same execution space while the story is in Review.
**Alternatives**: Let the agent run the commands (rejected: evidence would again be the agent's claim); hard gate on failure (rejected by D30: the human decides).
**Consequences**: (+) Deterministic evidence in the review. (−) Longer time to Review; checks occupy the run slot. (−) Checks need the project's toolchain on the machine — failures to start are reported as `error`, not as failed checks.

### ADR-029: Intent workshop as resumable workshop runs
**Status**: Accepted (2026-11-29, implements intent D28)
**Context**: The workshop is a long, multi-turn dialogue that updates one file and must survive pauses and restarts (FR-118–FR-121); the chat (ADR-016/026) and the feature wizard (ADR-025) already provide resumable sessions and per-turn baselines.
**Decision**: Each agent turn is a `workshop` run resuming the session's agent session (D5). Write permission is restricted by PermissionPolicy to the intent file; requests are relayed (an *Always allow for this workshop* rule scoped to the file is offered). Before each turn SpecForge stores a baseline of the intent file (git: blob via temporary index as in ADR-026; non-git: SnapshotStore blob); *Undo last update* restores it (3-way if edited since). The agent ends each turn with a fenced `specforge-workshop` JSON block `{question: {text, keyPointId, why, suggestions[]}, coverage: [{keyPointId, state}], changedSections[], proposeFinish}` validated with zod; an invalid block keeps the previous coverage and shows the raw answer. Session state (`workshop_session`, `workshop_turn`) is workflow state outside the rebuildable index (ADR-025). If the agent session cannot be resumed, a new session starts with the stored summary + current file. Workshop runs are spec runs (outside the concurrency limit) and follow the non-git writer rule (FR-116b).
**Alternatives**: A chat mode (rejected in D28: no coverage or structure); a form wizard (rejected in D28: less brainstorming).
**Consequences**: (+) Reuses relay, baselines, resume and validation. (−) One agent turn per answer (latency of a session resume, typically seconds).

### ADR-030: Guided provider setup without key creation
**Status**: Accepted (2026-11-29, implements intent D31)
**Context**: Anthropic's Admin API cannot create API keys (CON-016); SpecForge never calls model APIs itself (CON-004).
**Decision**: The provider step opens fixed, allow-listed Console URLs through main (`shell.openExternal`, https only, constant list). Verification uses the existing `connection_test` run through the agent; the adapter maps the runtime's error output to `invalid_key` / `no_credit` / `rate_limited` / `network` / `runtime_error` with explanations. Cloud credential detection checks presence only — environment variables (names, not values), `~/.aws/config` profile names, the gcloud application-default credentials file, an `az` executable — and never reads or stores secret values. Spike S4 (`docs/spikes/S4-console-oauth.md`) found that a Console OAuth login is only permitted through the user's own Claude Code and that its token would live outside the OS credential store; it is not adopted (D33), so there is no OAuth code.
**Consequences**: (+) No new network code in SpecForge (NFR-009 unchanged). (−) Error classification depends on the runtime's messages — unknown errors fall back to the raw (redacted) message.

### ADR-031: Staged startup with an in-page splash screen
**Status**: Accepted (2026-12-02, implements intent D35)
**Context**: Measurements (D35) show about 5 s of process start outside SpecForge's control on some Windows machines. Within SpecForge, the core reports ready only after loading all modules, checking the environment and reopening the last project (3.3–4.1 s). Meanwhile the window is empty. A separate splash window does not help: its renderer process starts as late as the main window's.
**Decision**:
1. **Splash in the page**: static markup in `index.html` and its own stylesheet `splash.css` (CSP `style-src 'self'` — no inline styles), rendered before the renderer bundle runs. Pure CSS/SVG animation, theme and `prefers-reduced-motion` aware. The React app mounts into `#root`, and the splash fades out once the first screen marks itself interactive.
2. **Start steps**: the core posts `{ type: 'startup', step, state }` on its parent port; main relays it on the existing core-status channel of the preload; the renderer updates the step list. Main sets indeterminate taskbar/dock progress (`BrowserWindow.setProgressBar`) until the renderer reports interactive.
3. **Core ready early**: `ready` = database open and IPC served. The environment check and reopening the last project run afterwards and publish `capabilities.changed` / `project.changed` and the start steps. The shell state tells the renderer that a reopen is in progress, so the splash stays until it completes.
4. **Fast reopen**: index reconciliation skips files whose size and modification time match the index; the file watcher, merge detection and other Git work start after the first screen is interactive. Capabilities from the last start are shown at once (marked as unverified) and re-checked in the background.
5. **Less to load**: the core imports adapters and rarely used services on demand. The renderer bundle is split by area (`React.lazy`): CodeMirror, React Flow/dagre and dnd-kit are not in the start chunk.
**Consequences**: (+) feedback from the first frame; SpecForge's own start share is bounded by NFR-036. (−) More start states (reopen in progress, cached capabilities) for the UI and the tests: end-to-end tests wait for the reopened project explicitly instead of relying on `ready`.

### ADR-032: Project pipeline model and storage
**Status**: Accepted (2026-12-08, implements intent D36 and D40)
**Context**: The story lifecycle is a fixed five-state machine (`packages/domain/src/story/state-machine.ts`), and every story start runs the implementation skill. D36 asks for project-specific work stages and transitions with one skill per transition, without weakening the product rules: humans start work and accept *Done*, and agents never move stories (NFR-037). D40 requires a ready-to-use default without configuration and unchanged behaviour for existing projects.
**Decision**:
1. **File**: the pipeline is `.specforge/pipeline.yaml` (`version: 1`, `stages: [{id, name, description?, skill, gate: human|auto, writeScope: none|code, maxDurationS?}]`, data model §1.8). It lives in the repository, versioned and shared like project skills (ADR-027). The existing built-in deny on `.specforge/**` write-protects it for every agent run. A missing file means the **default pipeline** (design → build → test) for projects whose `project.yaml` carries `createdWith` ≥ the R4 version, and the **Classic pipeline** (one stage `in_progress`, skill `implementation`, gate human) otherwise. *Apply template* writes the file.
2. **Domain**: `Pipeline`, `Stage`, `validatePipeline(pipeline, skills)` and `pipelineTransitions(pipeline)` are pure functions in `@specforge/domain`. Validation checks 1–8 stages, unique kebab-case ids that are not a fixed state, existing stage skills (artifact `stage` or `implementation`), a `human` gate on the first stage (an `auto` first gate is an error), and only the enumerated gates and write scopes. The state machine is generalised: a position is `status/subState` plus `stageId`. `status` keeps its five values (`in_progress` = in any work stage), so story files, the index and tools stay compatible. The new commands `moveToStage` (human), `advanceStage` (system, automatic gate), `continueAnyway` (human override), `returnToStage` (human, from Review) and `backToReady` (human) are checked against the pinned stage list. The sub-state `awaiting_answer` is added; it is entered from `running` and pauses timers like `awaiting_permission`.
3. **Story file**: `stage: <id>` in the front matter while `status` is `in_progress`. Only SpecForge writes it (like `status`); it is indexed into `story.stage_id`.
4. **Pass pinning**: leaving *Ready* creates a `pipeline_pass` row with the stage list and the pipeline hash. That story's transitions are evaluated against the pinned stage ids and order until the pass ends (Review or Ready). Saving a pipeline that removes or reorders stages holding stories is refused (FR-145). A stage's skill, gate and write scope are read when its run launches, so changes apply from that stage's next run.
5. **Cache and watcher**: on every change of the file (file watcher) PipelineService parses it into `project_pipeline` (hash, json, valid, issues). An invalid file keeps the last valid pipeline in force and blocks new stage starts with the issues (FR-137).
**Alternatives**:
- Store the pipeline in the database. Rejected: not versioned with the repository, not shareable (D36).
- Unify the spec phases and the board in one pipeline. Rejected by the product owner: a much larger change of the stepper, the next-step engine and the feature workflow; the spec phases stay as they are.
- Freely definable states including Backlog, Ready, Review and Done. Rejected: these fixed anchors carry the human authorisation and approval rules.
- A new `status` value per stage in the story files. Rejected: breaks existing files and tools; `stage` is an additional field instead.
**Consequences**:
- (+) One model for the Classic, default and custom pipelines; the product rules stay in the domain and are property-tested.
- (+) Existing projects are unchanged.
- (−) Every board, scheduler and review path becomes stage-aware.
- (−) A pipeline file edited outside SpecForge can become invalid; the last valid pipeline stays in force until it is fixed.

### ADR-033: Stage runs on one execution space with handover
**Status**: Accepted (2026-12-08, implements intent D37)
**Context**: A story passes several stages, each driven by a different skill. Every AI decision must be attributable to the skill that drove it (D39), but each stage builds on the work of the earlier ones. Each Git operation costs about 0.3–0.5 s on Windows.
**Decision**:
1. **One execution space per story pass**: the first stage run prepares the worktree and branch (stacked bases as in ADR-010) or the non-git snapshot (ADR-011). Later stage runs reference it via `execution_space.shared_with_run`, as correction runs do today.
2. **Fresh session per stage**: each stage run is a separate run (kind `implement`, `run.stage_id`, `run.pass_id`, `run.stage_seq`) with a new agent session. The ContextAssembler adds a **handover** from the completed earlier stages of the pass: result summary, plan, decisions, answered questions, assumptions with their confirmation state, and diff statistics. The handover counts towards the context budget. Over budget, the oldest entries are cut to their summaries; the current stage skill is never cut.
3. **Commit per stage**: after a completed stage with changes, ExecutionSpaceManager commits them on the story branch with `git add -A` and `git commit -m "<story id> <stage name>: <summary>"` (two Git calls, the user's identity; fallback `SpecForge <specforge@localhost>`, passed per command with `-c`). In non-git mode a snapshot marks the stage boundary instead. Per-stage diffs are the commit ranges or snapshot pairs.
4. **Write scope**: `code` = the implementation write rules (built-in deny on the specification root and `.specforge/**`). `none` = PermissionPolicy denies, without a prompt, every tool except the read-only tools (Read, Glob, Grep, LS) and the question tool. After the run the diff must be empty; otherwise the stage fails with `write_scope_violation` and the changes are restored.
5. **Slots**: stage runs are implementation-type runs (FR-027). An automatic next stage is launched, with priority 0, in the same Scheduler evaluation that frees the previous run's slot, so the slot is effectively kept.
6. **Corrections**: *Return to stage* resumes the chosen stage's last session when the adapter can resume it (D5); otherwise it starts a fresh session with the feedback and the previous summary. The later stages then run again in order, according to their gates.
**Alternatives**:
- One continuous agent session across all stages. Rejected by the product owner: the context grows, and decisions are not attributable to one skill.
- A stacked branch per stage. Rejected: many branches and Git calls.
**Consequences**:
- (+) Each run is attributable to one skill, and each stage has its own diff; the existing worktree, resume and slot mechanics are reused.
- (−) Each stage starts a new agent session, which costs start-up time per stage.
- (−) The handover must be good enough to replace the agent's memory.

### ADR-034: Question relay for agent questions
**Status**: Accepted (2026-12-08, implements intent D38)
**Context**: Agents need answers from the user during runs. Today Claude Code's question tool reaches `canUseTool` like any other tool and is shown as a permission prompt. *Allow* returns the input unchanged, so the answer never reaches the agent. Spec runs can only write open questions into artifacts, and implementation runs can only list open issues at the end.
**Decision**:
1. **Port**: `RunHooks.onQuestion(QuestionAsk) → Promise<QuestionAnswer[]>` beside `onPermission`, with QuestionAsk = `[{text, why?, ruleIds[], options[{id, label, tradeoffs?}], recommendedOptionId, allowOwn}]`.
2. **Claude Code**: in `canUseTool`, `toolName === 'AskUserQuestion'` is routed to `hooks.onQuestion` instead of `onPermission`, and these calls always block.
   - The SDK options become the question's options. The recommendation is the option marked `(Recommended)`, else the first option.
   - The stage skills instruct the agent to follow this convention and to end the question with a line `Why: … [IMP-3]`. SpecForge parses that line, best-effort, into `why` and `ruleIds`.
   - The answers go back as `{behavior: 'allow', updatedInput: {...input, answers: {<question text>: <label or own text>}}}`.
3. **Fallback**: adapters without a question tool, and the MockAdapter, end the agent turn with a fenced `specforge-question` JSON block. ExecutionService keeps the run in `awaiting_answer` (slot held) and resumes the session with the answers as the next prompt.
4. **Non-blocking questions** never wait: the agent reports them as `assumptions` in the structured result, and may emit them early as progress lines so they show up live. QuestionBroker stores them as `agent_question` rows with status `assumed`.
5. **QuestionBroker** (application service):
   - It stores every question (`agent_question`, redacted).
   - It groups a run's questions raised within 3 s, or before the user opens them, under one `batch_id`.
   - It sets the run and the story sub-state to `awaiting_answer`; timers pause as for `awaiting_approval` (FR-042).
   - It publishes `questions.updated`, and NotificationHub raises one OS notification per batch.
   - Answers (`questions.answer`, `questions.answerAllRecommended`) resolve the pending promise. Questions have no timeout.
6. **Restart**: open blocking questions stay `open` on the interrupted run (D8 recovery) and appear in the pending queue as *answer to resume*. `run.resume` waits until they are answered, then resumes the agent session with the answers as its prompt.
7. **Scope**: all runs except the chat, which asks within its conversation.
**Alternatives**:
- Always blocking. Rejected by the product owner: runs wait while the user is away.
- Never blocking. Rejected: rework when a guess is wrong.
- Keep showing questions as permission prompts. Rejected: no answer path, no options, no recommendation.
**Consequences**:
- (+) One question model for every run kind, with a single keyboard-first card.
- (+) An agent answer can never be mistaken for a human one: only `questions.answer` from the UI resolves a question (NFR-037).
- (−) The best-effort mapping of `why` and rule ids depends on the agent following the skill's convention; missing parts are shown as *no reason given*.

### ADR-035: Skill rules and decision log in the structured result
**Status**: Accepted (2026-12-08, implements intent D39)
**Context**: The user must be able to understand each AI decision as following the skill definitions. The DoD items (ADR-028) already show that front-matter lists with ids work for reporting against a skill.
**Decision**:
1. **Rules**: skills declare `rules: [{id, text}]` in the front matter; ids are unique within the effective skill. The SkillResolver merges rules like DoD items: an `extend` project skill keeps the base rules, adds its own, and replaces a base rule that has the same id.
2. **Prompt**: the rules are rendered with their ids, and the agent is instructed to cite them.
3. **Result schema**: gains `decisions: [{text, rules: [id], rationale, deviation?: boolean, deviationReason?}]`, `assumptions: [{question, chosen, rationale, rules: [id]}]` and `plan?: string`.
4. **Validation and storage**: ResultParser validates the ids against the run's effective skill and stores unknown ids per decision (`run_decision.unknown_rule_ids`). `run_skill.rules_json` keeps a snapshot of the rule ids and texts of the version used, so the decision log still shows the original rule text after later skill edits (NFR-040). A missing decision list is stored as an empty list and shown as *no decisions reported*.
**Alternatives**:
- Free-text rationale only. Rejected by the product owner: no at-a-glance link to the rules.
- An additional AI audit run per stage. Rejected: doubles agent time and cost; deterministic evidence stays with the check commands.
**Consequences**:
- (+) Decisions are grouped by rule, and deviations are visible.
- (−) The decision log rests on the agent's report: it shows what the agent says it followed, not a verification. The review shows it next to the deterministic checks.

### ADR-036: Base skills adopted from SpecForge's own skills
**Status**: Accepted (2026-12-08, implements intent D41)
**Context**: The shipped base skills (`packages/skills/skills/*/SKILL.md`, 11–40 lines) are short. SpecForge itself is built with richer skills in `.claude/skills/`: generate-requirements, generate-design, generate-userstories, implement-userstories and generate-startscript. These assume fixed `spec/` paths, several stories per invocation and interactive questions, and they write to `spec/**` and set stories to done.
**Decision**:
1. **SpecForge edition**: the base skills for requirements, design, stories and implementation are rewritten from those skills:
   - `{{specRoot}}` / `{{folders.*}}` placeholders instead of fixed paths;
   - one story per implementation run;
   - no writes to the specification root or `.specforge/**`, and no status changes;
   - questions via ADR-034 and rules via ADR-035;
   - DoD items and commented check-command templates in the front matter.
2. **Stage skills**:
   - `design-story` (new, artifact `stage`, write-scope hint `none`): returns its plan in `plan` and asks blocking questions for unclear acceptance criteria.
   - `test` (new, artifact `stage`): verifies every acceptance criterion by a test, runs regression and coverage, and may change tests and fix defects.
   - `implementation`: the base skill is the *Build* stage skill (strict TDD, coverage ≥ 75 % for changed code).
3. **Not shipped**: `generate-startscript` has no artifact type.
4. **Packaging and guard**: the skills stay in `@specforge/skills` (generated module, `pnpm gen:skills`). A tooling test rejects literal `spec/` paths and status-change instructions in base skills.
5. **Version**: the base skill version is raised; `extend` project skills receive the new base content, and `run_skill.base_version` records it. `.claude/skills/` of the SpecForge repository remains the developers' own workflow and is not read by the product.
**Alternatives**:
- Keep the short base skills and ship the adapted ones as an optional pack. Rejected by the product owner: a weaker zero-configuration start.
- Ship the repository skills verbatim. Rejected: they conflict with the built-in denies and the human-only Done rule.
**Consequences**:
- (+) The default pipeline works with proven, opinionated skills.
- (−) Prompts of existing projects change with the new base version. The version is recorded per run, and the release notes list the change.

### ADR-037: Specification mapping and write-back in the file's own format
**Status**: Accepted (2026-12-15, implements intent D43)
**Context**: Repositories specified with other tools — notably the Claude Code skills SpecForge itself was built with — keep a `spec/` folder with the same sub-folders but without SpecForge's front matter: stories have `id`, `title`, `status` (`ready for development`, `blocked`, …), `size` and a free `epic` name, no `kind` / `approval`; the intent has no front matter; dependencies and blockers are Markdown sections. The indexer (ADR-004) took the kind only from `kind:`, rejected unknown status values, and adoption refused a non-empty specification folder (UC-030 1b). Such projects could not be brought under SpecForge, and converting their files would break the skills that still use them.
**Decision**:
1. **Mapping file** `.specforge/mapping.yaml` (data model 1.9), validated by a pure domain `validateMapping`; missing = front matter only (kinds from `kind:`), so existing projects behave as before; the standard layout is the pre-fill of a new mapping. It holds ordered `pattern → kind` rules, supporting-file patterns, `storyStatus` (foreign value → board status, optionally `blocked`), an optional `write` reverse override, the dependency/blocker section headings, `approvalDefaults` per kind and `epicFiles`.
2. **Indexer** (`parseArtifact` gains a mapping context): explicit `kind:` > first matching pattern > `other`; files without front matter are parsed; story `title` falls back to the first `#` heading; the status runs through `storyStatus` (unknown → Backlog + issue); `blocked` comes from the mapping or the own-format key `blocked:`, its reason from the blocker section; the dependencies section is parsed only when `depends_on` is absent; a non-id `epic:` becomes `epic_name`; `approval` absent → `approvalDefaults[kind]`. A changed mapping hash re-indexes the project.
3. **Import mode in the adopt dialog** (UC-060): a non-empty specification folder with Markdown files is accepted; the dialog previews the mapping against the real files (core query `mapping.preview`) and writes only `.specforge/project.yaml` + `mapping.yaml` (`projects.import`).
4. **Write-back**: all front-matter writes of SpecForge (status, stage, blocked, approval) go through one **minimal front-matter editor** that replaces or inserts a single key line and preserves every other byte (line endings, comments, order, body); the value comes from the reverse status mapping. Own-format keys (`specforge`, `kind`) are never added to imported files.
5. **Blocked marker** is a domain rule of the board state machine: `moveTo ready` is refused with the reason while `blocked`; *Clear blocked* is a human command that writes the cleared state back (own value of `backlog` via the reverse mapping, or removes `blocked:`).
6. **Epic names** are swimlanes keyed by name; *Create epic files* runs as a SpecForge-authored specification change (reviewable, FR-072) and records `epicFiles` instead of rewriting stories.
7. **Amendment (2026-12-16, intent D44)**: (a) the import pre-fills the `write` value per column from the files, else from status values **declared** in the project's Claude skills or supporting files (pure `declaredStatusValues` over the text), else SpecForge's own word; `validateMapping` refuses a `write` value that does not read back into its column; (b) the indexer classifies blocker lines (pure `blockerLines`): lines that only wait for stories are dropped from the reason, a story with none left is not blocked; reasons with several lines are stored newline-separated; (c) *Clear blocked* may remove the blocker section through the same minimal editor (`removeSection`, heading through the line before the next heading of the same or a higher level) — only on the user's explicit choice; (d) `projects.import` takes `pipeline: classic | default`; Classic writes the Classic template to `.specforge/pipeline.yaml`.
8. **Amendment (2026-12-16, intent D45)**: (a) `stories.blockerSection` also returns the Backlog value and whether the project owns it (`ownBacklogValue`); `stories.clearBlocked {then: 'ready'}` performs Backlog → Ready in the same write; (b) the story content hash skips the blocker section; (c) after writing an imported story's status, `BoardService` applies the pure `updateIndexTables` (application) to the supporting files containing the story id — status cell when it held the old value, *Status / Count* rows — with the same atomic write and expected hash; (d) `currentPhase` / `phaseAction` skip not-started phases when a later phase has artifacts.
9. **Amendment (2026-12-16, intent D46)**: (a) `BoardService.clearOptions` counts a story as an own Backlog value only when its written value (`story.status_value`, now on the board rows) maps to Backlog without the Blocked marker — dependency waits do not; (b) `reverseStatus` falls back to the board word in the project's spelling (space / hyphen / underscore, from the mapping's status and write values) and `mapStoryStatus` reads every spelling of a board word back; the import keeps differently spelled board words as mapping entries; (c) `updateIndexTables(…, {vocabulary})` removes a two-column *Status / Count* row that drops to 0 when `isProjectStatusValue` (domain) does not know its value; (d) the `branch:` key written while an imported story is worked on stays (merge detection reads it from the index).
10. **Amendment (2026-12-16, intent D47)**: (a) `SpecCommits.runBase` (git adapter; one `git status --porcelain=v2 --untracked-files=all`) reports the branch, specification files never committed, new or changed `.claude/skills/` files, code changes and the paths *Commit specification* takes; query `specCommit.runBase` (null outside git mode), `specCommit.commit` also accepts `.claude/skills/**`; `RunBaseNotice` on the board and in the import summary; (b) `ExecutionService` commits a completed non-stage run's changes through the existing `commitStage` port (`<story>: Implementation` / `Corrections`) — the branch named by the merge instructions then holds the work and merge detection no longer sees an empty branch as merged; (c) domain `settledStoryWaits`, `BoardService.moveOptions` (query `stories.moveOptions`) and `board.move {removeBlockerSection}` (one write with `removeSection`); (d) `updateIndexTables` inserts and removes value-only rows in wider *Status / Count* tables.
**Alternatives**:
- Convert all files to SpecForge's format at import. Rejected by the product owner (D43 (5)): it changes every file and breaks the project's own skills.
- Read-only import with the board state only in the database. Rejected: the workspace must stay the source of truth (D2, ADR-004).
- Fixed layout convention without a mapping. Rejected by the product owner (D43 (2)): layouts and status vocabularies differ between teams.
**Consequences**:
- (+) Repositories built with the Claude skills workflow can be adopted without a single file change, and their skills keep working.
- (+) The same minimal editor makes SpecForge's own front-matter writes smaller (fewer diffs).
- (−) A second source of interpretation (the mapping) — the import preview, the settings preview and index issues make its effect visible.
- (−) Reverse mapping is lossy when several foreign values map to one column; `write` lets the user pick the value.

### ADR-038: Story details in the board drawer
**Status**: Accepted (2026-12-17, implements intent D48)
**Context**: The board's story drawer showed status, dependencies, review and trace, but not the story itself; reading or changing a story meant leaving the board for the Specifications area, whose editor works on whole files. D48 asks for a JIRA-style drawer that shows the story's content, edits it per section, and offers AI refinement, review, split and chat — without weakening the rules that only humans approve and move stories, that Done stories are immutable and that ids are never reused.
**Decision**:
1. **Sections, not files**: a pure domain `storySections(markdown)` splits a story body at its headings (ids derived from heading text and position, stable across edits of other sections); `replaceSection(markdown, id, body)` and the title edit change only the lines of one section and keep line endings and every other byte — the same minimal-edit principle as ADR-037's front-matter editor, so imported stories stay in their own format. Core command `stories.saveSection` with the expected file hash; the conflict dialog of FR-012 handles concurrent edits.
2. **Editability is a domain rule** (`editability(state)`): Backlog and Ready only; the UI shows the reason the core returns.
3. **Ready guard in *Keep***: AI changes still make an artifact Draft (FR-014). Because Ready requires approval, `specs.keep` refuses a change to a Ready story unless the caller confirms `backToBacklog`, and then writes Draft and the Backlog status in one front-matter write as a human transition — no Draft story is ever in Ready.
4. **Split is a read-only spec run**: the agent never writes files; it returns the parts in the structured result (`split`), and *Keep* lets SpecForge assign ids (next free, never reused), write the part files, `split_from`, the original's `superseded_by` and the dependents' `depends_on` in one change. The original stays as a file (ids stable, trace intact) and the indexer keeps superseded stories off the board.
5. **Chat context**: a thread may carry attached files (`chat_thread.context_paths`); *Ask in chat* creates such a thread and sends nothing by itself.
6. **UI**: the drawer becomes a resizable `StoryView` component (drawer and full view share it) with tabs; width in `localStorage`; AI actions reuse `ArtifactAiPanel` logic (refine, quality findings) and the *Review changes* dialog.
**Alternatives**:
- Edit the whole file in the drawer (existing `ArtifactEditor`). Rejected by the product owner (D48 (2)): less JIRA-like; front matter and all sections at once.
- A structured form (title, ACs as list items). Rejected: imported stories use their own section names, and the form would need a mapping per project.
- Let the split agent write the new files. Rejected: ids would be chosen by the agent and could collide; SpecForge must own id assignment and the dependents' rewrite.
- Delete or reuse the original on split. Rejected by the product owner (D48 (6)): ids are never reused and trace links must stay valid.
**Consequences**:
- (+) Stories can be read and corrected where they are planned; diffs stay one section wide.
- (+) The approval invariant (Ready ⇒ approved) holds for AI changes without a new state.
- (−) Section ids depend on headings; renaming a heading in another editor while a section is open is reported as a conflict.
- (−) A split writes several files at once; the change is all-or-nothing and shown in full before *Keep*.

### ADR-039: Rendered Markdown editing with Milkdown and block-level splice
**Status**: Accepted (2026-12-17, implements intent D49; confirmed by spike S5, `docs/spikes/S5-milkdown.md`, US-214)
**Context**: The artifact editor shows CodeMirror source and a `react-markdown` preview side by side, which halves the space for reading. D49 asks for a rendered view that is edited directly, with a *Source* tab at the bottom. Rendered (WYSIWYG) editors keep a document model and serialise it back to Markdown, which normalises formatting — at odds with NFR-041 (import fidelity) and the minimal-diff principle of ADR-037 / ADR-038.
**Decision**:
1. **Milkdown** 7 as individual packages (`@milkdown/core`, `ctx`, `prose`, `transformer`, `utils`, `preset-commonmark`, `preset-gfm`, `plugin-history`, `plugin-listener`, `plugin-clipboard`; MIT; ProseMirror + remark underneath) is the rendered editor, loaded as a lazy chunk (≈ 148 KB gzip, S5). `@milkdown/kit` / `@milkdown/crepe` are not used — they pull in Vue through `@milkdown/components` — and neither is `@milkdown/react`: a React effect mounts `Editor.make()` on a ref. SpecForge styles the ProseMirror nodes with token CSS.
2. **CodeMirror stays the source view**; both views share one in-memory text. Switching to *Source* serialises the rendered document through the splice (3); switching to *Rendered* parses the current text.
3. **Block-level splice** (pure, `packages/ui/src/markdown/block-splice.ts`): the original text is parsed with remark (`mdast` with positions); the edited document's top-level blocks are serialised individually; blocks are aligned with the original's (LCS over a normalised block fingerprint); unchanged blocks are copied from the original byte range, changed or new blocks are written with the file's line ending, deleted blocks are cut with their separating blank line; front matter and the text between unchanged blocks are copied verbatim. A save without edits is a no-op by construction.
4. **Protected source blocks**: a remark plugin marks top-level nodes the GFM schema cannot round-trip (`html`, `definition`, `footnoteDefinition`, unknown syntax, and any block whose re-serialisation does not parse to the same `mdast`) as a custom Milkdown node holding the raw text; it renders as a monospace block and serialises its text unchanged.
5. **Front matter** is split off before Milkdown sees the text and shown as a read-only properties bar (parsed with the existing YAML reader); only the *Source* view edits it.
6. **CSP**: unchanged — Milkdown and ProseMirror insert no `<style>` elements and set styles only through the CSSOM (`element.style.cssText`), which `style-src 'self'` allows (S5); no nonce is needed.
**Alternatives**:
- CodeMirror 6 live preview (decorations hide Markdown syntax; byte-exact by construction, no new framework). Proposed as the recommendation; the product owner chose Milkdown for a true rendered editing experience (D49), with the splice keeping the fidelity.
- TipTap with `tiptap-markdown`. Rejected: Markdown only through a community extension; some extensions are commercial.
- Normalise whole files on save. Rejected by the product owner (D49 (3)): large diffs, imported files change format.
**Consequences**:
- (+) Documents use the full width; checklists, tables and headings are edited where they are read.
- (+) Diffs stay one block wide; imported files keep their bullets, line endings and table layout.
- (−) A second editor framework (ProseMirror) and a larger lazy chunk; licence review and THIRD_PARTY_NOTICES updated.
- (−) The splice is block-granular: a changed block is written in Milkdown's style (e.g. `*` bullets inside an edited list may become `-`); mitigated by configuring remark-stringify options from the file's predominant style (bullet, emphasis marker, fence).

### ADR-040: Formatting toolbar, project images and element lookup
**Status**: Accepted (2026-12-20, implements intent D51)
**Context**: The rendered editor (ADR-039) offers Markdown shortcuts but no visible formatting controls. D51 asks for a toolbar in both views, table tools, images copied into the repository, section tools and element IDs. The renderer is sandboxed (no file access) and its CSP allows images only from `'self'` and `data:`.
**Decision**:
1. **One command layer** (`packages/ui/src/markdown/format-commands.ts`): each toolbar action is defined once with an id, Lucide icon, label, shortcut and two implementations — a ProseMirror command for *Rendered* (Milkdown's commonmark/GFM commands, `@milkdown/prose/tables` for tables) and a pure text transform for *Source* (CodeMirror transaction: wrap selection, prefix lines, insert table skeleton). `isActive` / `isEnabled` per view drive the button state. The toolbar is a `role="toolbar"` with roving tabindex; Radix `Tooltip` shows *Label (Shortcut)*.
2. **Images**: the renderer reads the chosen, pasted or dropped file with the File API (no path crosses the process boundary) and sends the bytes to the core (`specs.addAsset`, ≤ 10 MB, image MIME types and magic bytes checked). The core writes `<spec root>/assets/<name>` (name sanitised, numeric suffix on clash) through the ArtifactStore and returns the path relative to the document. To display project images the rendered view asks the core (`specs.asset {projectId, path}`) for a `data:` URL — only for image files inside the workspace, size-limited, cached per session; the CSP stays unchanged. Images are not indexed as artifacts.
3. **Sections**: the required sections of the effective skill per kind come from `SkillService` (`skills.sections {projectId, kind}`); moving / deleting a section is a pure transform on the document (`domain` section boundaries as in `storySections`), applied as one editor transaction (undoable).
4. **Element IDs**: `elements.search {projectId, query, limit}` uses the index's element table (FTS5 over id and title); `elements.nextId {projectId, prefix}` returns the highest number of that prefix across all artifacts (deprecated elements included) plus one; `AC-n` is computed locally from the open story.
**Alternatives**:
- Milkdown's Crepe editor (ready-made toolbar, slash menu, block handle). Rejected: brings its own styling and icon set that bypass the design tokens and CSP rules, and no Source-view support.
- A custom `specforge-asset://` protocol in main for images. Rejected for now: needs a privileged scheme and a CSP change; data URLs from the core cover documents of specification size.
- Paragraph alignment via HTML. Rejected by the product owner (D51): not Markdown, becomes protected source blocks.
**Consequences**:
- (+) Formatting is discoverable; both views behave the same; the splice (ADR-039) still writes only changed blocks.
- (+) Images live next to the specification under version control.
- (−) Data URLs make large images expensive to show (limited to 10 MB per file; images load lazily).
- (−) Every toolbar action needs two implementations (rendered and source) and tests for both.

### ADR-041: Tabbed layouts, decision register and element navigation
**Status**: Accepted (2026-12-21, implements intent D53)
**Context**: The Specifications area spends 16 rem on an artifact list and 22 rem on an assistance panel, leaving the Markdown editor narrow at common window sizes; Settings is one long page; the chat and the setup wizard use side lists too. Architecture decisions (ADRs, intent decisions) are spread across large design files and only proposed ADRs surface (decision review, US-111).
**Decision**:
1. **Tabs for choosing, rails for assisting**: a shared `AreaTabs` component (WAI-ARIA tablist, automatic activation, lazy panels) for Specifications (one tab per specification type, files as chips or a searchable picker), Settings (one tab per section, fragment-addressed) and the setup wizard (stepper). Assisting panels (quality/refine/trace, chat threads) collapse to a 48 px rail; their state is per user in `localStorage`, the chosen tab/file per project.
2. **Decision register from the index**: the indexer records for every element its heading line and, for ADRs and intent decisions, a parsed status (`element.decision_status`, `element.line`, migration 53); intent decisions `Dn` (rows of the intent's decisions table) become elements of type `decision`. `decisions.register` is a single indexed query — no file reads, no agent. Proposed ADRs keep feeding the decision review (FR-083), which remains the only place that changes an ADR's status by decision.
3. **New ADR as an unsaved edit**: the core computes the next ADR number (as `elements.nextId`) and returns the file text with the template inserted (pure domain `insertAdr`); the renderer shows it in the editor unsaved, so the user writes the content and saves (or discards) through the normal save with its conflict check — no write without the user.
4. **Element navigation**: *Go to element* (Ctrl/Cmd+P) and the register open elements through one renderer route `openElement({id, path, line})` → Specifications tab + file + heading highlight, the Intent area, or the story drawer for stories.
**Alternatives**:
- A dedicated `decisions/` folder with one file per ADR (MADR style). Rejected: existing specifications (SpecForge's own, imported ones) keep ADRs inside design files; the register must work on them unchanged.
- Parsing ADR status on demand from the files. Rejected: the dashboard card and story drawer would read large design files on every render; the index already parses headings.
- A resizable split instead of tabs. Rejected by the product owner (D53): tabs free the width completely and are simpler with the keyboard.
**Consequences**:
- (+) The document gets ≥ 860 px at 1280 × 800 (NFR-044); every area uses the same tab and rail patterns.
- (+) Decisions are one click (register, dashboard) or one shortcut (Ctrl/Cmd+P) away; stories show the decisions that constrain them.
- (−) The index rebuild of migration 53 runs once on upgrade.
- (−) Status parsing is heuristic for free-form files (`unknown` when no status is found).

