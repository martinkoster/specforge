// SPDX-License-Identifier: Apache-2.0
// Core composition root: opens the database and wires adapters, application services and IPC handlers (ADR-002, ADR-003).
import { randomUUID } from 'node:crypto';
import { homedir, hostname } from 'node:os';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { isAbsolute, join } from 'node:path';
import { ClaudeCodeAdapter, detectClaudeCode, systemEnvironment, verifyClaudeCode } from '@specforge/agent-claude-code';
import {
  ApprovalService,
  MAPPING_PATH,
  MappingSettingsService,
  draftEpicsFromNames,
  previewImport,
  type ImportFiles,
  serializeMappingYaml,
  serializePipelineYaml,
  suggestImportMapping,
  specTargetFolder,
  specCommitMessage,
  SpecRunService,
  ChatService,
  WorkshopService,
  baseSkill,
  buildDashboard,
  EpicService,
  EpicReviewService,
  ArtifactHistoryService,
  DecisionService,
  mustHaveRequirementIds,
  FeatureService,
  FeatureError,
  IdeaError,
  IdeaService,
  PlanService,
  BaselineError,
  BaselineService,
  type WorkspaceBaselines,
  DeltaError,
  DeltaService,
  ImpactError,
  ImpactFlagService,
  ImpactService,
  FeatureReviewService,
  FeatureWizardError,
  FeatureWizardService,
  type AgentEvent,
  type WizardDraft,
  type WizardRecord,
  TraceService,
  mergeOrder,
  ClarificationService,
  INTENT_TEMPLATE,
  type ClarificationRecord,
  QualityService,
  PIPELINE_PATH,
  PipelineService,
  StageOrchestrator,
  PROJECT_SKILLS_FOLDER,
  CheckRunner,
  CheckService,
  SkillService,
  INSTRUCTIONS_PATH,
  MergeDetector,
  type GenerationTarget,
  ArtifactAccessError,
  ApprovalError,
  ArtifactService,
  BoardService,
  StoryDetailsError,
  StoryDetailsService,
  storyDecisions,
  StorySplitService,
  ProjectService,
  ProjectRegistryError,
  ProjectSettingsService,
  ExecutionService,
  PermissionBroker,
  AssumptionService,
  QuestionBroker,
  alwaysAllowRule,
  pendingCount,
  pendingDecisions,
  SettingsService,
  SetupService,
  WorkspaceIndexer,
  enableSuggestion,
  runConnectionTest,
  suggestRules,
  type AgentAdapter,
  type SecretStore,
} from '@specforge/application';
import { ExecutionSpaceManager, FileHistory, GitClient, GitVcs, SpecBaselines, SpecCommits, WorkspaceTrees } from '@specforge/git';
import {
  DEFAULT_SPEC_ROOT,
  classicPipeline,
  maintenanceMode,
  moveTargets,
  nextStep,
  orderQueue,
  phaseStepper,
  setupChecklist,
  mappingFromDocument,
  specLayout,
  usageTotals,
  unapprovedInputs,
  type SpecPhase,
  decisionRegister,
  decisionSummary,
} from '@specforge/domain';
import { IpcError, type ContractHandlers, type EventName, type EventPayload } from '@specforge/ipc-contract';
import {
  AgentRuntimeRepository,
  ChangeSetRepository,
  EpicChoiceRepository,
  FeatureEventRepository,
  BaselineRepository,
  ChatChangeRepository,
  WorkshopRepository,
  EpicReviewRepository,
  ArtifactRevisionRepository,
  DecisionItemRepository,
  ExecutionStore,
  FeatureWizardRepository,
  ImpactFlagRepository,
  ImpactItemRepository,
  InFlightDecisionRepository,
  IndexRepository,
  PermissionRequestRepository,
  PipelineRepository,
  QuestionRepository,
  PermissionRuleRepository,
  ProjectRepository,
  SettingsRepository,
  openDatabase,
} from '@specforge/sqlite';
import { identify, killOrphan, killTree, listDescendants, runCommand } from '@specforge/process';
import { DEFAULT_EXCLUSIONS, SnapshotBaselines, SnapshotStore } from '@specforge/snapshot';
import { ProjectFolderProbe, WorkspaceFiles } from '@specforge/workspace-fs';
import { detectCloudCredentials } from './cloud-credentials.js';
import { createDependencyHandlers } from './handlers/dependency-handlers.js';
import { createEditorToolHandlers } from './handlers/editor-tool-handlers.js';
import { createProjectHandlers } from './handlers/project-handlers.js';
import { createRuleHandlers } from './handlers/rule-handlers.js';
import { createRuntimeHandlers } from './handlers/runtime-handlers.js';
import { createSystemHandlers } from './handlers/system-handlers.js';
import { ProjectContexts } from './project-context.js';
import { ReviewFiles } from './review.js';
import { storyTimeline } from './stage-timeline.js';
import {
  ContextPromptBuilder,
  CoreExecutionSpaces,
  claudeSkillFiles,
  projectSkillFiles,
  snapshotRoot,
  type ProjectWorkspace,
} from './execution.js';
import { pruneLogs } from './log-retention.js';
import { createScheduler, notifyScheduler, STAGE_RUN_COMMANDS } from './scheduling.js';

export interface CoreOptions {
  appDataDir: string;
  platform: string;
  pid: number;
  /** SPECFORGE_TEST=1: enables test-only commands (system.crash). */
  testMode: boolean;
  exit(code: number): void;
  /** Watch the open project's workspace for external edits (default true). */
  watch?: boolean;
  /** Secret storage of the main process (ADR-012); without it, storing secrets fails with an explanation. */
  secrets?: SecretStore;
  /** Agent adapter for runs (tests: MockAdapter, scripted test agent); overrides `claudeCode`. */
  agentAdapter?: AgentAdapter;
  /** Run agents with the user's verified Claude Code installation (US-045, ADR-006); the production setting. */
  claudeCode?: boolean;
  /** Opens a (validated, absolute) file with the OS default application (main process, US-057). */
  openPath?(path: string): Promise<void>;
  /** US-144: start steps for the splash screen (posted to main by the core process). */
  onStartup?(report: StartupReport): void;
  /** US-148: start marks of the core in wall-clock time (the process entry adds spawned, modules loaded and ready). */
  onMark?(name: 'database-open' | 'reopen-done', at: number): void;
  /** Tests only (US-145): the background start (environment check, reopen) waits for this promise. */
  startupGate?: Promise<void>;
}

/** A start step of the core (US-144, FR-136): the page shows them on the splash screen. */
export interface StartupReport {
  step: 'core' | 'environment' | 'project';
  state: 'running' | 'done' | 'failed' | 'skipped';
  /** The name of the project being reopened. */
  project?: string;
}

/** Common test/build/Git read commands offered as global rules during setup (no project is open yet). */
const SETUP_COMMANDS = [
  'npm test',
  'pnpm test',
  'pytest',
  'mvn test',
  'gradle test',
  'dotnet test',
  'go test',
  'cargo test',
  'git status',
  'git diff',
  'git log',
];

/** US-146: background work of the reopen starts at the latest this long after the reopen without a first-screen report. */
const FIRST_SCREEN_FALLBACK_MS = 5000;

const NO_SECRET_STORAGE: SecretStore = {
  set: () => Promise.reject(new Error('Secret storage is not available in this process.')),
  get: async () => undefined,
  delete: async () => undefined,
};

export type CoreEventEmitter = <N extends EventName>(name: N, payload: EventPayload<N>) => void;

export interface Core {
  handlers: ContractHandlers;
  /** US-146: the first screen is interactive (from main); deferred background work of the reopen starts now. */
  firstScreen(): void;
  /** Connects the event stream of the current UI connection (one per core start). */
  setEmitter(emit: CoreEventEmitter): void;
  close(): Promise<void>;
}

async function mapped<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ProjectRegistryError || e instanceof ArtifactAccessError || e instanceof ApprovalError)
      throw new IpcError(e.code, e.message);
    throw e;
  }
}

/**
 * The files an import reads (US-179): the Markdown below the specification root, and the project's Claude skills as
 * texts that may declare its status values (US-185, FR-160; read as text only, never as agent settings — NFR-034).
 */
const importFiles = (root: string, specRoot: string): ImportFiles =>
  Object.assign(new WorkspaceFiles(root, { artifactRoots: [specRoot] }), {
    declarations: async () => (await claudeSkillFiles(root)).map((f) => f.content),
  });

/** Display names of agent runtimes: usage is labelled "as reported by <runtime>" (US-109). */
const RUNTIME_NAMES: Record<string, string> = { 'claude-code': 'Claude Code', mock: 'the test agent' };

export async function createCore(options: CoreOptions): Promise<Core> {
  const startup = (report: StartupReport) => {
    try {
      options.onStartup?.(report);
    } catch {
      // Start steps are informational only.
    }
  };
  const mark = (name: 'database-open' | 'reopen-done') => {
    try {
      options.onMark?.(name, Date.now());
    } catch {
      // Start marks are informational only.
    }
  };
  const database = openDatabase({ dir: options.appDataDir });
  mark('database-open');
  startup({ step: 'core', state: 'done' });
  const projects = new ProjectRepository(database.db);
  const index = new IndexRepository(database.sqlite);
  const folders = new ProjectFolderProbe();
  const contexts = new ProjectContexts({
    index,
    watch: options.watch ?? true,
    onIndexed: (projectId, paths) => {
      syncFeatures(projectId);
      projectChanged(projectId);
      // US-119 AC-5: external edits of skill files refresh the skills settings.
      const skillEdit = paths.some((p) => p.startsWith(`${PROJECT_SKILLS_FOLDER}/`));
      if (skillEdit) skillsChanged(projectId);
      // US-165 AC-1: the pipeline is re-validated when its file or the stage skills it names change.
      if (skillEdit || paths.includes(PIPELINE_PATH)) refreshPipeline(projectId, true);
      // US-182 AC-4: an external edit of the mapping file (the project was re-indexed with it).
      if (paths.includes(MAPPING_PATH)) mappingChanged(projectId);
    },
    onReconcile: (projectId, event) => {
      if (event.type === 'story-added') void epics.storiesAdded(projectId, [event.storyId]).catch(() => undefined);
    },
  });
  const execution = new ExecutionStore(database.sqlite);
  // Runs and system transitions may concern a project that is not open: workspace access by project path.
  const paths = new Map<string, string>();
  // Specification root per project (US-078, ADR-024), from project.yaml via the registry cache.
  const specRoots = new Map<string, string>();
  const specRootOf = (projectId: string): string => specRoots.get(projectId) ?? DEFAULT_SPEC_ROOT;
  const workspaceFiles = (projectId: string): WorkspaceFiles => {
    const current = contexts.current;
    if (current?.projectId === projectId) return current.files;
    const path = paths.get(projectId);
    if (!path) throw new IpcError('NOT_FOUND', `Unknown project ${projectId}.`);
    return new WorkspaceFiles(path, { artifactRoots: [specRootOf(projectId), '.specforge'] });
  };
  // US-117: effective skills from the bundled base skills and `.specforge/skills/**/SKILL.md` (ADR-027); project instructions (FR-050).
  const skills = new SkillService({
    skillFiles: (projectId) => projectSkillFiles(workspaceFiles(projectId)),
    files: (projectId) => workspaceFiles(projectId),
    // US-120: `.claude/**` is read only for the explicit import (NFR-034).
    claudeSkillFiles: (projectId) => claudeSkillFiles(workspaceRoot(projectId)),
    layout: (projectId) => specLayout(specRootOf(projectId)),
  });
  function workspaceRoot(projectId: string): string {
    const current = contexts.current;
    if (current?.projectId === projectId) return current.root;
    const path = paths.get(projectId);
    if (!path) throw new IpcError('NOT_FOUND', `Unknown project ${projectId}.`);
    return path;
  }
  const pipelineStore = new PipelineRepository(database.sqlite);
  // US-165 (ADR-032): `.specforge/pipeline.yaml`, validated against the effective stage skills, cached with the last valid one.
  const pipelines = new PipelineService({
    files: (projectId) => workspaceFiles(projectId),
    store: pipelineStore,
    createdWith: async (projectId) => (await folders.readDescriptor(workspaceRoot(projectId)))?.createdWith,
    stageSkillNames: async (projectId) => ['implementation', ...Object.keys((await skills.all(projectId)).stages)],
    now: () => new Date().toISOString(),
    newId: randomUUID,
    onChanged: (projectId) => pipelineChanged(projectId),
  });
  const pipelineChanged = (projectId: string) => {
    if (!closing) emit?.('pipeline.changed', { projectId });
  };
  /** Re-reads the pipeline (open: no announcement — the views load it; watcher: announce a changed cache). */
  function refreshPipeline(projectId: string, announce: boolean): void {
    void pipelines
      .refresh(projectId)
      .then(({ changed }) => {
        if (announce && changed) pipelineChanged(projectId);
      })
      .catch(() => undefined);
  }
  const skillsChanged = (projectId: string) => {
    if (!closing) emit?.('skills.changed', { projectId });
  };
  /** Skill changes made in the settings are announced at once (the watcher ignores SpecForge's own writes). */
  /** The IPC result of a pipeline save (the refreshed view is announced by `pipeline.changed`). */
  const pipelineSaved = async (result: ReturnType<PipelineService['save']>) => {
    const r = await result;
    return r.ok ? { ok: true as const, hash: r.hash } : r;
  };
  const changedSkills = async <T extends { ok: boolean }>(projectId: string, result: Promise<T>): Promise<T> => {
    const r = await result;
    if (r.ok) skillsChanged(projectId);
    return r;
  };
  const projectInstructions = async (projectId: string) =>
    ((await workspaceFiles(projectId).read(INSTRUCTIONS_PATH))?.content ?? '').trim() || null;
  const reindexIn = async (projectId: string, path: string) => {
    const current = contexts.current;
    const result =
      current?.projectId === projectId
        ? await current.indexer.reindex(projectId, path)
        : await new WorkspaceIndexer(workspaceFiles(projectId), index, { specRoot: specRootOf(projectId) }).reindex(projectId, path);
    syncFeatures(projectId);
    return result;
  };
  const mappingChanged = (projectId: string): void => {
    emit?.('mapping.changed', { projectId });
  };
  // US-182: the mapping file in the settings; saving re-indexes the project with it.
  const mappingSettings = new MappingSettingsService({
    files: (projectId) => workspaceFiles(projectId),
    reindexAll: async (projectId) => {
      const current = contexts.current;
      if (current?.projectId === projectId) await current.indexer.indexAll(projectId);
      else await new WorkspaceIndexer(workspaceFiles(projectId), index, { specRoot: specRootOf(projectId) }).indexAll(projectId);
      syncFeatures(projectId);
    },
    onChanged: (projectId) => {
      mappingChanged(projectId);
      projectChanged(projectId);
    },
  });
  /** US-183: Draft epics for the epic names of stories without an epic file (all names, or `only`). */
  const epicDrafts = (projectId: string, only?: readonly string[]) => {
    const storiesByName: Record<string, string[]> = {};
    for (const s of index.stories(projectId)) {
      if (s.epicId || !s.epicName || (only && !only.includes(s.epicName))) continue;
      (storiesByName[s.epicName] ??= []).push(s.storyId);
    }
    return draftEpicsFromNames({
      names: Object.keys(storiesByName),
      existingIds: index.epics(projectId).map((e) => e.id),
      storiesByName,
      epicsFolder: specLayout(specRootOf(projectId)).folders.epics,
    });
  };
  const createEpicsFromNames = async (projectId: string, names: readonly string[]) => {
    const drafts = epicDrafts(projectId, names);
    if (drafts.length === 0) return { ok: false as const, reason: 'These epic names have no stories without an epic file any more.' };
    const view = await mappingSettings.get(projectId);
    if (!view.mapping) return { ok: false as const, reason: 'The project has no valid specification mapping to record the epic files in.' };
    const files = workspaceFiles(projectId);
    const written: string[] = [];
    try {
      for (const d of drafts) {
        await files.writeAtomic(d.path, d.content, { expectedHash: null });
        written.push(d.path);
      }
      const epicFiles = { ...view.mapping.epicFiles, ...Object.fromEntries(drafts.map((d) => [d.name, d.id])) };
      const saved = await mappingSettings.save(projectId, { ...view.mapping, epicFiles }, view.hash);
      if (!saved.ok) throw new Error(saved.kind === 'conflict' ? saved.message : 'The specification mapping could not be saved.');
    } catch (e) {
      // AC-4: nothing is left behind.
      for (const path of written) {
        await files.remove(path);
        await reindexIn(projectId, path).catch(() => undefined);
      }
      return { ok: false as const, reason: e instanceof Error ? e.message : String(e) };
    }
    return { ok: true as const, created: drafts.map(({ name, id, path }) => ({ name, id, path })) };
  };
  // US-180: the open project's specification mapping (null = SpecForge's own front matter only).
  const mappingOf = (projectId: string) => {
    const current = contexts.current;
    return current?.projectId === projectId ? current.indexer.currentMapping() : null;
  };
  // US-081 AC-4: the derived feature lifecycle is written back after index changes (idempotent; one pass at a time).
  const syncing = new Set<string>();
  const syncFeatures = (projectId: string): void => {
    if (syncing.has(projectId)) return;
    syncing.add(projectId);
    void features
      .sync(projectId)
      .catch(() => undefined)
      .finally(() => syncing.delete(projectId));
  };
  let emit: CoreEventEmitter | undefined;
  /** The dashboard read model is recomputed on request; this tells the UI to re-read it (US-060 AC-3, NFR-030). */
  const projectChanged = (projectId: string) => {
    if (!closing) emit?.('project.changed', { projectId });
  };
  let closing = false;
  const settingsStore = new SettingsRepository(database.sqlite);
  const settings = new SettingsService(settingsStore, options.secrets ?? NO_SECRET_STORAGE);
  // FR-052: run logs older than the retention period are removed at startup.
  pruneLogs(join(options.appDataDir, 'logs'), settingsStore.execDefaults().logRetentionDays, new Date());
  const vcsModes = new Map<string, 'git' | 'none'>();
  const vcs = new GitVcs();
  const projectSettings = new ProjectSettingsService({
    store: settingsStore,
    projects: {
      get: async (id) => {
        const p = await projects.get(id);
        return p ? { workspacePath: p.workspacePath, vcsMode: p.vcsMode, baseBranch: p.baseBranch } : undefined;
      },
      setBaseBranch: (id, branch) => projects.setBaseBranch(id, branch),
    },
    files: (projectId) => contexts.require(projectId).files,
    branchExists: (path, branch) => vcs.branchExists(path, branch),
    defaultWorktreeRoot: (id) => join(options.appDataDir, 'wt', id.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)),
    onLimitChanged: (projectId) => scheduler.post({ type: 'LimitChanged', projectId }),
  });
  const scheduler = createScheduler({
    store: execution,
    index,
    projects,
    vcsMode: (id) => vcsModes.get(id),
    limit: (id) => projectSettings.limit(id, vcsModes.get(id) ?? 'git'),
    configSnapshot: (id) => settings.snapshot(id),
    // US-166: stage runs belong to the story's open pass.
    stageRun: (projectId, storyId, stageId) => pipelines.stageRun(projectId, storyId, stageId),
    // The ExecutionService is created below; launches happen only after startup has finished wiring.
    launcher: { launch: (request) => runs.launch(request) },
  });
  // US-204/US-205 (FR-176, FR-177): the story drawer's details and section saves.
  const storyDetails = new StoryDetailsService({
    story: (projectId, storyId) => index.stories(projectId).find((r) => r.storyId === storyId),
    storyPath: (projectId, storyId) => index.storyPath(projectId, storyId),
    dependencies: (projectId) => index.dependencies(projectId),
    read: (projectId, path) => artifacts.read(projectId, path),
    save: async (projectId, path, content, expectedHash) => {
      await history.beforeWrite(projectId, path);
      const saved = await artifacts.save(projectId, path, content, expectedHash);
      if (saved.ok) await history.record(projectId, path);
      return saved;
    },
    aiDisabledReason: () => setup.aiDisabledReason(),
  });
  /** US-252: decisions of a story, its epic (an EP id) and one trace hop. */
  const decisionsOfStory = (projectId: string, storyId: string, epic: string | null) =>
    storyDecisions({
      storyId,
      epicId: epic && /^EP-\d+$/.test(epic) ? epic : null,
      linkTargets: (id) => index.linkTargets(projectId, id),
      register: decisionRegister(index.decisionElements(projectId)),
    });
  const detailsCall = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await mapped(fn);
    } catch (e) {
      if (e instanceof StoryDetailsError) throw new IpcError(e.code, e.message);
      throw e;
    }
  };
  const board = new BoardService({
    mapping: mappingOf,
    // US-194 (FR-167): the specification's index files follow the status writes of imported stories.
    supportingFiles: (projectId) =>
      index
        .artifacts(projectId)
        .filter((a) => a.kind === 'supporting')
        .map((a) => a.path),
    inFlight: (projectId) =>
      new Map(
        [...inFlightDecisions.latestByStory(projectId)].map(([storyId, d]) => [storyId, { decision: d.decision, featureId: d.featureId }]),
      ),
    impacts: (projectId) => new Map(impactFlags.list(projectId).map((f) => [f.elementId, { sourceRef: f.sourceRef, reason: f.reason }])),
    index,
    // US-107: overlapping file changes of active or unmerged stories.
    overlaps: (projectId) => execution.allOverlaps(projectId),
    // US-161 AC-3: unconfirmed assumptions per story (the repository is created further down; read at call time).
    assumptions: (projectId) => questionStore.assumedByStory(projectId),
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    now: () => new Date().toISOString(),
    aiDisabledReason: () => setup.aiDisabledReason(),
    // US-165 AC-3 (FR-137): an invalid pipeline file blocks new stage starts.
    stageStartBlock: (projectId) => pipelines.startBlock(projectId),
    // US-166 (ADR-032): a move to In Progress opens a pipeline pass with the pinned stage list; leaving ends it.
    passes: {
      start: (projectId, storyId) => pipelines.startPass(projectId, storyId),
      end: (projectId, storyId, outcome) => pipelines.endPass(projectId, storyId, outcome),
    },
    epics: (projectId) =>
      index.epics(projectId).map((e) => ({ id: e.id, title: e.title, laneOrder: e.laneOrder, reviewOutcome: e.reviewOutcome })),
    merged: (projectId, storyId) => index.mergedAt(projectId, storyId) !== null,
    onTransition: async (projectId, storyId, command) => {
      projectChanged(projectId);
      // Moving a running story back to Ready cancels its run (US-049 AC-1).
      if (command === 'cancelRun') {
        const active = runs.activeRuns().find((r) => r.projectId === projectId && r.storyId === storyId);
        if (active) await runs.cancel(active.runId);
      }
      // US-156 AC-4: discarding a stopped run cancels the questions it left open.
      if (command === 'discardRun') {
        const last = execution
          .runs(projectId)
          .filter((r) => r.storyId === storyId)
          .at(-1);
        if (last) questions.cancelRun(last.id);
      }
      // US-166: a stage command that queues a stage run asks the scheduler for it (ADR-033).
      if (STAGE_RUN_COMMANDS.has(command)) {
        const story = index.stories(projectId).find((s) => s.storyId === storyId);
        if (story?.subState === 'queued' && story.stageId) {
          const transition = pipelines.stageRun(projectId, storyId, story.stageId)?.seq === 1 ? 'start' : 'advance';
          return scheduler.post({
            type: 'StageRequested',
            projectId,
            storyId,
            stageId: story.stageId,
            transition,
            at: story.authorisedAt ?? new Date().toISOString(),
          });
        }
        return;
      }
      return notifyScheduler(scheduler, execution, index, projectId, storyId, command);
    },
    queueOrder: (projectId) => orderQueue(execution.queue(projectId)).map((e) => e.storyId),
    slots: (projectId) => ({
      active: execution.activeImplementationRuns(projectId),
      limit: projectSettings.limit(projectId, vcsModes.get(projectId) ?? 'git'),
    }),
  });
  const artifacts = new ArtifactService({
    index,
    impactedPaths: (projectId) => index.impactedPaths(projectId),
    files: (projectId) => contexts.require(projectId).files,
    reindex: (projectId, path) => contexts.require(projectId).indexer.reindex(projectId, path),
  });
  // US-086: Potentially impacted flags (FR-017, FR-071) from element changes detected by the index.
  const impactFlags = new ImpactFlagService({
    store: new ImpactFlagRepository(database.sqlite),
    index: {
      linkSources: (projectId, id) => index.linkSources(projectId, id),
      dependents: (projectId, storyId) => index.dependents(projectId, storyId),
      elementPath: (projectId, id) => index.elementPath(projectId, id),
    },
    now: () => new Date().toISOString(),
  });
  // US-089: delta runs change their target folder temporarily — no impact flags for those changes.
  const suppressedFolders = new Set<string>();
  index.onElementsChanged = (projectId, changes, path) => {
    for (const key of suppressedFolders) {
      const [p, folder] = key.split('\u0000') as [string, string];
      if (p === projectId && path.startsWith(`${folder}/`)) return;
    }
    impactFlags.elementsChanged(projectId, changes);
  };

  // US-087: trace-based feature impact, edited and approved by the user (impact_item).
  const impact = new ImpactService({
    element: (projectId, id) => index.element(projectId, id),
    allLinks: (projectId) => index.allLinks(projectId),
    stories: (projectId) => index.stories(projectId).map((s) => ({ id: s.storyId, status: s.status, epicId: s.epicId ?? null })),
    storyRuns: (projectId, storyId) =>
      execution
        .runs(projectId)
        .filter((r) => r.storyId === storyId)
        .map((r) => ({ runId: r.id, status: r.status })),
    storyFiles: (projectId, storyId) => execution.touchedFiles(projectId, storyId),
    store: new ImpactItemRepository(database.sqlite),
    newId: randomUUID,
    // US-088: the read-only `impact` agent run.
    get agent() {
      return {
        adapter: agentAdapter,
        runs: execution,
        workspace: (projectId: string) => ({ root: specFolder(projectId, '.'), nonGit: vcsModes.get(projectId) === 'none' }),
        context: (projectId: string, featureId: string) => {
          const status = new Map(index.stories(projectId).map((s) => [s.storyId, s.status]));
          const elements = index
            .elementsOfTypes(projectId, ['fr', 'nfr', 'con', 'uc', 'bp', 'uf', 'adr', 'epic', 'story', 'other'])
            .map((e) => `- ${e.id}: ${e.title}${status.has(e.id) ? ` (${status.get(e.id)!})` : ''}`);
          return { featurePath: index.features(projectId).find((f) => f.id === featureId)?.path ?? featureId, elements };
        },
        env: runEnv,
        config: runConfig,
        permissions: broker,
        questions,
        implementationActive: (projectId: string) => execution.activeImplementationRuns(projectId) > 0,
        aiDisabledReason: () => setup.aiDisabledReason(),
        onUpdated: (projectId: string, featureId: string) => {
          if (!closing) emit?.('features.impactUpdated', { projectId, featureId });
        },
        emit: (runId: string, event: AgentEvent, seq: number) => {
          if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
        },
        now: () => new Date().toISOString(),
      };
    },
  });
  const impactCall = async <T>(fn: () => T): Promise<T> => {
    try {
      return fn();
    } catch (e) {
      if (e instanceof ImpactError) throw new IpcError('INVALID_REQUEST', e.message);
      throw e;
    }
  };

  // US-091: in-flight decisions when applying change sets.
  const inFlightDecisions = new InFlightDecisionRepository(database.sqlite);
  // US-089: delta generation as reviewable change sets.
  const deltas = new DeltaService({
    inFlight: {
      links: (projectId) => index.allLinks(projectId),
      stories: (projectId) =>
        index.stories(projectId).map((s) => ({ id: s.storyId, title: s.title, status: s.status, subState: s.subState })),
      save: (decision) => inFlightDecisions.save(decision),
      flag: (projectId, storyId, sourceRef, reason) => impactFlags.flagDirect(projectId, storyId, sourceRef, reason),
      moveToReady: async (projectId, storyId) => {
        const moved = await board.move(projectId, storyId, 'ready', null);
        if (!moved.ok) throw new Error(moved.reason);
      },
    },
    store: new ChangeSetRepository(database.sqlite),
    epicChoices: new EpicChoiceRepository(database.sqlite),
    specIndex: (projectId) => index.specIndexView(projectId),
    get adapter() {
      return agentAdapter;
    },
    runs: execution,
    workspace: (projectId) => ({
      root: specFolder(projectId, '.'),
      nonGit: vcsModes.get(projectId) === 'none',
      specRoot: specRootOf(projectId),
    }),
    scope: (projectId, featureId) =>
      impact
        .view(projectId, featureId)
        .items.filter((i) => i.confirmed)
        .map((i) => ({ targetRef: i.targetRef, reason: i.reason })),
    featurePath: (projectId, featureId) => index.features(projectId).find((f) => f.id === featureId)?.path ?? featureId,
    elements: (projectId) => index.elementPaths(projectId),
    folderFiles: (projectId, folder) => index.paths(projectId).filter((p) => p.startsWith(`${folder}/`)),
    files: (projectId) => workspaceFiles(projectId),
    snapshots: {
      capture: async (projectId, folder) => {
        const dir = specFolder(projectId, folder);
        await mkdir(dir, { recursive: true });
        return (await specSnapshots(projectId).create(dir, { exclusions: [] })).id;
      },
      changes: async (projectId, folder, id) =>
        (await specSnapshots(projectId).diff(id, specFolder(projectId, folder))).map((c) => ({ ...c, path: `${folder}/${c.path}` })),
      restore: async (projectId, folder, id) => {
        await specSnapshots(projectId).restore(id, specFolder(projectId, folder));
      },
    },
    reindex: (projectId, path) => reindexIn(projectId, path),
    markDraft: (projectId, paths, runId) => approvals.markDraftAfterAiChange(projectId, paths, runId),
    artifactApproval: (projectId, path) => index.artifacts(projectId).find((a) => a.path === path)?.approval,
    suppress: (projectId, folder, active) => {
      const key = `${projectId}\u0000${folder}`;
      if (active) suppressedFolders.add(key);
      else suppressedFolders.delete(key);
    },
    env: (projectId) => runEnv(projectId),
    config: (projectId) => runConfig(projectId),
    permissions: { ask: (run, ask) => broker.ask(run, ask) },
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    aiDisabledReason: () => setup.aiDisabledReason(),
    onUpdated: (projectId, featureId) => {
      if (closing) return;
      emit?.('features.deltaUpdated', { projectId, featureId });
      projectChanged(projectId);
    },
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    newId: randomUUID,
    now: () => new Date().toISOString(),
  });
  const featureCall = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof FeatureError) throw new IpcError('INVALID_REQUEST', e.message);
      throw e;
    }
  };
  const deltaCall = async <T>(fn: () => T): Promise<T> => {
    try {
      return fn();
    } catch (e) {
      if (e instanceof DeltaError) throw new IpcError('INVALID_REQUEST', e.message);
      throw e;
    }
  };

  // US-081: feature intents with derived lifecycle and typed trace links.
  const featureEvents = new FeatureEventRepository(database.sqlite);
  const features = new FeatureService({
    delta: (projectId, featureId, phase) => deltas.state(projectId, featureId, phase),
    acceptedDelta: (projectId, featureId) => deltas.acceptedDelta(projectId, featureId),
    decisions: (projectId, featureId) =>
      inFlightDecisions.byFeature(projectId, featureId).map((d) => ({ storyId: d.storyId, decision: d.decision, decidedAt: d.decidedAt })),
    impact: (projectId, featureId) => impact.state(projectId, featureId),
    impactView: (projectId, featureId) => impact.view(projectId, featureId),
    index,
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    // US-094: status changes for the activity feed; withdrawal discards open change sets and deletes chosen stories.
    recordEvent: (event) => {
      featureEvents.save(event);
      projectChanged(event.projectId);
    },
    events: (projectId, featureId) => featureEvents.byFeature(projectId, featureId),
    changeSets: {
      open: (projectId, featureId) => deltas.openSets(projectId, featureId),
      discard: (projectId, featureId) => deltas.discardOpen(projectId, featureId),
    },
    storyPath: (projectId, storyId) => index.storyPath(projectId, storyId),
    removeFile: (projectId, path) => workspaceFiles(projectId).remove(path),
    now: () => new Date().toISOString(),
  });
  /** zod's optional fields may be present as undefined; drafts store only the given fields. */
  const compact = (draft: { [K in keyof WizardDraft]: WizardDraft[K] | undefined }): WizardDraft =>
    Object.fromEntries(Object.entries(draft).filter(([, v]) => v !== undefined)) as unknown as WizardDraft;
  // US-102/US-103: Start epic, implementation waves and Start wave (each move a human authorisation, FR-022).
  const plans = new PlanService({
    stories: (projectId) =>
      index
        .stories(projectId)
        .map((s) => ({ storyId: s.storyId, title: s.title, status: s.status, epicId: s.epicId ?? null, size: s.size })),
    dependencies: (projectId) => index.dependencies(projectId),
    limit: (projectId) => projectSettings.limit(projectId, vcsModes.get(projectId) ?? 'git'),
    move: (projectId, storyId) => board.move(projectId, storyId, 'in_progress', null),
  });
  const planCall = async <T>(fn: () => T | Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      throw new IpcError('INVALID_REQUEST', e instanceof Error ? e.message : String(e));
    }
  };
  // US-095: the idea inbox in `01_intent/ideas.md`.
  const ideas = new IdeaService({
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    ideasPath: (projectId) => `${specLayout(specRootOf(projectId)).folders.intent}/ideas.md`,
    ideas: (projectId) => index.ideas(projectId),
    featureIds: (projectId) => index.features(projectId).map((f) => f.id),
    now: () => new Date().toISOString(),
  });
  const ideaCall = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      const result = await fn();
      return result;
    } catch (e) {
      if (e instanceof IdeaError) throw new IpcError('INVALID_REQUEST', e.message);
      throw e;
    }
  };
  // US-096: spec baselines as annotated Git tags on the base branch.
  const specBaselines = { get: () => new SpecBaselines(git) };
  const baselines = new BaselineService({
    vcsMode: (projectId) => vcsModes.get(projectId) ?? 'none',
    baseBranch: async (projectId) => (await projects.get(projectId))?.baseBranch ?? null,
    uncommittedSpecFiles: async (projectId) => (await specCommits(projectId).status(specFolder(projectId, '.'))).map((f) => f.path),
    git: {
      create: (projectId, input) => specBaselines.get().create(specFolder(projectId, '.'), input),
      fileAt: (projectId, tag, path) => specBaselines.get().fileAt(specFolder(projectId, '.'), tag, path),
    },
    store: new BaselineRepository(database.sqlite),
    features: (projectId) => features.list(projectId).map((f) => ({ id: f.id, title: f.title, status: f.status })),
    epics: (projectId) => index.epics(projectId).map((e) => ({ id: e.id, title: e.title, featureId: e.featureId })),
    files: (projectId) => workspaceFiles(projectId),
    now: () => new Date().toISOString(),
  });
  const baselineCall = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof BaselineError) throw new IpcError('INVALID_REQUEST', e.message);
      throw e;
    }
  };
  // US-082: resumable feature wizard drafts (ADR-025).
  const wizardStore = new FeatureWizardRepository(database.sqlite);
  const wizards = new FeatureWizardService({
    store: wizardStore,
    featureIds: (projectId) => index.features(projectId).map((f) => f.id),
    specRoot: (projectId) => specRootOf(projectId),
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    approve: async (projectId, path) => {
      await approvals.approve(projectId, path);
      await reindexIn(projectId, path);
    },
    ideaTurned: (projectId, ideaId, featureId) => ideas.turnedIntoFeature(projectId, ideaId, featureId),
    newId: randomUUID,
    now: () => new Date().toISOString(),
  });
  const wizardView = (w: WizardRecord) => ({
    id: w.id,
    projectId: w.projectId,
    step: w.step,
    draft: w.draft,
    featureId: w.featureId,
    updatedAt: w.updatedAt,
  });
  const wizardCall = async <T>(fn: () => T | Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof FeatureWizardError) throw new IpcError('INVALID_REQUEST', e.message);
      throw e;
    }
  };
  const approvals = new ApprovalService({
    index,
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    now: () => new Date().toISOString(),
    storyStatus: (projectId, storyId) => index.stories(projectId).find((s) => s.storyId === storyId)?.status,
    parseContext: (projectId) => ({ specRoot: specRootOf(projectId), mapping: mappingOf(projectId) }),
    mapping: (projectId) => mappingOf(projectId),
  });
  let currentProjectId: string | null = null;

  const service = new ProjectService({
    workspace: folders,
    git: vcs,
    store: projects,
    indexer: {
      indexAll: async (id) => {
        const project = await projects.get(id);
        if (!project) throw new IpcError('NOT_FOUND', `Unknown project ${id}.`);
        specRoots.set(id, project.specRoot);
        // US-146: the reopen at start defers the watcher until the first screen is interactive.
        await contexts.activate(id, project.workspacePath, project.specRoot, { deferWatch: deferWatchFor === id });
        syncFeatures(id);
        // US-165 AC-1: validate and cache the pipeline on open (file reads only, no Git: NFR-036).
        refreshPipeline(id, false);
      },
    },
    newId: randomUUID,
    isAbsolute,
  });

  // US-024: merge checks of the open project (open, interval, focus, after SpecForge Git operations).
  let watchMerges: (projectId: string) => void = () => undefined;
  // US-146: the project reopened at start defers watcher, merge checks and the Git check (startBackground).
  let deferWatchFor: string | null = null;
  const opened = async <T extends { id: string }>(open: () => Promise<T>, options: { deferGit?: boolean } = {}): Promise<T> => {
    const project = await mapped(open);
    currentProjectId = project.id;
    const vcs = (project as { vcs?: { mode: 'git' | 'none' } }).vcs;
    if (vcs) vcsModes.set(project.id, vcs.mode);
    const path = (project as { path?: string }).path;
    if (path) paths.set(project.id, path);
    if (!options.deferGit) watchMerges(project.id);
    return project;
  };

  // UC-002: SpecForge starts with the last opened project if its folder still exists. US-145 (ADR-031): the core is
  // ready before it is reopened; shell.state names it meanwhile and project requests wait for the reopen.
  const recent = (await projects.list()).filter((p) => p.lastOpenedAt).sort((a, b) => b.lastOpenedAt!.localeCompare(a.lastOpenedAt!));
  const last = recent[0] && (await folders.exists(recent[0].workspacePath)) ? recent[0] : undefined;
  let reopeningProject: { projectId: string; name: string } | null = last ? { projectId: last.id, name: last.name } : null;
  let reopenFailed: { name: string; reason: string } | null = null;
  // US-144: the splash names the project it is opening; a missing folder opens the start screen instead.
  startup(last ? { step: 'project', state: 'running', project: last.name } : { step: 'project', state: 'skipped' });
  const reopening = (async () => {
    if (!last) return;
    try {
      await options.startupGate;
      deferWatchFor = last.id;
      await opened(() => service.openById(last.id, { cachedVcs: true }), { deferGit: true }).catch((e: unknown) => {
        // US-145 AC-2: the start screen names why the last project could not be opened.
        reopenFailed = { name: last.name, reason: e instanceof Error ? e.message : String(e) };
      });
    } finally {
      deferWatchFor = null;
      reopeningProject = null;
      startup({ step: 'project', state: 'done', project: last.name });
      mark('reopen-done');
      if (!closing) emit?.('project.changed', { projectId: last.id });
    }
  })();

  const rules = new PermissionRuleRepository(database.sqlite);
  const runtimes = new AgentRuntimeRepository(database.sqlite);
  // US-045: the verified Claude Code executable of the user (Settings → Agent runtime, US-010).
  // FR-075: a verified executable that was removed afterwards counts as missing (limited mode).
  const claudeExecutable = (): string | undefined => {
    const runtime = runtimes.get('claude-code');
    return runtime?.verifiedAt && existsSync(runtime.executablePath) ? runtime.executablePath : undefined;
  };
  const agentAdapter: AgentAdapter | undefined =
    options.agentAdapter ??
    (options.claudeCode
      ? new ClaudeCodeAdapter({
          executable: claudeExecutable,
          processTree: { descendants: async (pid) => (await listDescendants(pid)).map((p) => p.pid), kill: (pid) => killTree(pid) },
        })
      : undefined);
  const git = new GitClient();
  const spaceManager = new ExecutionSpaceManager(git);
  const setup = new SetupService({
    store: settingsStore,
    machineName: () => hostname(),
    secrets: options.secrets ?? NO_SECRET_STORAGE,
    runtime: async () => {
      const runtime = runtimes.get('claude-code');
      return runtime?.verifiedAt && existsSync(runtime.executablePath)
        ? { found: true, path: runtime.executablePath, version: runtime.detectedVersion ?? 'unknown' }
        : { found: false };
    },
    runtimeRecord: () => {
      const runtime = runtimes.get('claude-code');
      return runtime
        ? {
            path: runtime.executablePath,
            version: runtime.detectedVersion ?? null,
            verified: runtime.verifiedAt !== null,
            exists: existsSync(runtime.executablePath),
          }
        : undefined;
    },
    gitVersion: async () => {
      try {
        return (await git.version()).join('.');
      } catch {
        return null;
      }
    },
    globalRuleCount: () => rules.globalRules().length,
    agent: async () => {
      if (!agentAdapter) return undefined;
      const requiresProvider = agentAdapter.capabilities().requiresProvider ?? true;
      // Claude Code is available once its executable is verified, not merely found on the PATH.
      if (agentAdapter instanceof ClaudeCodeAdapter)
        return { detect: async () => ({ found: claudeExecutable() !== undefined }), requiresProvider };
      return { detect: () => agentAdapter.detect(), requiresProvider };
    },
    execDefaultsSaved: () => settingsStore.hasExecDefaults(),
    connectionTest: async (env) =>
      agentAdapter
        ? runConnectionTest(agentAdapter, { cwd: options.appDataDir, env })
        : { ok: false, error: 'No agent adapter is available to run the connection test yet.' },
  });
  // US-048: run execution.
  const workspaceOf = async (projectId: string): Promise<ProjectWorkspace> => {
    const project = await projects.get(projectId);
    if (!project) throw new Error(`Unknown project ${projectId}.`);
    return {
      workspacePath: project.workspacePath,
      vcsMode: project.vcsMode,
      baseBranch: project.baseBranch,
      specRoot: project.specRoot,
      files: workspaceFiles(projectId),
      reindex: (path) => reindexIn(projectId, path),
    };
  };
  const projectSettingsOf = (projectId: string) => {
    const stored = settingsStore.projectSettings(projectId);
    return {
      worktreeRoot: stored?.worktreeRoot ?? join(options.appDataDir, 'wt', projectId.replace(/[^A-Za-z0-9]/g, '').slice(0, 8)),
      branchPattern: stored?.branchPattern ?? 'specforge/{storyId}',
      snapshotExclusions: stored?.snapshotExclusions ?? ['node_modules/**', '.venv/**', 'dist/**', 'build/**', 'target/**'],
    };
  };
  const broker = new PermissionBroker({
    store: new PermissionRequestRepository(database.sqlite),
    fileExists: (path) => existsSync(path),
    specRoot: specRootOf,
    // US-097 AC-4: file_touch holds the files of active and unmerged stories (cleared on merge or reject).
    overlaps: (projectId, paths) => [...new Set(paths.flatMap((p) => execution.fileRuns(projectId, p).map((r) => r.storyId)))].sort(),
    rules: (projectId) => rules.effective(projectId),
    runs: { setAwaitingPermission: (runId, waiting) => execution.setRunStatus(runId, waiting ? 'awaiting_approval' : 'running') },
    now: () => new Date().toISOString(),
    newId: randomUUID,
    onRequested: (pending) => {
      emit?.('permission.requested', {
        projectId: pending.projectId,
        id: pending.id,
        storyId: execution.run(pending.runId)?.storyId ?? null,
        toolName: pending.toolName,
        notify: settingsStore.execDefaults().notifications,
      });
      emit?.('pending.changed', { projectId: pending.projectId });
    },
  });
  // US-156 (ADR-034): blocking agent questions; only `questions.answer` from the renderer answers them (NFR-037).
  const questionStore = new QuestionRepository(database.sqlite);
  const questions = new QuestionBroker({
    store: questionStore,
    runs: { setAwaitingAnswer: (runId, waiting) => execution.setRunStatus(runId, waiting ? 'awaiting_answer' : 'running') },
    now: () => new Date().toISOString(),
    newId: randomUUID,
    onUpdated: (projectId, runId) => {
      if (closing) return;
      emit?.('questions.updated', { projectId, runId });
      emit?.('pending.changed', { projectId });
      projectChanged(projectId);
    },
    onAsked: (batch) => {
      if (closing) return;
      emit?.('questions.asked', { ...batch, notify: settingsStore.execDefaults().notifications });
    },
  });
  // US-162: the user confirms or overrides assumptions in the review.
  // US-176 (FR-148): the review of a pipeline story covers the assumptions of every stage run of its pass.
  const passRunsUpTo = (runId: string): string[] => {
    const passId = execution.run(runId)?.passId;
    if (!passId) return [runId];
    const ids = execution.passRuns(passId).map((r) => r.id);
    return ids.includes(runId) ? ids.slice(0, ids.indexOf(runId) + 1) : [runId];
  };
  const assumptions = new AssumptionService({
    store: questionStore,
    runs: {
      setNeedsCorrection: (runId) => execution.setNeedsCorrection(runId),
      projectOf: (runId) => execution.run(runId)?.projectId,
      passRunsUpTo,
    },
    now: () => new Date().toISOString(),
    onChanged: (projectId, runId) => {
      if (closing) return;
      emit?.('questions.updated', { projectId, runId });
      projectChanged(projectId);
    },
  });
  const pendingOf = (projectId: string) =>
    pendingDecisions({
      stories: index.stories(projectId),
      permissions: broker.pending().filter((p) => p.projectId === projectId),
      storyOfRun: (runId) => execution.run(runId)?.storyId ?? null,
      recommendations: execution.openRecommendations(projectId),
      epicsReady: epicReviews.awaitingReview(projectId),
      questions: questions.pendingBatches(projectId),
    });
  const runEnv = async (projectId: string) => {
    const [provider, agent] = await Promise.all([setup.providerEnv(), settings.resolveEnvWithSecrets(projectId)]);
    return { env: { ...provider.env, ...agent.env }, secrets: [...provider.secrets, ...agent.secrets] };
  };
  const runConfig = (projectId: string) => {
    const snapshot = settings.snapshot(projectId);
    return { maxRunDurationS: snapshot.exec.maxRunDurationS, idleTimeoutS: snapshot.exec.idleTimeoutS, agent: snapshot.agent };
  };
  const checkRunner = new CheckRunner({
    processes: { run: (argv, opts) => runCommand(argv, opts) },
    store: execution,
    now: () => new Date().toISOString(),
  });
  // US-124: confirming check commands and *Confirm and run checks* in Review.
  const checks = new CheckService({
    skills,
    store: execution,
    runner: checkRunner,
    space: async (runId) => {
      const space = execution.executionSpace(runId);
      const run = execution.run(runId);
      if (!space || !run) return undefined;
      const cwd = space.mode === 'worktree' ? space.worktreePath : workspaceRoot(run.projectId);
      return cwd && existsSync(cwd) ? { cwd } : undefined;
    },
    storyStatus: (projectId, storyId) => index.stories(projectId).find((s) => s.storyId === storyId)?.status,
    env: (projectId) => runEnv(projectId),
    now: () => new Date().toISOString(),
  });
  // US-167 (FR-142, ADR-033): transition gates after stage runs, Continue anyway and Back to Ready.
  const ACTIVE_RUN_STATUSES = new Set(['preparing', 'running', 'awaiting_approval', 'awaiting_answer']);
  const stageGates: StageOrchestrator = new StageOrchestrator({
    stages: (projectId, storyId) => pipelines.passStages(projectId, storyId),
    board,
    story: (projectId, storyId) => {
      const s = index.stories(projectId).find((r) => r.storyId === storyId);
      return s && { status: s.status, subState: s.subState, approval: s.approval, stageId: s.stageId ?? null };
    },
    lastRun: (projectId, storyId) => {
      const id = execution.lastRunId(projectId, storyId);
      const run = id ? execution.run(id) : undefined;
      if (!run) return undefined;
      return {
        runId: run.id,
        stageId: run.stageId ?? null,
        completed: run.status === 'completed' || run.status === 'completed_no_result',
        active: ACTIVE_RUN_STATUSES.has(run.status),
      };
    },
    openBlockingQuestions: (runId) => questionStore.forRun(runId).filter((q) => q.blocking && q.status === 'open').length,
    stop: (projectId, storyId, reason) => {
      execution.setSubState(projectId, storyId, 'failed');
      execution.setStatusNotice(projectId, storyId, reason);
    },
    notice: (projectId, storyId, text) => execution.setStatusNotice(projectId, storyId, text),
    log: (runId, text) => {
      const seq = (execution.run(runId)?.lastEventSeq ?? 0) + 1;
      execution.appendEvents(runId, [{ seq, ts: new Date().toISOString(), type: 'output', payload: { type: 'output', text } }]);
    },
    requestStage: (projectId, storyId, stageId, transition, trigger) =>
      scheduler.post({
        type: 'StageRequested',
        projectId,
        storyId,
        stageId,
        transition,
        trigger,
        at: index.stories(projectId).find((s) => s.storyId === storyId)?.authorisedAt ?? new Date().toISOString(),
      }),
    cancelRun: async (runId): Promise<void> => {
      await runs.cancel(runId);
    },
    // US-170 AC-3: Back to Ready keeps the story branch like Reject (listed under the rejected branches).
    keepBranch: (projectId, storyId) => {
      const runId = execution.lastRunId(projectId, storyId);
      const space = runId ? execution.executionSpace(runId) : undefined;
      if (space?.mode === 'worktree' && space.branch) execution.addRejectedBranch(projectId, storyId, space.branch);
    },
    // US-170 (FR-144, UC-059): corrections return a story in Review to a stage of the pass that brought it there.
    corrections: {
      reviewPass: (projectId, storyId) => pipelines.reviewPass(projectId, storyId) !== undefined,
      reopenPass: (projectId, storyId) => pipelines.reopenPass(projectId, storyId) !== undefined,
      endPass: (projectId, storyId) => pipelines.endPass(projectId, storyId, 'review'),
      passRuns: (projectId, storyId) => {
        const pass = pipelines.openPass(projectId, storyId) ?? pipelines.reviewPass(projectId, storyId);
        return pass
          ? execution
              .passRuns(pass.id)
              .filter((r) => r.stageId)
              .map((r) => ({ runId: r.id, stageId: r.stageId!, changedFiles: execution.runResult(r.id)?.computedFiles.length ?? 0 }))
          : [];
      },
      get: (projectId, storyId) => execution.correction(projectId, storyId) ?? null,
      set: (projectId, storyId, value) => execution.setCorrection(projectId, storyId, value),
      request: async (projectId, storyId, stageId, parentRunId) => {
        const at = new Date().toISOString();
        execution.setStatusNotice(projectId, storyId, null);
        // A stage that has not run in this pass has no session to resume: a fresh correction run gets the feedback.
        const parent = parentRunId ?? execution.lastRunId(projectId, storyId);
        if (!parentRunId) {
          const correction = execution.correction(projectId, storyId);
          if (correction) execution.setCorrection(projectId, storyId, { ...correction, fresh: true });
        }
        await scheduler.post(
          parent
            ? { type: 'CorrectionRequested', projectId, storyId, at, parentRunId: parent, stage: { stageId, transition: 'return' } }
            : { type: 'StageRequested', projectId, storyId, stageId, transition: 'return', at },
        );
      },
    },
  });
  const coreSpaces = new CoreExecutionSpaces({
    workspace: workspaceOf,
    settings: projectSettingsOf,
    index,
    store: execution,
    spaces: spaceManager,
    snapshots: (projectId) => new SnapshotStore(snapshotRoot(options.appDataDir, projectId)),
  });
  const runs = new ExecutionService({
    store: execution,
    spaces: coreSpaces,
    prompts: new ContextPromptBuilder(workspaceOf, index, execution, skills, undefined, {
      settings: (projectId, stageId) => pipelines.stageSettings(projectId, stageId),
      skill: (projectId, name) => skills.resolveStage(projectId, name),
      pass: (passId) => pipelineStore.pass(passId),
      questions: (runId) => questionStore.forRun(runId),
      assumptions: (runId) => questionStore.assumptionsForRun(runId),
    }),
    adapter: agentAdapter,
    env: runEnv,
    config: runConfig,
    permissions: broker,
    questions,
    resumeSession: (request) => {
      // US-059 AC-3: a correction the user started as a fresh run does not resume.
      if (request.startKind === 'correct' && execution.correction(request.projectId, request.storyId)?.fresh) return undefined;
      return request.parentRunId ? (execution.run(request.parentRunId)?.agentSessionId ?? undefined) : undefined;
    },
    processes: { identify, killTree: (pid) => killTree(pid) },
    // US-123 (ADR-028): confirmed check commands, run by SpecForge in the execution space after the agent.
    checks: checkRunner,
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    transitions: {
      completed: async (projectId, storyId) => {
        const result = await board.system(projectId, storyId, 'completeRun');
        if (!result.ok) throw new Error(result.reason);
      },
      // US-167 (FR-142): the transition gate after a completed stage run; the next stage is queued after the run ended.
      stageCompleted: async (projectId, storyId, stage, completion): Promise<(() => Promise<void>) | undefined> =>
        (
          await stageGates.onStageFinished({
            projectId,
            storyId,
            runId: completion.runId,
            stageId: stage.stageId,
            report: completion.report,
          })
        ).after,
    },
    onFinished: (request, outcome) => {
      if (request.startKind === 'correct') execution.setCorrection(request.projectId, request.storyId, null);
      if (closing) return;
      void merges.check(request.projectId);
      void scheduler.post({ type: 'RunFinished', projectId: request.projectId, runId: request.runId }).catch(() => undefined);
      emit?.('run.finished', {
        projectId: request.projectId,
        runId: request.runId,
        storyId: request.storyId,
        outcome,
        notify: settingsStore.execDefaults().notifications,
      });
      emit?.('pending.changed', { projectId: request.projectId });
    },
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
  });

  // Specification runs (US-027, ADR-014): main workspace, writes limited to the target folder, snapshot + review.
  const specFolder = (projectId: string, folder: string) => {
    const workspace = paths.get(projectId);
    if (!workspace) throw new Error(`Unknown project ${projectId}.`);
    return join(workspace, ...folder.split('/'));
  };
  const specCommits = (projectId: string) => new SpecCommits(git, specRootOf(projectId));
  const reviewFiles = new ReviewFiles({
    store: execution,
    workspace: (projectId) => specFolder(projectId, '.'),
    snapshots: (projectId) => new SnapshotStore(snapshotRoot(options.appDataDir, projectId)),
    git,
  });
  const permissionLog = new PermissionRequestRepository(database.sqlite);
  const specSnapshots = (projectId: string) => new SnapshotStore(snapshotRoot(options.appDataDir, projectId));
  const specRuns = new SpecRunService({
    store: execution,
    // US-160: spec and analysis runs ask blocking questions; open ones gate *Keep* of the ended run.
    questions: {
      ask: (run, ask, transport) => questions.ask(run, ask, transport),
      cancelRun: (runId) => questions.cancelRun(runId),
      openCount: (runId) => questionStore.forRun(runId).filter((q) => q.status === 'open' && q.blocking).length,
    },
    snapshots: {
      capture: async (projectId, folder) => {
        const dir = specFolder(projectId, folder);
        await mkdir(dir, { recursive: true });
        return (await specSnapshots(projectId).create(dir, { exclusions: [] })).id;
      },
      changes: async (projectId, folder, id) =>
        (await specSnapshots(projectId).diff(id, specFolder(projectId, folder))).map((c) => ({ ...c, path: `${folder}/${c.path}` })),
      restore: async (projectId, folder, id) => {
        await specSnapshots(projectId).restore(id, specFolder(projectId, folder));
      },
    },
    files: { read: async (projectId, path) => (await workspaceFiles(projectId).read(path))?.content ?? null },
    index: (projectId) => index.specIndexView(projectId),
    adapter: agentAdapter,
    workspace: (projectId) => ({
      root: specFolder(projectId, '.'),
      nonGit: vcsModes.get(projectId) === 'none',
      specRoot: specRootOf(projectId),
    }),
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    epics: (projectId) => index.epics(projectId),
    env: runEnv,
    config: runConfig,
    permissions: broker,
    approvals,
    readyStories: (projectId, changed) =>
      index
        .stories(projectId)
        .filter((r) => r.status === 'ready')
        .flatMap((r) => {
          const path = index.storyPath(projectId, r.storyId);
          return path && changed.includes(path) ? [{ storyId: r.storyId, path }] : [];
        }),
    reindex: async (projectId, changed) => {
      for (const path of changed) await reindexIn(projectId, path);
    },
    aiDisabledReason: () => setup.aiDisabledReason(),
    // US-080 AC-5: analyze runs snapshot the whole workspace; changes outside the specification root are restored.
    workspaceGuard: {
      capture: async (projectId) =>
        (await specSnapshots(projectId).create(specFolder(projectId, '.'), { exclusions: DEFAULT_EXCLUSIONS })).id,
      changedOutside: async (projectId, id, root) =>
        (await specSnapshots(projectId).diff(id, specFolder(projectId, '.')))
          .map((c) => c.path)
          .filter((path) => path !== root && !path.startsWith(`${root}/`)),
      restore: async (projectId, id, changed) => {
        await specSnapshots(projectId).restorePaths(id, specFolder(projectId, '.'), changed);
        for (const path of changed) await reindexIn(projectId, path).catch(() => undefined);
      },
    },
    onKept: (review) => {
      quality.proposalKept(review.runId);
      // New stories reopen a Done epic (US-039 AC-4, FR-095).
      const added = review.files.filter((f) => f.change === 'A').flatMap((f) => index.storyByPath(review.projectId, f.path)?.storyId ?? []);
      if (added.length > 0) void epics.storiesAdded(review.projectId, added).catch(() => undefined);
      // US-106 AC-2: accepted spec-run writes are local revisions in non-git mode.
      for (const f of review.files.filter((x) => x.change !== 'D'))
        void history.record(review.projectId, f.path, review.runId).catch(() => undefined);
    },
    onWritersChanged: (projectId) => void scheduler.post({ type: 'WorkspaceWriterChanged', projectId }).catch(() => undefined),
    onReviewReady: (review) => {
      if (closing) return;
      projectChanged(review.projectId);
      emit?.('spec.reviewReady', { projectId: review.projectId, runId: review.runId, state: review.state });
    },
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
    skills,
    instructions: projectInstructions,
  });

  // US-209 (FR-180, ADR-038 (4)): a read-only split run proposes 2–4 parts; *Keep* writes them in one change.
  const storySplits = new StorySplitService({
    adapter: agentAdapter,
    store: execution,
    stories: (projectId) =>
      index.stories(projectId).map((r) => ({ storyId: r.storyId, status: r.status, path: index.storyPath(projectId, r.storyId) })),
    dependencies: (projectId) => index.dependencies(projectId),
    files: (projectId) => workspaceFiles(projectId),
    reindex: async (projectId, changed) => {
      for (const path of changed) await reindexIn(projectId, path);
      for (const path of changed) void history.record(projectId, path, null).catch(() => undefined);
    },
    mapping: (projectId) => mappingOf(projectId),
    workspace: (projectId) => ({ root: specFolder(projectId, '.'), nonGit: vcsModes.get(projectId) === 'none' }),
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    env: runEnv,
    config: runConfig,
    permissions: broker,
    questions: { ask: (run, ask, transport) => questions.ask(run, ask, transport), cancelRun: (runId) => questions.cancelRun(runId) },
    aiDisabledReason: () => setup.aiDisabledReason(),
    onReviewReady: (review) => {
      if (closing) return;
      emit?.('spec.reviewReady', { projectId: review.projectId, runId: review.runId, state: review.state });
    },
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
  });

  // US-083: AI review and clarification of wizard drafts (read-only feature_review runs).
  const reviews = new FeatureReviewService({
    questions,
    wizards: wizardStore,
    runs: execution,
    adapter: agentAdapter,
    workspace: (projectId) => ({ root: specFolder(projectId, '.'), nonGit: vcsModes.get(projectId) === 'none' }),
    context: (projectId) => {
      const elements = index.elementsOfTypes(projectId, ['fr', 'nfr', 'epic', 'adr']);
      const of = (type: string) => elements.filter((e) => e.type === type).map((e) => ({ id: e.id, title: e.title }));
      return {
        intentPath: specLayout(specRootOf(projectId)).intentPath,
        requirements: [...of('fr'), ...of('nfr')],
        epics: of('epic'),
        adrs: of('adr'),
        features: index.features(projectId).map((f) => ({ id: f.id, title: f.title, path: f.path })),
      };
    },
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    env: runEnv,
    config: runConfig,
    permissions: broker,
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    aiDisabledReason: () => setup.aiDisabledReason(),
    onUpdated: (w) => {
      if (!closing) emit?.('features.wizardUpdated', { projectId: w.projectId, wizardId: w.id });
    },
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
  });
  // US-013 AC-1: capabilities are published after each health check; losing them never stops active runs (AC-4).
  setup.onCapabilities((capabilities) => {
    if (!closing) emit?.('capabilities.changed', capabilities);
  });
  // US-145 AC-3: the capabilities of the last start at once (unverified); the health check runs in the background.
  setup.restoreCapabilities();
  startup({ step: 'environment', state: 'running' });
  void (async () => {
    await options.startupGate;
    await setup.checkCapabilities().catch(() => undefined);
    startup({ step: 'environment', state: 'done' });
  })();
  const rechecked = async <T>(result: T): Promise<T> => {
    await setup.checkCapabilities();
    return result;
  };

  // US-029: AI quality checks (read-only runs) and their findings.
  const quality = new QualityService({
    questions,
    skills,
    instructions: projectInstructions,
    store: execution,
    adapter: agentAdapter,
    workspace: (projectId) => ({
      root: specFolder(projectId, '.'),
      nonGit: vcsModes.get(projectId) === 'none',
      specRoot: specRootOf(projectId),
    }),
    env: runEnv,
    config: runConfig,
    permissions: broker,
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    refine: (request) => specRuns.refine(request),
    aiDisabledReason: () => setup.aiDisabledReason(),
    newId: randomUUID,
    onChecked: (projectId, path, runId) => {
      if (closing) return;
      emit?.('quality.checked', { projectId, path, runId });
      projectChanged(projectId);
    },
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
  });

  // US-028: intent clarification dialogues.
  const clarifications = new ClarificationService({
    store: execution,
    adapter: agentAdapter,
    workspace: (projectId) => ({
      root: specFolder(projectId, '.'),
      nonGit: vcsModes.get(projectId) === 'none',
      specRoot: specRootOf(projectId),
    }),
    env: runEnv,
    config: runConfig,
    permissions: broker,
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    refine: (request) => specRuns.refine(request),
    aiDisabledReason: () => setup.aiDisabledReason(),
    newId: randomUUID,
    onUpdated: (record) => {
      if (!closing) emit?.('clarify.updated', { projectId: record.projectId, clarificationId: record.id, state: record.state });
    },
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
  });
  const clarificationView = (r: ClarificationRecord) => ({
    id: r.id,
    intentPath: r.intentPath,
    state: r.state,
    items: r.items,
    proposalRunId: r.proposalRunId,
    reason: r.reason,
  });

  // US-034: traceability over the index and the execution store.
  const trace = new TraceService({
    element: (projectId, id) => index.element(projectId, id),
    linkTargets: (projectId, id) => index.linkTargets(projectId, id),
    linkSources: (projectId, id) => index.linkSources(projectId, id),
    linkType: (projectId, source, target) => index.linkType(projectId, source, target),
    impact: (projectId, id) => impactFlags.list(projectId).find((f) => f.elementId === id)?.reason,
    storyRuns: (projectId, storyId) =>
      execution
        .runs(projectId)
        .filter((r) => r.storyId === storyId)
        .map((r) => ({ runId: r.id, status: r.status, createdAt: r.createdAt })),
    runStory: (runId) => execution.run(runId)?.storyId ?? null,
    runFiles: (runId) => execution.runResult(runId)?.computedFiles.map((f) => f.path) ?? [],
    fileRuns: (projectId, path) => execution.fileRuns(projectId, path),
    allLinks: (projectId) => index.allLinks(projectId),
  });

  // US-035: epics of the user-stories phase.
  const epics = new EpicService({
    index: {
      epics: (projectId) => index.epics(projectId),
      epicStoryIds: (projectId, epicId) => index.epicStoryIds(projectId, epicId),
      storyPath: (projectId, storyId) => index.storyPath(projectId, storyId),
      epicRequirements: (projectId, epicId) => index.linkTargets(projectId, epicId).filter((id) => /^(FR|NFR)-/.test(id)),
      setLaneOrder: (projectId, epicId, order) => index.setLaneOrder(projectId, epicId, order),
    },
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    approve: (projectId, path) => approvals.approve(projectId, path),
    specRoot: specRootOf,
  });
  // US-106: artifact history — git log + working state, or local revisions with blobs in the snapshot object store.
  const fileHistory = new FileHistory();
  const revisionRepository = new ArtifactRevisionRepository(database.sqlite);
  const history = new ArtifactHistoryService({
    mode: (projectId) => vcsModes.get(projectId) ?? 'git',
    git: {
      log: (projectId, path) => fileHistory.log(specFolder(projectId, '.'), path),
      fileAt: (projectId, rev, path) => fileHistory.fileAt(specFolder(projectId, '.'), rev, path),
    },
    revisions: revisionRepository,
    blobs: (projectId) => {
      const store = new SnapshotStore(snapshotRoot(options.appDataDir, projectId));
      return {
        put: (content) => store.putObject(Buffer.from(content, 'utf8')),
        get: (hash) => {
          try {
            return store.readObject(hash).toString('utf8');
          } catch {
            return undefined;
          }
        },
      };
    },
    read: async (projectId, path) => (await workspaceFiles(projectId).read(path))?.content,
    now: () => new Date().toISOString(),
  });
  // US-111/US-112: decision review — open items from intent, requirements and design plus open recommendations.
  const decisionItems = new DecisionItemRepository(database.sqlite);
  const decisions = new DecisionService({
    store: decisionItems,
    artifacts: async (projectId) => {
      const layout = specLayout(specRootOf(projectId));
      const files = workspaceFiles(projectId);
      const result: { path: string; content: string }[] = [];
      for (const a of index.artifacts(projectId)) {
        const phase = layout.phaseOf(a.path);
        if (phase !== 'intent' && phase !== 'requirements' && phase !== 'design') continue;
        const file = await files.read(a.path);
        if (file) result.push({ path: a.path, content: file.content });
      }
      return result;
    },
    recommendations: (projectId) => execution.openRecommendations(projectId).map((r) => ({ id: r.id, text: r.text })),
    resolveRecommendation: (id, state) => execution.resolveRecommendation(id, state),
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    runs: {
      createRun: (projectId, run) => execution.createRun(projectId, run),
      setRunStatus: (runId, status, reason) => execution.setRunStatus(runId, status, reason),
      markStarted: (runId, at) => execution.markStarted(runId, at),
      setSessionId: (runId, sessionId) => execution.setSessionId(runId, sessionId),
      appendEvents: (runId, events) => execution.appendEvents(runId, events),
    },
    adapter: agentAdapter,
    workspace: (projectId) => ({ root: specFolder(projectId, '.'), nonGit: vcsModes.get(projectId) === 'none' }),
    aiDisabledReason: () => setup.aiDisabledReason(),
    env: runEnv,
    config: runConfig,
    permissions: broker,
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    newId: randomUUID,
    now: () => new Date().toISOString(),
    onChanged: (projectId) => {
      if (closing) return;
      emit?.('decisions.changed', { projectId });
      projectChanged(projectId);
    },
  });
  const decisionCall = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      throw new IpcError('INVALID_REQUEST', e instanceof Error ? e.message : String(e));
    }
  };
  // US-104/US-105: epic review with checklist, follow-up stories and the AI completeness check.
  const epicReviews = new EpicReviewService({
    index: {
      epics: (projectId) => index.epics(projectId),
      stories: (projectId) => index.stories(projectId),
      merged: (projectId, storyId) => index.mergedAt(projectId, storyId) !== null,
    },
    runs: {
      runs: (projectId) => execution.runs(projectId),
      result: (runId) => {
        const r = execution.runResult(runId);
        return r ? { summary: r.result?.summary ?? null, files: r.computedFiles } : undefined;
      },
      createRun: (projectId, run) => execution.createRun(projectId, run),
      setRunStatus: (runId, status, reason) => execution.setRunStatus(runId, status, reason),
      markStarted: (runId, at) => execution.markStarted(runId, at),
      setSessionId: (runId, sessionId) => execution.setSessionId(runId, sessionId),
      appendEvents: (runId, events) => execution.appendEvents(runId, events),
    },
    state: new EpicReviewRepository(database.sqlite),
    files: (projectId) => workspaceFiles(projectId),
    reindex: (projectId, path) => reindexIn(projectId, path),
    storiesFolder: (projectId) => specLayout(specRootOf(projectId)).folders.stories,
    adapter: agentAdapter,
    workspace: (projectId) => ({ root: specFolder(projectId, '.'), nonGit: vcsModes.get(projectId) === 'none' }),
    aiDisabledReason: () => setup.aiDisabledReason(),
    env: runEnv,
    config: runConfig,
    permissions: broker,
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
    onChanged: (projectId, epicId) => {
      if (closing) return;
      emit?.('epicReview.changed', { projectId, epicId });
      emit?.('pending.changed', { projectId });
      projectChanged(projectId);
    },
  });
  const epicReviewCall = async <T>(fn: () => Promise<T>): Promise<T> => {
    try {
      return await fn();
    } catch (e) {
      throw new IpcError('INVALID_REQUEST', e instanceof Error ? e.message : String(e));
    }
  };
  const mustHaves = async (projectId: string) => {
    const files = workspaceFiles(projectId);
    const ids: string[] = [];
    for (const a of index.artifacts(projectId).filter((x) => x.kind === 'requirements')) {
      const file = await files.read(a.path);
      if (file) ids.push(...mustHaveRequirementIds(file.content));
    }
    return ids;
  };
  const epicChange = async <T>(projectId: string, change: () => Promise<T>): Promise<T> => {
    const result = await mapped(change);
    projectChanged(projectId);
    return result;
  };

  // US-062: read-only project chat.
  // US-098 (ADR-026): per-message workspace baselines — git temporary-index trees, non-git incremental snapshots.
  const workspaceTrees = { get: () => new WorkspaceTrees(git) };
  const chatSnapshots = (projectId: string) =>
    new SnapshotBaselines(new SnapshotStore(snapshotRoot(options.appDataDir, projectId)), DEFAULT_EXCLUSIONS);
  const chatChanges = new ChatChangeRepository(database.sqlite);
  const chatBaselines: WorkspaceBaselines = {
    capture: (projectId) =>
      vcsModes.get(projectId) === 'none'
        ? chatSnapshots(projectId).capture(specFolder(projectId, '.'))
        : workspaceTrees.get().capture(specFolder(projectId, '.')),
    changes: (projectId, baseline) =>
      vcsModes.get(projectId) === 'none'
        ? chatSnapshots(projectId).changes(specFolder(projectId, '.'), baseline)
        : workspaceTrees.get().changes(specFolder(projectId, '.'), baseline),
    content: async (projectId, ref) =>
      vcsModes.get(projectId) === 'none'
        ? chatSnapshots(projectId).content(ref)
        : workspaceTrees.get().content(specFolder(projectId, '.'), ref),
    ignored: async (projectId, paths) =>
      vcsModes.get(projectId) === 'none'
        ? chatSnapshots(projectId).ignored(paths)
        : workspaceTrees.get().ignored(specFolder(projectId, '.'), paths),
  };
  const chat = new ChatService({
    baselines: chatBaselines,
    // US-099: reverts restore the baseline content; reverted files are re-indexed and shown in the activity feed.
    files: (projectId) => workspaceFiles(projectId),
    onReverted: async (projectId, records) => {
      for (const r of records) await reindexIn(projectId, r.path).catch(() => undefined);
      projectChanged(projectId);
      if (!closing) emit?.('chat.message', { projectId, threadId: records[0]!.threadId });
    },
    changes: chatChanges,
    // US-098 AC-4: changed specifications become Draft and are re-indexed (impact flags); the activity feed re-reads.
    onChanges: async (projectId, records, runId) => {
      const spec = records.filter((r) => r.isSpec && r.change !== 'D').map((r) => r.path);
      if (spec.length) await approvals.markDraftAfterAiChange(projectId, spec, runId);
      for (const r of records) await reindexIn(projectId, r.path).catch(() => undefined);
      projectChanged(projectId);
    },
    store: execution,
    adapter: agentAdapter,
    workspace: (projectId) => ({
      root: specFolder(projectId, '.'),
      nonGit: vcsModes.get(projectId) === 'none',
      specRoot: specRootOf(projectId),
    }),
    env: runEnv,
    config: runConfig,
    permissions: broker,
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    aiDisabledReason: () => setup.aiDisabledReason(),
    newId: randomUUID,
    onMessage: (message, projectId) => {
      if (!closing) emit?.('chat.message', { projectId, threadId: message.threadId });
    },
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
  });

  // US-127 (ADR-029): intent workshop — `workshop` runs resuming the agent session, writes only to the intent file
  // through the relay, per-turn baselines of the intent file as git blobs / snapshot objects.
  const workshopSessions = new WorkshopRepository(database.sqlite);
  const workshop = new WorkshopService({
    store: execution,
    sessions: workshopSessions,
    adapter: agentAdapter,
    skills,
    workspace: (projectId) => ({
      root: specFolder(projectId, '.'),
      nonGit: vcsModes.get(projectId) === 'none',
      specRoot: specRootOf(projectId),
    }),
    files: (projectId) => workspaceFiles(projectId),
    blobs: {
      put: async (projectId, content) =>
        vcsModes.get(projectId) === 'none'
          ? new SnapshotStore(snapshotRoot(options.appDataDir, projectId)).putObject(Buffer.from(content, 'utf8'))
          : workspaceTrees.get().writeBlob(specFolder(projectId, '.'), content),
      get: async (projectId, ref) => {
        if (vcsModes.get(projectId) !== 'none')
          return (await workspaceTrees.get().content(specFolder(projectId, '.'), ref))?.toString('utf8');
        try {
          return new SnapshotStore(snapshotRoot(options.appDataDir, projectId)).readObject(ref).toString('utf8');
        } catch {
          return undefined;
        }
      },
    },
    onIntentChanged: async (projectId, path, runId) => {
      if (runId) await approvals.markDraftAfterAiChange(projectId, [path], runId).catch(() => undefined);
      await reindexIn(projectId, path).catch(() => undefined);
      projectChanged(projectId);
    },
    onUpdated: (session) => {
      if (!closing) emit?.('workshop.updated', { projectId: session.projectId, sessionId: session.id });
    },
    env: runEnv,
    config: runConfig,
    permissions: broker,
    implementationActive: (projectId) => execution.activeImplementationRuns(projectId) > 0,
    aiDisabledReason: () => setup.aiDisabledReason(),
    newId: randomUUID,
    emit: (runId, event, seq) => {
      if (event.type === 'output') emit?.('run.output', { runId, seq, text: event.text });
    },
    now: () => new Date().toISOString(),
  });

  // US-132 (FR-122, ADR-017): the project setup checklist from the current project state.
  const setupChecklistOf = async (projectId: string) => {
    const layout = specLayout(specRootOf(projectId));
    const intent = index.artifacts(projectId).find((a) => a.path === layout.intentPath);
    const [skillList, implementation, pendingChecks, pipeline] = await Promise.all([
      skills.list(projectId),
      skills.resolve(projectId, 'implementation'),
      checks.pending(projectId),
      pipelines.get(projectId),
    ]);
    const baseDod = baseSkill('implementation').dod;
    return setupChecklist({
      specRootExists: existsSync(specFolder(projectId, layout.root)),
      specRoot: layout.root,
      intent: !intent ? 'missing' : intent.approval === 'approved' ? 'approved' : 'draft',
      projectSkills: skillList.skills.filter((s) => s.source === 'project').length,
      implementationDod: JSON.stringify(implementation.dod) === JSON.stringify(baseDod) ? 'base' : 'project',
      checks: pendingChecks.state,
      checkCount: pendingChecks.checks.length,
      approvalRules: rules.effective(projectId).filter((r) => !r.disabled).length,
      aiAvailable: setup.capabilities()?.aiAvailable ?? false,
      pipeline: { source: pipeline.source, valid: pipeline.valid, issues: pipeline.issues.length, template: pipeline.template },
    });
  };

  // US-129: sessions of the previous start are paused; turns interrupted by closing SpecForge are failed.
  workshop.recover();

  // US-060: the recommended next step over the indexed project state (ADR-017).
  const GENERATED_PHASE: Partial<Record<GenerationTarget, SpecPhase>> = {
    requirements: 'requirements',
    design: 'design',
    epics: 'stories',
    stories: 'stories',
  };
  const nextStepOf = (projectId: string, vcsMode: 'git' | 'none') => {
    const stories = index.stories(projectId);
    const generating = (Object.keys(GENERATED_PHASE) as GenerationTarget[])
      .filter((t) => execution.openSpecReview(projectId, specTargetFolder(t, specRootOf(projectId)))?.state === 'running')
      .map((t) => GENERATED_PHASE[t]!);
    return nextStep({
      setupComplete: setup.capabilities()?.aiAvailable ?? false,
      pendingPermissions: broker.pending().filter((p) => p.projectId === projectId).length,
      failedRuns: stories.filter((s) => s.subState === 'failed' || s.subState === 'interrupted').map((s) => s.storyId),
      reviewStories: stories.filter((s) => s.status === 'review').map((s) => s.storyId),
      conflictStories: stories.filter((s) => s.subState === 'blocked_conflict').map((s) => s.storyId),
      epicsAwaitingReview: epicReviews.awaitingReview(projectId).map((e) => e.epicId),
      decisionsInFlight: 0,
      phases: index.phaseInputs(projectId),
      generating,
      openDecisions: decisionItems.list(projectId).filter((d) => d.state === 'open' || d.state === 'deferred').length,
      readyStories: stories.filter((s) => s.status === 'ready').length,
      freeSlots: Math.max(0, projectSettings.limit(projectId, vcsMode) - execution.activeImplementationRuns(projectId)),
      approvedUnmerged: index.unmergedDoneStories(projectId).length,
      storyCount: stories.length,
      doneStories: stories.filter((s) => s.status === 'done').length,
      features: features.progress(projectId),
    });
  };

  const merges = new MergeDetector({
    project: async (projectId) => {
      const project = await projects.get(projectId);
      return project && project.vcsMode === 'git' && project.baseBranch
        ? { repo: project.workspacePath, baseBranch: project.baseBranch }
        : undefined;
    },
    candidates: (projectId) => index.unmergedDoneStories(projectId),
    mergedInto: (repo, base, branches) => spaceManager.mergedInto(repo, base, branches),
    markMerged: (projectId, storyId, at) => index.setMergedAt(projectId, storyId, at),
    clearTouches: (projectId, storyId) => execution.clearTouches(projectId, storyId),
    onMerged: (projectId) => projectChanged(projectId),
    now: () => new Date().toISOString(),
  });
  let stopMergeTimer: () => void = () => undefined;
  watchMerges = (projectId) => {
    stopMergeTimer();
    stopMergeTimer = merges.every(projectId, settingsStore.execDefaults().mergeCheckIntervalS * 1000);
    void merges.check(projectId);
  };
  if (currentProjectId) watchMerges(currentProjectId);

  // FR-041: runs left active by a crash are Interrupted; their recorded agent processes are killed (identity checked).
  for (const crashed of execution.interruptActiveRuns()) {
    if (crashed.process) void killOrphan(crashed.process).catch(() => undefined);
  }
  // US-160 AC-4: open questions of ended runs without a story (spec, analysis, …) can still be answered; those of
  // story runs are asked again by *Resume* (US-159).
  questions.restore(
    questionStore.open().flatMap((q) => {
      const run = execution.run(q.runId);
      return run && run.storyId === null ? [{ ...q, projectId: run.projectId, storyId: null }] : [];
    }),
  );
  /** A spec review with the number of its open questions (US-160 AC-4). */
  const withQuestions = <T extends { runId: string }>(review: T | undefined) =>
    review ? { ...review, openQuestions: specRuns.openQuestions(review.runId) } : null;

  // ADR-009: queues are re-evaluated at startup.
  for (const p of await projects.list()) {
    vcsModes.set(p.id, vcsModes.get(p.id) ?? p.vcsMode);
    paths.set(p.id, p.workspacePath);
    specRoots.set(p.id, specRoots.get(p.id) ?? p.specRoot);
  }
  await scheduler.post({ type: 'Startup' });

  /** Why the agent session of a story's last run cannot be resumed for corrections (US-059), or null. */
  const correctionBlocker = (projectId: string, storyId: string): string | null => sessionBlocker(execution.lastRunId(projectId, storyId));
  /** Why the agent session of a run cannot be resumed, or null. */
  const sessionBlocker = (runId: string | undefined): string | null => {
    const adapter = agentAdapter;
    if (!adapter) return 'No agent adapter is available.';
    if (!adapter.capabilities().resume) return 'The agent cannot resume sessions.';
    return runId && execution.run(runId)?.agentSessionId ? null : 'The previous run has no agent session.';
  };
  /** US-170 AC-1: the stages of the story's pass a correction can return to, with the resumability of each session. */
  const correctionStages = async (projectId: string, storyId: string) => {
    const targets = await stageGates.correctionTargets(projectId, storyId);
    if (!targets) return null;
    return {
      stages: targets.stages.map((s) => {
        const reason = s.runId ? sessionBlocker(s.runId) : `${s.name} has not run in this pass.`;
        return { id: s.id, name: s.name, writeScope: s.writeScope, resumable: reason === null, reason };
      }),
      defaultStageId: targets.defaultStageId,
      /** Stages with a run in the pass (a stage without one starts fresh anyway). */
      ran: new Set(targets.stages.filter((s) => s.runId).map((s) => s.id)),
    };
  };
  /** US-170 AC-1/AC-4 (UC-059): corrections to a stage; like US-059, a session that cannot be resumed needs `fresh`. */
  const returnToStage = async (projectId: string, storyId: string, stageId: string, feedback: string, fresh?: boolean) => {
    if (!fresh) {
      const options = await correctionStages(projectId, storyId);
      const stage = options?.stages.find((s) => s.id === stageId);
      if (stage && !stage.resumable && options!.ran.has(stage.id)) {
        return {
          ok: false as const,
          reason: `The agent session of ${stage.name} cannot be resumed (${stage.reason}). Start a fresh run of the stage instead.`,
        };
      }
    }
    const moved = await stageGates.returnToStage(projectId, storyId, stageId, feedback, { fresh: fresh ?? false });
    // US-091: pending in-flight feedback was used for this correction.
    if (moved.ok) inFlightDecisions.clearFeedback(projectId, storyId);
    return moved;
  };
  const suggestions = suggestRules(SETUP_COMMANDS);
  const env = systemEnvironment();
  const handlers: ContractHandlers = {
    ...createSystemHandlers({ pid: options.pid, platform: options.platform, allowCrash: options.testMode, exit: options.exit }),
    ...createRuntimeHandlers({
      detect: () => detectClaudeCode(env),
      verify: (path) => verifyClaudeCode(path, env),
      repository: runtimes,
    }),
    ...createRuleHandlers({ rules }),
    ...createEditorToolHandlers({
      files: (projectId) => workspaceFiles(projectId),
      specRoot: (projectId) => specRootOf(projectId),
      elements: (projectId) => index.elementPaths(projectId),
      decisions: (projectId) => index.decisionElements(projectId),
      readArtifact: (projectId, path) => artifacts.read(projectId, path),
      requiredSections: async (projectId, artifact) => (await skills.resolve(projectId, artifact)).requiredSections,
    }),
    ...createDependencyHandlers({
      service: {
        add: (projectId, dependency) => contexts.require(projectId).dependencies.add(projectId, dependency),
        remove: (projectId, dependency) => contexts.require(projectId).dependencies.remove(projectId, dependency),
      },
      index,
    }),
    ...createProjectHandlers({
      projects,
      index,
      folders,
      activeRuns: async (id) => execution.activeImplementationRuns(id) + execution.activeWorkspaceWriters(id),
      pendingDecisions: async (id) => pendingCount(pendingOf(id)),
    }),
    'projects.create': (input) => opened(() => service.create(input)),
    'projects.adopt': (input) => opened(() => service.adopt(input)),
    // US-179 (UC-060): only .specforge/project.yaml and .specforge/mapping.yaml are written; the summary is the preview.
    'projects.import': async ({ mapping: input, pipeline, ...rest }) => {
      const checked = mappingFromDocument(input);
      if (!checked.mapping) {
        throw new ProjectRegistryError('INVALID_MAPPING', checked.issues.map((i) => `${i.path}: ${i.message}`).join(' '));
      }
      const mapping = checked.mapping;
      // US-188 (FR-163): Classic is pinned in .specforge/pipeline.yaml; Default follows `createdWith: R4`.
      const pipelineYaml = pipeline === 'default' ? undefined : serializePipelineYaml(classicPipeline);
      const project = await opened(() =>
        service.importProject({ ...rest, mappingYaml: serializeMappingYaml(mapping), ...(pipelineYaml ? { pipelineYaml } : {}) }),
      );
      const files = importFiles(project.path, project.specRoot);
      return { ...project, summary: await previewImport(files, project.specRoot, mapping) };
    },
    'projects.open': ({ path }) => opened(() => service.open(path)),
    'projects.openById': ({ projectId }) => opened(() => service.openById(projectId)),
    'projects.close': async () => {
      await contexts.close();
      currentProjectId = null;
      return {};
    },
    'artifacts.list': async ({ projectId }) => {
      contexts.require(projectId);
      return artifacts.list(projectId);
    },
    'artifact.approve': ({ projectId, path }) => mapped(() => approvals.approve(projectId, path)),
    'artifacts.generationCheck': async ({ projectId, target }) => approvals.check(projectId, target),
    'artifact.read': ({ projectId, path }) => mapped(() => artifacts.read(projectId, path)),
    // US-106: in non-git mode every save is a local revision (the content before the first save included).
    'artifact.save': ({ projectId, path, content, expectedHash }) =>
      mapped(async () => {
        await history.beforeWrite(projectId, path);
        const saved = await artifacts.save(projectId, path, content, expectedHash);
        if (saved.ok) await history.record(projectId, path);
        return saved;
      }),
    'artifact.history': ({ projectId, path }) => mapped(() => history.history(projectId, path)),
    'artifact.compare': ({ projectId, path, before, after }) =>
      mapped(async () => {
        try {
          return await history.compare(projectId, path, before, after);
        } catch (e) {
          throw new IpcError('INVALID_REQUEST', e instanceof Error ? e.message : String(e));
        }
      }),
    'setup.state': () => setup.state(),
    'setup.environment': () => setup.environment(),
    'setup.cloudCredentials': async () => detectCloudCredentials({ platform: process.platform, home: homedir(), env: process.env }),
    'setup.saveProvider': async ({ provider }) => rechecked(await setup.saveProvider(provider)),
    'setup.testConnection': async () => rechecked(await setup.testConnection()),
    'capabilities.get': async () => setup.capabilities() ?? setup.checkCapabilities(),
    'capabilities.refresh': () => setup.checkCapabilities(),
    'setup.ruleSuggestions': async () => {
      const existing = new Set(rules.globalRules().map((r) => `${r.toolName}|${r.pattern ?? ''}|${r.appliesTo}`));
      return suggestions.map((s) => ({
        key: s.key,
        label: s.label,
        enabled: s.rules.every((r) => existing.has(`${r.toolName}|${r.pattern ?? ''}|${r.appliesTo}`)),
      }));
    },
    'setup.enableRules': async ({ keys }) => {
      let created = 0;
      for (const suggestion of suggestions.filter((s) => keys.includes(s.key))) {
        for (const rule of enableSuggestion(suggestion, { scope: 'global' })) {
          rules.create({
            scope: 'global',
            effect: rule.effect,
            toolName: rule.toolName,
            appliesTo: rule.appliesTo,
            createdFrom: 'setup',
            ...(rule.pattern ? { pattern: rule.pattern } : {}),
          });
          created++;
        }
      }
      settingsStore.recordStep('rules', 'done');
      return { created };
    },
    'setup.skipStep': async ({ step }) => {
      await setup.skipStep(step);
      return {};
    },
    'setup.complete': async () => {
      await setup.complete();
      return rechecked({});
    },
    'setup.skip': async () => {
      await setup.skipSetup();
      return rechecked({});
    },
    'settings.get': async ({ projectId }) => ({
      ...settings.view(projectId),
      modelSuggestions: runtimes.get('claude-code')?.capabilities.models ?? [],
    }),
    'settings.saveAgent': ({ scope, settings: input }) => settings.saveAgent(scope, input),
    'settings.saveExec': async ({ defaults }) => {
      const result = await settings.saveExec(defaults);
      // A changed merge check interval applies at once (US-024 AC-1).
      if (result.ok && currentProjectId) watchMerges(currentProjectId);
      return result;
    },
    'pending.list': async ({ projectId }) => pendingOf(projectId),
    'questions.pending': async ({ projectId }) => ({
      questions: questions
        .pending()
        .filter((q) => q.projectId === projectId)
        .map(({ id, runId, storyId, batchId, seq, text, why, ruleIds, options, recommendedOptionId, allowOwn, askedAt }) => ({
          id,
          runId,
          storyId,
          batchId,
          seq,
          text,
          why,
          ruleIds,
          options,
          recommendedOptionId,
          allowOwn,
          askedAt,
        })),
    }),
    'questions.openBatch': async ({ batchId }) => {
      questions.openBatch(batchId);
      return { ok: true as const };
    },
    'questions.history': async ({ runId }) => ({
      questions: questionStore.forRun(runId).map((q) => {
        const option =
          q.answer && 'optionId' in q.answer ? q.options.find((o) => o.id === (q.answer as { optionId: string }).optionId) : undefined;
        const own = q.answer !== null && 'text' in q.answer;
        return {
          id: q.id,
          batchId: q.batchId,
          seq: q.seq,
          text: q.text,
          status: q.status,
          answer: own ? (q.answer as { text: string }).text : (option?.label ?? null),
          // An assumption's answer is the agent's own choice, not the user's (US-161).
          ownAnswer: own && q.blocking,
          rationale: q.rationale,
          assumption: !q.blocking,
          askedAt: q.askedAt,
          answeredAt: q.answeredAt,
        };
      }),
    }),
    'assumptions.list': async ({ runId }) => ({
      assumptions: assumptions.list(runId),
      needsCorrection: passRunsUpTo(runId).some((id) => execution.needsCorrection(id)),
      feedback: assumptions.correctionFeedback(runId),
    }),
    'assumptions.confirm': async ({ runId, questionIds }) => assumptions.confirm({ runId, ...(questionIds ? { questionIds } : {}) }),
    'assumptions.override': async (input) =>
      assumptions.override(input.questionId, 'optionId' in input ? { optionId: input.optionId } : { text: input.text }),
    'questions.answer': async (input) =>
      questions.answer(input.questionId, 'optionId' in input ? { optionId: input.optionId } : { text: input.text }),
    'permission.decide': async ({ id, decision, message, alwaysAllow }) => {
      const pending = broker.pending().find((p) => p.id === id);
      if (!pending) return { ok: false as const, reason: `No pending permission request ${id}.` };
      if (decision === 'allow' && alwaysAllow) {
        const rule = alwaysAllowRule(pending);
        if (!rule.ok) return { ok: false as const, reason: rule.reason };
        rules.create(rule.rule);
      }
      broker.decide(id, decision, message);
      emit?.('pending.changed', { projectId: pending.projectId });
      return { ok: true as const };
    },
    'specs.generate': async ({ projectId, target, instruction, epicIds }) =>
      specRuns.start({ projectId, target, instruction, ...(epicIds ? { epicIds } : {}) }),
    'specs.refine': async ({ projectId, path, section, instruction }) =>
      specRuns.refine({ projectId, path, instruction, ...(section ? { section } : {}) }),
    'specs.analyze': async ({ projectId, limitTo }) => specRuns.analyze({ projectId, ...(limitTo ? { limitTo } : {}) }),
    'features.wizard.create': async ({ projectId, draft, sourceIdea }) =>
      wizardView(wizards.create(projectId, compact(draft), sourceIdea ? { sourceIdea } : {})),
    'baselines.create': ({ projectId, tag }) =>
      baselineCall(async () => {
        const record = await baselines.create(projectId, tag);
        projectChanged(projectId);
        return record;
      }),
    'ideas.capture': ({ projectId, text, note, source }) =>
      ideaCall(async () => {
        const idea = await ideas.capture(projectId, { text, note: note ?? null, source });
        projectChanged(projectId);
        return idea;
      }),
    'ideas.merge': ({ projectId, ideaId, featureId }) =>
      ideaCall(async () => {
        const idea = await ideas.merge(projectId, ideaId, featureId);
        projectChanged(projectId);
        return idea;
      }),
    'ideas.dismiss': ({ projectId, ideaId, reason }) =>
      ideaCall(async () => {
        const idea = await ideas.dismiss(projectId, ideaId, reason);
        projectChanged(projectId);
        return idea;
      }),
    'features.wizard.update': ({ wizardId, step, draft }) =>
      wizardCall(() => wizardView(wizards.update(wizardId, { step, draft: compact(draft) }))),
    'impact.propose': ({ projectId, featureId }) => impactCall(() => impact.propose(projectId, featureId)),
    'impact.add': ({ projectId, featureId, ref }) =>
      impactCall(() => {
        impact.add(projectId, featureId, ref);
        return impact.view(projectId, featureId);
      }),
    'impact.remove': async ({ projectId, featureId, itemId }) => {
      impact.remove(projectId, itemId);
      return impact.view(projectId, featureId);
    },
    'delta.generate': ({ projectId, featureId, phase }) => deltas.generate(projectId, featureId, phase),
    'delta.decide': ({ itemId, decision }) => deltaCall(() => deltas.decide(itemId, decision)),
    'delta.acceptAll': ({ changeSetId }) => deltaCall(() => deltas.acceptAll(changeSetId)),
    'features.withdraw': ({ projectId, featureId, deleteStories }) =>
      featureCall(async () => {
        const result = await features.withdraw(projectId, featureId, { deleteStories });
        projectChanged(projectId);
        return result;
      }),
    'delta.chooseEpic': ({ projectId, featureId, choice }) => deltaCall(() => deltas.chooseEpic(projectId, featureId, choice)),
    'delta.apply': async ({ changeSetId, decisions }) => {
      try {
        const result = await deltas.apply(changeSetId, decisions ?? {});
        // US-106 AC-2: applied delta writes are local revisions in non-git mode.
        const projectId = new ChangeSetRepository(database.sqlite).set(changeSetId)?.projectId;
        if ('applied' in result && projectId) for (const path of result.applied) await history.record(projectId, path);
        return result;
      } catch (e) {
        if (e instanceof DeltaError) throw new IpcError('INVALID_REQUEST', e.message);
        throw e;
      }
    },
    'impact.analyse': ({ projectId, featureId }) => impact.analyse(projectId, featureId),
    'impact.cancel': async ({ projectId, featureId }) => {
      await impact.cancel(projectId, featureId);
      return {};
    },
    'impact.approve': ({ projectId, featureId }) =>
      impactCall(() => {
        const view = impact.approve(projectId, featureId);
        projectChanged(projectId);
        return view;
      }),
    'impact.clear': async ({ projectId, elementId }) => {
      impactFlags.clear(projectId, elementId);
      projectChanged(projectId);
      return {};
    },
    'features.wizard.discard': async ({ wizardId }) => {
      wizards.discard(wizardId);
      return {};
    },
    'features.wizard.review': ({ wizardId }) => reviews.review(wizardId),
    'features.wizard.answer': ({ wizardId, answers }) => reviews.answer(wizardId, answers),
    'features.wizard.editPart': ({ wizardId, partId, removed, text }) =>
      wizardCall(() => {
        reviews.editPart(wizardId, partId, { ...(removed !== undefined ? { removed } : {}), ...(text !== undefined ? { text } : {}) });
        return wizardView(wizards.get(wizardId)!);
      }),
    'features.wizard.deferQuestion': ({ wizardId, questionId }) =>
      wizardCall(() => {
        reviews.deferQuestion(wizardId, questionId);
        return wizardView(wizards.get(wizardId)!);
      }),
    'features.wizard.dismissCovered': ({ wizardId }) =>
      wizardCall(() => {
        reviews.dismissCovered(wizardId);
        return wizardView(wizards.get(wizardId)!);
      }),
    'features.wizard.withdraw': async ({ wizardId }) => {
      reviews.withdraw(wizardId);
      return {};
    },
    'features.wizard.merge': ({ wizardId, featureId }) => wizardCall(() => reviews.mergeInto(wizardId, featureId)),
    'features.wizard.save': ({ wizardId, title, approve }) =>
      wizardCall(async () => {
        const saved = await wizards.save(wizardId, { title, approve });
        const projectId = wizards.get(wizardId)?.projectId ?? currentProjectId;
        if (projectId) projectChanged(projectId);
        return saved;
      }),
    'specs.keep': async ({ runId, withoutAnswers, backToBacklog }) =>
      specRuns.keep(runId, { ...(withoutAnswers ? { withoutAnswers } : {}), ...(backToBacklog ? { backToBacklog } : {}) }),
    'specs.discard': async ({ runId }) => specRuns.discard(runId),
    'specs.split': async ({ projectId, storyId, instruction }) =>
      storySplits.split({ projectId, storyId, ...(instruction ? { instruction } : {}) }),
    'specs.keepSplit': async ({ runId }) => {
      const result = await storySplits.keepSplit(runId);
      const review = execution.specReview(runId);
      if (result.ok && review) projectChanged(review.projectId);
      return result;
    },
    'specs.discardSplit': async ({ runId }) => storySplits.discardSplit(runId),
    'specs.splitProposal': async ({ runId }) => {
      const review = execution.specReview(runId);
      if (!review || review.kind !== 'split') return null;
      const proposal = storySplits.proposal(runId);
      return {
        runId,
        state: review.state,
        reason: review.reason,
        storyId: proposal?.storyId ?? null,
        parts: proposal?.parts ?? [],
        dependents: proposal ? storySplits.dependents(review.projectId, proposal.storyId) : [],
      };
    },
    'specs.fix': async ({ runId }) => specRuns.fix(runId),
    'specs.review': async ({ runId }) => withQuestions(specRuns.review(runId)),
    'specs.openAnalysis': async ({ projectId }) => withQuestions(specRuns.openAnalysis(projectId)),
    'specs.analysisAvailable': async ({ projectId }) => {
      const workspace = paths.get(projectId);
      return { available: workspace !== undefined && (await service.hasCode(workspace, specRootOf(projectId))) };
    },
    'specs.openReview': async ({ projectId, target }) =>
      withQuestions(execution.openSpecReview(projectId, specTargetFolder(target, specRootOf(projectId)))),
    'specCommit.status': async ({ projectId }) => {
      const workspace = paths.get(projectId);
      if (!workspace || vcsModes.get(projectId) !== 'git') return { files: [], message: '' };
      const files = await specCommits(projectId).status(workspace);
      return { files, message: files.length > 0 ? specCommitMessage(files) : '' };
    },
    'specCommit.diff': async ({ projectId, path }) => ({ patch: await specCommits(projectId).diff(specFolder(projectId, '.'), path) }),
    'specCommit.commit': async ({ projectId, paths: files, message }) => {
      const result = await mapped(() => specCommits(projectId).commit(specFolder(projectId, '.'), files, message));
      if (result.ok) {
        projectChanged(projectId);
        void merges.check(projectId);
      }
      return result;
    },
    'merge.check': async ({ projectId }) => ({ merged: await merges.check(projectId) }),
    'board.runAction': async ({ projectId, storyId, action, reuseBranch, removeWorktree }) => {
      const lastRunId = execution.lastRunId(projectId, storyId);
      const space = lastRunId ? execution.executionSpace(lastRunId) : undefined;
      if (action === 'retry') execution.setRetryMode(projectId, storyId, reuseBranch ? 'reuse' : 'fresh');
      // US-170 AC-3: discarding a stopped stage run is Back to Ready — it ends the pass and keeps the branch.
      const inStage = action === 'discard' && !!index.stories(projectId).find((s) => s.storyId === storyId)?.stageId;
      const result = inStage ? await stageGates.backToReady(projectId, storyId) : await board.runAction(projectId, storyId, action);
      // US-159 AC-3: a fresh retry and a discard end the questions the stopped run left open; Resume asks them again.
      if (result.ok && lastRunId && (action === 'retry' || action === 'discard')) questions.cancelRun(lastRunId);
      // AC-3: discard offers to remove the run's worktree (the branch is kept).
      if (
        result.ok &&
        action === 'discard' &&
        removeWorktree &&
        space?.mode === 'worktree' &&
        space.worktreePath &&
        existsSync(space.worktreePath)
      ) {
        await spaceManager.remove(specFolder(projectId, '.'), space.worktreePath);
      }
      return result;
    },
    'runs.recovery': async ({ projectId, storyId }) => {
      const lastRunId = execution.lastRunId(projectId, storyId) ?? null;
      const run = lastRunId ? execution.run(lastRunId) : undefined;
      const space = lastRunId ? execution.executionSpace(lastRunId) : undefined;
      // US-170 AC-3: a stopped stage run is retried or resumed in its stage.
      const stageId = run?.stageId && index.stories(projectId).find((s) => s.storyId === storyId)?.stageId;
      const stage = stageId ? (await pipelines.passStages(projectId, storyId)).find((s) => s.id === stageId) : undefined;
      return {
        lastRunId,
        resumable: Boolean(run?.agentSessionId) && (agentAdapter?.capabilities().resume ?? false),
        gitMode: vcsModes.get(projectId) === 'git',
        hasWorktree: Boolean(space?.mode === 'worktree' && space.worktreePath && existsSync(space.worktreePath)),
        stage: stage ? { id: stage.id, name: stage.name } : null,
      };
    },
    'review.approve': async ({ projectId, storyId }) => {
      const moved = await board.move(projectId, storyId, 'done', null);
      if (!moved.ok) return moved;
      // US-162 AC-3: approval confirms the assumptions the user left unconfirmed.
      const approvedRun = execution.lastRunId(projectId, storyId);
      if (approvedRun) assumptions.confirm({ runId: approvedRun });
      const project = await projects.get(projectId);
      const stories = index.stories(projectId).map((s) => s.storyId);
      const branches = Object.fromEntries(
        stories.flatMap((id) => {
          const branch = index.storyBranch(projectId, id);
          return branch ? [[id, branch] as const] : [];
        }),
      );
      const merged = new Set(stories.filter((id) => index.mergedAt(projectId, id) !== null));
      return {
        ok: true as const,
        merge: {
          baseBranch: project?.vcsMode === 'git' ? project.baseBranch : null,
          order: mergeOrder(storyId, { dependencies: index.dependencies(projectId), branches, merged }),
        },
      };
    },
    'review.reject': async ({ projectId, storyId, reason, restoreSnapshot }) => {
      const runId = execution.lastRunId(projectId, storyId);
      const space = runId ? execution.executionSpace(runId) : undefined;
      const moved = await board.move(projectId, storyId, 'ready', null);
      if (!moved.ok) return moved;
      if (space?.mode === 'worktree' && space.branch) execution.addRejectedBranch(projectId, storyId, space.branch);
      if (restoreSnapshot && space?.mode === 'in_place' && space.snapshotId && runId) {
        const changed = execution.runResult(runId)?.computedFiles.map((f) => f.path) ?? [];
        await new SnapshotStore(snapshotRoot(options.appDataDir, projectId)).restorePaths(
          space.snapshotId,
          specFolder(projectId, '.'),
          changed,
        );
      }
      execution.setStatusNotice(projectId, storyId, reason?.trim() ? `Rejected: ${reason.trim()}` : 'Rejected.');
      projectChanged(projectId);
      return { ok: true as const };
    },
    'review.rejectedBranches': async ({ projectId, storyId }) => execution.rejectedBranches(projectId, storyId),
    // US-059: corrections resume the agent session of the reviewed run, or start fresh on the same branch.
    'review.correctionOptions': async ({ projectId, storyId }) => {
      const reason = correctionBlocker(projectId, storyId);
      const options = await correctionStages(projectId, storyId);
      return {
        resumable: reason === null,
        reason,
        ...(options ? { stages: options.stages, defaultStageId: options.defaultStageId } : {}),
      };
    },
    'review.requestCorrections': async ({ projectId, storyId, feedback, fresh }) => {
      // US-170: a story that came through a pipeline pass returns to the default stage of the pass.
      const stages = await correctionStages(projectId, storyId);
      if (stages) return returnToStage(projectId, storyId, stages.defaultStageId, feedback, fresh);
      const blocker = fresh ? null : correctionBlocker(projectId, storyId);
      if (blocker) {
        return {
          ok: false as const,
          reason: `The agent session cannot be resumed (${blocker}). Start a fresh run on the same branch instead.`,
        };
      }
      const previous = execution.correction(projectId, storyId);
      execution.setCorrection(projectId, storyId, { feedback: feedback.trim(), fresh: fresh ?? false });
      const moved = await board.move(projectId, storyId, 'in_progress', null);
      if (!moved.ok) execution.setCorrection(projectId, storyId, previous ?? null);
      // US-091: pending in-flight feedback was used for this correction.
      else inFlightDecisions.clearFeedback(projectId, storyId);
      return moved;
    },
    'review.get': async ({ projectId, storyId }) => ({
      runId: execution.lastRunId(projectId, storyId) ?? null,
      overlaps: execution.overlaps(projectId, storyId),
      gitMode: vcsModes.get(projectId) === 'git',
    }),
    'review.fileVersions': async ({ projectId, runId, path, scope }) => reviewFiles.versions(projectId, runId, path, scope),
    // US-171 (FR-151): the stage timeline of the story's pass and the overall diff of its branch.
    'stories.timeline': async ({ projectId, storyId }) =>
      storyTimeline(
        {
          store: execution,
          pass: (p, s) => pipelines.openPass(p, s) ?? pipelines.reviewPass(p, s),
          stages: (p, s) => pipelines.passStages(p, s),
          questions: (runId) => questionStore.forRun(runId),
          skillHash: async (p, name) => (await skills.resolveStage(p, name))?.uses.contentHash,
          story: (p, s) => {
            const story = index.stories(p).find((x) => x.storyId === s);
            return story && { status: story.status, stageId: story.stageId ?? null, subState: story.subState ?? null };
          },
          storyChanges: (p, runId) => coreSpaces.storyChanges(p, runId),
          gitMode: (p) => vcsModes.get(p) === 'git',
        },
        projectId,
        storyId,
      ),
    'review.openFile': async ({ projectId, runId, path }) => {
      if (!options.openPath) throw new IpcError('UNAVAILABLE', 'Opening files is not available in this process.');
      await options.openPath(reviewFiles.resolve(projectId, runId, path));
      return { ok: true as const };
    },
    'runs.permissions': async ({ runId }) =>
      permissionLog.forRun(runId).map((p) => ({
        id: p.id,
        toolName: p.toolName,
        input: p.input,
        outsideWorkspace: p.outsideWorkspace,
        requestedAt: p.requestedAt,
        decision: p.decision,
        decidedBy: p.decidedBy,
        message: p.message,
      })),
    'quality.check': async ({ projectId, path }) => quality.check(projectId, path),
    'quality.findings': async ({ projectId, path }) =>
      quality.findings(projectId, path).map(({ projectId: _p, runId: _r, ...finding }) => finding),
    'quality.applyFix': async ({ findingId }) => quality.applyFix(findingId),
    'quality.dismiss': async ({ findingId, reason }) => quality.dismiss(findingId, reason),
    'intent.create': async ({ projectId }) => {
      const path = specLayout(specRootOf(projectId)).intentPath;
      const files = workspaceFiles(projectId);
      if (await files.read(path)) throw new IpcError('CONFLICT', `${path} already exists.`);
      await files.writeAtomic(path, INTENT_TEMPLATE, { expectedHash: null });
      await reindexIn(projectId, path);
      projectChanged(projectId);
      return { path };
    },
    'clarify.current': async ({ projectId, path }) => {
      const record = clarifications.current(projectId, path);
      return record ? clarificationView(record) : null;
    },
    'clarify.start': async ({ projectId, path }) => clarifications.start(projectId, path),
    'clarify.answer': async ({ clarificationId, answers }) => clarifications.answer(clarificationId, answers),
    'clarify.saveDraft': async ({ clarificationId, answers }) => clarifications.saveDraft(clarificationId, answers),
    'clarify.finish': async ({ clarificationId }) => clarifications.finish(clarificationId),
    'clarify.cancel': async ({ clarificationId }) => clarifications.cancel(clarificationId),
    'epics.create': ({ projectId, title }) => epicChange(projectId, () => epics.create(projectId, { title })),
    'epics.merge': ({ projectId, sourceId, targetId }) =>
      epicChange(projectId, async () => (await epics.merge(projectId, sourceId, targetId), {})),
    'epics.split': ({ projectId, epicId, storyIds, title }) => epicChange(projectId, () => epics.split(projectId, epicId, storyIds, title)),
    'epics.reorder': async ({ projectId, epicIds }) => {
      epics.reorder(projectId, epicIds);
      projectChanged(projectId);
      return {};
    },
    'epics.delete': ({ projectId, epicId }) => epicChange(projectId, async () => (await epics.delete(projectId, epicId), {})),
    'epics.approveAll': ({ projectId }) => epicChange(projectId, () => epics.approveAll(projectId)),
    'stories.setEpic': ({ projectId, storyId, epicId }) =>
      epicChange(projectId, async () => (await epics.assign(projectId, storyId, epicId), {})),
    'chat.createThread': async ({ projectId, title, contextPaths }) => {
      // US-211: only workspace-relative paths inside the workspace (no absolute paths, no `..`).
      const bad = (contextPaths ?? []).find((p) => p.startsWith('/') || /^[A-Za-z]:/.test(p) || p.split(/[\\/]/).includes('..'));
      if (bad) throw new IpcError('INVALID_REQUEST', `${bad} is not a file inside the workspace.`);
      const thread = chat.createThread(projectId, title, contextPaths ?? []);
      return { id: thread.id, title: thread.title };
    },
    'chat.send': async ({ threadId, text }) => chat.send(threadId, text),
    'workshop.start': async ({ projectId, intentPath }) => workshop.start(projectId, intentPath),
    'workshop.answer': async ({ sessionId, answer }) => workshop.answer(sessionId, answer),
    'workshop.undo': async ({ sessionId }) => workshop.undo(sessionId),
    'workshop.finish': async ({ sessionId }) => workshop.finish(sessionId),
    'workshop.pause': async ({ sessionId }) => workshop.pause(sessionId),
    'setupChecklist.dismiss': async ({ projectId, dismissed }) => {
      settingsStore.setSetupChecklistDismissed(projectId, dismissed);
      projectChanged(projectId);
      return { ok: true as const };
    },
    'runs.cancel': async ({ runId }) => {
      const run = execution.run(runId);
      // US-207 AC-2: specification runs (refine, AI review fixes, split) are cancelled by their service.
      if (run && !run.storyId && specRuns.review(runId)?.state === 'running') {
        if (await storySplits.cancel(runId)) return { ok: true as const };
        return specRuns.cancel(runId);
      }
      if (!run?.storyId) return { ok: false as const, reason: `Run ${runId} is not active.` };
      const active = runs.activeRuns().some((r) => r.runId === runId);
      if (!active) return { ok: false as const, reason: `Run ${runId} is not active.` };
      const moved = await board.move(run.projectId, run.storyId, 'ready', null);
      return moved.ok ? { ok: true as const } : { ok: false as const, reason: moved.reason };
    },
    'phases.status': async ({ projectId }) => {
      const inputs = index.phaseInputs(projectId);
      const layout = specLayout(specRootOf(projectId));
      const CHECKED_PHASES: readonly string[] = ['intent', 'requirements', 'design', 'stories'];
      const qualityChecked = execution
        .runs(projectId)
        .filter((r) => r.kind === 'quality_check' && r.status === 'completed' && r.startTrigger?.startsWith('QualityCheck '))
        .map((r) => layout.phaseOf(r.startTrigger!.slice('QualityCheck '.length)))
        .filter((p): p is SpecPhase => p !== undefined && CHECKED_PHASES.includes(p));
      const generating = (Object.keys(GENERATED_PHASE) as GenerationTarget[])
        .filter((t) => execution.openSpecReview(projectId, specTargetFolder(t, specRootOf(projectId)))?.state === 'running')
        .map((t) => GENERATED_PHASE[t]!);
      const stepper = phaseStepper(inputs, { storyCount: index.storyIds(projectId).length, generating, qualityChecked });
      // US-084 AC-4: Maintenance once all initial epics (not created by a feature) are Done.
      const featureOf = new Map(index.epics(projectId).map((e) => [e.id, e.featureId]));
      const maintenance = maintenanceMode(
        board
          .board(projectId)
          .lanes.filter((l) => l.epicId !== null)
          .map((l) => ({ featureId: featureOf.get(l.epicId!) ?? null, done: l.status === 'done' || l.status === 'merged' })),
      );
      return {
        ...stepper,
        maintenance,
        phases: stepper.phases.map((p) => ({ ...p, unapprovedInputs: unapprovedInputs(p.phase, inputs) })),
      };
    },
    'trace.get': async ({ projectId, target }) => trace.trace(projectId, target),
    'trace.issues': async ({ projectId }) => trace.issues(projectId),
    'impact.flags': async ({ projectId }) => impactFlags.list(projectId),
    'impact.view': async ({ projectId, featureId }) => impact.view(projectId, featureId),
    'delta.changeSet': async ({ projectId, featureId, phase }) => deltas.view(projectId, featureId, phase) ?? null,
    'ideas.list': async ({ projectId }) => ideas.list(projectId),
    'board.startEpicPreview': async ({ projectId, epicId }) => plans.epicPreview(projectId, epicId),
    'decisions.list': ({ projectId }) => decisions.open(projectId),
    'decisions.proposeOptions': ({ itemId }) => decisionCall(() => decisions.proposeOptions(itemId)),
    'decisions.decide': ({ itemId, option, answer, defer }) =>
      decisionCall(() =>
        decisions.decide(itemId, {
          ...(option !== undefined ? { option } : {}),
          ...(answer !== undefined ? { answer } : {}),
          ...(defer !== undefined ? { defer } : {}),
        }),
      ),
    'decisions.preview': ({ projectId }) => decisions.preview(projectId),
    'decisions.apply': ({ projectId }) => decisionCall(() => decisions.apply(projectId)),
    'epicReview.get': ({ projectId, epicId }) => epicReviewCall(() => epicReviews.get(projectId, epicId)),
    'epicReview.confirm': ({ projectId, epicId, checklist }) =>
      epicReviewCall(async () => (await epicReviews.confirm(projectId, epicId, checklist), {})),
    'epicReview.skip': ({ projectId, epicId }) => epicReviewCall(async () => (await epicReviews.skip(projectId, epicId), {})),
    'epicReview.addFollowUp': ({ projectId, epicId, title, description }) =>
      epicReviewCall(() => epicReviews.addFollowUp(projectId, epicId, { title, ...(description !== undefined ? { description } : {}) })),
    'epicReview.aiCheck': ({ projectId, epicId }) => epicReviewCall(() => epicReviews.aiCheck(projectId, epicId)),
    'plan.get': async ({ projectId }) => plans.plan(projectId),
    'plan.wavePreview': ({ projectId, wave }) => planCall(() => plans.wavePreview(projectId, wave)),
    'baselines.offer': ({ projectId }) => baselineCall(() => baselines.offer(projectId)),
    'baselines.list': async ({ projectId }) => baselines.list(projectId),
    'baselines.compare': ({ projectId, tag, path }) => baselineCall(() => baselines.compare(projectId, tag, path)),
    'delta.epicProposal': async ({ projectId, featureId }) => deltas.epicProposal(projectId, featureId),
    'inflight.feedback': async ({ projectId, storyId }) => ({ feedback: inFlightDecisions.pendingFeedback(projectId, storyId) }),
    'features.list': async ({ projectId }) => features.list(projectId),
    'features.get': async ({ projectId, featureId }) => features.get(projectId, featureId) ?? null,
    'features.withdrawPreview': async ({ projectId, featureId }) => featureCall(async () => features.withdrawPreview(projectId, featureId)),
    'features.wizard.get': async ({ wizardId }) => {
      const w = wizards.get(wizardId);
      return w ? wizardView(w) : null;
    },
    'features.wizard.drafts': async ({ projectId }) => wizards.drafts(projectId),
    'features.wizard.preview': ({ wizardId, title }) => wizardCall(() => wizards.preview(wizardId, title)),
    'epics.list': async ({ projectId }) => ({
      epics: index.epics(projectId).map((e) => ({
        id: e.id,
        title: e.title,
        approval: e.approval,
        path: e.path,
        stories: index.epicStoryIds(projectId, e.id),
        requirements: index.linkTargets(projectId, e.id).filter((id) => /^(FR|NFR)-/.test(id)),
      })),
      uncovered: epics.uncovered(projectId, await mustHaves(projectId)),
    }),
    'dashboard.get': async ({ projectId }) => {
      contexts.require(projectId);
      const impacted = new Set(index.impactedPaths(projectId));
      const artifactRows = index.artifacts(projectId);
      // US-250: the card appears from the design phase on (a design artifact exists).
      const decisions = decisionSummary(
        decisionRegister(index.decisionElements(projectId)),
        artifactRows.some((a) => a.kind === 'design'),
      );
      const dashboard = buildDashboard({
        stories: index.stories(projectId).map((s) => ({ storyId: s.storyId, status: s.status })),
        runs: execution
          .runs(projectId)
          .map((r) => ({ runId: r.id, storyId: r.storyId, kind: r.kind, status: r.status, createdAt: r.createdAt, endedAt: r.endedAt })),
        queued: execution.queuedCount(projectId),
        pendingDecisions: pendingCount(pendingOf(projectId)),
        unmerged: index.unmergedDoneStories(projectId).length,
        artifacts: artifactRows.map((a) => ({ path: a.path, kind: a.kind, approval: a.approval, impacted: impacted.has(a.path) })),
        lanes: board.board(projectId).lanes,
        specRoot: specRootOf(projectId),
        chatChanges: chatChanges
          .recent(projectId, 10)
          .filter((c) => !c.isSpec)
          .map((c) => ({ runId: c.runId, path: c.path, at: c.createdAt, revertedAt: c.revertedAt })),
        featureEvents: featureEvents.recent(projectId, 10).map((e) => ({
          featureId: e.featureId,
          title: index.features(projectId).find((f) => f.id === e.featureId)?.title ?? e.featureId,
          status: e.status,
          at: e.at,
        })),
      });
      return { ...dashboard, decisions };
    },
    'workshop.get': async ({ sessionId }) => workshop.get(sessionId) ?? null,
    'workshop.current': async ({ projectId }) => workshop.current(projectId) ?? null,
    'setupChecklist.get': async ({ projectId }) => ({
      items: await setupChecklistOf(projectId),
      dismissed: settingsStore.setupChecklistDismissed(projectId),
    }),
    'chat.threads': async ({ projectId }) =>
      chat.threads(projectId).map((t) => ({
        id: t.id,
        title: t.title,
        updatedAt: t.updatedAt,
        active: chat.isAnswering(t.id),
        ...(t.contextPaths ? { contextPaths: t.contextPaths } : {}),
      })),
    'chat.messages': async ({ threadId }) =>
      chat.messages(threadId).map(({ threadId: _t, baselineRef: _b, changes, ...m }) => ({
        ...m,
        changes: changes.map((c) => ({ id: c.id, path: c.path, change: c.change, isSpec: c.isSpec, revertedAt: c.revertedAt })),
      })),
    'chat.revert': async ({ runId, changeId, confirm }) => {
      try {
        if (runId) return await chat.revert({ runId, ...(confirm ? { confirm } : {}) });
        if (changeId) return await chat.revert({ changeId, ...(confirm ? { confirm } : {}) });
        throw new Error('Name the message (runId) or the file (changeId) to revert.');
      } catch (e) {
        throw new IpcError('INVALID_REQUEST', e instanceof Error ? e.message : String(e));
      }
    },
    'chat.changeDiff': async ({ changeId }) => {
      try {
        return await chat.changeDiff(changeId);
      } catch (e) {
        throw new IpcError('INVALID_REQUEST', e instanceof Error ? e.message : String(e));
      }
    },
    'runs.active': async () =>
      runs.activeRuns().map((r) => ({
        runId: r.runId,
        projectId: r.projectId,
        storyId: r.storyId,
        title: index.stories(r.projectId).find((s) => s.storyId === r.storyId)?.title ?? r.storyId,
        // US-159 AC-4: the close dialog names runs waiting for an answer.
        awaitingAnswer: execution.run(r.runId)?.status === 'awaiting_answer',
      })),
    'runs.interruptAll': async () => {
      await runs.shutdown();
      return {};
    },
    'runs.context': async ({ runId }) => ({ context: execution.contextDigest(runId) }),
    'runs.skills': async ({ runId }) => {
      const used = execution.runSkills(runId);
      const projectId = execution.run(runId)?.projectId;
      if (used.length === 0 || !projectId) return used.map((u) => ({ ...u, changed: false }));
      const current = await skills.all(projectId).catch(() => undefined);
      // Stage runs record their stage skill from US-166 on; `run_skill` rows so far name artifact skills only.
      return used.map((u) => ({
        ...u,
        changed: !!current && u.artifact !== 'stage' && current.skills[u.artifact].uses.contentHash !== u.contentHash,
      }));
    },
    'runs.decisions': async ({ runId }) => ({
      decisions: execution.runDecisions(runId),
      rules: execution.runSkills(runId).flatMap((u) => u.rules.map((r) => ({ artifact: u.artifact, id: r.id, text: r.text }))),
    }),
    'runs.result': async ({ runId }) => execution.runResult(runId) ?? null,
    'runs.events': async ({ runId, afterSeq, limit }) => execution.runEvents(runId, afterSeq ?? 0, limit ?? -1),
    'runs.search': async ({ runId, query }) => ({
      seqs: query.trim() ? execution.searchEvents(runId, query) : [],
      total: execution.eventCount(runId),
    }),
    'runs.overview': async ({ projectId }) => {
      const titles = new Map(index.stories(projectId).map((s) => [s.storyId, s.title]));
      return execution.runsOverview(projectId).map((r) => ({ ...r, title: (r.storyId && titles.get(r.storyId)) || r.storyId || r.kind }));
    },
    'usage.summary': async ({ projectId, since }) => ({
      runtime: RUNTIME_NAMES[agentAdapter?.type ?? ''] ?? agentAdapter?.type ?? 'the agent runtime',
      ...usageTotals(execution.runUsage(projectId), since),
    }),
    'runs.list': async ({ projectId }) => {
      const meta = new Map(execution.runUsage(projectId).map((r) => [r.runId, r]));
      return execution.runs(projectId).map((r) => ({
        id: r.id,
        storyId: r.storyId,
        kind: r.kind,
        status: r.status,
        startTrigger: r.startTrigger,
        failureReason: r.failureReason,
        configSnapshot: r.configSnapshot,
        createdAt: r.createdAt,
        endedAt: r.endedAt,
        provider: meta.get(r.id)?.provider ?? null,
        model: meta.get(r.id)?.model ?? null,
        usage: meta.get(r.id)?.usage ?? null,
        stageId: r.stageId ?? null,
        passId: r.passId ?? null,
        stageSeq: r.stageSeq ?? null,
        stageTransition: r.stageTransition ?? null,
      }));
    },
    'projectSettings.get': ({ projectId }) => projectSettings.get(projectId),
    'pipeline.get': ({ projectId }) => pipelines.get(projectId),
    'pipeline.validate': ({ projectId, pipeline }) => pipelines.validate(projectId, pipeline),
    'pipeline.preview': (input) =>
      pipelines.preview(input.projectId, 'template' in input ? { template: input.template } : { pipeline: input.pipeline }),
    'pipeline.save': ({ projectId, pipeline, expectedHash }) => pipelineSaved(pipelines.save(projectId, pipeline, expectedHash)),
    'pipeline.applyTemplate': ({ projectId, template, expectedHash }) =>
      pipelineSaved(pipelines.applyTemplate(projectId, template, expectedHash)),
    'skills.list': ({ projectId }) => skills.list(projectId),
    'skills.get': ({ projectId, artifact, name }) => skills.detail(projectId, artifact, name),
    'skills.customize': ({ projectId, artifact, name }) => changedSkills(projectId, skills.customize(projectId, artifact, name)),
    'skills.save': ({ projectId, artifact, name, form, expectedHash }) =>
      changedSkills(projectId, skills.save(projectId, artifact, form, expectedHash, name)),
    'skills.reset': ({ projectId, artifact, name }) => changedSkills(projectId, skills.reset(projectId, artifact, name)),
    'skills.createStage': ({ projectId, name }) => changedSkills(projectId, skills.createStage(projectId, name)),
    'skills.importCandidates': ({ projectId }) => skills.importCandidates(projectId),
    'checks.pending': ({ projectId }) => checks.pending(projectId),
    'checks.confirm': async ({ projectId, fingerprint }) => {
      const result = await checks.confirm(projectId, fingerprint);
      if (result.ok) skillsChanged(projectId);
      return result;
    },
    'checks.runNow': async ({ runId }) => {
      const result = await checks.runNow(runId);
      const projectId = execution.run(runId)?.projectId;
      if (result.ok && projectId) projectChanged(projectId);
      return result;
    },
    'runs.checks': async ({ runId }) => execution.checkResults(runId),
    'skills.import': ({ projectId, items, replace }) => changedSkills(projectId, skills.import(projectId, items, replace)),
    'projectSettings.save': ({ projectId, settings: input }) => projectSettings.save(projectId, input),
    'projectSettings.saveInstructions': ({ projectId, content, expectedHash }) =>
      projectSettings.saveInstructions(projectId, content, expectedHash),
    'stories.blockerSection': ({ projectId, storyId }) => board.clearOptions(projectId, storyId),
    'stories.details': ({ projectId, storyId }) =>
      detailsCall(async () => {
        const details = await storyDetails.details(projectId, storyId);
        return { ...details, decisions: decisionsOfStory(projectId, storyId, details.properties.epic) };
      }),
    'decisions.forStory': async ({ projectId, storyId }) => {
      contexts.require(projectId);
      const epic = index.stories(projectId).find((s) => s.storyId === storyId)?.epicId ?? null;
      return { decisions: decisionsOfStory(projectId, storyId, epic) };
    },
    'stories.moveOptions': ({ projectId, storyId }) => board.moveOptions(projectId, storyId),
    'specCommit.runBase': async ({ projectId }) => {
      const workspace = paths.get(projectId);
      if (!workspace || vcsModes.get(projectId) !== 'git') return null;
      return specCommits(projectId).runBase(workspace);
    },
    'board.get': async ({ projectId }) => {
      contexts.require(projectId);
      const data = await board.board(projectId);
      // US-168 (FR-143): the board's columns come from the project pipeline; each card knows its allowed targets.
      const stages = (await pipelines.effective(projectId)).stages;
      const states = new Map(index.stories(projectId).map((s) => [s.storyId, s]));
      for (const column of data.columns) {
        for (const card of column.cards) {
          const s = states.get(card.storyId);
          const state = s && {
            status: s.status,
            subState: s.subState,
            approval: s.approval,
            stageId: s.stageId ?? null,
            blocked: s.blocked ?? null,
          };
          if (state) Object.assign(card, { targets: moveTargets(state, stages) });
          // US-167: Stage n of m and the stage actions (Move to <next>, Continue anyway, Back to Ready).
          if (column.status !== 'in_progress') continue;
          const actions = await stageGates.actions(projectId, card.storyId, state);
          Object.assign(card, { stage: actions && { ...actions.stage, ...actions, stage: undefined } });
        }
      }
      return { ...data, stages: stages.map((s) => ({ id: s.id, name: s.name, gate: s.gate })) };
    },
    'board.recheck': ({ projectId, storyId }) => board.recheck(projectId, storyId),
    'board.move': async ({ projectId, storyId, to, beforeStoryId, stageId, removeBlockerSection }) => {
      // US-166: a move to a pipeline stage (In Progress with `stageId`) runs that stage.
      if (stageId) {
        return board.stage(projectId, storyId, 'moveToStage', 'human', {
          stages: await pipelines.passStages(projectId, storyId),
          targetStageId: stageId,
        });
      }
      // US-168: a card in a work stage dropped on Ready goes Back to Ready (the pass ends).
      const story = index.stories(projectId).find((s) => s.storyId === storyId);
      if (to === 'ready' && story?.status === 'in_progress' && story.stageId) return stageGates.backToReady(projectId, storyId);
      return board.move(projectId, storyId, to, beforeStoryId, removeBlockerSection ? { removeBlockerSection } : {});
    },
    'stories.continueAnyway': ({ projectId, storyId }) => stageGates.continueAnyway(projectId, storyId),
    'stories.backToReady': ({ projectId, storyId }) => stageGates.backToReady(projectId, storyId),
    'mapping.save': ({ projectId, mapping, expectedHash }) => mappingSettings.save(projectId, mapping, expectedHash),
    'mapping.reset': ({ projectId, expectedHash }) => mappingSettings.reset(projectId, expectedHash),
    'epics.createFromNames': ({ projectId, names }) => createEpicsFromNames(projectId, names),
    'stories.clearBlocked': ({ projectId, storyId, removeSection, then }) =>
      board.clearBlocked(projectId, storyId, {
        ...(removeSection === undefined ? {} : { removeSection }),
        ...(then === undefined ? {} : { then }),
      }),
    'stories.markBlocked': ({ projectId, storyId, reason }) => board.markBlocked(projectId, storyId, reason),
    'stories.saveSection': ({ projectId, storyId, sectionId, body, expectedHash }) =>
      detailsCall(() => storyDetails.saveSection(projectId, storyId, sectionId, body, expectedHash)),
    'stories.returnToStage': ({ projectId, storyId, stageId, feedback, fresh }) =>
      returnToStage(projectId, storyId, stageId, feedback, fresh),
    'board.startEpic': ({ projectId, epicId }) => plans.startEpic(projectId, epicId),
    'plan.startWave': ({ projectId, wave }) => planCall(() => plans.startWave(projectId, wave)),
    'projects.gitAvailable': async () => ({ available: await service.gitAvailable() }),
    'projects.inspectFolder': ({ path }) => service.inspectFolder(path),
    'projects.checkSpecRoot': ({ path, specRoot }) => service.checkSpecRoot(path, specRoot),
    'mapping.get': ({ projectId }) => mappingSettings.get(projectId),
    'epics.draftFromNames': async ({ projectId }) => ({ drafts: epicDrafts(projectId) }),
    'mapping.previewProject': async ({ projectId, mapping: input }) => {
      const checked = mappingFromDocument(input);
      if (!checked.mapping || checked.issues.length > 0) return { ok: false as const, issues: checked.issues };
      const root = specRootOf(projectId);
      const files = importFiles(contexts.require(projectId).root, root);
      return { ok: true as const, preview: await previewImport(files, root, checked.mapping) };
    },
    'mapping.preview': async ({ path, specRoot, mapping: input }) => {
      const root = specLayout(specRoot).root;
      const files = importFiles(path, root);
      const checked = input ? mappingFromDocument(input) : null;
      if (checked && !checked.mapping) {
        throw new ProjectRegistryError('INVALID_MAPPING', checked.issues.map((i) => `${i.path}: ${i.message}`).join(' '));
      }
      const mapping = checked?.mapping ?? (await suggestImportMapping(files, root));
      return { mapping, preview: await previewImport(files, root, mapping) };
    },
    'shell.state': async () => {
      const current = currentProjectId ? await projects.get(currentProjectId) : undefined;
      return {
        projects: (await projects.list()).map((p) => ({ id: p.id, name: p.name })),
        currentProjectId: current?.id ?? null,
        specRoot: current ? specRootOf(current.id) : null,
        vcs: current
          ? current.vcsMode === 'git'
            ? { mode: 'git' as const, branch: current.baseBranch }
            : { mode: 'none' as const }
          : null,
        runs: current
          ? { running: execution.activeImplementationRuns(current.id), queued: execution.queuedCount(current.id) }
          : { running: 0, queued: 0 },
        pendingDecisions: current ? pendingCount(pendingOf(current.id)) : 0,
        storyCount: current ? index.storyIds(current.id).length : 0,
        nextStep: current ? nextStepOf(current.id, current.vcsMode) : null,
        reopening: reopeningProject,
        setupState: settingsStore.setup().setupState,
        reopenFailed: current ? null : reopenFailed,
      };
    },
  };

  // US-146 AC-2: after the first screen is interactive (main reports it; at the latest after a fallback delay), the
  // reopened project starts its watcher (with a fast reconcile), its merge checks and the Git check of its mode.
  let background: 'waiting' | 'started' = 'waiting';
  const startBackground = () => {
    if (background === 'started') return;
    background = 'started';
    const projectId = currentProjectId;
    if (!projectId || closing) return;
    watchMerges(projectId);
    void contexts.startWatching(projectId).catch(() => undefined);
    void service
      .refreshVcs(projectId)
      .then((vcs) => {
        if (!vcs || closing) return;
        vcsModes.set(projectId, vcs.mode);
        emit?.('project.changed', { projectId });
      })
      .catch(() => undefined);
  };
  void reopening.then(() => {
    if (!closing) setTimeout(startBackground, FIRST_SCREEN_FALLBACK_MS).unref?.();
  });

  // US-145 AC-4: while the last project is reopened in the background, requests wait for it instead of failing on a
  // project that is not open yet. The shell state and the capabilities answer at once (they drive the splash).
  const ANSWER_DURING_REOPEN = new Set(['shell.state', 'capabilities.get', 'system.ping']);
  const gated = handlers as Record<string, (input: never) => Promise<unknown>>;
  for (const [name, handler] of Object.entries(gated)) {
    if (ANSWER_DURING_REOPEN.has(name)) continue;
    gated[name] = async (input: never) => {
      if (reopeningProject) await reopening;
      return handler(input);
    };
  }

  return {
    handlers,
    firstScreen: () => void reopening.then(startBackground),
    setEmitter(next) {
      emit = next;
    },
    async close() {
      closing = true;
      stopMergeTimer();
      await merges.idle();
      broker.shutdown();
      questions.shutdown();
      await runs.shutdown();
      await scheduler.idle();
      await Promise.allSettled([specRuns.idle(), quality.idle(), clarifications.idle(), merges.idle(), chat.idle(), workshop.idle()]);
      await contexts.close();
      database.close();
    },
  };
}
