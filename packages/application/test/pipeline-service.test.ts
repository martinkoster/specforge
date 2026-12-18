// SPDX-License-Identifier: Apache-2.0
// US-165: PipelineService — load, validate, cache the last valid pipeline, save with optimistic concurrency, templates.
import { createHash } from 'node:crypto';
import { classicPipeline, defaultPipeline, type Pipeline } from '@specforge/domain';
import { describe, expect, it } from 'vitest';
import {
  ArtifactConflictError,
  PIPELINE_PATH,
  PipelineService,
  serializePipelineYaml,
  type PipelinePass,
  type PipelineStore,
  type ProjectPipelineRecord,
} from '../src/index.js';

const sha = (s: string) => createHash('sha256').update(s).digest('hex');

function setup(options: { createdWith?: string; file?: string; skills?: string[] } = {}) {
  const files = new Map<string, string>();
  if (options.file !== undefined) files.set(PIPELINE_PATH, options.file);
  const rows = new Map<string, ProjectPipelineRecord>();
  const passes = new Map<string, PipelinePass>();
  const store: PipelineStore = {
    get: (id) => rows.get(id),
    put: (r) => void rows.set(r.projectId, r),
    createPass: (pass) => void passes.set(pass.id, pass),
    openPass: (projectId, storyId) => [...passes.values()].find((p) => p.projectId === projectId && p.storyId === storyId && !p.endedAt),
    pass: (id) => passes.get(id),
    endPass: (id, outcome, at) => void passes.set(id, { ...passes.get(id)!, outcome, endedAt: at }),
    lastPass: (projectId, storyId) => [...passes.values()].filter((p) => p.projectId === projectId && p.storyId === storyId).at(-1),
    reopenPass: (id) => void passes.set(id, { ...passes.get(id)!, outcome: null, endedAt: null }),
    openPasses: (projectId) => [...passes.values()].filter((p) => p.projectId === projectId && !p.endedAt),
  };
  const changed: string[] = [];
  const service = new PipelineService({
    files: () => ({
      read: async (path) => {
        const content = files.get(path);
        return content === undefined ? undefined : { content, hash: sha(content) };
      },
      writeAtomic: async (path, content, { expectedHash }) => {
        const current = files.get(path);
        if ((current === undefined ? null : sha(current)) !== expectedHash) throw new ArtifactConflictError(path);
        files.set(path, content);
        return sha(content);
      },
    }),
    store,
    createdWith: async () => options.createdWith,
    stageSkillNames: async () => options.skills ?? ['implementation', 'design-story', 'test'],
    now: () => '2026-12-10T10:00:00.000Z',
    onChanged: (id) => changed.push(id),
    newId: () => `pass-${passes.size + 1}`,
  });
  return { service, files, rows, changed, passes };
}

const custom: Pipeline = {
  version: 1,
  stages: [
    { id: 'build', name: 'Build', skill: 'implementation', gate: 'human', writeScope: 'code' },
    { id: 'test', name: 'Test', skill: 'test', gate: 'auto', writeScope: 'code' },
  ],
};
const invalidYaml = 'version: 1\nstages:\n  - id: build\n    name: Build\n    skill: unknown-skill\n    gate: auto\n    writeScope: code\n';

describe('US-165 AC-2: no pipeline file', () => {
  it('a project created with R4 uses the Default pipeline, cached with the template hash', async () => {
    const { service, rows } = setup({ createdWith: 'R4' });
    const view = await service.get('p1');
    expect(view).toMatchObject({ source: 'default', hash: null, valid: true, issues: [], template: 'default', startBlock: null });
    expect(view.pipeline).toEqual(defaultPipeline);
    expect(view.lastValid).toEqual(defaultPipeline);
    expect(rows.get('p1')).toMatchObject({ source: 'default', hash: sha(serializePipelineYaml(defaultPipeline)), valid: true });
  });

  it('an older project (no createdWith) uses the Classic pipeline', async () => {
    const { service } = setup();
    expect(await service.get('p1')).toMatchObject({ source: 'classic', template: 'classic', lastValid: classicPipeline });
    expect(await service.effective('p1')).toEqual(classicPipeline);
  });
});

describe('US-165 AC-1: loading and caching the file', () => {
  it('a valid file is in force and cached with its hash; a refresh without change reports no change', async () => {
    const yaml = serializePipelineYaml(custom);
    const { service, rows } = setup({ createdWith: 'R4', file: yaml });
    const first = await service.refresh('p1');
    expect(first.changed).toBe(true);
    expect(first.view).toMatchObject({ source: 'file', hash: sha(yaml), valid: true, template: 'custom', lastValid: custom });
    expect(rows.get('p1')).toMatchObject({ source: 'file', hash: sha(yaml), lastValid: custom, lastValidHash: sha(yaml) });
    expect((await service.refresh('p1')).changed).toBe(false);
  });

  it('validation uses the effective stage skills: removing a skill makes the file invalid', async () => {
    const { service } = setup({ file: serializePipelineYaml(custom), skills: ['implementation'] });
    const view = await service.get('p1');
    expect(view.valid).toBe(false);
    expect(view.issues).toEqual([expect.objectContaining({ path: 'stages[1].skill', message: expect.stringMatching(/test/) })]);
  });
});

describe('US-168 AC-5: stage lookups use the cached pipeline', () => {
  it('effective, passStages and stageSettings read the cache, not the file (refreshed on open, save and watcher changes)', async () => {
    const { service, files } = setup({ createdWith: 'R4', file: serializePipelineYaml(custom) });
    await service.refresh('p1');
    // A file change the watcher has not reported yet is not in force.
    files.set(PIPELINE_PATH, serializePipelineYaml(defaultPipeline));
    expect(await service.effective('p1')).toEqual(custom);
    expect((await service.passStages('p1', 'US-001')).map((s) => s.id)).toEqual(['build', 'test']);
    expect(await service.stageSettings('p1', 'test')).toMatchObject({ gate: 'auto' });
    await service.refresh('p1');
    expect(await service.effective('p1')).toEqual(defaultPipeline);
  });

  it('without a cached pipeline the file is read once', async () => {
    const { service, rows } = setup({ createdWith: 'R4', file: serializePipelineYaml(custom) });
    expect(await service.effective('p1')).toEqual(custom);
    expect(rows.get('p1')).toMatchObject({ lastValid: custom });
  });
});

describe('US-165 AC-3: an invalid file keeps the last valid pipeline and blocks new stage starts', () => {
  it('keeps the cached last valid pipeline, lists the issues and explains the block', async () => {
    const { service, files } = setup({ createdWith: 'R4', file: serializePipelineYaml(custom) });
    await service.refresh('p1');
    files.set(PIPELINE_PATH, invalidYaml);
    const { view, changed } = await service.refresh('p1');
    expect(changed).toBe(true);
    expect(view.valid).toBe(false);
    expect(view.pipeline?.stages[0]?.skill).toBe('unknown-skill');
    expect(view.lastValid).toEqual(custom);
    expect(view.issues.length).toBeGreaterThan(0);
    expect(view.startBlock).toMatch(/\.specforge\/pipeline\.yaml/);
    expect(view.startBlock).toMatch(/unknown-skill/);
    expect(await service.startBlock('p1')).toBe(view.startBlock);
    expect(await service.effective('p1')).toEqual(custom);
  });

  it('unparsable YAML without an earlier valid pipeline falls back to the template of the project', async () => {
    const { service } = setup({ createdWith: 'R4', file: 'stages: [oops' });
    const view = await service.get('p1');
    expect(view).toMatchObject({ source: 'file', valid: false, pipeline: null, lastValid: defaultPipeline });
    expect(view.issues[0]?.message).toMatch(/not valid YAML/);
    expect(view.startBlock).toMatch(/blocked/);
  });

  it('fixing the file lifts the block', async () => {
    const { service, files } = setup({ file: invalidYaml });
    expect(await service.startBlock('p1')).not.toBeNull();
    files.set(PIPELINE_PATH, serializePipelineYaml(custom));
    expect(await service.startBlock('p1')).toBeNull();
  });
});

describe('US-165 AC-4: validate, save and apply a template', () => {
  it('validate returns the issues of an edited pipeline without writing', async () => {
    const { service, files } = setup({ createdWith: 'R4' });
    expect(await service.validate('p1', custom)).toEqual([]);
    const issues = await service.validate('p1', { version: 1, stages: [{ ...custom.stages[0], gate: 'auto' }] });
    expect(issues).toEqual([expect.objectContaining({ path: 'stages[0].gate' })]);
    expect(await service.validate('p1', { version: 1, stages: 'x' })).not.toEqual([]);
    expect(files.has(PIPELINE_PATH)).toBe(false);
  });

  it('save writes the file, refreshes the cache and announces the change', async () => {
    const { service, files, changed } = setup({ createdWith: 'R4' });
    const result = await service.save('p1', custom, null);
    expect(result).toMatchObject({ ok: true, hash: sha(files.get(PIPELINE_PATH)!) });
    expect(files.get(PIPELINE_PATH)).toBe(serializePipelineYaml(custom));
    expect(await service.get('p1')).toMatchObject({ source: 'file', lastValid: custom });
    expect(changed).toEqual(['p1']);
  });

  it('save refuses a stale hash (conflict) and an invalid pipeline (issues) without writing', async () => {
    const { service, files, changed } = setup({ file: serializePipelineYaml(classicPipeline) });
    expect(await service.save('p1', custom, 'stale')).toEqual({
      ok: false,
      kind: 'conflict',
      message: expect.stringMatching(/changed since it was read/),
    });
    const bad = await service.save('p1', { version: 1, stages: [] }, sha(serializePipelineYaml(classicPipeline)));
    expect(bad).toMatchObject({ ok: false, kind: 'invalid', issues: [expect.objectContaining({ path: 'stages' })] });
    expect(files.get(PIPELINE_PATH)).toBe(serializePipelineYaml(classicPipeline));
    expect(changed).toEqual([]);
  });

  it('applyTemplate writes the Default or Classic pipeline', async () => {
    const { service, files } = setup();
    const result = await service.applyTemplate('p1', 'default', null);
    expect(result.ok).toBe(true);
    expect(files.get(PIPELINE_PATH)).toBe(serializePipelineYaml(defaultPipeline));
    const hash = sha(files.get(PIPELINE_PATH)!);
    expect(await service.applyTemplate('p1', 'classic', hash)).toMatchObject({ ok: true });
    expect(await service.get('p1')).toMatchObject({ source: 'file', template: 'classic' });
  });
});

describe('US-166 AC-2: a pipeline pass pins the stage list when the story leaves Ready', () => {
  it('pins ids and names with the pipeline hash; positions come from the pinned list', async () => {
    const { service, passes } = setup({ createdWith: 'R4' });
    const pass = await service.startPass('p1', 'US-001');
    expect(pass).toMatchObject({
      id: 'pass-1',
      storyId: 'US-001',
      pipelineHash: sha(serializePipelineYaml(defaultPipeline)),
      stages: [
        { id: 'design', name: 'Design' },
        { id: 'build', name: 'Build' },
        { id: 'test', name: 'Test' },
      ],
      startedAt: '2026-12-10T10:00:00.000Z',
      endedAt: null,
      outcome: null,
    });
    expect(service.stageRun('p1', 'US-001', 'build')).toEqual({ passId: 'pass-1', seq: 2 });
    expect(service.stageRun('p1', 'US-001', 'nope')).toBeUndefined();
    expect(service.stageRun('p1', 'US-002', 'build')).toBeUndefined();
    expect(passes.size).toBe(1);
  });

  it('a pipeline change keeps the pinned ids and order; gate, skill and write scope are read at launch', async () => {
    const { service, files } = setup({ createdWith: 'R4' });
    await service.startPass('p1', 'US-001');
    // An external edit (not refused like a save, US-172) that drops a pinned stage.
    files.set(
      PIPELINE_PATH,
      serializePipelineYaml({
        version: 1,
        stages: [
          { id: 'design', name: 'Plan', skill: 'design-story', gate: 'human', writeScope: 'none' },
          { id: 'build', name: 'Build', skill: 'test', gate: 'human', writeScope: 'code', maxDurationS: 60 },
        ],
      }),
    );
    await service.refresh('p1');
    const stages = await service.passStages('p1', 'US-001');
    expect(stages.map((s) => [s.id, s.name, s.gate, s.skill])).toEqual([
      ['design', 'Plan', 'human', 'design-story'],
      ['build', 'Build', 'human', 'test'],
      // A pinned stage no longer in the pipeline keeps its name; it cannot be launched (stageSettings).
      ['test', 'Test', 'human', 'implementation'],
    ]);
    expect(await service.stageSettings('p1', 'build')).toMatchObject({ skill: 'test', maxDurationS: 60 });
    expect(await service.stageSettings('p1', 'test')).toBeUndefined();
  });

  it('without an open pass the stages are those of the pipeline in force; ending a pass records the outcome', async () => {
    const { service, passes } = setup();
    expect((await service.passStages('p1', 'US-001')).map((s) => s.id)).toEqual(['in_progress']);
    const pass = await service.startPass('p1', 'US-001');
    service.endPass('p1', 'US-001', 'review');
    expect(passes.get(pass.id)).toMatchObject({ outcome: 'review', endedAt: '2026-12-10T10:00:00.000Z' });
    expect(service.openPass('p1', 'US-001')).toBeUndefined();
    service.endPass('p1', 'US-001', 'ready');
    expect(passes.get(pass.id)?.outcome).toBe('review');
  });
});

describe('US-170 AC-2: a correction continues the pass that reached Review', () => {
  it('reopens the Review pass with its pinned stages; a pass that went back to Ready is not reopened', async () => {
    const { service, files, passes } = setup({ createdWith: 'R4' });
    const pass = await service.startPass('p1', 'US-001');
    service.endPass('p1', 'US-001', 'review');
    // The pipeline changes while the story waits in Review: the pass keeps its pinned list.
    files.set(
      PIPELINE_PATH,
      'version: 1\nstages:\n  - id: build\n    name: Build\n    skill: implementation\n    gate: human\n    writeScope: code\n',
    );
    await service.refresh('p1');
    expect((await service.passStages('p1', 'US-001')).map((s) => s.id)).toEqual(['design', 'build', 'test']);
    expect(service.reopenPass('p1', 'US-001')).toMatchObject({ id: pass.id });
    expect(passes.get(pass.id)).toMatchObject({ outcome: null, endedAt: null });
    expect(service.stageRun('p1', 'US-001', 'test')).toEqual({ passId: pass.id, seq: 3 });

    service.endPass('p1', 'US-001', 'ready');
    expect(service.reopenPass('p1', 'US-001')).toBeUndefined();
    expect((await service.passStages('p1', 'US-001')).map((s) => s.id)).toEqual(['build']);
    expect(service.reopenPass('p1', 'US-404')).toBeUndefined();
  });
});

describe('US-172: pipeline changes with stories in flight', () => {
  const stage = (id: string, name: string, over: object = {}) => ({
    id,
    name,
    skill: 'implementation',
    gate: 'auto',
    writeScope: 'code',
    ...over,
  });
  const design = stage('design', 'Design', { skill: 'design-story', gate: 'human', writeScope: 'none' });
  const build = stage('build', 'Build');
  const test = stage('test', 'Test', { skill: 'test' });

  it('AC-1: saving a pipeline that removes or reorders stages holding stories is refused with those stories listed', async () => {
    const { service, files } = setup({ createdWith: 'R4' });
    await service.startPass('p1', 'US-001');
    await service.startPass('p1', 'US-002');
    service.endPass('p1', 'US-002', 'review');

    const removed = await service.save('p1', { version: 1, stages: [design, build] }, null);
    expect(removed).toEqual({
      ok: false,
      kind: 'in_flight',
      message:
        'Stories in flight use these stages: US-001 (removes Test). They keep their stage list until they reach Review or go back to Ready; save again then.',
      stories: [{ storyId: 'US-001', removed: ['Test'], reordered: [] }],
    });
    expect(files.has(PIPELINE_PATH)).toBe(false);

    const reordered = await service.save('p1', { version: 1, stages: [design, test, build] }, null);
    expect(reordered).toMatchObject({
      ok: false,
      kind: 'in_flight',
      message: expect.stringContaining('US-001 (moves Build and Test)'),
      stories: [{ storyId: 'US-001', removed: [], reordered: ['Build', 'Test'] }],
    });

    // Once the story left its pass (Review / Ready) the change is saved.
    service.endPass('p1', 'US-001', 'ready');
    expect(await service.save('p1', { version: 1, stages: [design, build] }, null)).toMatchObject({ ok: true });
  });

  it('AC-2: renaming a stage, changing a skill, gate or write scope and adding a stage are saved and apply from the next run', async () => {
    const { service } = setup({ createdWith: 'R4' });
    await service.startPass('p1', 'US-001');
    const saved = await service.save(
      'p1',
      {
        version: 1,
        stages: [
          design,
          stage('build', 'Construct', { gate: 'human', writeScope: 'code' }),
          stage('lint', 'Lint'),
          stage('test', 'Test', { skill: 'implementation' }),
        ],
      },
      null,
    );
    expect(saved).toMatchObject({ ok: true });
    expect((await service.passStages('p1', 'US-001')).map((s) => [s.id, s.name, s.gate, s.skill])).toEqual([
      ['design', 'Design', 'human', 'design-story'],
      ['build', 'Construct', 'human', 'implementation'],
      ['test', 'Test', 'auto', 'implementation'],
    ]);
    expect(await service.stageSettings('p1', 'test')).toMatchObject({ skill: 'implementation' });
  });

  it('AC-3: switching the template is refused while a story is between Ready and Review', async () => {
    const { service, files } = setup({ createdWith: 'R4' });
    await service.startPass('p1', 'US-003');
    const refused = await service.applyTemplate('p1', 'classic', null);
    expect(refused).toEqual({
      ok: false,
      kind: 'in_flight',
      message:
        'The template cannot be switched while stories are between Ready and Review: US-003. Wait until they reach Review or move them back to Ready.',
      stories: [{ storyId: 'US-003', removed: [], reordered: [] }],
    });
    expect(files.has(PIPELINE_PATH)).toBe(false);
    // Applying the template already in force is no switch.
    expect(await service.applyTemplate('p1', 'default', null)).toMatchObject({ ok: true });
    service.endPass('p1', 'US-003', 'review');
    expect(await service.applyTemplate('p1', 'classic', sha(serializePipelineYaml(defaultPipeline)))).toMatchObject({ ok: true });
  });

  it('AC-4: a story keeps the stage list pinned in its pass; a new pass gets the pipeline in force', async () => {
    const { service } = setup({ createdWith: 'R4' });
    await service.startPass('p1', 'US-001');
    expect(await service.save('p1', { version: 1, stages: [design, build, stage('lint', 'Lint'), test] }, null)).toMatchObject({
      ok: true,
    });
    expect((await service.passStages('p1', 'US-001')).map((s) => s.id)).toEqual(['design', 'build', 'test']);
    service.endPass('p1', 'US-001', 'review');
    // A correction from Review continues the same pass (US-170) with the pinned list.
    service.reopenPass('p1', 'US-001');
    expect((await service.passStages('p1', 'US-001')).map((s) => s.id)).toEqual(['design', 'build', 'test']);
    service.endPass('p1', 'US-001', 'ready');
    await service.startPass('p1', 'US-001');
    expect((await service.passStages('p1', 'US-001')).map((s) => s.id)).toEqual(['design', 'build', 'lint', 'test']);
  });
});

describe('US-174: preview before saving', () => {
  it('AC-1: the preview shows the current file and the YAML that saving writes; nothing is written', async () => {
    const original = serializePipelineYaml(defaultPipeline);
    const { service, files } = setup({ createdWith: 'R4', file: original });
    const preview = await service.preview('p1', { pipeline: custom });
    expect(preview).toEqual({ path: PIPELINE_PATH, before: original, after: serializePipelineYaml(custom) });
    expect(files.get(PIPELINE_PATH)).toBe(original);
  });

  it('AC-2: a template preview without a file compares against nothing', async () => {
    const { service } = setup({ createdWith: 'R4' });
    expect(await service.preview('p1', { template: 'classic' })).toEqual({
      path: PIPELINE_PATH,
      before: null,
      after: serializePipelineYaml(classicPipeline),
    });
  });

  it('AC-1: a pipeline that cannot be mapped has no preview', async () => {
    const { service } = setup({ createdWith: 'R4' });
    await expect(service.preview('p1', { pipeline: { version: 1, stages: [{ id: 'x' }] } })).rejects.toThrow(/cannot be previewed/);
  });
});
