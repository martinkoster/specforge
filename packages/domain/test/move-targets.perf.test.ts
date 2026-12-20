// SPDX-License-Identifier: Apache-2.0
// US-168 AC-5: the targets of 200 cards on an 8-stage board are computed well within the board's render budget.
import { describe, expect, it } from 'vitest';
import { moveTargets, type Stage, type StoryState } from '../src/index.js';

const stages: Stage[] = Array.from({ length: 8 }, (_, i) => ({
  id: `s${i + 1}`,
  name: `Stage ${i + 1}`,
  skill: 'implementation',
  gate: i % 2 === 0 ? 'human' : 'auto',
  writeScope: 'code',
}));
const statuses = ['backlog', 'ready', 'in_progress', 'review', 'done'] as const;

describe('US-168 AC-5: move targets of 200 cards', () => {
  it('takes well under 100 ms', () => {
    const states: StoryState[] = Array.from({ length: 200 }, (_, i) => {
      const status = statuses[i % statuses.length]!;
      return {
        status,
        subState: status === 'in_progress' ? 'stage_done' : 'none',
        approval: 'approved',
        stageId: status === 'in_progress' ? stages[i % 8]!.id : null,
      };
    });
    const started = performance.now();
    const targets = states.map((s) => moveTargets(s, stages));
    expect(performance.now() - started).toBeLessThan(100);
    expect(Object.keys(targets[0]!)).toHaveLength(12);
  });
});
