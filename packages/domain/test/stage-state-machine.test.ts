// SPDX-License-Identifier: Apache-2.0
// US-164: the story state machine with pipeline stages (FR-021, FR-142, NFR-037, ADR-032).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  EXEC_SUB_STATES,
  STAGE_COMMANDS,
  applyStageCommand,
  applyStoryCommand,
  classicPipeline,
  defaultPipeline,
  isValidStoryState,
  type ExecSubState,
  type Initiator,
  type Pipeline,
  type StageCommand,
  type StoryState,
} from '../src/index.js';

const stages = defaultPipeline.stages;
const ctx = (targetStageId?: string, extra: { stageCompleted?: boolean } = {}) => ({
  stages,
  ...(targetStageId ? { targetStageId } : {}),
  ...extra,
});
const at = (subState: ExecSubState, stageId: string | null = null): StoryState =>
  subState === 'none'
    ? { status: 'ready', subState, approval: 'approved', stageId }
    : { status: 'in_progress', subState, approval: 'approved', stageId };
const READY: StoryState = { status: 'ready', subState: 'none', approval: 'approved' };
const REVIEW: StoryState = { status: 'review', subState: 'none', approval: 'approved' };
const pos = (r: ReturnType<typeof applyStageCommand>) =>
  r.ok ? `${r.state.status}/${r.state.subState}@${r.state.stageId ?? '-'}` : `refused: ${r.reason}`;

describe('US-164 AC-1: stage commands follow the pipeline', () => {
  it('moveToStage: Ready → the first stage, queued (the move authorises the run)', () => {
    expect(pos(applyStageCommand(READY, 'moveToStage', 'human', ctx('design')))).toBe('in_progress/queued@design');
  });

  it('completeStage: a non-last stage waits at its end (stage_done); the last one goes to Review', () => {
    expect(pos(applyStageCommand(at('checking', 'design'), 'completeStage', 'system', ctx()))).toBe('in_progress/stage_done@design');
    expect(pos(applyStageCommand(at('running', 'test'), 'completeStage', 'system', ctx()))).toBe('review/none@-');
    expect(pos(applyStageCommand(at('queued', 'design'), 'completeStage', 'system', ctx()))).toMatch(
      /^refused: completeStage is not allowed/,
    );
  });

  it('advanceStage: the system starts an automatic next stage', () => {
    expect(pos(applyStageCommand(at('stage_done', 'design'), 'advanceStage', 'system', ctx()))).toBe('in_progress/queued@build');
  });

  it('moveToStage from a finished stage into a human-gated next stage', () => {
    const p: Pipeline = { version: 1, stages: [stages[0]!, { ...stages[1]!, gate: 'human' }, stages[2]!] };
    expect(pos(applyStageCommand(at('stage_done', 'design'), 'moveToStage', 'human', { stages: p.stages, targetStageId: 'build' }))).toBe(
      'in_progress/queued@build',
    );
  });

  it('continueAnyway: after a failed automatic gate (stage run completed) the user overrides it', () => {
    expect(pos(applyStageCommand(at('failed', 'build'), 'continueAnyway', 'human', ctx(undefined, { stageCompleted: true })))).toBe(
      'in_progress/queued@test',
    );
    expect(pos(applyStageCommand(at('failed', 'test'), 'continueAnyway', 'human', ctx(undefined, { stageCompleted: true })))).toBe(
      'review/none@-',
    );
  });

  it('returnToStage: Review → any chosen stage (corrections)', () => {
    for (const s of stages) expect(pos(applyStageCommand(REVIEW, 'returnToStage', 'human', ctx(s.id)))).toBe(`in_progress/queued@${s.id}`);
  });

  it('backToReady: from every work-stage position to Ready, clearing the stage', () => {
    for (const sub of EXEC_SUB_STATES.filter((s) => s !== 'none'))
      expect(pos(applyStageCommand(at(sub, 'build'), 'backToReady', 'human', ctx()))).toBe('ready/none@-');
    expect(pos(applyStageCommand(READY, 'backToReady', 'human', ctx()))).toMatch(/^refused: backToReady is not allowed/);
  });

  it('exposes exactly the stage commands', () => {
    expect([...STAGE_COMMANDS].sort()).toEqual([
      'advanceStage',
      'backToReady',
      'completeStage',
      'continueAnyway',
      'moveToStage',
      'returnToStage',
    ]);
  });

  it('a stage id is valid only inside In Progress', () => {
    expect(isValidStoryState({ ...REVIEW, stageId: 'build' })).toBe(false);
    expect(isValidStoryState(at('running', 'build'))).toBe(true);
    expect(pos(applyStageCommand({ ...REVIEW, stageId: 'build' }, 'returnToStage', 'human', ctx('build')))).toMatch(
      /^refused: Invalid story state/,
    );
  });

  it('the existing run commands keep the stage inside In Progress and clear it outside', () => {
    const retried = applyStoryCommand(at('failed', 'build'), 'retryRun', 'human');
    expect(retried.ok && retried.state.stageId).toBe('build');
    const cancelled = applyStoryCommand(at('running', 'build'), 'cancelRun', 'human');
    expect(cancelled.ok && cancelled.state.stageId).toBeNull();
  });
});

describe('US-164 AC-2: the Classic pipeline behaves like FR-021', () => {
  const classic = { stages: classicPipeline.stages };
  it('Ready → In Progress → Review → Done, corrections back into In Progress', () => {
    const started = applyStageCommand(READY, 'moveToStage', 'human', { ...classic, targetStageId: 'in_progress' });
    expect(pos(started)).toBe('in_progress/queued@in_progress');
    expect(pos(applyStageCommand(at('checking', 'in_progress'), 'completeStage', 'system', classic))).toBe('review/none@-');
    expect(pos(applyStageCommand(REVIEW, 'returnToStage', 'human', { ...classic, targetStageId: 'in_progress' }))).toBe(
      'in_progress/queued@in_progress',
    );
    const done = applyStoryCommand(REVIEW, 'approveImplementation', 'human');
    expect(done.ok && done.state.status).toBe('done');
  });
});

describe('US-164 AC-3: humans authorise, agents never move stories', () => {
  it.each(STAGE_COMMANDS)('%s is refused for an agent', (command) => {
    const r = applyStageCommand(at('stage_done', 'design'), command, 'agent', ctx('build'));
    expect(r).toEqual({ ok: false, reason: 'Agents cannot change story state; they may only recommend transitions.' });
  });

  it('Ready → stage is human-only; advanceStage and completeStage are system-only', () => {
    expect(pos(applyStageCommand(READY, 'moveToStage', 'system', ctx('design')))).toBe(
      'refused: moveToStage can be performed only by the human.',
    );
    expect(pos(applyStageCommand(at('stage_done', 'design'), 'advanceStage', 'human', ctx()))).toBe(
      'refused: advanceStage can be performed only by the system.',
    );
    expect(pos(applyStageCommand(at('running', 'design'), 'completeStage', 'human', ctx()))).toBe(
      'refused: completeStage can be performed only by the system.',
    );
  });

  it('no stage command reaches Done (property over random pipelines, states and commands)', () => {
    const pipelineArb = fc
      .uniqueArray(
        fc.record({
          id: fc.stringMatching(/^[a-z]{1,6}$/),
          gate: fc.constantFrom('human' as const, 'auto' as const),
        }),
        { minLength: 1, maxLength: 8, selector: (s) => s.id },
      )
      .filter((s) => !['backlog', 'ready', 'review', 'done'].some((r) => s.some((x) => x.id === r)))
      .map((s) =>
        s.map((x, i) => ({
          ...x,
          name: x.id,
          skill: 'implementation',
          writeScope: 'code' as const,
          gate: i === 0 ? ('human' as const) : x.gate,
        })),
      );
    const step = fc.record({
      command: fc.constantFrom(...STAGE_COMMANDS),
      initiator: fc.constantFrom<Initiator>('human', 'system', 'agent'),
      target: fc.nat(9),
      stageCompleted: fc.boolean(),
    });
    fc.assert(
      fc.property(pipelineArb, fc.array(step, { maxLength: 25 }), (pipelineStages, steps) => {
        let state: StoryState = READY;
        for (const s of steps) {
          const target = pipelineStages[s.target]?.id ?? 'nowhere';
          const r = applyStageCommand(state, s.command, s.initiator, {
            stages: pipelineStages,
            targetStageId: target,
            stageCompleted: s.stageCompleted,
          });
          if (s.initiator === 'agent') expect(r.ok).toBe(false);
          if (!r.ok) continue;
          expect(r.state.status).not.toBe('done');
          expect(isValidStoryState(r.state)).toBe(true);
          if (r.state.status === 'in_progress') expect(pipelineStages.map((x) => x.id)).toContain(r.state.stageId);
          // Leaving Ready is always a person's move into the first stage.
          if (state.status === 'ready') {
            expect(s.initiator).toBe('human');
            expect(r.state.stageId).toBe(pipelineStages[0]!.id);
          }
          // Review is entered only from the last stage.
          if (r.state.status === 'review') expect(state.stageId).toBe(pipelineStages[pipelineStages.length - 1]!.id);
          state = r.state;
        }
      }),
    );
  });
});

describe('US-164 AC-5: refused moves say why', () => {
  const cases: Array<[string, StoryState, StageCommand, Initiator, ReturnType<typeof ctx>, string]> = [
    ['automatic next stage', at('stage_done', 'design'), 'moveToStage', 'human', ctx('build'), 'Build starts automatically after Design.'],
    ['skipping a stage', at('stage_done', 'design'), 'moveToStage', 'human', ctx('test'), 'Stages run in order: Build comes after Design.'],
    ['not the first stage from Ready', READY, 'moveToStage', 'human', ctx('build'), 'Stories start in Design, the first stage.'],
    ['unknown target', READY, 'moveToStage', 'human', ctx('deploy'), 'Unknown stage "deploy".'],
    ['no target', REVIEW, 'returnToStage', 'human', ctx(), 'Choose the stage to return to.'],
    ['still running', at('running', 'design'), 'moveToStage', 'human', ctx('build'), 'Design is still in progress (running).'],
    ['from Review', REVIEW, 'moveToStage', 'human', ctx('build'), 'Use Request corrections to return a story in Review to a stage.'],
    [
      'human gate',
      at('stage_done', 'design'),
      'advanceStage',
      'system',
      { stages: [stages[0]!, { ...stages[1]!, gate: 'human' }] },
      'Build waits for a person: its gate is human.',
    ],
    ['last stage', at('stage_done', 'test'), 'advanceStage', 'system', ctx(), 'Test is the last stage; it completes to Review.'],
    [
      'continue a crashed run',
      at('failed', 'build'),
      'continueAnyway',
      'human',
      ctx(undefined, { stageCompleted: false }),
      'Continue anyway needs a completed stage run; retry or resume Build first.',
    ],
    [
      'stage not in pipeline',
      at('running', 'deploy'),
      'completeStage',
      'system',
      ctx(),
      'The story\'s stage "deploy" is not in the pipeline.',
    ],
  ];
  it.each(cases)('%s', (_label, state, command, initiator, context, reason) => {
    expect(applyStageCommand(state, command, initiator, context)).toEqual({ ok: false, reason });
  });
});
