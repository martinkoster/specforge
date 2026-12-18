// SPDX-License-Identifier: Apache-2.0
// Corrections per stage (US-170, FR-144, UC-059): the stage a correction returns to by default.
import type { Stage } from './pipeline.js';

/** A stage run of the pass, in start order: its stage and how many files it changed. */
export interface StageRunChanges {
  stageId: string;
  changedFiles: number;
}

/**
 * The default stage of a correction: the last pinned stage whose latest run changed files; without such a stage the
 * last stage that ran, and without any run the last stage.
 */
export function correctionStage(stages: readonly Stage[], runs: readonly StageRunChanges[]): string | null {
  const latest = new Map<string, number>();
  for (const run of runs) latest.set(run.stageId, run.changedFiles);
  const ran = stages.filter((s) => latest.has(s.id));
  const changed = ran.filter((s) => latest.get(s.id)! > 0);
  return (changed.at(-1) ?? ran.at(-1) ?? stages.at(-1))?.id ?? null;
}
