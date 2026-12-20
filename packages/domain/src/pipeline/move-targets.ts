// SPDX-License-Identifier: Apache-2.0
// Board targets of a card (US-168, FR-143): for every column of the pipeline board — Backlog, Ready, each work stage,
// Review, Done — whether a person may drop the card there (null) or why not. The same domain rules that decide the
// move decide the target, so drag feedback and keyboard moves never offer what the core would refuse.
import type { Stage } from './pipeline.js';
import { applyStageCommand, moveStory, type StoryState } from '../story/state-machine.js';

const STATUS_COLUMNS = ['backlog', 'ready', 'review', 'done'] as const;

/** Column id → null (allowed, or the card's own column) or the reason the drop is refused. */
export type MoveTargets = Record<string, string | null>;

/** The Classic pipeline: its only stage is In Progress; moves follow the classic story commands. */
const isClassic = (stages: readonly Stage[]) => stages.length === 1 && stages[0]!.id === 'in_progress';

export function moveTargets(state: StoryState, stages: readonly Stage[]): MoveTargets {
  const classic = isClassic(stages) || (state.status === 'in_progress' && !state.stageId);
  const reason = (r: { ok: true } | { ok: false; reason: string }) => (r.ok ? null : r.reason);
  const targets: MoveTargets = {};
  for (const status of STATUS_COLUMNS) {
    if (status === state.status) targets[status] = null;
    // Leaving a work stage for Ready ends the pass (Back to Ready, US-167).
    else if (status === 'ready' && state.status === 'in_progress' && !classic) {
      targets[status] = reason(applyStageCommand(state, 'backToReady', 'human', { stages }));
    } else targets[status] = reason(moveStory(state, status, 'human'));
  }
  for (const stage of stages) {
    if (classic) {
      targets[stage.id] = state.status === 'in_progress' ? null : reason(moveStory(state, 'in_progress', 'human'));
    } else if (state.status === 'in_progress' && state.stageId === stage.id) targets[stage.id] = null;
    else if (state.status === 'ready' || state.status === 'in_progress' || state.status === 'review') {
      targets[stage.id] = reason(applyStageCommand(state, 'moveToStage', 'human', { stages, targetStageId: stage.id }));
    } else targets[stage.id] = reason(moveStory(state, 'in_progress', 'human'));
  }
  return targets;
}
