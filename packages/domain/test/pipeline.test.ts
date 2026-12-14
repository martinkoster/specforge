// SPDX-License-Identifier: Apache-2.0
// US-163: pipeline model, templates, transitions and validation (FR-137, FR-138, NFR-037, ADR-032).
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  MAX_PIPELINE_STAGES,
  RESERVED_STAGE_IDS,
  SPECFORGE_RELEASE,
  classicPipeline,
  defaultPipeline,
  pipelineForMissingFile,
  pipelineFromDocument,
  pipelineTemplate,
  pipelineToDocument,
  pipelineTransitions,
  validatePipeline,
  type Pipeline,
  type Stage,
} from '../src/index.js';

const SKILLS = ['implementation', 'design-story', 'test', 'review-code'];

const stage = (id: string, over: Partial<Stage> = {}): Stage => ({
  id,
  name: id.toUpperCase(),
  skill: 'implementation',
  gate: 'auto',
  writeScope: 'code',
  ...over,
});
const pipeline = (...stages: Stage[]): Pipeline => ({ version: 1, stages });

describe('US-163 AC-1: model and templates', () => {
  it('the default template is design → build → test with the documented skills, gates and write scopes', () => {
    expect(defaultPipeline.version).toBe(1);
    expect(defaultPipeline.stages.map((s) => [s.id, s.skill, s.gate, s.writeScope])).toEqual([
      ['design', 'design-story', 'human', 'none'],
      ['build', 'implementation', 'auto', 'code'],
      ['test', 'test', 'auto', 'code'],
    ]);
    expect(defaultPipeline.stages.map((s) => s.name)).toEqual(['Design', 'Build', 'Test']);
    expect(validatePipeline(defaultPipeline, SKILLS)).toEqual([]);
  });

  it('the Classic template is one human In Progress stage with the implementation skill', () => {
    expect(classicPipeline.stages).toEqual([
      { id: 'in_progress', name: 'In Progress', skill: 'implementation', gate: 'human', writeScope: 'code' },
    ]);
    expect(validatePipeline(classicPipeline, ['implementation'])).toEqual([]);
  });

  it('derives the template of a pipeline', () => {
    expect(pipelineTemplate(defaultPipeline)).toBe('default');
    expect(pipelineTemplate(classicPipeline)).toBe('classic');
    expect(pipelineTemplate(pipeline(stage('only', { gate: 'human' })))).toBe('custom');
    expect(pipelineTemplate({ ...defaultPipeline, stages: defaultPipeline.stages.map((s) => ({ ...s, name: `${s.name}!` })) })).toBe(
      'custom',
    );
  });

  it('pipelineTransitions: Ready → first stage (user), stage → next stage by its gate, last stage → Review (system)', () => {
    const t = pipelineTransitions(defaultPipeline);
    const forward = t.filter((x) => x.kind === 'start' || x.kind === 'advance' || x.kind === 'complete');
    expect(forward.map((x) => `${x.from}->${x.to}:${x.actor}`)).toEqual([
      'ready->design:user',
      'design->build:system',
      'build->test:system',
      'test->review:system',
    ]);
    expect(forward[1]).toMatchObject({ skill: 'implementation', gate: 'auto', writeScope: 'code' });
    // Corrections go from Review to any stage; every stage can go back to Ready — both by the user.
    expect(t.filter((x) => x.kind === 'return').map((x) => `${x.from}->${x.to}:${x.actor}`)).toEqual([
      'review->design:user',
      'review->build:user',
      'review->test:user',
    ]);
    expect(t.filter((x) => x.kind === 'back_to_ready').map((x) => `${x.from}->${x.to}`)).toEqual([
      'design->ready',
      'build->ready',
      'test->ready',
    ]);
  });

  it('a human gate makes the move into that stage a user move', () => {
    const p = pipeline(stage('plan', { gate: 'human' }), stage('code', { gate: 'human' }));
    expect(pipelineTransitions(p).find((x) => x.from === 'plan' && x.to === 'code')).toMatchObject({ actor: 'user', kind: 'advance' });
  });
});

describe('US-163 AC-2: validatePipeline (NFR-037)', () => {
  const issues = (p: Pipeline, skills = SKILLS) => validatePipeline(p, skills).map((i) => i.message);

  it('rejects no stages and more than 8 stages', () => {
    expect(issues(pipeline())).toEqual(['A pipeline needs at least one stage.']);
    const nine = Array.from({ length: MAX_PIPELINE_STAGES + 1 }, (_, i) => stage(`s${i}`, { gate: i === 0 ? 'human' : 'auto' }));
    expect(issues(pipeline(...nine))).toEqual([`A pipeline has at most ${MAX_PIPELINE_STAGES} stages.`]);
  });

  it('rejects duplicate, reserved and malformed ids', () => {
    expect(issues(pipeline(stage('build', { gate: 'human' }), stage('build')))).toEqual(['Stage id "build" is used twice.']);
    for (const id of RESERVED_STAGE_IDS)
      expect(issues(pipeline(stage(id, { gate: 'human' })))).toEqual([`Stage id "${id}" is reserved for a fixed board column.`]);
    expect(issues(pipeline(stage('Build Me', { gate: 'human' })))).toEqual([
      'Stage id "Build Me" must be kebab-case or snake_case (lowercase letters, digits, - or _).',
    ]);
  });

  it('rejects unknown skills, an auto gate on the first stage and an empty name', () => {
    expect(issues(pipeline(stage('build', { gate: 'human', skill: 'deploy' })))).toEqual([
      'Stage "build" uses the unknown skill "deploy".',
    ]);
    expect(issues(pipeline(stage('build')))).toEqual(['The first stage must have the gate "human": only a person starts work on a story.']);
    expect(issues(pipeline(stage('build', { gate: 'human', name: ' ' })))).toEqual(['Stage "build" needs a name.']);
  });

  it('rejects unknown gates and write scopes, and invalid durations', () => {
    const bad = pipeline(
      stage('build', { gate: 'human' }),
      stage('ship', { gate: 'agent' as never, writeScope: 'spec/**' as never, maxDurationS: 0 }),
    );
    expect(issues(bad)).toEqual([
      'Stage "ship" has the unknown gate "agent" (human or auto).',
      'Stage "ship" has the unknown write scope "spec/**" (none or code).',
      'Stage "ship": maxDurationS must be a positive whole number of seconds.',
    ]);
  });

  it('rejects another version', () => {
    expect(issues({ version: 2 as never, stages: [stage('build', { gate: 'human' })] })).toEqual([
      'Unsupported pipeline version 2 (expected 1).',
    ]);
  });

  it('reports each issue with the path of the offending field', () => {
    expect(validatePipeline(pipeline(stage('build', { gate: 'human' }), stage('x', { skill: 'nope' })), SKILLS)).toEqual([
      { path: 'stages[1].skill', message: 'Stage "x" uses the unknown skill "nope".' },
    ]);
  });
});

describe('US-163 AC-3: the pipeline.yaml document', () => {
  it('maps a document to a pipeline and back; optional fields only when present', () => {
    const doc = {
      version: 1,
      stages: [
        { id: 'design', name: 'Design', description: 'Plan it', skill: 'design-story', gate: 'human', writeScope: 'none' },
        { id: 'test', name: 'Test', skill: 'test', gate: 'auto', writeScope: 'code', maxDurationS: 3600 },
      ],
    };
    const parsed = pipelineFromDocument(doc);
    expect(parsed.issues).toEqual([]);
    expect(parsed.pipeline?.stages[1]).toEqual({
      id: 'test',
      name: 'Test',
      skill: 'test',
      gate: 'auto',
      writeScope: 'code',
      maxDurationS: 3600,
    });
    expect(pipelineToDocument(parsed.pipeline!)).toEqual(doc);
    expect(Object.keys(pipelineToDocument(parsed.pipeline!).stages[1]!)).not.toContain('description');
  });

  it('refuses malformed documents and unknown keys (no path lists can sneak in)', () => {
    expect(pipelineFromDocument(null).issues).toEqual([{ path: '', message: 'The pipeline file must be a YAML mapping.' }]);
    expect(pipelineFromDocument({ version: 1 }).issues).toEqual([{ path: 'stages', message: 'stages must be a list.' }]);
    expect(pipelineFromDocument({ version: 1, stages: ['x'] }).issues).toEqual([
      { path: 'stages[0]', message: 'Each stage must be a mapping.' },
    ]);
    const extra = pipelineFromDocument({
      version: 1,
      owner: 'me',
      stages: [{ id: 'a', name: 'A', skill: 'implementation', gate: 'human', writeScope: 'code', paths: ['spec/**'] }],
    });
    expect(extra.pipeline).toBeNull();
    expect(extra.issues).toEqual([
      { path: 'owner', message: 'Unknown key "owner".' },
      { path: 'stages[0].paths', message: 'Unknown key "paths".' },
    ]);
    expect(
      pipelineFromDocument({ version: 1, stages: [{ id: 3, name: 'A', skill: 'x', gate: 'human', writeScope: 'code' }] }).issues,
    ).toEqual([{ path: 'stages[0].id', message: 'id must be a text.' }]);
    expect(
      pipelineFromDocument({
        version: 1,
        stages: [{ id: 'a', name: 'A', skill: 'x', gate: 'human', writeScope: 'code', maxDurationS: '1h' }],
      }).issues,
    ).toEqual([{ path: 'stages[0].maxDurationS', message: 'maxDurationS must be a number.' }]);
  });

  const idArb = fc.stringMatching(/^[a-z][a-z0-9]{0,6}([-_][a-z0-9]{1,4})?$/);
  const stageArb = fc.record(
    {
      id: idArb,
      name: fc.string({ minLength: 1, maxLength: 20 }),
      description: fc.string({ maxLength: 40 }),
      skill: fc.constantFrom(...SKILLS),
      gate: fc.constantFrom('human' as const, 'auto' as const),
      writeScope: fc.constantFrom('none' as const, 'code' as const),
      maxDurationS: fc.integer({ min: 1, max: 86_400 }),
    },
    { requiredKeys: ['id', 'name', 'skill', 'gate', 'writeScope'] },
  );
  const pipelineArb = fc
    .uniqueArray(stageArb, { minLength: 1, maxLength: MAX_PIPELINE_STAGES, selector: (s) => s.id })
    .map((stages): Pipeline => ({ version: 1, stages: stages.map((s, i) => (i === 0 ? { ...s, gate: 'human' } : s)) }));

  it('round-trips losslessly: document → pipeline → document (property)', () => {
    fc.assert(
      fc.property(pipelineArb, (p) => {
        const doc = pipelineToDocument(p);
        const back = pipelineFromDocument(JSON.parse(JSON.stringify(doc)));
        expect(back.issues).toEqual([]);
        expect(back.pipeline).toEqual(p);
        expect(pipelineToDocument(back.pipeline!)).toEqual(doc);
      }),
    );
  });

  describe('US-163 AC-4: transition properties', () => {
    it('every stage is reachable from Ready, Review only from the last stage, the first stage only from Ready by the user', () => {
      fc.assert(
        fc.property(pipelineArb, (p) => {
          const t = pipelineTransitions(p);
          const forward = t.filter((x) => x.kind !== 'return' && x.kind !== 'back_to_ready');
          const reached = new Set<string>(['ready']);
          for (let changed = true; changed;) {
            changed = false;
            for (const x of forward)
              if (reached.has(x.from) && !reached.has(x.to)) {
                reached.add(x.to);
                changed = true;
              }
          }
          for (const s of p.stages) expect(reached.has(s.id)).toBe(true);
          expect(reached.has('review')).toBe(true);
          const last = p.stages[p.stages.length - 1]!.id;
          expect(forward.filter((x) => x.to === 'review').map((x) => x.from)).toEqual([last]);
          expect(forward.filter((x) => x.to === p.stages[0]!.id)).toEqual([expect.objectContaining({ from: 'ready', actor: 'user' })]);
          // Done is never a target: approval stays outside the pipeline (FR-025).
          expect(t.some((x) => (x.to as string) === 'done')).toBe(false);
          // The actor of a move into a stage follows its gate.
          for (const x of t.filter((y) => y.kind === 'advance'))
            expect(x.actor).toBe(p.stages.find((s) => s.id === x.to)!.gate === 'human' ? 'user' : 'system');
        }),
      );
    });
  });
});

describe('US-165 AC-2: a missing pipeline file resolves from project.yaml createdWith', () => {
  it('projects created with R4 or later use the Default pipeline', () => {
    expect(SPECFORGE_RELEASE).toBe('R4');
    for (const createdWith of ['R4', 'R5', 'R12'])
      expect(pipelineForMissingFile(createdWith)).toEqual({ pipeline: defaultPipeline, source: 'default' });
  });

  it('older projects (no createdWith, an earlier or unknown marker) use the Classic pipeline', () => {
    for (const createdWith of [undefined, null, '', 'R3', 'R1', '0.0.0', 'garbage'])
      expect(pipelineForMissingFile(createdWith)).toEqual({ pipeline: classicPipeline, source: 'classic' });
  });
});
