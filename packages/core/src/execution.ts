// SPDX-License-Identifier: Apache-2.0
// Run execution wiring (US-048): execution spaces (worktree per story run in git mode, snapshot + in place without Git)
// and the basic run prompt.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type {
  AssumptionRecord,
  ChangedFileStat,
  CheckCommand,
  DodItem,
  EffectiveSkill,
  PipelinePass,
  QuestionRecord,
  SkillRule,
  ExecutionSpaces,
  LaunchRequest,
  PreparedSpace,
  RunPromptBuilder,
  StageHandoverEntry,
  StagePromptSettings,
  StoredAnswer,
} from '@specforge/application';
import type { Stage } from '@specforge/domain';
import {
  DEFAULT_CONTEXT_BUDGET,
  INSTRUCTIONS_PATH,
  PROJECT_SKILLS_FOLDER,
  assembleContext,
  setFrontMatterKeys,
  extractElementSection,
  type SkillSource,
  type StoryInfo,
} from '@specforge/application';
import type { ExecutionSpaceManager } from '@specforge/git';
import type { SnapshotStore } from '@specforge/snapshot';
import type { ExecutionStore, IndexRepository } from '@specforge/sqlite';
import { WorkspaceFiles } from '@specforge/workspace-fs';

export interface ProjectWorkspace {
  workspacePath: string;
  vcsMode: 'git' | 'none';
  baseBranch: string | null;
  /** Specification root (US-078). */
  specRoot?: string;
  files: WorkspaceFiles;
  reindex(path: string): Promise<unknown>;
}

export interface CoreExecutionSpacesDeps {
  workspace(projectId: string): Promise<ProjectWorkspace>;
  settings(projectId: string): { worktreeRoot: string; branchPattern: string; snapshotExclusions: string[] };
  index: IndexRepository;
  store: ExecutionStore;
  spaces: ExecutionSpaceManager;
  snapshots(projectId: string): SnapshotStore;
}

/** Prepares where a run works (ADR-010, ADR-011) and records it on the run and in the story front-matter. */
export class CoreExecutionSpaces implements ExecutionSpaces {
  constructor(private readonly deps: CoreExecutionSpacesDeps) {}

  async prepare(request: LaunchRequest): Promise<PreparedSpace> {
    const { deps } = this;
    const ws = await deps.workspace(request.projectId);
    const settings = deps.settings(request.projectId);

    if (ws.vcsMode === 'none') {
      const snapshot = await deps.snapshots(request.projectId).create(ws.workspacePath, { exclusions: settings.snapshotExclusions });
      deps.store.saveExecutionSpace(request.runId, {
        mode: 'in_place',
        branch: null,
        worktreePath: null,
        baseRef: null,
        stackedOn: [],
        snapshotId: snapshot.id,
      });
      return { kind: 'ready', cwd: ws.workspacePath, workspaceRoot: ws.workspacePath, nonGit: true };
    }

    if (!ws.baseBranch) throw new Error('No base branch is configured for this project (Settings → Project).');

    // US-166 AC-1 (ADR-033): a later stage of a pass continues in the pass's worktree; its own changes start at HEAD.
    // US-170: so do corrections (new changes after the stage commits), retries and resumes of a stage run (which go on
    // from where the stopped run started, its uncommitted changes included).
    const shared = request.stage?.passId ? this.passSpace(request.stage.passId, request.runId) : undefined;
    if (shared?.space.mode === 'worktree' && shared.space.branch) {
      let worktreePath = shared.space.worktreePath;
      let baseRef = shared.space.baseRef;
      if (!worktreePath || !existsSync(worktreePath)) {
        const reused = await deps.spaces.prepare({
          repo: ws.workspacePath,
          storyId: request.storyId,
          baseBranch: ws.baseBranch,
          worktreeRoot: settings.worktreeRoot,
          predecessors: [],
          reuseBranch: shared.space.branch,
        });
        if (reused.kind !== 'ready') throw new Error(`The worktree of ${shared.space.branch} could not be prepared again.`);
        worktreePath = reused.worktreePath;
        baseRef = shared.space.baseRef ?? reused.baseRef;
      }
      const parent = request.parentRunId ? deps.store.executionSpace(request.parentRunId) : undefined;
      const continues = (request.startKind === 'retry' || request.startKind === 'resume') && parent?.stageBaseRef;
      deps.store.saveExecutionSpace(request.runId, {
        ...shared.space,
        worktreePath,
        baseRef,
        sharedWithRun: shared.space.sharedWithRun ?? shared.runId,
        stageBaseRef: continues ? parent.stageBaseRef! : await deps.spaces.head(worktreePath),
      });
      return { kind: 'ready', cwd: worktreePath, workspaceRoot: worktreePath, nonGit: false };
    }

    // US-055: resume (same agent session) and "reuse branch" retries continue in the previous run's worktree; so do
    // corrections (US-059: same branch, resumed or fresh session).
    const previous = request.parentRunId ? deps.store.executionSpace(request.parentRunId) : undefined;
    const reuse =
      request.startKind === 'resume' ||
      request.startKind === 'correct' ||
      (request.startKind === 'retry' && deps.store.retryMode(request.projectId, request.storyId) === 'reuse');
    if (reuse && previous?.mode === 'worktree' && previous.branch) {
      if (previous.worktreePath && existsSync(previous.worktreePath)) {
        deps.store.saveExecutionSpace(request.runId, { ...previous });
        return { kind: 'ready', cwd: previous.worktreePath, workspaceRoot: previous.worktreePath, nonGit: false };
      }
      const reused = await deps.spaces.prepare({
        repo: ws.workspacePath,
        storyId: request.storyId,
        baseBranch: ws.baseBranch,
        worktreeRoot: settings.worktreeRoot,
        predecessors: [],
        reuseBranch: previous.branch,
      });
      if (reused.kind === 'ready') {
        deps.store.saveExecutionSpace(request.runId, {
          mode: 'worktree',
          branch: reused.branch,
          worktreePath: reused.worktreePath,
          baseRef: reused.baseRef,
          stackedOn: [],
        });
        return { kind: 'ready', cwd: reused.worktreePath, workspaceRoot: reused.worktreePath, nonGit: false };
      }
    }
    const status = new Map(deps.index.stories(request.projectId).map((s) => [s.storyId, s.status]));
    const predecessors = deps.index
      .dependencies(request.projectId)
      // Merged predecessors are part of the base branch already (US-024 AC-3).
      .filter(
        (d) =>
          d.from === request.storyId &&
          d.type === 'blocking' &&
          status.get(d.to) === 'done' &&
          deps.index.mergedAt(request.projectId, d.to) === null,
      )
      .map((d) => deps.index.storyBranch(request.projectId, d.to))
      .filter((b): b is string => b !== null);
    const result = await deps.spaces.prepare({
      repo: ws.workspacePath,
      storyId: request.storyId,
      baseBranch: ws.baseBranch,
      worktreeRoot: settings.worktreeRoot,
      predecessors,
      branchPattern: settings.branchPattern,
    });
    if (result.kind === 'blocked_conflict')
      return { kind: 'blocked_conflict', files: result.files, message: result.pendingDecision.message };

    deps.store.saveExecutionSpace(request.runId, {
      mode: 'worktree',
      branch: result.branch,
      worktreePath: result.worktreePath,
      baseRef: result.baseRef,
      stackedOn: result.stackedOn,
      // The first stage of a pass starts at the branch base.
      ...(request.stage ? { stageBaseRef: result.baseRef } : {}),
    });
    await this.recordBranch(ws, request, result.branch);
    return { kind: 'ready', cwd: result.worktreePath, workspaceRoot: result.worktreePath, nonGit: false };
  }

  async changes(request: LaunchRequest): Promise<ChangedFileStat[]> {
    // A stage run's changes are those since its stage base (earlier stages are committed, US-166).
    return this.changesSince(request.projectId, request.runId, 'stage');
  }

  /** US-171 AC-3: everything the story branch changed — since the branch base (git) or the run's snapshot. */
  storyChanges(projectId: string, runId: string): Promise<ChangedFileStat[]> {
    return this.changesSince(projectId, runId, 'branch');
  }

  private async changesSince(projectId: string, runId: string, from: 'stage' | 'branch'): Promise<ChangedFileStat[]> {
    const space = this.deps.store.executionSpace(runId);
    if (!space) return [];
    const base = from === 'stage' ? (space.stageBaseRef ?? space.baseRef) : space.baseRef;
    if (space.mode === 'worktree' && space.worktreePath && base) return this.deps.spaces.worktreeChanges(space.worktreePath, base);
    if (space.mode === 'in_place' && space.snapshotId) {
      const ws = await this.deps.workspace(projectId);
      const changes = await this.deps.snapshots(projectId).diff(space.snapshotId, ws.workspacePath);
      return changes.map((c) => ({ path: c.path, change: c.change, ...statsFromPatch(c.patch) }));
    }
    return [];
  }

  /** US-166 AC-4: undoes a stage run's changes (git: back to its stage base; non-git: its snapshot). */
  async restore(request: LaunchRequest): Promise<void> {
    const space = this.deps.store.executionSpace(request.runId);
    if (!space) return;
    const base = space.stageBaseRef ?? space.baseRef;
    if (space.mode === 'worktree' && space.worktreePath && base) return this.deps.spaces.restore(space.worktreePath, base);
    if (space.mode === 'in_place' && space.snapshotId) {
      const ws = await this.deps.workspace(request.projectId);
      await this.deps.snapshots(request.projectId).restore(space.snapshotId, ws.workspacePath);
    }
  }

  /** US-166 AC-5: commits a stage on the story branch; non-git mode has no commit (the next stage's snapshot marks the boundary). */
  async commitStage(request: LaunchRequest, info: { stageName: string; summary: string }): Promise<string | null> {
    const space = this.deps.store.executionSpace(request.runId);
    if (space?.mode !== 'worktree' || !space.worktreePath) return null;
    return this.deps.spaces.commitStage(space.worktreePath, { storyId: request.storyId, ...info });
  }

  /** The latest earlier run of the pass with an execution space. */
  private passSpace(passId: string, runId: string) {
    for (const run of this.deps.store.passRuns(passId).reverse()) {
      if (run.id === runId) continue;
      const space = this.deps.store.executionSpace(run.id);
      if (space) return { runId: run.id, space };
    }
    return undefined;
  }

  /** `branch:` is set in the story front-matter when a run starts (data_model.md §1.3). */
  private async recordBranch(ws: ProjectWorkspace, request: LaunchRequest, branch: string): Promise<void> {
    const path = this.deps.index.storyPath(request.projectId, request.storyId);
    if (!path) return;
    const file = await ws.files.read(path);
    if (!file) return;
    await ws.files.writeAtomic(
      path,
      // US-180: one added line; merge detection reads it from the index (also for imported files).
      setFrontMatterKeys(file.content, { branch }),
      { expectedHash: file.hash },
    );
    await ws.reindex(path);
  }
}

/** What a stage run's prompt needs from the pipeline (US-166). */
export interface StagePromptSource {
  /** Skill, gate, write scope and maximum duration of the stage, read at launch. */
  settings(projectId: string, stageId: string): Promise<Stage | undefined>;
  skill(projectId: string, name: string): Promise<EffectiveSkill | undefined>;
  pass(passId: string): PipelinePass | undefined;
  /** Questions and assumptions of a run, for the handover. */
  questions(runId: string): QuestionRecord[];
  assumptions(runId: string): AssumptionRecord[];
}

/** Collects the inputs of the ContextAssembler (US-050) and stores the assembled context on the run (FR-037). */
export class ContextPromptBuilder implements RunPromptBuilder {
  constructor(
    private readonly workspace: (projectId: string) => Promise<ProjectWorkspace>,
    private readonly index: IndexRepository,
    private readonly store: ExecutionStore,
    /** Effective skills (US-117); the base implementation skill when absent. */
    private readonly skills?: SkillSource,
    private readonly budget = DEFAULT_CONTEXT_BUDGET,
    /** Pipeline stages (US-166); stage runs fail without it. */
    private readonly stages?: StagePromptSource,
  ) {}

  async build(request: LaunchRequest): Promise<{
    prompt: string;
    systemAppend: string;
    dod: DodItem[];
    checks: CheckCommand[];
    rules: SkillRule[];
    stage?: StagePromptSettings;
  }> {
    const { projectId, storyId } = request;
    const ws = await this.workspace(projectId);
    const read = async (path: string) => (await ws.files.read(path))?.content ?? '';
    const stories = new Map(this.index.stories(projectId).map((s) => [s.storyId, s]));
    const info = (id: string): StoryInfo => ({
      id,
      title: stories.get(id)?.title ?? id,
      status: stories.get(id)?.status ?? 'backlog',
      summary: this.store.latestSummary(projectId, id),
      changedFiles: this.store.touchedFiles(projectId, id),
    });

    const storyPath = this.index.storyPath(projectId, storyId);
    const epicId = this.index.storyEpicId(projectId, storyId);
    const linked = [];
    for (const target of this.index.linkTargets(projectId, storyId)) {
      const element = this.index.element(projectId, target);
      if (!element || element.type === 'story' || element.type === 'epic') continue;
      linked.push({
        id: target,
        title: element.title,
        path: element.artifactPath,
        text: extractElementSection(await read(element.artifactPath), target),
      });
    }
    const epicElement = epicId ? this.index.element(projectId, epicId) : undefined;
    const epic = epicId
      ? {
          id: epicId,
          title: epicElement?.title ?? epicId,
          goal: epicElement ? sectionText(await read(epicElement.artifactPath), 'Goal') : null,
          siblings: this.index.epicStoryIds(projectId, epicId).map(info),
        }
      : null;
    const predecessors = this.index
      .dependencies(projectId)
      .filter((d) => d.from === storyId && d.type === 'blocking')
      .map((d) => info(d.to));
    // US-092 AC-3: a rework story gets the Done stories it changes with their text, run summary and changed files.
    const reworks = [];
    for (const id of stories.get(storyId)?.reworks ?? []) {
      const path = this.index.storyPath(projectId, id);
      reworks.push({ ...info(id), content: path ? await read(path) : '' });
    }
    const instructions = (await read(INSTRUCTIONS_PATH)).trim() || null;
    // US-059: review feedback; a fresh agent session also gets the summary of the run being corrected.
    const correction = request.startKind === 'correct' ? this.store.correction(projectId, storyId) : undefined;
    // US-170 (UC-059 3a): a stage correction in a fresh session gets the summary of that stage's previous run.
    const stageSummary =
      correction?.fresh && request.stage && request.parentRunId
        ? (this.store.runResult(request.parentRunId)?.result?.summary ?? null)
        : null;
    const previousSummary = correction?.fresh ? (stageSummary ?? this.store.latestSummary(projectId, storyId)) : null;

    const stage = request.stage ? await this.stageInput(request) : undefined;
    const skill = stage ? stage.skill : await this.skills?.resolve(projectId, 'implementation');
    const assembled = assembleContext({
      ...(stage ? { stage } : {}),
      ...(ws.specRoot ? { specRoot: ws.specRoot } : {}),
      ...(skill ? { skill } : {}),
      story: { id: storyId, title: stories.get(storyId)?.title ?? storyId, content: storyPath ? await read(storyPath) : '' },
      startKind: request.startKind,
      ...(correction ? { feedback: correction.feedback } : {}),
      ...(previousSummary ? { previousSummary } : {}),
      instructions,
      linked,
      epic,
      predecessors,
      reworks,
      concurrent: this.store
        .activeStories(projectId, storyId)
        .map((id) => ({ id, title: stories.get(id)?.title ?? id, touchedFiles: this.store.touchedFiles(projectId, id) })),
      // US-107 AC-2: correction rounds learn which other stories change the same files.
      ...(request.startKind === 'correct'
        ? { overlaps: this.store.overlaps(projectId, storyId).map((o) => ({ ...o, title: stories.get(o.storyId)?.title ?? o.storyId })) }
        : {}),
      budget: this.budget,
    });
    this.store.setContextDigest(request.runId, [assembled.prompt, '', '--- System prompt appendix ---', assembled.systemAppend].join('\n'));
    this.store.saveRunSkills(request.runId, assembled.skills);
    // US-123: the skill's check commands run after the agent (base skills declare none).
    return {
      prompt: assembled.prompt,
      systemAppend: assembled.systemAppend,
      dod: assembled.dod,
      checks: skill?.checks ?? [],
      // US-151: cited rule ids are validated against the snapshot of the skills the run used.
      rules: assembled.skills.flatMap((u) => u.rules),
      ...(stage
        ? { stage: { name: stage.name, writeScope: stage.writeScope, ...(stage.maxDurationS ? { maxDurationS: stage.maxDurationS } : {}) } }
        : {}),
    };
  }

  /** The pinned stages with the skill each uses now (for the handover headings). */
  private async withSkills(projectId: string, pinned: readonly { id: string; name: string }[]) {
    return Promise.all(
      pinned.map(async (s) => ({ ...s, skill: (await this.stages!.settings(projectId, s.id))?.skill ?? 'implementation' })),
    );
  }

  /** US-166 AC-3: the stage's settings and skill (read at launch) and the handover of the earlier stages of the pass. */
  private async stageInput(request: LaunchRequest) {
    const { projectId } = request;
    const { stageId, passId } = request.stage!;
    if (!this.stages) throw new Error('Stage runs are not available.');
    const settings = await this.stages.settings(projectId, stageId);
    if (!settings) throw new Error(`The stage "${stageId}" is no longer in the pipeline.`);
    const skill = await this.stages.skill(projectId, settings.skill);
    if (!skill) throw new Error(`The stage "${settings.name}" uses the unknown skill "${settings.skill}".`);
    const pass = passId ? this.stages.pass(passId) : undefined;
    const pinned = pass?.stages ?? [{ id: stageId, name: settings.name }];
    const seq = Math.max(1, pinned.findIndex((s) => s.id === stageId) + 1);
    return {
      id: stageId,
      name: settings.name,
      seq,
      total: pinned.length,
      writeScope: settings.writeScope,
      skill,
      handover: passId ? stageHandover(this.store, this.stages, passId, request.runId, await this.withSkills(projectId, pinned)) : [],
      ...(settings.maxDurationS ? { maxDurationS: settings.maxDurationS } : {}),
    };
  }
}

const answerText = (q: Pick<QuestionRecord, 'options'>, answer: StoredAnswer | null): string =>
  !answer ? '' : 'text' in answer ? answer.text : (q.options.find((o) => o.id === answer.optionId)?.label ?? answer.optionId);

/**
 * US-166 AC-3 (ADR-033): the completed earlier stages of the pass, oldest first — the latest completed run per stage
 * before the current run, with summary, plan, decisions, answered questions, assumptions and diff statistics.
 */
export function stageHandover(
  store: ExecutionStore,
  questions: Pick<StagePromptSource, 'questions' | 'assumptions'>,
  passId: string,
  currentRunId: string,
  pinned: readonly { id: string; name: string; skill?: string }[],
): StageHandoverEntry[] {
  const latest = new Map<string, string>();
  for (const run of store.passRuns(passId)) {
    if (run.id === currentRunId) break;
    if (run.stageId && (run.status === 'completed' || run.status === 'completed_no_result')) latest.set(run.stageId, run.id);
  }
  const entries: StageHandoverEntry[] = [];
  for (const stage of pinned) {
    const runId = latest.get(stage.id);
    if (!runId) continue;
    const outcome = store.runResult(runId);
    const files = outcome?.computedFiles ?? [];
    entries.push({
      stageId: stage.id,
      stageName: stage.name,
      skillName: stage.skill ?? 'implementation',
      outcome: outcome?.result?.outcome ?? null,
      summary: outcome?.result?.summary ?? null,
      plan: outcome?.result?.plan ?? null,
      decisions: store.runDecisions(runId).map((d) => ({ text: d.text, ruleIds: d.ruleIds })),
      questions: questions
        .questions(runId)
        .filter((q) => q.blocking && q.status === 'answered')
        .map((q) => ({ text: q.text, answer: answerText(q, q.answer) })),
      assumptions: questions
        .assumptions(runId)
        .filter((a): a is AssumptionRecord & { status: 'assumed' | 'confirmed' | 'overridden' } =>
          ['assumed', 'confirmed', 'overridden'].includes(a.status),
        )
        .map((a) => ({
          question: a.text,
          chosen: answerText(a, a.answer),
          state: a.status,
          override: a.override ? answerText(a, a.override) : null,
        })),
      diff: {
        files: files.length,
        additions: files.reduce((n, f) => n + f.additions, 0),
        deletions: files.reduce((n, f) => n + f.deletions, 0),
        paths: files.map((f) => f.path),
      },
    });
  }
  return entries;
}

/** `.claude/skills/<name>/SKILL.md` files of a workspace, for the explicit import only (US-120, NFR-034). */
export async function claudeSkillFiles(root: string): Promise<{ path: string; content: string }[]> {
  const files = new WorkspaceFiles(root, { artifactRoots: ['.claude/skills'] });
  const out: { path: string; content: string }[] = [];
  for (const path of await files.list()) {
    if (!/^\.claude\/skills\/[^/]+\/SKILL\.md$/.test(path)) continue;
    const file = await files.read(path);
    if (file) out.push({ path, content: file.content });
  }
  return out;
}

/** The files below `.specforge/skills/` of a workspace (US-117, ADR-027). */
export async function projectSkillFiles(files: WorkspaceFiles): Promise<{ path: string; content: string; modifiedAt: string | null }[]> {
  const out: { path: string; content: string; modifiedAt: string | null }[] = [];
  for (const path of await files.list()) {
    if (!path.startsWith(`${PROJECT_SKILLS_FOLDER}/`)) continue;
    const file = await files.read(path);
    if (file) out.push({ path, content: file.content, modifiedAt: await files.modifiedAt(path) });
  }
  return out;
}

/** Text of a `## <name>` section. */
function sectionText(markdown: string, name: string): string | null {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${name.toLowerCase()}`);
  if (start < 0) return null;
  const end = lines.findIndex((l, i) => i > start && /^#{1,2}\s/.test(l));
  const text = lines
    .slice(start + 1, end < 0 ? lines.length : end)
    .join('\n')
    .trim();
  return text || null;
}

/** Additions and deletions of a unified diff (file headers excluded). */
export function statsFromPatch(patch: string | undefined): { additions: number; deletions: number } {
  let additions = 0;
  let deletions = 0;
  for (const line of (patch ?? '').split('\n')) {
    if (line.startsWith('+++') || line.startsWith('---')) continue;
    if (line.startsWith('+')) additions += 1;
    else if (line.startsWith('-')) deletions += 1;
  }
  return { additions, deletions };
}

export const snapshotRoot = (appDataDir: string, projectId: string): string => join(appDataDir, 'snapshots', projectId);
