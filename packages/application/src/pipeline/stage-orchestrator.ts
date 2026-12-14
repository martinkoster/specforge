// SPDX-License-Identifier: Apache-2.0
// StageOrchestrator (US-167, FR-142, ADR-033): decides what follows a completed stage run. An automatic gate queues
// the next stage after a clean stage, a human gate leaves the story waiting in its stage with *Move to <next>*, the
// last stage goes to Review; findings stop an automatic gate with the reason, overridable by *Continue anyway*.
import {
  correctionStage,
  nextTransition,
  type GateDecision,
  type Initiator,
  type Stage,
  type StageCommand,
  type StageContext,
  type StageRunReport,
  type StoryState,
} from '@specforge/domain';
import type { MoveOutcome } from '../board/board-service.js';

/** How the next stage run was started, recorded as the run's start trigger. */
export type StageStartTrigger = 'auto_gate' | 'continue_anyway';

export interface StageOrchestratorDeps {
  /** The story's pinned stage list with the current stage settings (`PipelineService.passStages`). */
  stages(projectId: string, storyId: string): Promise<Stage[]>;
  board: {
    stage(projectId: string, storyId: string, command: StageCommand, initiator: Initiator, ctx: StageContext): Promise<MoveOutcome>;
  };
  story(projectId: string, storyId: string): StoryState | undefined;
  /** The story's latest run: its stage, whether it completed and whether it is still active. */
  lastRun(projectId: string, storyId: string): { runId: string; stageId: string | null; completed: boolean; active: boolean } | undefined;
  openBlockingQuestions(runId: string): number;
  /** The story stays in its stage, stopped (sub-state `failed`) with the reason; the run itself completed. */
  stop(projectId: string, storyId: string, reason: string): void;
  notice(projectId: string, storyId: string, text: string | null): void;
  /** A line in the run's log (redacted by the caller's store). */
  log(runId: string, text: string): void;
  /** Queues the stage run (Scheduler `StageRequested`). */
  requestStage(projectId: string, storyId: string, stageId: string, transition: 'advance', trigger: StageStartTrigger): Promise<void>;
  cancelRun(runId: string): Promise<void>;
  /** US-170 AC-3: *Back to Ready* keeps the story branch as *Reject* does (listed as a rejected branch). */
  keepBranch?(projectId: string, storyId: string): void;
  /** US-170: corrections returning a story in Review to a stage of its pass. */
  corrections?: StageCorrectionDeps;
}

export interface StageCorrectionDeps {
  /** Whether the story's latest pass ended in Review (its stages are those of `stages`). */
  reviewPass(projectId: string, storyId: string): boolean;
  /** Opens the pass that brought the story to Review again; false without one. */
  reopenPass(projectId: string, storyId: string): boolean;
  /** Ends it again (Review) when the return was refused. */
  endPass(projectId: string, storyId: string): void;
  /** The stage runs of that pass in start order with the number of files each changed. */
  passRuns(projectId: string, storyId: string): { runId: string; stageId: string; changedFiles: number }[];
  /** The review feedback stored for the correction run (US-059). */
  get(projectId: string, storyId: string): { feedback: string; fresh: boolean } | null;
  set(projectId: string, storyId: string, value: { feedback: string; fresh: boolean } | null): void;
  /** Queues the correction run of the stage (Scheduler `CorrectionRequested`); without a parent run, a fresh stage run. */
  request(projectId: string, storyId: string, stageId: string, parentRunId: string | null): Promise<void>;
}

/** A stage a correction can return to (US-170 AC-1). */
export interface CorrectionTarget {
  id: string;
  name: string;
  writeScope: Stage['writeScope'];
  /** The stage's latest run in the pass (its session is resumed), or null. */
  runId: string | null;
}

export interface StageFinished {
  projectId: string;
  storyId: string;
  runId: string;
  stageId: string;
  report: Omit<StageRunReport, 'openBlockingQuestions'>;
}

export interface StageFinishedOutcome {
  decision: GateDecision;
  /** To be called once the finished run is no longer active: queues the next stage (the slot passes on). */
  after?: () => Promise<void>;
}

/** What a card of a story in a work stage offers (US-167 AC-2/AC-3). */
export interface StageActions {
  stage: { id: string; name: string; seq: number; total: number };
  moveTo: { id: string; name: string } | null;
  continueAnyway: boolean;
  backToReady: boolean;
}

const STOPPED: ReadonlySet<string> = new Set(['failed', 'interrupted', 'stage_done']);

export class StageOrchestrator {
  constructor(private readonly deps: StageOrchestratorDeps) {}

  /** US-167 AC-1–AC-3: called by the ExecutionService after the checks of a completed stage run. */
  async onStageFinished(input: StageFinished): Promise<StageFinishedOutcome> {
    const { projectId, storyId, runId, stageId } = input;
    const stages = await this.deps.stages(projectId, storyId);
    const report: StageRunReport = { ...input.report, openBlockingQuestions: this.deps.openBlockingQuestions(runId) };
    const decision = nextTransition(stages, stageId, report);
    const completed = await this.deps.board.stage(projectId, storyId, 'completeStage', 'system', { stages });
    if (!completed.ok) throw new Error(completed.reason);
    switch (decision.kind) {
      case 'to_review':
        return { decision };
      case 'await_human': {
        const next = stages.find((s) => s.id === decision.stageId)!;
        this.deps.notice(projectId, storyId, decision.issues.length ? `Before ${next.name}: ${decision.issues.join('; ')}.` : null);
        return { decision };
      }
      case 'stopped':
        this.deps.stop(projectId, storyId, decision.reason);
        return { decision };
      case 'advance': {
        const next = stages.find((s) => s.id === decision.stageId)!;
        const advanced = await this.deps.board.stage(projectId, storyId, 'advanceStage', 'system', { stages });
        if (!advanced.ok) {
          const stopped = { kind: 'stopped' as const, reason: `${next.name} did not start automatically: ${advanced.reason}` };
          this.deps.stop(projectId, storyId, stopped.reason);
          return { decision: stopped };
        }
        this.deps.notice(projectId, storyId, null);
        return { decision, after: () => this.deps.requestStage(projectId, storyId, next.id, 'advance', 'auto_gate') };
      }
    }
  }

  /** US-167 AC-2: the recorded human override of a stopped gate — on to the next stage (or Review after the last). */
  async continueAnyway(projectId: string, storyId: string): Promise<MoveOutcome> {
    const stages = await this.deps.stages(projectId, storyId);
    const before = this.deps.story(projectId, storyId);
    const run = this.deps.lastRun(projectId, storyId);
    const stageCompleted = !!run && run.completed && run.stageId === (before?.stageId ?? null);
    const result = await this.deps.board.stage(projectId, storyId, 'continueAnyway', 'human', { stages, stageCompleted });
    if (!result.ok) return result;
    const after = this.deps.story(projectId, storyId);
    const next = after?.status === 'in_progress' ? stages.find((s) => s.id === after.stageId) : undefined;
    if (run) {
      this.deps.log(
        run.runId,
        next
          ? `Continue anyway: a person started ${next.name} despite the stopped gate.`
          : 'Continue anyway: a person moved the story to Review despite the stopped gate.',
      );
    }
    this.deps.notice(projectId, storyId, null);
    if (next) await this.deps.requestStage(projectId, storyId, next.id, 'advance', 'continue_anyway');
    return { ok: true };
  }

  /** US-167 AC-2: ends the stage and the pass (→ Ready); a still active run is cancelled. */
  async backToReady(projectId: string, storyId: string): Promise<MoveOutcome> {
    const stages = await this.deps.stages(projectId, storyId);
    const result = await this.deps.board.stage(projectId, storyId, 'backToReady', 'human', { stages });
    if (!result.ok) return result;
    const run = this.deps.lastRun(projectId, storyId);
    if (run?.active) await this.deps.cancelRun(run.runId);
    this.deps.keepBranch?.(projectId, storyId);
    this.deps.notice(projectId, storyId, null);
    return { ok: true };
  }

  /**
   * US-170 AC-1: the stages a correction of a story in Review can return to — those of its pass, each with its latest
   * run — and the default, the last stage that changed code. Null when the story is not in Review after a pass.
   */
  async correctionTargets(projectId: string, storyId: string): Promise<{ stages: CorrectionTarget[]; defaultStageId: string } | null> {
    const corrections = this.deps.corrections;
    if (!corrections || this.deps.story(projectId, storyId)?.status !== 'review') return null;
    if (!corrections.reviewPass(projectId, storyId)) return null;
    const stages = await this.deps.stages(projectId, storyId);
    const runs = corrections.passRuns(projectId, storyId);
    const latest = new Map(runs.map((r) => [r.stageId, r.runId]));
    const defaultStageId = correctionStage(stages, runs);
    if (!defaultStageId) return null;
    return {
      stages: stages.map((s) => ({ id: s.id, name: s.name, writeScope: s.writeScope, runId: latest.get(s.id) ?? null })),
      defaultStageId,
    };
  }

  /**
   * US-170 AC-1/AC-2 (UC-059): returns a story in Review to a stage of its pass. The pass is reopened (its pinned stage
   * list stays), the feedback is stored for the correction run, which resumes the stage's latest session where possible;
   * afterwards the later stages run again according to their gates.
   */
  async returnToStage(
    projectId: string,
    storyId: string,
    stageId: string,
    feedback: string,
    options: { fresh: boolean },
  ): Promise<MoveOutcome> {
    const corrections = this.deps.corrections;
    if (!corrections?.reopenPass(projectId, storyId)) {
      return { ok: false, reason: 'This story has no pipeline pass to return to; use Request corrections.' };
    }
    const stages = await this.deps.stages(projectId, storyId);
    const previous = corrections.get(projectId, storyId);
    corrections.set(projectId, storyId, { feedback: feedback.trim(), fresh: options.fresh });
    const result = await this.deps.board.stage(projectId, storyId, 'returnToStage', 'human', { stages, targetStageId: stageId });
    if (!result.ok) {
      corrections.set(projectId, storyId, previous);
      corrections.endPass(projectId, storyId);
      return result;
    }
    const parent = corrections
      .passRuns(projectId, storyId)
      .filter((r) => r.stageId === stageId)
      .at(-1);
    this.deps.notice(projectId, storyId, null);
    await corrections.request(projectId, storyId, stageId, parent?.runId ?? null);
    return { ok: true };
  }

  /** The stage actions of a story in a work stage; null outside the work stages. `known`: the story's state, if loaded. */
  async actions(projectId: string, storyId: string, known?: StoryState): Promise<StageActions | null> {
    const story = known ?? this.deps.story(projectId, storyId);
    if (story?.status !== 'in_progress' || !story.stageId) return null;
    const stages = await this.deps.stages(projectId, storyId);
    const index = stages.findIndex((s) => s.id === story.stageId);
    if (index < 0) return null;
    const current = stages[index]!;
    const next = stages[index + 1];
    const run = this.deps.lastRun(projectId, storyId);
    const completed = !!run && run.completed && run.stageId === current.id;
    return {
      stage: { id: current.id, name: current.name, seq: index + 1, total: stages.length },
      moveTo: story.subState === 'stage_done' && next?.gate === 'human' ? { id: next.id, name: next.name } : null,
      continueAnyway: story.subState === 'failed' && completed,
      backToReady: STOPPED.has(story.subState),
    };
  }
}
