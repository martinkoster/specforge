// SPDX-License-Identifier: Apache-2.0
// US-167: StageOrchestrator — the gate after a completed stage run, Continue anyway and Back to Ready (FR-142).
import { applyStageCommand, type Stage, type StageCommand, type StoryState } from '@specforge/domain';
import { describe, expect, it } from 'vitest';
import { StageOrchestrator, type StageFinished } from '../src/index.js';

const stage = (id: string, gate: Stage['gate']): Stage => ({
  id,
  name: id[0]!.toUpperCase() + id.slice(1),
  skill: id,
  gate,
  writeScope: 'code',
});

function setup(stages: Stage[], initial: Partial<StoryState> = {}) {
  let state: StoryState = { status: 'in_progress', subState: 'checking', approval: 'approved', stageId: stages[0]!.id, ...initial };
  const commands: StageCommand[] = [];
  const requested: { stageId: string; transition: string; trigger: string }[] = [];
  const notices: (string | null)[] = [];
  const logged: { runId: string; text: string }[] = [];
  const cancelled: string[] = [];
  let lastRun: { runId: string; stageId: string | null; completed: boolean; active: boolean } | undefined = {
    runId: 'r1',
    stageId: stages[0]!.id,
    completed: true,
    active: false,
  };
  let openQuestions = 0;
  let blocked: string | null = null;
  /** US-170: the pass that reached Review, its stage runs, the stored correction and the requested correction runs. */
  let reviewPass: 'review' | 'open' | null = 'review';
  let passRuns: { runId: string; stageId: string; changedFiles: number }[] = [];
  let correction: { feedback: string; fresh: boolean } | null = null;
  const corrections: { stageId: string; parentRunId: string | null }[] = [];
  const kept: string[] = [];
  const orchestrator = new StageOrchestrator({
    stages: async () => stages,
    board: {
      stage: async (_p, _s, command, initiator, ctx) => {
        const result = applyStageCommand(state, command, initiator, ctx);
        if (!result.ok) return result;
        if (blocked && result.state.subState === 'queued') return { ok: false, reason: blocked };
        commands.push(command);
        state = result.state;
        return { ok: true };
      },
    },
    story: () => state,
    lastRun: () => lastRun,
    openBlockingQuestions: () => openQuestions,
    stop: (_p, _s, reason) => {
      state = { ...state, subState: 'failed' };
      notices.push(reason);
    },
    notice: (_p, _s, text) => void notices.push(text),
    log: (runId, text) => void logged.push({ runId, text }),
    requestStage: async (_p, _s, stageId, transition, trigger) => void requested.push({ stageId, transition, trigger }),
    cancelRun: async (runId) => void cancelled.push(runId),
    keepBranch: (_p, storyId) => void kept.push(storyId),
    corrections: {
      reviewPass: () => reviewPass === 'review',
      reopenPass: () => {
        if (reviewPass !== 'review') return false;
        reviewPass = 'open';
        return true;
      },
      endPass: () => void (reviewPass = 'review'),
      passRuns: () => passRuns,
      get: () => correction,
      set: (_p, _s, value) => void (correction = value),
      request: async (_p, _s, stageId, parentRunId) => void corrections.push({ stageId, parentRunId }),
    },
  });
  const finished = (report: Partial<StageFinished['report']> = {}, stageId = state.stageId!): StageFinished => ({
    projectId: 'p',
    storyId: 'US-001',
    runId: 'r1',
    stageId,
    report: { resultValid: true, checks: [], dod: [], ...report },
  });
  return {
    orchestrator,
    finished,
    state: () => state,
    commands,
    requested,
    notices,
    logged,
    cancelled,
    setLastRun: (r: typeof lastRun) => (lastRun = r),
    setPassRuns: (runs: typeof passRuns) => (passRuns = runs),
    setReviewPass: (p: typeof reviewPass) => (reviewPass = p),
    reviewPass: () => reviewPass,
    correction: () => correction,
    corrections,
    kept,
    setOpenQuestions: (n: number) => (openQuestions = n),
    block: (reason: string) => (blocked = reason),
  };
}

const designBuildTest = [stage('design', 'human'), stage('build', 'auto'), stage('test', 'auto')];

describe('US-167: StageOrchestrator (FR-142, ADR-033)', () => {
  it('US-167 AC-1: a clean stage before an automatic gate queues the next stage after the run has ended', async () => {
    const t = setup(designBuildTest);
    const outcome = await t.orchestrator.onStageFinished(t.finished({ checks: [{ checkId: 'lint', status: 'passed' }] }));
    expect(outcome.decision).toEqual({ kind: 'advance', stageId: 'build' });
    expect(t.commands).toEqual(['completeStage', 'advanceStage']);
    expect(t.state()).toMatchObject({ status: 'in_progress', subState: 'queued', stageId: 'build' });
    // The scheduler hears about it only after the finished run is no longer active (it keeps the slot then).
    expect(t.requested).toEqual([]);
    await outcome.after?.();
    expect(t.requested).toEqual([{ stageId: 'build', transition: 'advance', trigger: 'auto_gate' }]);
  });

  it('US-167 AC-2: an automatic gate with findings stops the story in its stage with the reason', async () => {
    const t = setup(designBuildTest);
    t.setOpenQuestions(1);
    const outcome = await t.orchestrator.onStageFinished(t.finished({ dod: [{ id: 'tests', status: 'not_met' }] }));
    expect(outcome.decision.kind).toBe('stopped');
    expect(outcome.after).toBeUndefined();
    expect(t.state()).toMatchObject({ status: 'in_progress', subState: 'failed', stageId: 'design' });
    expect(t.notices).toEqual([
      'Build did not start automatically: definition-of-done item tests is not met; 1 blocking question is open.',
    ]);
    expect(t.requested).toEqual([]);
  });

  it('US-167 AC-2: a refused automatic start (e.g. an invalid pipeline file) also stops with the reason', async () => {
    const t = setup(designBuildTest);
    t.block('The pipeline file is invalid.');
    const outcome = await t.orchestrator.onStageFinished(t.finished());
    expect(outcome.decision).toEqual({ kind: 'stopped', reason: 'Build did not start automatically: The pipeline file is invalid.' });
    expect(t.state()).toMatchObject({ subState: 'failed', stageId: 'design' });
  });

  it('US-167 AC-3: a human gate waits in the stage (with findings as a hint); the last stage goes to Review', async () => {
    const stages = [stage('design', 'human'), stage('build', 'human')];
    const t = setup(stages);
    const waiting = await t.orchestrator.onStageFinished(t.finished({ checks: [{ checkId: 'lint', status: 'failed' }] }));
    expect(waiting.decision).toEqual({ kind: 'await_human', stageId: 'build', issues: ['check lint failed'] });
    expect(t.state()).toMatchObject({ subState: 'stage_done', stageId: 'design' });
    expect(t.notices).toEqual(['Before Build: check lint failed.']);

    const clean = setup(stages);
    await clean.orchestrator.onStageFinished(clean.finished());
    expect(clean.notices).toEqual([null]);

    const last = setup(stages, { stageId: 'build' });
    const review = await last.orchestrator.onStageFinished(last.finished({ checks: [{ checkId: 'lint', status: 'failed' }] }));
    expect(review.decision).toEqual({ kind: 'to_review' });
    expect(last.state()).toMatchObject({ status: 'review', subState: 'none', stageId: null });
  });

  it('US-167: a refused stage completion is reported to the caller', async () => {
    const t = setup(designBuildTest, { subState: 'stage_done' });
    await expect(t.orchestrator.onStageFinished(t.finished())).rejects.toThrow(/completeStage is not allowed/);
  });

  it('US-167 AC-2: Continue anyway is a recorded human override that starts the next stage', async () => {
    const t = setup(designBuildTest);
    await t.orchestrator.onStageFinished(t.finished({ resultValid: false }));
    expect(await t.orchestrator.continueAnyway('p', 'US-001')).toEqual({ ok: true });
    expect(t.state()).toMatchObject({ subState: 'queued', stageId: 'build' });
    expect(t.logged).toEqual([{ runId: 'r1', text: 'Continue anyway: a person started Build despite the stopped gate.' }]);
    expect(t.notices.at(-1)).toBeNull();
    expect(t.requested).toEqual([{ stageId: 'build', transition: 'advance', trigger: 'continue_anyway' }]);
  });

  it('US-167 AC-2: Continue anyway needs a completed stage run and moves on to Review after the last stage', async () => {
    const t = setup(designBuildTest, { subState: 'failed' });
    t.setLastRun({ runId: 'r1', stageId: 'design', completed: false, active: false });
    expect(await t.orchestrator.continueAnyway('p', 'US-001')).toEqual({
      ok: false,
      reason: 'Continue anyway needs a completed stage run; retry or resume Design first.',
    });
    const last = setup(designBuildTest, { subState: 'failed', stageId: 'test' });
    last.setLastRun({ runId: 'r3', stageId: 'test', completed: true, active: false });
    expect(await last.orchestrator.continueAnyway('p', 'US-001')).toEqual({ ok: true });
    expect(last.state()).toMatchObject({ status: 'review' });
    expect(last.requested).toEqual([]);
    expect(last.logged).toEqual([{ runId: 'r3', text: 'Continue anyway: a person moved the story to Review despite the stopped gate.' }]);
  });

  it('US-167 AC-2: Back to Ready ends the stage; an active run is cancelled first', async () => {
    const t = setup(designBuildTest, { subState: 'failed' });
    expect(await t.orchestrator.backToReady('p', 'US-001')).toEqual({ ok: true });
    expect(t.state()).toMatchObject({ status: 'ready', subState: 'none', stageId: null });
    expect(t.cancelled).toEqual([]);

    const running = setup(designBuildTest, { subState: 'running' });
    running.setLastRun({ runId: 'r9', stageId: 'design', completed: false, active: true });
    expect(await running.orchestrator.backToReady('p', 'US-001')).toEqual({ ok: true });
    expect(running.cancelled).toEqual(['r9']);
    expect(running.notices.at(-1)).toBeNull();
  });

  it('US-167: stage actions for the card — Move to <next>, Continue anyway, Back to Ready', async () => {
    const stages = [stage('design', 'human'), stage('build', 'human'), stage('test', 'auto')];
    const done = setup(stages, { subState: 'stage_done' });
    expect(await done.orchestrator.actions('p', 'US-001')).toEqual({
      stage: { id: 'design', name: 'Design', seq: 1, total: 3 },
      moveTo: { id: 'build', name: 'Build' },
      continueAnyway: false,
      backToReady: true,
    });
    const stopped = setup(stages, { subState: 'failed', stageId: 'build' });
    stopped.setLastRun({ runId: 'r2', stageId: 'build', completed: true, active: false });
    expect(await stopped.orchestrator.actions('p', 'US-001')).toEqual({
      stage: { id: 'build', name: 'Build', seq: 2, total: 3 },
      moveTo: null,
      continueAnyway: true,
      backToReady: true,
    });
    const running = setup(stages, { subState: 'running' });
    expect(await running.orchestrator.actions('p', 'US-001')).toMatchObject({ moveTo: null, continueAnyway: false, backToReady: false });
    expect(await setup(stages, { status: 'review', subState: 'none', stageId: null }).orchestrator.actions('p', 'US-001')).toBeNull();
  });
});

describe('US-170: corrections and retries per stage (FR-144, UC-059)', () => {
  const inReview = { status: 'review' as const, subState: 'none' as const, stageId: null };
  const runs = [
    { runId: 'r-design', stageId: 'design', changedFiles: 0 },
    { runId: 'r-build', stageId: 'build', changedFiles: 2 },
    { runId: 'r-test', stageId: 'test', changedFiles: 0 },
  ];

  it('AC-1: the correction targets are the stages of the pass, the default the last stage that changed code', async () => {
    const t = setup(designBuildTest, inReview);
    t.setPassRuns(runs);
    expect(await t.orchestrator.correctionTargets('p', 'US-001')).toEqual({
      stages: [
        { id: 'design', name: 'Design', writeScope: 'code', runId: 'r-design' },
        { id: 'build', name: 'Build', writeScope: 'code', runId: 'r-build' },
        { id: 'test', name: 'Test', writeScope: 'code', runId: 'r-test' },
      ],
      defaultStageId: 'build',
    });
    // Not in Review, or no pass that reached Review: no stage picker.
    expect(await setup(designBuildTest).orchestrator.correctionTargets('p', 'US-001')).toBeNull();
    const noPass = setup(designBuildTest, inReview);
    noPass.setReviewPass(null);
    expect(await noPass.orchestrator.correctionTargets('p', 'US-001')).toBeNull();
  });

  it('AC-1/AC-2: returning to a stage reopens the pass, stores the feedback and asks for a correction run of that stage', async () => {
    const t = setup(designBuildTest, inReview);
    t.setPassRuns(runs);
    expect(await t.orchestrator.returnToStage('p', 'US-001', 'build', 'Hash the passwords.', { fresh: false })).toEqual({ ok: true });
    expect(t.state()).toMatchObject({ status: 'in_progress', subState: 'queued', stageId: 'build' });
    expect(t.reviewPass()).toBe('open');
    expect(t.correction()).toEqual({ feedback: 'Hash the passwords.', fresh: false });
    expect(t.corrections).toEqual([{ stageId: 'build', parentRunId: 'r-build' }]);
    expect(t.commands).toEqual(['returnToStage']);
  });

  it('AC-1: a stage without a run in the pass starts fresh (no parent run)', async () => {
    const t = setup(designBuildTest, inReview);
    t.setPassRuns(runs.slice(0, 2));
    expect(await t.orchestrator.returnToStage('p', 'US-001', 'test', 'Add a test.', { fresh: false })).toEqual({ ok: true });
    expect(t.corrections).toEqual([{ stageId: 'test', parentRunId: null }]);
  });

  it('AC-1: a refused return keeps the story in Review, its pass ended and the earlier correction', async () => {
    const t = setup(designBuildTest, inReview);
    t.setPassRuns(runs);
    t.block('The pipeline file is invalid.');
    expect(await t.orchestrator.returnToStage('p', 'US-001', 'build', 'Again.', { fresh: true })).toEqual({
      ok: false,
      reason: 'The pipeline file is invalid.',
    });
    expect(t.state()).toMatchObject({ status: 'review' });
    expect(t.reviewPass()).toBe('review');
    expect(t.correction()).toBeNull();
    expect(t.corrections).toEqual([]);

    const unknown = setup(designBuildTest, inReview);
    expect(await unknown.orchestrator.returnToStage('p', 'US-001', 'deploy', 'x', { fresh: false })).toEqual({
      ok: false,
      reason: 'Unknown stage "deploy".',
    });
    const noPass = setup(designBuildTest, inReview);
    noPass.setReviewPass(null);
    expect(await noPass.orchestrator.returnToStage('p', 'US-001', 'build', 'x', { fresh: false })).toEqual({
      ok: false,
      reason: 'This story has no pipeline pass to return to; use Request corrections.',
    });
  });

  it('AC-3: Back to Ready keeps the branch as for Reject', async () => {
    const t = setup(designBuildTest, { subState: 'failed' });
    expect(await t.orchestrator.backToReady('p', 'US-001')).toEqual({ ok: true });
    expect(t.kept).toEqual(['US-001']);
  });
});
