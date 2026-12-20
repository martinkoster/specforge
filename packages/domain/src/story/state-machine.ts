// SPDX-License-Identifier: Apache-2.0
// Story board state machine (FR-021, FR-023, FR-025): pure, framework-free domain logic. Release 4 (US-164, FR-142,
// ADR-032): the In Progress column holds the work stages of the project pipeline; the stage commands below move a story
// through them, and the classic commands keep their FR-021 behaviour.
import { blockedReasonText } from '../project/blocker-lines.js';
import type { Stage } from '../pipeline/pipeline.js';

export const BOARD_STATUSES = ['backlog', 'ready', 'in_progress', 'review', 'done'] as const;
export type BoardStatus = (typeof BOARD_STATUSES)[number];

export const EXEC_SUB_STATES = [
  'none',
  'queued',
  'blocked_conflict',
  'preparing',
  'running',
  'awaiting_permission',
  /** A blocking agent question waits for the user's answer (US-156, ADR-034); the slot stays held, timers pause. */
  'awaiting_answer',
  /** SpecForge runs the check commands after the agent ended (US-123); the run slot stays occupied. */
  'checking',
  /** US-164: a stage run completed and the next stage waits for a person (human gate); no slot is held. */
  'stage_done',
  'failed',
  'interrupted',
] as const;
export type ExecSubState = (typeof EXEC_SUB_STATES)[number];

export type Approval = 'draft' | 'approved';
export type Initiator = 'human' | 'system' | 'agent';

export interface StoryState {
  status: BoardStatus;
  subState: ExecSubState;
  approval: Approval;
  /** US-164: the current work stage of the pipeline, set only while `in_progress` (absent before Release 4). */
  stageId?: string | null;
  /** US-181 (FR-155): the Blocked marker of a Backlog story — its reason (`''` = none given); null/absent = not blocked. */
  blocked?: string | null;
}

type Position = `${BoardStatus}/${ExecSubState}`;

interface Rule {
  initiator: Exclude<Initiator, 'agent'>;
  from: readonly Position[];
  to: Position;
}

const ACTIVE_RUN: readonly Position[] = [
  'in_progress/preparing',
  'in_progress/running',
  'in_progress/awaiting_permission',
  'in_progress/awaiting_answer',
  'in_progress/checking',
];
const STOPPED_RUN: readonly Position[] = ['in_progress/failed', 'in_progress/interrupted'];

const RULES = {
  approveForReady: { initiator: 'human', from: ['backlog/none'], to: 'ready/none' },
  moveToBacklog: { initiator: 'human', from: ['ready/none'], to: 'backlog/none' },
  startImplementation: { initiator: 'human', from: ['ready/none'], to: 'in_progress/queued' },
  removeFromQueue: { initiator: 'human', from: ['in_progress/queued', 'in_progress/blocked_conflict'], to: 'ready/none' },
  detectConflict: { initiator: 'system', from: ['in_progress/queued'], to: 'in_progress/blocked_conflict' },
  recheckConflict: { initiator: 'human', from: ['in_progress/blocked_conflict'], to: 'in_progress/queued' },
  prepareRun: { initiator: 'system', from: ['in_progress/queued'], to: 'in_progress/preparing' },
  startRun: { initiator: 'system', from: ['in_progress/preparing'], to: 'in_progress/running' },
  requestPermission: { initiator: 'system', from: ['in_progress/running'], to: 'in_progress/awaiting_permission' },
  resolvePermission: { initiator: 'system', from: ['in_progress/awaiting_permission'], to: 'in_progress/running' },
  requestAnswer: { initiator: 'system', from: ['in_progress/running'], to: 'in_progress/awaiting_answer' },
  resolveAnswer: { initiator: 'system', from: ['in_progress/awaiting_answer'], to: 'in_progress/running' },
  /** US-123: the agent ended; SpecForge runs the confirmed check commands before Review. */
  startChecks: {
    initiator: 'system',
    from: ['in_progress/running', 'in_progress/awaiting_permission', 'in_progress/awaiting_answer'],
    to: 'in_progress/checking',
  },
  completeRun: {
    initiator: 'system',
    from: ['in_progress/running', 'in_progress/awaiting_permission', 'in_progress/awaiting_answer', 'in_progress/checking'],
    to: 'review/none',
  },
  failRun: { initiator: 'system', from: ACTIVE_RUN, to: 'in_progress/failed' },
  interruptRun: { initiator: 'system', from: ACTIVE_RUN, to: 'in_progress/interrupted' },
  cancelRun: { initiator: 'human', from: ACTIVE_RUN, to: 'ready/none' },
  retryRun: { initiator: 'human', from: STOPPED_RUN, to: 'in_progress/queued' },
  /** Session resume of the stopped run (UC-023, FR-026); like a retry, started via the Scheduler. */
  resumeRun: { initiator: 'human', from: STOPPED_RUN, to: 'in_progress/queued' },
  discardRun: { initiator: 'human', from: STOPPED_RUN, to: 'ready/none' },
  approveImplementation: { initiator: 'human', from: ['review/none'], to: 'done/none' },
  requestCorrections: { initiator: 'human', from: ['review/none'], to: 'in_progress/queued' },
  rejectImplementation: { initiator: 'human', from: ['review/none'], to: 'ready/none' },
} as const satisfies Record<string, Rule>;

export type StoryCommand = keyof typeof RULES;
export const STORY_COMMANDS = Object.keys(RULES) as StoryCommand[];

export type TransitionResult = { ok: true; state: StoryState } | { ok: false; reason: string };
export type MoveResult = { ok: true; state: StoryState; command: StoryCommand } | { ok: false; reason: string };

const position = (s: Pick<StoryState, 'status' | 'subState'>): Position => `${s.status}/${s.subState}`;

/** Sub-state "none" exactly outside In Progress; any other sub-state only inside In Progress. */
export function isValidStoryState(state: StoryState): boolean {
  if (state.stageId != null && state.status !== 'in_progress') return false;
  return (state.status === 'in_progress') === (state.subState !== 'none');
}

export function applyStoryCommand(state: StoryState, command: StoryCommand, initiator: Initiator): TransitionResult {
  if (!isValidStoryState(state)) return { ok: false, reason: `Invalid story state ${position(state)}.` };
  if (initiator === 'agent') return { ok: false, reason: 'Agents cannot change story state; they may only recommend transitions.' };
  const rule: Rule = RULES[command];
  if (rule.initiator !== initiator) return { ok: false, reason: `${command} can be performed only by the ${rule.initiator}.` };
  if (!rule.from.includes(position(state))) return { ok: false, reason: `${command} is not allowed from ${position(state)}.` };
  if (command === 'approveForReady' && state.blocked != null) {
    // US-189: several blocker lines read as one sentence (trailing full stops dropped).
    const reason = blockedReasonText(state.blocked);
    const why = reason ? `Blocked: ${reason}.` : 'Blocked.';
    return { ok: false, reason: `${why} Clear the Blocked marker before moving it to Ready.` };
  }
  if (command === 'approveForReady' && state.approval !== 'approved') {
    return { ok: false, reason: 'Approve this story before moving it to Ready.' };
  }
  const [status, subState] = rule.to.split('/') as [BoardStatus, ExecSubState];
  const next: StoryState = { ...state, status, subState };
  // The stage belongs to In Progress: leaving it clears the stage, staying keeps it (retry, resume, checks …).
  if (status !== 'in_progress' && state.stageId != null) next.stageId = null;
  return { ok: true, state: next };
}

/** Board drag & drop: maps a human column move to the command it represents (FR-021). */
function commandForMove(from: StoryState, to: BoardStatus): StoryCommand | undefined {
  switch (`${from.status}->${to}`) {
    case 'backlog->ready':
      return 'approveForReady';
    case 'ready->backlog':
      return 'moveToBacklog';
    case 'ready->in_progress':
      return 'startImplementation';
    case 'in_progress->ready':
      if (from.subState === 'queued' || from.subState === 'blocked_conflict') return 'removeFromQueue';
      if (from.subState === 'failed' || from.subState === 'interrupted') return 'discardRun';
      return 'cancelRun';
    case 'review->done':
      return 'approveImplementation';
    case 'review->in_progress':
      return 'requestCorrections';
    case 'review->ready':
      return 'rejectImplementation';
    default:
      return undefined;
  }
}

const MOVE_HINTS: Partial<Record<BoardStatus, string>> = {
  review: 'Stories enter Review automatically when their run completes.',
  done: 'Only stories in Review can be approved as Done.',
  in_progress: 'Only Ready stories can be started, and only Review stories can go back for corrections.',
  backlog: 'Only Ready stories can be moved back to the Backlog.',
};

export function moveStory(state: StoryState, to: BoardStatus, initiator: Initiator): MoveResult {
  const command = commandForMove(state, to);
  if (!command) {
    const hint = MOVE_HINTS[to] ?? 'This move is not part of the workflow.';
    return { ok: false, reason: `Moving a story from ${state.status} to ${to} is not allowed. ${hint}` };
  }
  const result = applyStoryCommand(state, command, initiator);
  return result.ok ? { ok: true, state: result.state, command } : result;
}

// --- Pipeline stages (US-164, ADR-032) --------------------------------------------------------------------------

const STAGE_INITIATORS = {
  /** Ready → first stage, or a finished stage → the next stage with a human gate. The move authorises the run. */
  moveToStage: 'human',
  /** A finished stage → the next stage with an automatic gate. */
  advanceStage: 'system',
  /** Human override after a failed automatic gate (or at a finished stage): on to the next stage or Review. */
  continueAnyway: 'human',
  /** Review → the chosen stage (corrections, FR-144). */
  returnToStage: 'human',
  /** Any work-stage position → Ready (cancel / discard / Back to Ready). */
  backToReady: 'human',
  /** The stage run ended with a result: the last stage goes to Review, any other waits at its end. */
  completeStage: 'system',
} as const satisfies Record<string, Exclude<Initiator, 'agent'>>;

export type StageCommand = keyof typeof STAGE_INITIATORS;
export const STAGE_COMMANDS = Object.keys(STAGE_INITIATORS) as StageCommand[];

export interface StageContext {
  /** The stage list of the story's pass (pinned) or of the project pipeline. */
  stages: readonly Stage[];
  /** Target of `moveToStage` / `returnToStage`. */
  targetStageId?: string;
  /** `continueAnyway` from Failed: the stage run completed and only the automatic gate failed. */
  stageCompleted?: boolean;
}

const STAGE_RUN_ACTIVE: ReadonlySet<ExecSubState> = new Set(['running', 'awaiting_permission', 'awaiting_answer', 'checking']);

export function applyStageCommand(state: StoryState, command: StageCommand, initiator: Initiator, ctx: StageContext): TransitionResult {
  if (!isValidStoryState(state)) return { ok: false, reason: `Invalid story state ${position(state)}.` };
  if (initiator === 'agent') return { ok: false, reason: 'Agents cannot change story state; they may only recommend transitions.' };
  const required = STAGE_INITIATORS[command];
  if (required !== initiator) return { ok: false, reason: `${command} can be performed only by the ${required}.` };
  const refuse = (reason: string): TransitionResult => ({ ok: false, reason });
  const notAllowed = () => refuse(`${command} is not allowed from ${position(state)}.`);
  const enter = (stage: Stage): TransitionResult => ({
    ok: true,
    state: { ...state, status: 'in_progress', subState: 'queued', stageId: stage.id },
  });
  const leave = (status: 'ready' | 'review'): TransitionResult => ({
    ok: true,
    state: { ...state, status, subState: 'none', stageId: null },
  });
  const target = (missing: string): Stage | string => {
    if (!ctx.targetStageId) return missing;
    return ctx.stages.find((s) => s.id === ctx.targetStageId) ?? `Unknown stage "${ctx.targetStageId}".`;
  };

  const { stages } = ctx;
  const index = state.status === 'in_progress' ? stages.findIndex((s) => s.id === state.stageId) : -1;
  if (state.status === 'in_progress' && index < 0) return refuse(`The story's stage "${state.stageId ?? ''}" is not in the pipeline.`);
  const current = stages[index];
  const next = stages[index + 1];

  switch (command) {
    case 'moveToStage': {
      if (state.status === 'review') return refuse('Use Request corrections to return a story in Review to a stage.');
      if (state.status === 'ready') {
        const to = target('Choose the stage to move the story to.');
        if (typeof to === 'string') return refuse(to);
        const first = stages[0]!;
        return to.id === first.id ? enter(first) : refuse(`Stories start in ${first.name}, the first stage.`);
      }
      if (!current) return notAllowed();
      if (state.subState !== 'stage_done') return refuse(`${current.name} is still in progress (${state.subState.replaceAll('_', ' ')}).`);
      if (!next) return refuse(`${current.name} is the last stage; it completes to Review.`);
      const to = target('Choose the stage to move the story to.');
      if (typeof to === 'string') return refuse(to);
      if (to.id !== next.id) return refuse(`Stages run in order: ${next.name} comes after ${current.name}.`);
      if (next.gate === 'auto') return refuse(`${next.name} starts automatically after ${current.name}.`);
      return enter(next);
    }
    case 'advanceStage':
      if (!current || state.subState !== 'stage_done') return notAllowed();
      if (!next) return refuse(`${current.name} is the last stage; it completes to Review.`);
      if (next.gate === 'human') return refuse(`${next.name} waits for a person: its gate is human.`);
      return enter(next);
    case 'completeStage':
      if (!current || !STAGE_RUN_ACTIVE.has(state.subState)) return notAllowed();
      return next ? { ok: true, state: { ...state, subState: 'stage_done' } } : leave('review');
    case 'continueAnyway':
      if (!current || (state.subState !== 'failed' && state.subState !== 'stage_done')) return notAllowed();
      if (state.subState === 'failed' && !ctx.stageCompleted)
        return refuse(`Continue anyway needs a completed stage run; retry or resume ${current.name} first.`);
      return next ? enter(next) : leave('review');
    case 'returnToStage': {
      if (state.status !== 'review') return notAllowed();
      const to = target('Choose the stage to return to.');
      return typeof to === 'string' ? refuse(to) : enter(to);
    }
    case 'backToReady':
      return state.status === 'in_progress' ? leave('ready') : notAllowed();
  }
}
