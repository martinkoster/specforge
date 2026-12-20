// SPDX-License-Identifier: Apache-2.0
// US-166 AC-1/AC-2: pipeline passes, stage fields of queue entries and runs, shared execution spaces and the plan
// (migration 48 `pipeline`, data_model.md §2.3 / §2.7).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PipelinePass } from '@specforge/application';
import { afterEach, describe, expect, it } from 'vitest';
import { ExecutionStore, MIGRATIONS, PipelineRepository, ProjectRepository, openDatabase, type OpenDatabase } from '../src/index.js';

const opened: OpenDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'sf-stage-runs-'));
  const db = openDatabase({ dir });
  opened.push(db);
  await new ProjectRepository(db.db).create({ id: 'p1', name: 'P', workspacePath: `${dir}/ws`, vcsMode: 'git', baseBranch: 'main' });
  return { db, store: new ExecutionStore(db.sqlite), pipelines: new PipelineRepository(db.sqlite) };
}

const pass = (overrides: Partial<PipelinePass> = {}): PipelinePass => ({
  id: 'pass-1',
  projectId: 'p1',
  storyId: 'US-001',
  pipelineHash: 'h1',
  stages: [
    { id: 'design', name: 'Design' },
    { id: 'build', name: 'Build' },
  ],
  startedAt: '2026-12-10T10:00:00.000Z',
  endedAt: null,
  outcome: null,
  ...overrides,
});

describe('US-166 AC-2: pipeline passes', () => {
  it('migration 48 is the pipeline migration', () => {
    expect(MIGRATIONS.find((m) => m.version === 48)?.name).toBe('pipeline');
  });

  it('stores a pass with its pinned stages; at most one open pass per story; ending it records the outcome', async () => {
    const { pipelines } = await setup();
    pipelines.createPass(pass());
    expect(pipelines.openPass('p1', 'US-001')).toEqual(pass());
    expect(pipelines.pass('pass-1')).toEqual(pass());
    expect(() => pipelines.createPass(pass({ id: 'pass-2' }))).toThrow();
    pipelines.endPass('pass-1', 'review', '2026-12-10T11:00:00.000Z');
    expect(pipelines.openPass('p1', 'US-001')).toBeUndefined();
    expect(pipelines.pass('pass-1')).toMatchObject({ outcome: 'review', endedAt: '2026-12-10T11:00:00.000Z' });
    pipelines.createPass(pass({ id: 'pass-2' }));
    expect(pipelines.openPass('p1', 'US-001')?.id).toBe('pass-2');
  });

  it('US-170 AC-2: the latest pass of a story, and reopening an ended pass for a correction', async () => {
    const { pipelines } = await setup();
    expect(pipelines.lastPass('p1', 'US-001')).toBeUndefined();
    pipelines.createPass(pass());
    pipelines.endPass('pass-1', 'ready', '2026-12-10T10:30:00.000Z');
    pipelines.createPass(pass({ id: 'pass-2', startedAt: '2026-12-10T11:00:00.000Z' }));
    pipelines.endPass('pass-2', 'review', '2026-12-10T12:00:00.000Z');
    expect(pipelines.lastPass('p1', 'US-001')).toMatchObject({ id: 'pass-2', outcome: 'review' });
    pipelines.reopenPass('pass-2');
    expect(pipelines.openPass('p1', 'US-001')).toEqual(pass({ id: 'pass-2', startedAt: '2026-12-10T11:00:00.000Z' }));
  });
});

describe('US-172: open passes of a project', () => {
  it('lists the passes of stories between Ready and Review', async () => {
    const { pipelines } = await setup();
    expect(pipelines.openPasses('p1')).toEqual([]);
    pipelines.createPass(pass());
    pipelines.createPass(pass({ id: 'pass-2', storyId: 'US-002', startedAt: '2026-12-10T10:05:00.000Z' }));
    pipelines.endPass('pass-1', 'review', '2026-12-10T11:00:00.000Z');
    expect(pipelines.openPasses('p1').map((p) => p.id)).toEqual(['pass-2']);
    expect(pipelines.openPasses('p2')).toEqual([]);
  });
});

describe('US-166 AC-2: stage fields of queue entries, runs and results', () => {
  it('queue entries keep the stage to launch and the transition', async () => {
    const { store } = await setup();
    store.enqueue('p1', {
      storyId: 'US-001',
      queuedAt: 't1',
      priority: 1,
      startKind: 'implement',
      stageId: 'build',
      stageTransition: 'advance',
    });
    store.enqueue('p1', { storyId: 'US-002', queuedAt: 't2', priority: 1, startKind: 'implement' });
    expect(store.queue('p1')).toEqual([
      expect.objectContaining({ storyId: 'US-001', stageId: 'build', stageTransition: 'advance' }),
      expect.not.objectContaining({ stageId: expect.anything() }),
    ]);
  });

  it('runs store pass, stage, position and transition; they count as implementation runs; passRuns lists them in order', async () => {
    const { store, pipelines } = await setup();
    pipelines.createPass(pass());
    const design = store.createRun('p1', {
      storyId: 'US-001',
      kind: 'implement',
      startKind: 'implement',
      trigger: 'StageRequested US-001',
      stage: { passId: 'pass-1', stageId: 'design', seq: 1, transition: 'start' },
    });
    expect(store.run(design)).toMatchObject({ stageId: 'design', passId: 'pass-1', stageSeq: 1, stageTransition: 'start' });
    expect(store.activeImplementationRuns('p1')).toBe(1);
    store.setRunStatus(design, 'completed');
    const build = store.createRun('p1', {
      storyId: 'US-001',
      kind: 'implement',
      startKind: 'implement',
      trigger: 'StageRequested US-001',
      stage: { passId: 'pass-1', stageId: 'build', seq: 2, transition: 'advance' },
    });
    const classic = store.createRun('p1', { storyId: 'US-002', kind: 'implement', startKind: 'implement', trigger: 'x' });
    expect(store.run(classic)).toMatchObject({ stageId: null, passId: null, stageSeq: null, stageTransition: null });
    expect(store.passRuns('pass-1').map((r) => r.id)).toEqual([design, build]);
  });

  it('a stage run shares the execution space of its pass and records its own stage base; the result keeps the plan', async () => {
    const { store } = await setup();
    const first = store.createRun('p1', { storyId: 'US-001', kind: 'implement', startKind: 'implement', trigger: 'x' });
    const second = store.createRun('p1', { storyId: 'US-001', kind: 'implement', startKind: 'implement', trigger: 'x' });
    const space = { mode: 'worktree' as const, branch: 'specforge/US-001', worktreePath: '/wt/US-001', baseRef: 'base', stackedOn: [] };
    store.saveExecutionSpace(first, { ...space, stageBaseRef: 'base' });
    store.saveExecutionSpace(second, { ...space, sharedWithRun: first, stageBaseRef: 'c1' });
    expect(store.executionSpace(second)).toMatchObject({ sharedWithRun: first, stageBaseRef: 'c1', baseRef: 'base' });
    expect(store.executionSpace(first)).toMatchObject({ sharedWithRun: null, stageBaseRef: 'base' });
    store.saveResult(first, {
      result: { outcome: 'success', summary: 'Planned.', changedFiles: [], openIssues: [], recommendations: [], plan: '## Steps' },
      unavailableReason: null,
      computedFiles: [],
      rawResult: null,
    });
    expect(store.runResult(first)?.result?.plan).toBe('## Steps');
  });
});

describe('US-171 AC-1: the commit of a stage run (migration 49)', () => {
  it('migration 49 adds the stage commit; a run keeps the commit its stage made', async () => {
    expect(MIGRATIONS.find((m) => m.version === 49)?.name).toBe('stage_commit');
    const { store } = await setup();
    const run = store.createRun('p1', { storyId: 'US-001', kind: 'implement', startKind: 'implement', trigger: 'x' });
    expect(store.stageCommit(run)).toBeNull();
    store.setStageCommit(run, 'abc123');
    expect(store.stageCommit(run)).toBe('abc123');
    expect(store.stageCommit('missing')).toBeNull();
  });
});
