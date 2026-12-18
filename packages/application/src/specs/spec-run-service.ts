// SPDX-License-Identifier: Apache-2.0
// Specification runs (US-027, ADR-014): the agent works in the main workspace with writes restricted to the target spec
// folder; the folder is snapshotted before the run, produced files are validated afterwards and the user keeps or
// discards the changes (Discard restores the snapshot).
import type { RunConfig, RunEventRecord } from '../execution/execution-service.js';
import type { PermissionRunContext } from '../permissions/permission-broker.js';
import type { AgentAdapter, AgentEvent, PermissionAnswer, PermissionAsk, RunKind } from '../ports/agent-adapter.js';
import type { NewRun, RunStatus } from '../scheduling/ports.js';
import type { GenerationTarget } from './approval-service.js';
import { specLayout, type SpecLayout } from '@specforge/domain';
import { DECISIONS_INSTRUCTION, DECISIONS_RESULT_FIELD } from '../execution/result-parser.js';
import { runAgent, type AgentRunQuestions } from './agent-run.js';
import { BASE_SKILL_SOURCE, baseSkill, type SkillSource } from '../skills/skill-service.js';
import { skillArtifactOf, skillPrompt, type EffectiveSkill, type RunSkillUse } from '../skills/skills.js';
import { CHECKED_SKILL_ARTIFACTS, validateSpecFiles, type SpecIndexView, type SpecValidationIssue } from './spec-validation.js';

const TARGETS: readonly GenerationTarget[] = ['requirements', 'design', 'epics', 'stories', 'test_concepts'];

/** Folder a generation writes below the project's specification root (data_model.md §1, US-078). */
export function specTargetFolder(target: GenerationTarget, specRoot?: string): string {
  return specLayout(specRoot).folders[target];
}

/** Folders of the default root `spec` (projects without `specRoot`). */
export const SPEC_TARGET_FOLDERS: Readonly<Record<GenerationTarget, string>> = Object.fromEntries(
  TARGETS.map((t) => [t, specTargetFolder(t)]),
) as Record<GenerationTarget, string>;

export type SpecReviewState = 'running' | 'open' | 'failed' | 'cancelled' | 'kept' | 'discarded' | 'superseded';

export interface SpecFileChange {
  /** Workspace-relative POSIX path. */
  path: string;
  change: 'A' | 'M' | 'D';
  /** Unified diff for text files. */
  patch?: string;
}

export interface SpecReviewRecord {
  runId: string;
  projectId: string;
  /** Target folder, e.g. `spec/02_requirements` (below the project's specification root). */
  target: string;
  kind: RunKind;
  instruction: string;
  snapshotId: string;
  /** The run whose review this follow-up ("Ask agent to fix") replaced. */
  parentRunId: string | null;
  state: SpecReviewState;
  files: SpecFileChange[];
  issues: SpecValidationIssue[];
  /** Why the run failed or was cancelled. */
  reason: string | null;
  createdAt: string;
}

export interface SpecRunStore {
  createRun(projectId: string, run: NewRun): string;
  setRunStatus(runId: string, status: RunStatus, reason?: string): void;
  markStarted(runId: string, at: string): void;
  setSessionId(runId: string, sessionId: string): void;
  appendEvents(runId: string, events: RunEventRecord[]): void;
  saveSpecReview(review: SpecReviewRecord): void;
  specReview(runId: string): SpecReviewRecord | undefined;
  /** A review of the target folder that is running or not yet kept/discarded. */
  openSpecReview(projectId: string, target: string): SpecReviewRecord | undefined;
  /** All runs of the project that are running or not yet kept/discarded. */
  openSpecReviews(projectId: string): SpecReviewRecord[];
  /** The assembled prompt of the run (FR-037). */
  setContextDigest?(runId: string, context: string): void;
  /** The skills the run used (`run_skill`, FR-128). */
  saveRunSkills?(runId: string, uses: readonly RunSkillUse[]): void;
}

/** Target-folder snapshots (SnapshotStore, ADR-014). */
export interface SpecSnapshots {
  capture(projectId: string, folder: string): Promise<string>;
  changes(projectId: string, folder: string, snapshotId: string): Promise<SpecFileChange[]>;
  restore(projectId: string, folder: string, snapshotId: string): Promise<void>;
}

export interface SpecRunDeps {
  store: SpecRunStore;
  snapshots: SpecSnapshots;
  files: { read(projectId: string, path: string): Promise<string | null> };
  index(projectId: string): SpecIndexView;
  adapter: AgentAdapter | undefined;
  workspace(projectId: string): { root: string; nonGit: boolean; specRoot?: string };
  implementationActive(projectId: string): boolean;
  /** Epics of the project (story generation runs for approved epics only, US-036). */
  epics?(projectId: string): ReadonlyArray<{ id: string; approval: 'draft' | 'approved' }>;
  env(projectId: string): Promise<{ env: Record<string, string>; secrets: string[] }>;
  config(projectId: string): RunConfig;
  permissions: { ask(run: PermissionRunContext, ask: PermissionAsk): Promise<PermissionAnswer> };
  approvals: {
    /** `backToBacklog`: Ready stories that also go back to Backlog in the same write (US-207 AC-3). */
    markDraftAfterAiChange(
      projectId: string,
      paths: readonly string[],
      runId: string,
      options?: { backToBacklog?: readonly string[] },
    ): Promise<void>;
  };
  /** Stories in Ready among the paths (US-207 AC-3): a kept change sends them back to Backlog. */
  readyStories?(projectId: string, paths: readonly string[]): ReadonlyArray<{ storyId: string; path: string }>;
  reindex(projectId: string, paths: readonly string[]): Promise<void>;
  /** A workspace writer started or ended (→ Scheduler `WorkspaceWriterChanged`, FR-116b). */
  onWritersChanged(projectId: string): void;
  /** The changes of a run were kept (e.g. an *Apply fix* proposal, US-029). */
  onKept?(review: SpecReviewRecord): void;
  /** The review is ready (or the run failed). */
  onReviewReady?(review: SpecReviewRecord): void;
  emit?(runId: string, event: AgentEvent, seq: number): void;
  now(): string;
  /** Why AI actions are disabled (capability gating, US-013), or null. */
  aiDisabledReason?(): string | null;
  /** Whole-workspace snapshot of analyze runs (US-080 AC-5): detects and restores changes outside the specification folder. */
  workspaceGuard?: WorkspaceGuard;
  /** Effective skills (US-117); the base skills when absent. */
  skills?: SkillSource;
  /** Project instructions (FR-050, `.specforge/instructions.md`). */
  instructions?(projectId: string): Promise<string | null>;
  /** QuestionBroker (US-160): the runs ask blocking questions; `openCount` gates *Keep* of an ended run. */
  questions?: AgentRunQuestions & { openCount(runId: string): number };
}

export interface WorkspaceGuard {
  capture(projectId: string): Promise<string>;
  /** Workspace-relative paths changed since the snapshot outside `specRoot`. */
  changedOutside(projectId: string, snapshotId: string, specRoot: string): Promise<string[]>;
  restore(projectId: string, snapshotId: string, paths: readonly string[]): Promise<void>;
}

/** Codebase analysis of an adopted project (US-080, UC-030). */
export interface AnalyzeRequest {
  projectId: string;
  /** Workspace-relative folders the analysis is limited to; the whole workspace when absent. */
  limitTo?: readonly string[];
}

export interface SpecRunRequest {
  projectId: string;
  target: GenerationTarget;
  instruction: string;
  kind?: Extract<RunKind, 'generate' | 'refine'>;
  /** Story generation for these approved epics only (US-036); all approved epics when absent. */
  epicIds?: readonly string[];
}

export interface RefineRequest {
  projectId: string;
  /** The artifact to refine: a Markdown file below the specification root. */
  path: string;
  /** Heading of the section to refine; the whole artifact when absent. */
  section?: string;
  instruction: string;
}

type SpecRunKind = Extract<RunKind, 'generate' | 'refine' | 'analyze'>;

export type StartResult = { ok: true; runId: string } | { ok: false; reason: string };

/** Folder snapshotted for a run: the target folder, or the folder of a refined artifact. */
const snapshotFolder = (target: string): string => (target.endsWith('.md') ? target.slice(0, target.lastIndexOf('/')) : target);
const overlapping = (a: string, b: string) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
export type ReviewResult =
  | { ok: true }
  | { ok: false; reason: string }
  /** US-207 AC-3: keeping would put a Draft story in Ready; confirm with `backToBacklog`. */
  | { ok: false; reason: string; confirm: 'back_to_backlog'; stories: string[] };

const REVIEWABLE: ReadonlySet<SpecReviewState> = new Set(['open', 'failed', 'cancelled']);
const NO_ADAPTER = 'No agent adapter is available to run specification generation yet.';

export class SpecRunService {
  private readonly active = new Map<string, Promise<void>>();
  private readonly cancels = new Map<string, () => Promise<void>>();
  /** Workspace snapshots of running analyze runs (US-080 AC-5). */
  private readonly guards = new Map<string, string>();

  constructor(private readonly deps: SpecRunDeps) {}

  start(request: SpecRunRequest): Promise<StartResult> {
    const folder = this.layout(request.projectId).folders[request.target];
    const selection = request.target === 'stories' ? this.epicSelection(request) : { ok: true as const, epicIds: [] };
    if (!selection.ok) return Promise.resolve(selection);
    const epics = selection.epicIds.length ? `\n\nGenerate stories only for the epics ${selection.epicIds.join(', ')}.` : '';
    return this.launch({
      projectId: request.projectId,
      target: folder,
      kind: request.kind ?? 'generate',
      instruction: `${request.instruction}${epics}`,
      parent: null,
    });
  }

  /** US-036 AC-1: stories are generated for all or selected approved epics; projects without epics generate without. */
  private epicSelection(request: SpecRunRequest): { ok: true; epicIds: readonly string[] } | { ok: false; reason: string } {
    const epics = this.deps.epics?.(request.projectId) ?? [];
    if (epics.length === 0) return { ok: true, epicIds: [] };
    const approved = new Set(epics.filter((e) => e.approval === 'approved').map((e) => e.id));
    if (request.epicIds === undefined) {
      if (approved.size === 0) return { ok: false, reason: 'Approve the epic structure before generating stories.' };
      return { ok: true, epicIds: [...approved] };
    }
    if (request.epicIds.length === 0) return { ok: false, reason: 'Select at least one approved epic.' };
    const refused = request.epicIds.filter((id) => !approved.has(id));
    if (refused.length) return { ok: false, reason: `Stories are generated for approved epics only: ${refused.join(', ')}.` };
    return { ok: true, epicIds: request.epicIds };
  }

  /** Refine with AI (US-030, UC-008): a `refine` run that may change only this artifact; reviewed like generations. */
  refine(request: RefineRequest): Promise<StartResult> {
    const { path, section } = request;
    const { root } = this.layout(request.projectId);
    if (!path.startsWith(`${root}/`) || !path.endsWith('.md') || path.split('/').some((s) => s === '..' || s === '.' || s === '')) {
      return Promise.resolve({ ok: false, reason: `Only specification artifacts (${root}/**/*.md) can be refined.` });
    }
    const scope = section ? `Change only the section "${section}" of ${path}; keep the rest of the file unchanged.` : `Refine ${path}.`;
    return this.launch({
      projectId: request.projectId,
      target: path,
      kind: 'refine',
      instruction: `${scope}\n\n${request.instruction}`,
      parent: null,
    });
  }

  /** US-080: drafts intent, requirements and design from the existing code; writes only below the specification root. */
  analyze(request: AnalyzeRequest): Promise<StartResult> {
    const folders = (request.limitTo ?? []).map((f) => f.replace(/\/+$/, '')).filter((f) => f !== '');
    const invalid = folders.find((f) => f.startsWith('/') || /^[A-Za-z]:/.test(f) || f.split(/[\\/]/).some((s) => s === '..'));
    if (invalid !== undefined) return Promise.resolve({ ok: false, reason: `"${invalid}" is not a folder inside the workspace.` });
    const limit = folders.length ? `\n\nLimit the analysis to these folders: ${folders.join(', ')}.` : '';
    return this.launch({
      projectId: request.projectId,
      target: this.layout(request.projectId).root,
      kind: 'analyze',
      instruction: `Analyse the existing codebase and draft the current-state specifications.${limit}`,
      parent: null,
    });
  }

  /** The running or undecided codebase analysis of the project (US-080). */
  openAnalysis(projectId: string): SpecReviewRecord | undefined {
    const review = this.deps.store.openSpecReview(projectId, this.layout(projectId).root);
    return review?.kind === 'analyze' ? review : undefined;
  }

  private layout(projectId: string): SpecLayout {
    return specLayout(this.deps.workspace(projectId).specRoot);
  }

  review(runId: string): SpecReviewRecord | undefined {
    return this.deps.store.specReview(runId);
  }

  /** Open questions of the run (US-160 AC-4). */
  openQuestions(runId: string): number {
    return this.deps.questions?.openCount(runId) ?? 0;
  }

  /**
   * Keep: the changed artifacts are re-indexed and need a new human approval (Draft, `generated_by`). Refused while
   * questions of the run are open (US-160 AC-4) unless `withoutAnswers`, which cancels them.
   */
  async keep(runId: string, options: { withoutAnswers?: boolean; backToBacklog?: boolean } = {}): Promise<ReviewResult> {
    const review = this.reviewable(runId);
    if (!review.ok) return review;
    const paths = review.record.files.filter((f) => f.change !== 'D').map((f) => f.path);
    // US-207 AC-3: no Draft story is ever in Ready — a kept change sends Ready stories back to Backlog, after asking.
    const ready = this.deps.readyStories?.(review.record.projectId, paths) ?? [];
    if (ready.length > 0 && !options.backToBacklog) {
      const ids = ready.map((r) => r.storyId);
      const verb = ids.length === 1 ? 'goes' : 'go';
      return {
        ok: false,
        confirm: 'back_to_backlog',
        stories: ids,
        reason: `${ids.join(', ')} ${verb} back to Backlog until you approve ${ids.length === 1 ? 'it' : 'them'} again.`,
      };
    }
    const open = this.openQuestions(runId);
    if (open > 0 && !options.withoutAnswers) {
      const count = open === 1 ? '1 question of this run is' : `${open} questions of this run are`;
      return { ok: false, reason: `${count} still open. Answer them or keep without answers.` };
    }
    if (open > 0) this.deps.questions?.cancelRun(runId);
    await this.deps.reindex(
      review.record.projectId,
      review.record.files.map((f) => f.path),
    );
    await this.deps.approvals.markDraftAfterAiChange(review.record.projectId, paths, runId, {
      backToBacklog: ready.map((r) => r.path),
    });
    this.save({ ...review.record, state: 'kept' });
    this.deps.onKept?.(review.record);
    return { ok: true };
  }

  /** Discard: the target folder is restored from the pre-run snapshot. */
  async discard(runId: string): Promise<ReviewResult> {
    const review = this.reviewable(runId);
    if (!review.ok) return review;
    const { projectId, target, snapshotId, files } = review.record;
    if (this.openQuestions(runId) > 0) this.deps.questions?.cancelRun(runId);
    await this.deps.snapshots.restore(projectId, snapshotFolder(target), snapshotId);
    await this.deps.reindex(
      projectId,
      files.map((f) => f.path),
    );
    this.save({ ...review.record, state: 'discarded' });
    return { ok: true };
  }

  /** Ask agent to fix: a follow-up run gets the issues; its review covers all changes since the original snapshot. */
  async fix(runId: string): Promise<StartResult> {
    const review = this.reviewable(runId);
    if (!review.ok) return review;
    const { record } = review;
    if (record.issues.length === 0) return { ok: false, reason: 'There are no validation issues to fix.' };
    this.save({ ...record, state: 'superseded' });
    const issues = record.issues.map((i) => `- ${i.path}: ${i.message}`).join('\n');
    const started = await this.launch({
      projectId: record.projectId,
      target: record.target,
      kind: record.kind === 'refine' || record.kind === 'analyze' ? record.kind : 'generate',
      instruction: `${record.instruction}\n\nThe files you produced have validation issues. Fix them:\n${issues}`,
      parent: record,
    });
    if (!started.ok) this.save({ ...record });
    return started;
  }

  /** Cancels an active run (US-207 AC-2); its review ends *cancelled* and can still be discarded. */
  async cancel(runId: string): Promise<ReviewResult> {
    const cancel = this.cancels.get(runId);
    if (!cancel) return { ok: false, reason: `Run ${runId} is not active.` };
    await cancel();
    return { ok: true };
  }

  /** Waits for the active runs (tests, shutdown). */
  async idle(): Promise<void> {
    await Promise.allSettled([...this.active.values()]);
  }

  private reviewable(runId: string): { ok: true; record: SpecReviewRecord } | { ok: false; reason: string } {
    const record = this.deps.store.specReview(runId);
    if (!record) return { ok: false, reason: `Unknown specification run ${runId}.` };
    if (record.state === 'running') return { ok: false, reason: 'The run is still active.' };
    if (!REVIEWABLE.has(record.state)) return { ok: false, reason: 'This review is already closed.' };
    return { ok: true, record };
  }

  private save(record: SpecReviewRecord): void {
    this.deps.store.saveSpecReview(record);
  }

  private async launch(r: {
    projectId: string;
    /** Target folder, or the artifact of a refine run (write scope). */
    target: string;
    kind: SpecRunKind;
    instruction: string;
    parent: SpecReviewRecord | null;
  }): Promise<StartResult> {
    const { deps } = this;
    const disabled = deps.aiDisabledReason?.() ?? null;
    if (disabled) return { ok: false, reason: disabled };
    const adapter = deps.adapter;
    if (!adapter) return { ok: false, reason: NO_ADAPTER };
    const space = deps.workspace(r.projectId);
    if (space.nonGit && deps.implementationActive(r.projectId)) {
      return {
        ok: false,
        reason: 'An implementation run is changing the shared workspace (no Git); start the specification run after it finishes.',
      };
    }
    // Runs whose targets overlap would restore each other's snapshots: one undecided run per area at a time.
    const open = deps.store.openSpecReviews(r.projectId).find((o) => o.runId !== r.parent?.runId && overlapping(o.target, r.target));
    if (open) {
      return { ok: false, reason: `A specification run for ${open.target} is still running or awaiting review.` };
    }

    // US-117: the effective skill of the run's artifact type replaces the built-in conventions.
    const layout = this.layout(r.projectId);
    const artifact = r.kind === 'analyze' ? 'analyze' : skillArtifactOf(r.target, layout);
    const skill = artifact ? await (deps.skills ?? BASE_SKILL_SOURCE).resolve(r.projectId, artifact) : undefined;
    const instructions = (await deps.instructions?.(r.projectId)) ?? null;

    const runId = deps.store.createRun(r.projectId, {
      storyId: null,
      kind: r.kind,
      startKind: null,
      trigger: r.parent ? `FixRequested ${r.parent.runId}` : `${TRIGGERS[r.kind]} ${r.target}`,
      ...(r.parent ? { parentRunId: r.parent.runId } : {}),
    });
    const snapshotId = r.parent?.snapshotId ?? (await deps.snapshots.capture(r.projectId, snapshotFolder(r.target)));
    if (r.kind === 'analyze' && deps.workspaceGuard) this.guards.set(runId, await deps.workspaceGuard.capture(r.projectId));
    const record: SpecReviewRecord = {
      runId,
      projectId: r.projectId,
      target: r.target,
      kind: r.kind,
      instruction: r.instruction,
      snapshotId,
      parentRunId: r.parent?.runId ?? null,
      state: 'running',
      files: [],
      issues: [],
      reason: null,
      createdAt: deps.now(),
    };
    this.save(record);
    deps.store.setRunStatus(runId, 'running');
    deps.onWritersChanged(r.projectId);

    const done = this.execute(adapter, record, space, { prompt: specPrompt(record, layout, skill, instructions), skill })
      .catch((e: unknown) => this.finish(record, 'failed', e instanceof Error ? e.message : String(e)))
      .finally(() => {
        this.active.delete(runId);
        this.cancels.delete(runId);
        deps.onWritersChanged(r.projectId);
      });
    this.active.set(runId, done);
    return { ok: true, runId };
  }

  private async execute(
    adapter: AgentAdapter,
    record: SpecReviewRecord,
    space: { root: string; nonGit: boolean },
    { prompt, skill }: { prompt: string; skill: EffectiveSkill | undefined },
  ): Promise<void> {
    const run = runAgent(adapter, this.deps, {
      runId: record.runId,
      projectId: record.projectId,
      kind: record.kind,
      cwd: space.root,
      nonGit: space.nonGit,
      prompt,
      writeScope: record.target,
      skills: skill ? [skill.uses] : [],
      questions: true,
    });
    this.cancels.set(record.runId, () => run.cancel());
    const outcome = await run.done;
    if (outcome.status === 'completed') return this.finish(record, 'open', null);
    if (outcome.status === 'failed') return this.finish(record, 'failed', outcome.reason);
    return this.finish(record, 'cancelled', 'The run was cancelled.');
  }

  /** Computes the changes since the snapshot and validates them; the review becomes available. */
  private async finish(record: SpecReviewRecord, state: 'open' | 'failed' | 'cancelled', reason: string | null): Promise<void> {
    const { deps } = this;
    const guard = this.guards.get(record.runId);
    if (guard !== undefined && deps.workspaceGuard) {
      this.guards.delete(record.runId);
      const outside = await deps.workspaceGuard.changedOutside(record.projectId, guard, record.target);
      if (outside.length > 0) {
        await deps.workspaceGuard.restore(record.projectId, guard, outside);
        state = 'failed';
        reason = `The analysis changed files outside ${record.target}/: ${outside.join(', ')}. They were restored.`;
      }
    }
    const files = await deps.snapshots.changes(record.projectId, snapshotFolder(record.target), record.snapshotId).catch(() => []);
    const contents = await Promise.all(
      files.map(async (f) => ({ path: f.path, content: f.change === 'D' ? null : await deps.files.read(record.projectId, f.path) })),
    );
    // US-118: required sections and fields of the project's effective skills; the base skills if they cannot be read.
    const source = deps.skills ?? BASE_SKILL_SOURCE;
    const skills = new Map(
      await Promise.all(
        CHECKED_SKILL_ARTIFACTS.map(async (a) => [a, await source.resolve(record.projectId, a).catch(() => baseSkill(a))] as const),
      ),
    );
    const issues = validateSpecFiles(contents, deps.index(record.projectId), (a) => skills.get(a) ?? baseSkill(a));
    const review: SpecReviewRecord = { ...record, state, files, issues, reason };
    this.save(review);
    deps.store.setRunStatus(record.runId, state === 'open' ? 'completed' : state, reason ?? undefined);
    deps.onReviewReady?.(review);
  }
}

const TRIGGERS: Readonly<Record<SpecRunKind, string>> = {
  generate: 'SpecGeneration',
  refine: 'SpecRefinement',
  analyze: 'CodebaseAnalysis',
};

/** Prompt of a specification run: instruction, write scope, effective skill, project instructions and common rules. */
function specPrompt(record: SpecReviewRecord, layout: SpecLayout, skill: EffectiveSkill | undefined, instructions: string | null): string {
  return [
    record.instruction,
    '',
    record.target.endsWith('.md')
      ? `Edit only ${record.target} (other writes and shell commands are denied).`
      : `Write only files inside ${record.target}/ (other writes and shell commands are denied).`,
    ...(skill ? ['', skillPrompt(skill, layout)] : []),
    ...(instructions?.trim() ? ['', '## Project instructions & conventions', instructions.trim()] : []),
    '',
    'Every artifact starts with YAML front-matter; element headings use stable IDs ("### FR-001: Title"); never reuse an existing ID;',
    'references must point to existing IDs; story dependencies (depends_on) must stay acyclic.',
    'SpecForge validates the files after the run and the user keeps or discards the changes.',
    '',
    // US-151 AC-4: specification and analysis runs report their decisions like implementation runs.
    'End your final message with a fenced block reporting your decisions:',
    '```specforge-result',
    `{${DECISIONS_RESULT_FIELD}}`,
    '```',
    DECISIONS_INSTRUCTION,
  ].join('\n');
}
