// SPDX-License-Identifier: Apache-2.0
// US-172 (FR-145, D40): stories in flight keep the stage list pinned in their pass, so a pipeline change may not remove
// or reorder those stages; renames, gates, skills, write scopes and added stages apply from the next run.
import type { Pipeline } from './pipeline.js';

/** The stage ids pinned in a story's open pass. */
export interface PinnedPass {
  storyId: string;
  stageIds: readonly string[];
}

export interface InFlightConflict {
  storyId: string;
  /** Pinned stages the new pipeline no longer has. */
  removed: string[];
  /** Pinned stages whose position among the kept ones changed. */
  reordered: string[];
}

export function inFlightConflicts(next: Pipeline, passes: readonly PinnedPass[]): InFlightConflict[] {
  const order = new Map(next.stages.map((s, i) => [s.id, i]));
  return passes.flatMap((pass) => {
    const removed = pass.stageIds.filter((id) => !order.has(id));
    const kept = pass.stageIds.filter((id) => order.has(id));
    const nextOrder = [...kept].sort((a, b) => order.get(a)! - order.get(b)!);
    const reordered = kept.filter((id, i) => nextOrder[i] !== id);
    return removed.length > 0 || reordered.length > 0 ? [{ storyId: pass.storyId, removed, reordered }] : [];
  });
}
