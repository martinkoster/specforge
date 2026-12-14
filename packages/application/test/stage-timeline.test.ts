// SPDX-License-Identifier: Apache-2.0
// US-171 AC-1 (FR-151, UF-28): the stage timeline of a story's pass — one entry per pinned stage with its skill and
// version, outcome, duration, commit and the counters (decisions · deviations · questions · assumptions · DoD).
import { describe, expect, it } from 'vitest';
import { buildStageTimeline, type TimelineRun, type TimelineRunFacts, type TimelineStage } from '../src/index.js';

const stages: TimelineStage[] = [
  { id: 'design', name: 'Design', skill: 'design-story', writeScope: 'none' },
  { id: 'build', name: 'Build', skill: 'implementation', writeScope: 'code' },
  { id: 'test', name: 'Test', skill: 'test', writeScope: 'code' },
];

const run = (runId: string, stageId: string, overrides: Partial<TimelineRun> = {}): TimelineRun => ({
  runId,
  stageId,
  status: 'completed',
  startedAt: '2026-12-14T10:00:00.000Z',
  endedAt: '2026-12-14T10:01:30.000Z',
  failureReason: null,
  ...overrides,
});

const facts = (overrides: Partial<TimelineRunFacts> = {}): TimelineRunFacts => ({
  commit: null,
  outcome: 'success',
  skill: { source: 'base', contentHash: 'a1b2c3d4e5f6a7b8', baseVersion: '4', changed: false },
  decisions: 0,
  deviations: 0,
  questions: 0,
  openQuestions: 0,
  assumptions: 0,
  unconfirmedAssumptions: 0,
  dodMet: 0,
  dodTotal: 0,
  needsCorrection: false,
  plan: false,
  files: 0,
  ...overrides,
});

describe('US-171 AC-1: buildStageTimeline', () => {
  it('one entry per pinned stage with skill, version, outcome, duration, commit and counters', () => {
    const byRun: Record<string, TimelineRunFacts> = {
      r1: facts({ plan: true, questions: 2, decisions: 1 }),
      r2: facts({
        commit: 'c0ffee1234',
        decisions: 3,
        deviations: 1,
        assumptions: 2,
        unconfirmedAssumptions: 1,
        dodMet: 5,
        dodTotal: 6,
        files: 4,
        skill: { source: 'project', contentHash: 'ffeeddccbbaa9988', baseVersion: '4', changed: true },
      }),
      r3: facts({ commit: 'beef', files: 1 }),
    };
    const entries = buildStageTimeline({
      stages,
      runs: [run('r1', 'design'), run('r2', 'build', { endedAt: '2026-12-14T10:05:00.000Z' }), run('r3', 'test')],
      facts: (id) => byRun[id]!,
      story: { status: 'review', stageId: null, subState: null },
    });
    expect(entries.map((e) => [e.stageId, e.seq, e.status, e.runId, e.commit])).toEqual([
      ['design', 1, 'done', 'r1', null],
      ['build', 2, 'done', 'r2', 'c0ffee1234'],
      ['test', 3, 'done', 'r3', 'beef'],
    ]);
    expect(entries[0]).toMatchObject({
      name: 'Design',
      writeScope: 'none',
      skill: { name: 'design-story', source: 'base', version: 'a1b2c3d', baseVersion: '4', changed: false },
      outcome: 'success',
      durationMs: 90_000,
      hasPlan: true,
      counts: { decisions: 1, deviations: 0, questions: 2, assumptions: 0, dodMet: 0, dodTotal: 0 },
      current: false,
    });
    expect(entries[1]).toMatchObject({
      skill: { name: 'implementation', source: 'project', version: 'ffeeddc', changed: true },
      durationMs: 300_000,
      files: 4,
      counts: { decisions: 3, deviations: 1, assumptions: 2, unconfirmedAssumptions: 1, dodMet: 5, dodTotal: 6 },
    });
  });

  it('the latest run of a stage counts; earlier attempts are counted', () => {
    const entries = buildStageTimeline({
      stages,
      runs: [run('r1', 'design'), run('r2', 'build', { status: 'failed', failureReason: 'The build broke.' }), run('r3', 'build')],
      facts: () => facts(),
      story: { status: 'in_progress', stageId: 'test', subState: 'queued' },
    });
    expect(entries[1]).toMatchObject({ runId: 'r3', attempts: 2, status: 'done', reason: null });
    expect(entries[2]).toMatchObject({ runId: null, attempts: 0, status: 'not_started', skill: null, durationMs: null, current: true });
  });

  it('running, waiting, failed and gate findings; the current stage of a story in progress', () => {
    const story = (stageId: string, subState: string) => ({ status: 'in_progress' as const, stageId, subState });
    const status = (r: TimelineRun, s: ReturnType<typeof story>) =>
      buildStageTimeline({ stages, runs: [r], facts: () => facts(), story: s })[0]!;

    expect(status(run('r1', 'design', { status: 'running', endedAt: null }), story('design', 'running'))).toMatchObject({
      status: 'running',
      durationMs: null,
      current: true,
    });
    expect(status(run('r1', 'design', { status: 'awaiting_answer', endedAt: null }), story('design', 'awaiting_answer')).status).toBe(
      'waiting',
    );
    expect(status(run('r1', 'design', { status: 'awaiting_approval', endedAt: null }), story('design', 'awaiting_approval')).status).toBe(
      'waiting',
    );
    expect(status(run('r1', 'design', { status: 'failed', failureReason: 'Timed out.' }), story('design', 'failed'))).toMatchObject({
      status: 'failed',
      reason: 'Timed out.',
    });
    expect(status(run('r1', 'design', { status: 'interrupted', failureReason: null }), story('design', 'interrupted'))).toMatchObject({
      status: 'failed',
      reason: 'Interrupted',
    });
    // A completed run whose automatic gate found problems: the stage stopped.
    expect(status(run('r1', 'design'), story('design', 'failed'))).toMatchObject({ status: 'failed', reason: 'Stopped at the gate' });
    // Done and waiting at a human gate: done, still the current stage.
    expect(status(run('r1', 'design'), story('design', 'stage_done'))).toMatchObject({ status: 'done', current: true });
    // A run without its start time has no duration.
    expect(status(run('r1', 'design', { startedAt: null }), story('build', 'running')).durationMs).toBeNull();
  });

  it('runs of stages outside the pinned list and storyless stage ids are ignored', () => {
    const entries = buildStageTimeline({
      stages,
      runs: [run('r0', 'review-x'), { ...run('r9', 'design'), stageId: null }],
      facts: () => facts(),
      story: null,
    });
    expect(entries.map((e) => e.status)).toEqual(['not_started', 'not_started', 'not_started']);
  });
});
