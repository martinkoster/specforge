// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { classicPipeline, moveTargets, type Stage, type StoryState } from '../src/index.js';

const stage = (id: string, gate: Stage['gate']): Stage => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  skill: id,
  gate,
  writeScope: 'code',
});
const stages = [stage('design', 'human'), stage('build', 'auto'), stage('test', 'human')];
const state = (s: Partial<StoryState>): StoryState => ({ status: 'ready', subState: 'none', approval: 'approved', stageId: null, ...s });

describe('US-168 AC-3/AC-4: allowed board targets per card (FR-143)', () => {
  it('a Ready story may go to the first stage or the Backlog; later stages and Review explain why not', () => {
    expect(moveTargets(state({}), stages)).toEqual({
      backlog: null,
      ready: null,
      design: null,
      build: 'Stories start in Design, the first stage.',
      test: 'Stories start in Design, the first stage.',
      review: expect.stringMatching(/^Moving a story from ready to review is not allowed\./),
      done: expect.stringMatching(/^Moving a story from ready to done is not allowed\./),
    });
  });

  it('a story waiting at a human gate may move on to the next stage; an automatic gate explains itself', () => {
    const waiting = moveTargets(state({ status: 'in_progress', subState: 'stage_done', stageId: 'build' }), stages);
    expect(waiting).toMatchObject({ build: null, test: null, design: 'Stages run in order: Test comes after Build.', ready: null });
    const auto = moveTargets(state({ status: 'in_progress', subState: 'stage_done', stageId: 'design' }), stages);
    expect(auto.build).toBe('Build starts automatically after Design.');
    const running = moveTargets(state({ status: 'in_progress', subState: 'running', stageId: 'design' }), stages);
    expect(running.build).toBe('Design is still in progress (running).');
    expect(running.review).toMatch(/not allowed/);
    expect(running.backlog).toMatch(/not allowed/);
  });

  it('a story in Review returns to a stage only through Request corrections; Done needs the approval', () => {
    const review = moveTargets(state({ status: 'review' }), stages);
    expect(review.design).toBe('Use Request corrections to return a story in Review to a stage.');
    expect(review.review).toBeNull();
  });

  it('the Classic pipeline keeps the classic moves (In Progress = the only stage)', () => {
    expect(moveTargets(state({}), classicPipeline.stages)).toMatchObject({ in_progress: null, review: expect.any(String) });
    expect(moveTargets(state({ status: 'in_progress', subState: 'running', stageId: null }), classicPipeline.stages)).toMatchObject({
      in_progress: null,
      ready: null,
    });
  });
});

describe('US-181 AC-2: a blocked Backlog story has no allowed Ready target', () => {
  it('gives the Blocked reason for Ready', () => {
    const targets = moveTargets(state({ status: 'backlog', blocked: 'Waiting for legal' }), stages);
    expect(targets['ready']).toBe('Blocked: Waiting for legal. Clear the Blocked marker before moving it to Ready.');
  });
});
