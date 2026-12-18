// SPDX-License-Identifier: Apache-2.0
// Run lifecycle (US-048, UC-017, FR-030/040/042): the Scheduler's RunLauncher. Prepares the execution space, starts the
// agent, streams and batch-persists redacted events, enforces timeouts (paused while waiting for a permission decision or
// for the answer to an agent question, US-156) and applies the outcome to run and story.
import type { AgentSettings, ExecSubState, StageRunReport, StartKind } from '@specforge/domain';
import type { PermissionRunContext } from '../permissions/permission-broker.js';
import type {
  AgentAdapter,
  AgentConfig,
  AgentEvent,
  PermissionAnswer,
  PermissionAsk,
  QuestionAnswer,
  QuestionAsk,
  RunHooks,
  RunKind,
} from '../ports/agent-adapter.js';
import type { QuestionRunContext, QuestionTransport } from '../questions/question-broker.js';
import type { LaunchRequest, RunLauncher } from '../scheduling/scheduler.js';
import type { RunStatus, StageRun } from '../scheduling/ports.js';
import { createRedactor, type Redactor } from '../secrets/redactor.js';
import {
  decisionRecords,
  dodReports,
  parseQuestionBlock,
  QUESTION_BLOCK_INSTRUCTION,
  parseRunResult,
  parseAssumptionLines,
  ASSUMPTION_LINE_PREFIX,
  type ReportedAssumption,
  questionAnswersPrompt,
  type DodItemReport,
  type RunDecisionRecord,
  type RunResult,
} from './result-parser.js';
import type { CheckCommand, DodItem, SkillRule } from '../skills/skills.js';
import { withoutSecrets, type CheckResultRecord, type CheckRunInput } from './check-runner.js';

export interface RunEventRecord {
  seq: number;
  ts: string;
  type: AgentEvent['type'];
  /** Redacted event. */
  payload: unknown;
}

export interface ExecutionStorePort {
  setRunStatus(runId: string, status: RunStatus, reason?: string): void;
  markStarted(runId: string, at: string): void;
  setSessionId(runId: string, sessionId: string): void;
  appendEvents(runId: string, events: RunEventRecord[]): void;
  setSubState(projectId: string, storyId: string, subState: ExecSubState): void;
  setStatusNotice(projectId: string, storyId: string, notice: string | null): void;
  /** Structured result (or why it is unavailable) and the computed changes of a completed run (US-051). */
  saveResult(
    runId: string,
    result: {
      result: RunResult | null;
      unavailableReason: string | null;
      computedFiles: ChangedFileStat[];
      rawResult: string | null;
      /** One report per definition-of-done item of the run (US-122); absent without a DoD. */
      dodItems?: DodItemReport[];
    },
  ): void;
  /** The decision log of a completed run, rule ids validated (`run_decision`, US-151); an empty list stores none. */
  saveDecisions?(runId: string, decisions: RunDecisionRecord[]): void;
  /** US-171: the commit a stage run made on the story branch (stage timeline). */
  setStageCommit?(runId: string, sha: string): void;
  /** Identity of the agent process (pid + start time + command line) for orphan cleanup after a crash (FR-041). */
  recordProcess(runId: string, record: ProcessIdentity): void;
  /** Files a story's runs touched (overlap detection, dependency context; FR-070). */
  recordTouches(projectId: string, storyId: string, runId: string, paths: string[]): void;
  /** Puts the story back into the queue as *Blocked (conflict)* (FR-067). */
  requeueConflict(
    projectId: string,
    storyId: string,
    entry: { queuedAt: string; startKind: StartKind; parentRunId?: string; stageId?: string; stageTransition?: StageRun['transition'] },
    files: string[],
  ): void;
}

export interface ProcessIdentity {
  pid: number;
  startTime: string;
  commandLine: string;
}

/** Process-tree termination and identity (ProcessRegistry, validated in spike S3). */
export interface ProcessControl {
  identify(pid: number): Promise<ProcessIdentity | undefined>;
  killTree(pid: number): Promise<void>;
}

export type PreparedSpace =
  { kind: 'ready'; cwd: string; workspaceRoot: string; nonGit: boolean } | { kind: 'blocked_conflict'; files: string[]; message: string };

export interface ChangedFileStat {
  path: string;
  change: 'A' | 'M' | 'D';
  additions: number;
  deletions: number;
}

export interface ExecutionSpaces {
  prepare(request: LaunchRequest): Promise<PreparedSpace>;
  /** What the run changed (git: worktree vs. base commit; non-git: snapshot diff); a stage run: only its own stage. */
  changes(request: LaunchRequest): Promise<ChangedFileStat[]>;
  /** Undoes the changes of a stage run (write scope violation, US-166 AC-4). */
  restore?(request: LaunchRequest): Promise<void>;
  /**
   * Commits a completed stage's changes on the story branch (US-166 AC-5) — and a Classic run's as `Implementation` /
   * `Corrections` (US-200); the commit id, or null without a commit.
   */
  commitStage?(request: LaunchRequest, info: { stageName: string; summary: string }): Promise<string | null>;
}

/** Settings of a stage run's stage, read when it launches (US-166, ADR-032 §4). */
export interface StagePromptSettings {
  name: string;
  writeScope: 'none' | 'code';
  maxDurationS?: number;
}

export interface RunPromptBuilder {
  /** `dod`: the definition-of-done items the run must report on (US-122); `rules`: the rule snapshot of its skills (US-151). */
  build(request: LaunchRequest): Promise<{
    prompt: string;
    systemAppend?: string;
    dod?: DodItem[];
    checks?: CheckCommand[];
    rules?: SkillRule[];
    /** Stage runs (US-166). */
    stage?: StagePromptSettings;
  }>;
}

/** A completed stage run as the transition gate sees it (US-167). */
export interface StageCompletion {
  runId: string;
  report: Omit<StageRunReport, 'openBlockingQuestions'>;
}

export interface RunConfig {
  maxRunDurationS: number;
  idleTimeoutS: number;
  agent: AgentSettings;
}

export type RunEndOutcome = 'completed' | 'failed' | 'cancelled';

export interface ExecutionDeps {
  store: ExecutionStorePort;
  spaces: ExecutionSpaces;
  prompts: RunPromptBuilder;
  /** The agent adapter; absent until a runtime adapter is available. */
  adapter: AgentAdapter | undefined;
  /** Environment for the agent process (secrets resolved) and the secret values to redact. */
  env(projectId: string): Promise<{ env: Record<string, string>; secrets: string[] }>;
  config(projectId: string): RunConfig;
  permissions: { ask(run: PermissionRunContext, ask: PermissionAsk): Promise<PermissionAnswer> };
  /** QuestionBroker (US-156): blocking agent questions; `cancelRun` cancels the open questions of a cancelled run. */
  questions?: {
    ask(run: QuestionRunContext, ask: QuestionAsk, transport?: QuestionTransport): Promise<QuestionAnswer[]>;
    /** US-161: non-blocking questions the agent answered itself (live lines and the result). */
    recordAssumptions?(run: QuestionRunContext, assumptions: readonly ReportedAssumption[]): void;
    /** US-159 AC-2: the open questions of the interrupted run, asked again for the resumed one (null: none open). */
    reask?(fromRunId: string, run: QuestionRunContext): { ask: QuestionAsk; answers: Promise<QuestionAnswer[]> } | null;
    cancelRun(runId: string): void;
  };
  implementationActive(projectId: string): boolean;
  /** System transition after a completed run: the story moves to Review; a stage run completes its stage (US-166). */
  transitions: {
    completed(projectId: string, storyId: string): Promise<void>;
    /**
     * US-167: the gate after a completed stage run, with its report. A returned follow-up runs once the run is
     * reported as completed (it queues the next stage, which then takes over the slot).
     */
    stageCompleted?(
      projectId: string,
      storyId: string,
      stage: StageRun,
      completion: StageCompletion,
    ): Promise<void | (() => Promise<void>)>;
  };
  /** The slot is free again (→ Scheduler `RunFinished`). */
  onFinished(request: LaunchRequest, outcome: RunEndOutcome): void;
  processes?: ProcessControl;
  /** Runs the skill's check commands after a completed run (US-123, ADR-028). */
  checks?: { run(input: CheckRunInput): Promise<CheckResultRecord[]> };
  /** Agent session of the stopped run to continue (`resume` starts, US-055). */
  resumeSession?(request: LaunchRequest): string | undefined;
  /** Live stream to the UI (already redacted). */
  emit?(runId: string, event: AgentEvent, seq: number): void;
  now(): string;
  batch?: { intervalMs: number; maxEvents: number };
}

export const NO_ADAPTER_REASON = 'No agent adapter is available to execute runs yet. Discard the run to move the story back to Ready.';

const duration = (seconds: number): string => (seconds >= 60 && seconds % 60 === 0 ? `${seconds / 60} min` : `${seconds} s`);

/** Max-duration and idle timers that can be paused while a permission decision is pending (FR-042). */
export class RunTimers {
  private maxLeft: number;
  private maxTimer: ReturnType<typeof setTimeout> | undefined;
  private idleTimer: ReturnType<typeof setTimeout> | undefined;
  private startedAt = 0;
  private paused = 0;

  constructor(
    private readonly maxMs: number,
    private readonly idleMs: number,
    private readonly onTimeout: (reason: string) => void,
  ) {
    this.maxLeft = maxMs;
  }

  start(): void {
    this.startedAt = Date.now();
    this.maxTimer = setTimeout(
      () => this.onTimeout(`Timeout: the run exceeded the maximum duration of ${duration(this.maxMs / 1000)}.`),
      this.maxLeft,
    );
    this.activity();
  }

  activity(): void {
    if (this.paused > 0) return;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.onTimeout(`Timeout: no agent activity for ${duration(this.idleMs / 1000)}.`), this.idleMs);
  }

  pause(): void {
    if (this.paused++ > 0) return;
    this.maxLeft -= Date.now() - this.startedAt;
    clearTimeout(this.maxTimer);
    clearTimeout(this.idleTimer);
  }

  resume(): void {
    if (--this.paused > 0) return;
    this.start();
  }

  stop(): void {
    clearTimeout(this.maxTimer);
    clearTimeout(this.idleTimer);
  }
}

/** Collects events and writes them in batches (every `intervalMs` or `maxEvents`, NFR-015). */
export class EventBatcher {
  private buffer: RunEventRecord[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(
    private readonly write: (events: RunEventRecord[]) => void,
    private readonly intervalMs: number,
    private readonly maxEvents: number,
  ) {}

  add(event: RunEventRecord): void {
    this.buffer.push(event);
    if (this.buffer.length >= this.maxEvents) this.flush();
    else this.timer ??= setTimeout(() => this.flush(), this.intervalMs);
  }

  flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.buffer.length === 0) return;
    const batch = this.buffer;
    this.buffer = [];
    this.write(batch);
  }
}

interface ActiveRun {
  request: LaunchRequest;
  stop?: (reason: string) => Promise<void>;
  pid?: number;
  /** Registers the agent's pid once the adapter knows it (it may spawn the process after `start`). */
  registerPid?: () => void;
  done: Promise<void>;
  /** The user cancelled: an outcome other than "completed" (e.g. the killed process failing) counts as cancelled. */
  cancelRequested?: boolean;
  /** Cancelled without the agent ending: the run was finalised by `cancel`; a late outcome is ignored. */
  forced?: boolean;
}

const CANCEL_GRACE_MS = 5_000;

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export class ExecutionService implements RunLauncher {
  private closing = false;
  private readonly active = new Map<string, ActiveRun>();

  constructor(private readonly deps: ExecutionDeps) {}

  /** Runs the launched run to its end (the Scheduler does not await it). */
  launch(request: LaunchRequest): Promise<void> {
    const entry: ActiveRun = { request, done: Promise.resolve() };
    entry.done = (async () => {
      const outcome = await this.execute(request, entry).catch((e: unknown) =>
        this.fail(request, `Preparing the run failed: ${e instanceof Error ? e.message : String(e)}`),
      );
      if (entry.forced) return;
      this.active.delete(request.runId);
      this.deps.onFinished(request, outcome);
    })();
    this.active.set(request.runId, entry);
    return entry.done;
  }

  /**
   * Cancels a run (US-049 AC-1, FR-034): asks the agent to stop; if it has not ended after 5 s its process tree is
   * killed; after 10 s the run is marked Cancelled in any case. Resolves false for unknown runs.
   */
  async cancel(runId: string): Promise<boolean> {
    const entry = this.active.get(runId);
    if (!entry) return false;
    const ended = (ms: number) => Promise.race([entry.done.then(() => true), sleep(ms).then(() => false)]);
    entry.cancelRequested = true;
    // US-156 AC-4: the open questions of the run are cancelled; the agent's waiting question call is released.
    this.deps.questions?.cancelRun(runId);
    void entry.stop?.('Cancelled by the user.').catch(() => undefined);
    if (await ended(CANCEL_GRACE_MS)) return true;
    entry.registerPid?.();
    if (entry.pid !== undefined) await this.deps.processes?.killTree(entry.pid).catch(() => undefined);
    if (await ended(CANCEL_GRACE_MS)) return true;
    entry.forced = true;
    this.active.delete(runId);
    this.deps.store.setRunStatus(runId, 'cancelled', 'The agent did not stop in time; its run was marked cancelled.');
    this.deps.onFinished(entry.request, 'cancelled');
    return true;
  }

  /** Runs that are currently active (close dialog, US-049 AC-2). */
  activeRuns(): LaunchRequest[] {
    return [...this.active.values()].map((e) => e.request);
  }

  /** SpecForge is closing: active runs are stopped and marked *Interrupted* (FR-041); waits until they have ended. */
  async shutdown(): Promise<void> {
    this.closing = true;
    const runs = [...this.active.values()];
    await Promise.allSettled(runs.map((r) => r.stop?.('SpecForge is closing.')));
    await Promise.allSettled(runs.map((r) => r.done));
  }

  private async execute(request: LaunchRequest, entry: ActiveRun): Promise<RunEndOutcome> {
    const { deps } = this;
    if (this.closing) return this.fail(request, 'SpecForge is shutting down; the run was not started.');
    const adapter = deps.adapter;
    if (!adapter) return this.fail(request, NO_ADAPTER_REASON);

    const space = await deps.spaces.prepare(request);
    if (space.kind === 'blocked_conflict') {
      deps.store.setRunStatus(request.runId, 'cancelled', space.message);
      deps.store.requeueConflict(
        request.projectId,
        request.storyId,
        {
          queuedAt: deps.now(),
          startKind: request.startKind,
          ...(request.parentRunId ? { parentRunId: request.parentRunId } : {}),
          ...(request.stage ? { stageId: request.stage.stageId, stageTransition: request.stage.transition } : {}),
        },
        space.files,
      );
      deps.store.setSubState(request.projectId, request.storyId, 'blocked_conflict');
      deps.store.setStatusNotice(request.projectId, request.storyId, space.message);
      return 'cancelled';
    }

    const [{ env, secrets }, prompt] = await Promise.all([deps.env(request.projectId), deps.prompts.build(request)]);
    const baseConfig = deps.config(request.projectId);
    const stage = request.stage && prompt.stage ? { ...request.stage, ...prompt.stage } : undefined;
    // US-166: a stage's maximum duration overrides the project's.
    const config = stage?.maxDurationS ? { ...baseConfig, maxRunDurationS: stage.maxDurationS } : baseConfig;
    const redactor = createRedactor(secrets);
    const kind: RunKind = request.startKind === 'correct' ? 'correct' : 'implement';
    const batch = deps.batch ?? { intervalMs: 100, maxEvents: 200 };
    const events = new EventBatcher((records) => deps.store.appendEvents(request.runId, records), batch.intervalMs, batch.maxEvents);

    deps.store.setRunStatus(request.runId, 'running');
    deps.store.markStarted(request.runId, deps.now());
    deps.store.setSubState(request.projectId, request.storyId, 'running');

    let timeoutReason: string | undefined;
    // Set once the agent has started; the timeout callback may fire before.
    const control: { cancel?: () => Promise<void> } = {};
    const timers = new RunTimers(config.maxRunDurationS * 1000, config.idleTimeoutS * 1000, (reason) => {
      timeoutReason ??= reason;
      void control.cancel?.();
    });
    const permissionContext: PermissionRunContext = {
      runId: request.runId,
      projectId: request.projectId,
      runKind: kind,
      workspaceRoot: space.workspaceRoot,
      nonGit: space.nonGit,
      implementationActive: () => deps.implementationActive(request.projectId),
      ...(stage ? { stageWriteScope: stage.writeScope } : {}),
    };
    let seq = 0;
    const record = (event: AgentEvent) => {
      seq += 1;
      events.add({ seq, ts: deps.now(), type: event.type, payload: event });
      deps.emit?.(request.runId, event, seq);
    };
    const log = (text: string) => record({ type: 'output', text: redactor.text(text) });
    // Resume and corrections (US-059) continue the previous run's agent session where the adapter supports it and a
    // session is available (`resumeSession` decides; a correction may ask for a fresh session); otherwise a fresh one.
    // US-166 AC-1: every stage starts with a fresh session (resume and corrections of a stage continue it).
    const resumes = request.startKind === 'resume' || request.startKind === 'correct';
    const resumeSessionId = resumes && adapter.capabilities().resume ? deps.resumeSession?.(request) : undefined;

    const questionRun: QuestionRunContext = {
      runId: request.runId,
      projectId: request.projectId,
      storyId: request.storyId,
      redact: (text) => redactor.text(text),
    };
    /** Holds the run in *awaiting answer* (timers paused) while the user answers `ask`. */
    const awaitAnswers = async (ask: QuestionAsk, answers: () => Promise<QuestionAnswer[]>): Promise<QuestionAnswer[]> => {
      timers.pause();
      deps.store.setSubState(request.projectId, request.storyId, 'awaiting_answer');
      for (const q of ask.questions) log(`Question from the agent: ${q.text}`);
      try {
        const received = await answers();
        for (const a of received) log(`Answer received: ${a.text}`);
        return received;
      } finally {
        if (!entry.cancelRequested) deps.store.setSubState(request.projectId, request.storyId, 'running');
        timers.resume();
      }
    };
    const askUser = async (ask: QuestionAsk, transport: QuestionTransport): Promise<QuestionAnswer[]> => {
      const questions = deps.questions;
      if (!questions) throw new Error('This run cannot ask questions.');
      const redacted = redactor.value(ask);
      return awaitAnswers(redacted, () => questions.ask(questionRun, redacted, transport));
    };
    // Timers start before the agent: an agent may already ask for a permission while starting.
    timers.start();
    const hooks: RunHooks = {
      onEvent: (event) => {
        timers.activity();
        if (event.type === 'session') {
          deps.store.setSessionId(request.runId, event.sessionId);
          entry.registerPid?.();
        }
        // US-161 AC-1: assumption lines show up in the run panel while the agent continues.
        if (event.type === 'output' && event.text.includes(ASSUMPTION_LINE_PREFIX)) {
          const live = parseAssumptionLines(event.text);
          if (live.length) deps.questions?.recordAssumptions?.(questionRun, redactor.value(live));
        }
        record(redact(redactor, event));
      },
      onPermission: async (ask) => {
        timers.pause();
        deps.store.setSubState(request.projectId, request.storyId, 'awaiting_permission');
        try {
          return await deps.permissions.ask(permissionContext, ask);
        } finally {
          deps.store.setSubState(request.projectId, request.storyId, 'running');
          timers.resume();
        }
      },
      // US-156: a blocking question holds the run (slot kept, timers paused) until the user has answered it.
      onQuestion: (ask) => askUser(ask, 'tool'),
    };
    // One agent turn; a question block resumes the session in a further turn (US-157).
    // US-157: an agent without a question tool asks with the fallback block.
    const systemAppend =
      deps.questions && !adapter.capabilities().questionTool
        ? [prompt.systemAppend, QUESTION_BLOCK_INSTRUCTION].filter(Boolean).join('\n\n')
        : prompt.systemAppend;
    const startTurn = (turnPrompt: string, session: string | undefined) => {
      const handle = adapter.start(
        {
          runId: request.runId,
          kind,
          cwd: space.cwd,
          prompt: turnPrompt,
          ...(systemAppend ? { systemAppend } : {}),
          config: agentConfig(config.agent, env),
          ...(session ? { resumeSessionId: session } : {}),
        },
        hooks,
      );
      control.cancel = () => handle.cancel(timeoutReason);
      entry.stop = (reason) => handle.cancel(reason);
      if (timeoutReason) void control.cancel();
      // Each turn has its own agent process.
      entry.pid = undefined;
      entry.registerPid = () => {
        const pid = handle.pid?.();
        if (pid === undefined || entry.pid !== undefined) return;
        entry.pid = pid;
        void this.deps.processes
          ?.identify(pid)
          .then((identity) => identity && deps.store.recordProcess(request.runId, identity))
          .catch(() => undefined);
      };
      entry.registerPid();

      return handle.done;
    };

    // US-159 AC-2: a resumed run first asks the questions left open by the interrupted run; the answers become the
    // prompt of the resumed session (after the run prompt when no session can be resumed).
    let interrupted = false;
    let firstPrompt: string | undefined = prompt.prompt;
    const stored = request.startKind === 'resume' && request.parentRunId ? deps.questions?.reask?.(request.parentRunId, questionRun) : null;
    if (stored) {
      try {
        const answers = await awaitAnswers(redactor.value(stored.ask), () => stored.answers);
        const answered = questionAnswersPrompt(stored.ask, answers);
        firstPrompt = resumeSessionId ? answered : [prompt.prompt, answered].join('\n\n');
      } catch {
        interrupted = !entry.cancelRequested;
        firstPrompt = undefined;
      }
      if (entry.cancelRequested) firstPrompt = undefined;
    }
    // A run still preparing when SpecForge began closing has no agent to stop: it never starts one (→ interrupted).
    let outcome: Awaited<ReturnType<typeof startTurn>> =
      firstPrompt === undefined || this.closing ? { status: 'cancelled' } : await startTurn(firstPrompt, resumeSessionId);
    // US-157 AC-2 (ADR-034): a turn ending with a `specforge-question` block waits for the answers (run held in
    // *awaiting answer*) and resumes the agent session with them; the last turn's result is the run's result.
    while (outcome.status === 'completed' && deps.questions && !entry.cancelRequested && !timeoutReason) {
      const block = parseQuestionBlock(outcome.resultText);
      if (!block) break;
      if ('invalid' in block) {
        log(block.invalid);
        break;
      }
      if (!adapter.capabilities().resume || !outcome.sessionId) {
        log('The agent asked questions, but its session cannot be resumed; the run ends with this turn.');
        break;
      }
      let answers: QuestionAnswer[];
      try {
        answers = await askUser(block.ask, 'block');
      } catch {
        // Cancelled by the user, or SpecForge closed (the questions stay open for the restarted run).
        interrupted = !entry.cancelRequested;
        outcome = { status: 'cancelled' };
        break;
      }
      if (entry.cancelRequested) {
        outcome = { status: 'cancelled' };
        break;
      }
      outcome = await startTurn(questionAnswersPrompt(block.ask, answers), outcome.sessionId);
    }
    timers.stop();
    events.flush();
    if (entry.forced) return 'cancelled';

    if (timeoutReason) return this.fail(request, timeoutReason, 'Failed (timeout)');
    if (outcome.status === 'completed') {
      const parsed = parseRunResult(outcome.resultText);
      const computedFiles = await deps.spaces.changes(request).catch(() => []);
      // US-166 AC-4 (ADR-033): a read-only stage must leave the diff empty; otherwise its changes are restored.
      if (stage?.writeScope === 'none' && computedFiles.length > 0) {
        const restored = await deps.spaces.restore?.(request).then(
          () => 'the changes were restored',
          (e: unknown) => `restoring them failed: ${e instanceof Error ? e.message : String(e)}`,
        );
        return this.fail(
          request,
          `Write scope violation: the read-only stage ${stage.name} changed ${computedFiles.map((f) => f.path).join(', ')}; ${restored ?? 'the changes were kept'}.`,
        );
      }
      // US-122 AC-3: one report per DoD item; reports for unknown items are ignored and logged.
      const dod = prompt.dod?.length ? dodReports(prompt.dod, parsed.available ? parsed.result.dod : undefined) : undefined;
      // US-151 AC-2: cited rule ids are checked against the run's rule snapshot; unknown ones are kept and logged.
      const decisions = decisionRecords(parsed.available ? (parsed.result.decisions ?? []) : [], prompt.rules ?? []);
      const notes = [
        ...(dod?.unknown ?? []).map((id) => `Ignored the definition-of-done report for unknown item ${id}.`),
        ...decisions.unknown,
      ];
      if (notes.length) {
        seq += 1;
        deps.store.appendEvents(request.runId, [
          { seq, ts: deps.now(), type: 'output', payload: { type: 'output', text: redactor.text(notes.join('\n')) } },
        ]);
      }
      deps.store.saveResult(request.runId, {
        result: parsed.available ? parsed.result : null,
        unavailableReason: parsed.available ? null : parsed.reason,
        computedFiles,
        rawResult: redactor.text(outcome.resultText) || null,
        ...(dod ? { dodItems: dod.reports } : {}),
      });
      deps.store.saveDecisions?.(request.runId, redactor.value(decisions.records));
      // US-161 AC-2/AC-4: reported assumptions are stored; they never hold the run or its transition.
      const assumptions = parsed.available ? (parsed.result.assumptions ?? []) : [];
      if (assumptions.length) deps.questions?.recordAssumptions?.(questionRun, redactor.value(assumptions));
      if (computedFiles.length > 0) {
        deps.store.recordTouches(
          request.projectId,
          request.storyId,
          request.runId,
          computedFiles.map((f) => f.path),
        );
      }
      // US-123: SpecForge runs the declared check commands in the execution space before Review; the slot stays held.
      let checkResults: CheckResultRecord[] = [];
      if (deps.checks && prompt.checks?.length) {
        deps.store.setSubState(request.projectId, request.storyId, 'checking');
        checkResults = await deps.checks
          .run({
            runId: request.runId,
            projectId: request.projectId,
            checks: prompt.checks,
            cwd: space.cwd,
            env: withoutSecrets(env, secrets),
            redact: (text) => redactor.text(text),
            nextSeq: () => ++seq,
            onProgress: (done, total) =>
              deps.store.setStatusNotice(request.projectId, request.storyId, `Checking… (${Math.min(done + 1, total)}/${total})`),
          })
          .catch(() => []);
        deps.store.setStatusNotice(request.projectId, request.storyId, null);
      }
      // US-166 AC-5: after its checks, a stage's changes are committed on the story branch.
      if (stage && computedFiles.length > 0 && deps.spaces.commitStage) {
        const summary = parsed.available ? parsed.result.summary : `${stage.name} stage`;
        await deps.spaces
          .commitStage(request, { stageName: stage.name, summary })
          .then((sha) => {
            if (!sha) return;
            deps.store.setStageCommit?.(request.runId, sha);
            log(`Committed the ${stage.name} stage on the story branch (${sha}).`);
          })
          .catch((e: unknown) => log(`Committing the ${stage.name} stage failed: ${e instanceof Error ? e.message : String(e)}`));
        events.flush();
      }
      // US-200 (FR-173): a Classic run's changes are committed on the story branch too, so the branch the merge
      // instructions name holds the work even when the agent did not commit (git mode only; non-git: no commit).
      if (!stage && computedFiles.length > 0 && deps.spaces.commitStage) {
        const stageName = request.startKind === 'correct' ? 'Corrections' : 'Implementation';
        const summary = parsed.available ? parsed.result.summary : '';
        await deps.spaces
          .commitStage(request, { stageName, summary })
          .then((sha) => {
            if (sha) log(`Committed the run’s changes on the story branch (${sha}).`);
          })
          .catch((e: unknown) => log(`Committing the run’s changes failed: ${e instanceof Error ? e.message : String(e)}`));
        events.flush();
      }
      // The story moves to Review (a stage run: completes its stage) before the run is reported as completed, so
      // readers never see a completed run with the story still In Progress.
      let followUp: void | (() => Promise<void>) = undefined;
      try {
        if (stage && deps.transitions.stageCompleted) {
          followUp = await deps.transitions.stageCompleted(request.projectId, request.storyId, request.stage!, {
            runId: request.runId,
            report: {
              resultValid: parsed.available,
              checks: checkResults.map((c) => ({ checkId: c.checkId, status: c.status })),
              dod: (dod?.reports ?? []).map((d) => ({ id: d.itemId, status: d.status })),
            },
          });
        } else await deps.transitions.completed(request.projectId, request.storyId);
      } catch (e) {
        deps.store.setStatusNotice(
          request.projectId,
          request.storyId,
          `The run completed, but the story could not be moved to Review: ${e instanceof Error ? e.message : String(e)}`,
        );
      }
      deps.store.setRunStatus(
        request.runId,
        parsed.available ? 'completed' : 'completed_no_result',
        parsed.available ? undefined : parsed.reason,
      );
      // US-167 AC-1: the next stage is queued once this run no longer holds its slot.
      if (followUp)
        await followUp().catch((e: unknown) => log(`The next stage could not be queued: ${e instanceof Error ? e.message : String(e)}`));
      return 'completed';
    }
    if (outcome.status === 'failed' && !entry.cancelRequested) return this.fail(request, outcome.reason);
    if ((this.closing || interrupted) && !entry.cancelRequested) {
      deps.store.setRunStatus(request.runId, 'interrupted', 'SpecForge was closed while the run was active.');
      deps.store.setSubState(request.projectId, request.storyId, 'interrupted');
      deps.store.setStatusNotice(request.projectId, request.storyId, 'Interrupted: SpecForge was closed while the run was active.');
      return 'cancelled';
    }
    deps.store.setRunStatus(request.runId, 'cancelled');
    return 'cancelled';
  }

  private fail(request: LaunchRequest, reason: string, notice = `Failed: ${reason}`): RunEndOutcome {
    this.deps.store.setRunStatus(request.runId, 'failed', reason);
    this.deps.store.setSubState(request.projectId, request.storyId, 'failed');
    this.deps.store.setStatusNotice(request.projectId, request.storyId, notice);
    return 'failed';
  }
}

export function agentConfig(settings: AgentSettings, env: Record<string, string>): AgentConfig {
  const config: AgentConfig = { env };
  if (settings.model) config.model = settings.model;
  if (settings.effort) config.params = { effort: settings.effort };
  if (settings.maxTurns !== undefined) config.maxTurns = settings.maxTurns;
  return { ...config, env };
}

function redact(redactor: Redactor, event: AgentEvent): AgentEvent {
  return redactor.value(event);
}
