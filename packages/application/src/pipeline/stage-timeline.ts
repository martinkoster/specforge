// SPDX-License-Identifier: Apache-2.0
// US-171 (FR-151, UF-28, ui_design_concept §8.4): the stage timeline of a story's pipeline pass — one entry per pinned
// stage with the skill and version its latest run used, outcome, duration, commit and the counters shown as pills
// (decisions · deviations · questions · assumptions · DoD). Pure: the core gathers the facts of each run.
import type { RunStatus } from '../scheduling/ports.js';

export interface TimelineStage {
  id: string;
  name: string;
  /** The stage skill's name (`implementation`, `design-story`, a project stage skill). */
  skill: string;
  writeScope: 'none' | 'code';
}

export interface TimelineRun {
  runId: string;
  stageId: string | null;
  status: RunStatus;
  startedAt: string | null;
  endedAt: string | null;
  failureReason: string | null;
}

/** What one stage run produced (its result, decision log, questions, DoD, commit). */
export interface TimelineRunFacts {
  commit: string | null;
  /** The result's outcome; null without a valid result. */
  outcome: string | null;
  /** The stage skill version the run used (`run_skill`); null for runs that recorded none. */
  skill: { source: 'base' | 'project'; contentHash: string; baseVersion: string; changed: boolean } | null;
  decisions: number;
  deviations: number;
  /** Blocking questions the run asked (answered or not). */
  questions: number;
  openQuestions: number;
  assumptions: number;
  unconfirmedAssumptions: number;
  dodMet: number;
  dodTotal: number;
  needsCorrection: boolean;
  /** A planning stage reported a plan. */
  plan: boolean;
  /** Files the stage changed. */
  files: number;
}

export type TimelineStatus = 'done' | 'failed' | 'running' | 'waiting' | 'not_started';

export interface StageTimelineEntry {
  stageId: string;
  name: string;
  /** 1-based position in the pass. */
  seq: number;
  writeScope: 'none' | 'code';
  skill: { name: string; source: 'base' | 'project'; version: string; baseVersion: string; changed: boolean } | null;
  status: TimelineStatus;
  /** The story is in this stage now (running, waiting for an answer or at a human gate). */
  current: boolean;
  /** The stage's latest run; null before it ran. */
  runId: string | null;
  attempts: number;
  outcome: string | null;
  /** Why a stage stopped (failure reason, interruption, gate findings). */
  reason: string | null;
  startedAt: string | null;
  endedAt: string | null;
  durationMs: number | null;
  commit: string | null;
  counts: {
    decisions: number;
    deviations: number;
    questions: number;
    openQuestions: number;
    assumptions: number;
    unconfirmedAssumptions: number;
    dodMet: number;
    dodTotal: number;
  };
  needsCorrection: boolean;
  hasPlan: boolean;
  files: number;
}

export interface StageTimelineInput {
  stages: readonly TimelineStage[];
  /** The runs of the pass in start order. */
  runs: readonly TimelineRun[];
  facts(runId: string): TimelineRunFacts;
  /** Where the story is now; null when unknown. */
  story: { status: string; stageId: string | null; subState: string | null } | null;
}

const RUNNING: readonly RunStatus[] = ['preparing', 'running'];
const WAITING: readonly RunStatus[] = ['awaiting_approval', 'awaiting_answer'];
const STOPPED: Partial<Record<RunStatus, string>> = { failed: 'Failed', cancelled: 'Cancelled', interrupted: 'Interrupted' };
const NO_COUNTS: StageTimelineEntry['counts'] = {
  decisions: 0,
  deviations: 0,
  questions: 0,
  openQuestions: 0,
  assumptions: 0,
  unconfirmedAssumptions: 0,
  dodMet: 0,
  dodTotal: 0,
};

/** Short form of a skill content hash, shown as its version. */
const shortHash = (hash: string) => hash.slice(0, 7);

export function buildStageTimeline(input: StageTimelineInput): StageTimelineEntry[] {
  const { story } = input;
  return input.stages.map((stage, index) => {
    const runs = input.runs.filter((r) => r.stageId === stage.id);
    const latest = runs.at(-1);
    const here = story?.status === 'in_progress' && story.stageId === stage.id;
    const base = {
      stageId: stage.id,
      name: stage.name,
      seq: index + 1,
      writeScope: stage.writeScope,
      current: here,
      attempts: runs.length,
    };
    if (!latest) {
      return {
        ...base,
        skill: null,
        status: 'not_started' as const,
        runId: null,
        outcome: null,
        reason: null,
        startedAt: null,
        endedAt: null,
        durationMs: null,
        commit: null,
        counts: NO_COUNTS,
        needsCorrection: false,
        hasPlan: false,
        files: 0,
      };
    }
    const facts = input.facts(latest.runId);
    let status: TimelineStatus = 'done';
    let reason: string | null = null;
    if (RUNNING.includes(latest.status)) status = 'running';
    else if (WAITING.includes(latest.status)) status = 'waiting';
    else if (STOPPED[latest.status]) {
      status = 'failed';
      reason = latest.failureReason ?? STOPPED[latest.status]!;
    } else if (here && story.subState === 'failed') {
      // A completed run whose automatic gate found problems (US-167): the story stopped in this stage.
      status = 'failed';
      reason = 'Stopped at the gate';
    }
    const durationMs = latest.startedAt && latest.endedAt ? Math.max(0, Date.parse(latest.endedAt) - Date.parse(latest.startedAt)) : null;
    return {
      ...base,
      skill: facts.skill && {
        name: stage.skill,
        source: facts.skill.source,
        version: shortHash(facts.skill.contentHash),
        baseVersion: facts.skill.baseVersion,
        changed: facts.skill.changed,
      },
      status,
      runId: latest.runId,
      outcome: facts.outcome,
      reason,
      startedAt: latest.startedAt,
      endedAt: latest.endedAt,
      durationMs,
      commit: facts.commit,
      counts: {
        decisions: facts.decisions,
        deviations: facts.deviations,
        questions: facts.questions,
        openQuestions: facts.openQuestions,
        assumptions: facts.assumptions,
        unconfirmedAssumptions: facts.unconfirmedAssumptions,
        dodMet: facts.dodMet,
        dodTotal: facts.dodTotal,
      },
      needsCorrection: facts.needsCorrection,
      hasPlan: facts.plan,
      files: facts.files,
    };
  });
}
