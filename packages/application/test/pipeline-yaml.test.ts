// SPDX-License-Identifier: Apache-2.0
// US-163 AC-3: `.specforge/pipeline.yaml` (version 1) parses and serialises losslessly.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_PIPELINE_STAGES, classicPipeline, defaultPipeline, type Pipeline } from '@specforge/domain';
import { parsePipelineYaml, serializePipelineYaml } from '../src/index.js';

const DESIGN_DOC = `# Default pipeline
version: 1
stages:
  - id: design
    name: Design
    description: Plan the story without changing code; ask what is unclear
    skill: design-story        # skill name (artifact stage or implementation)
    gate: human
    writeScope: none
  - id: build
    name: Build
    skill: implementation
    gate: auto
    writeScope: code
  - id: test
    name: Test
    skill: test
    gate: auto
    writeScope: code
`;

describe('US-163 AC-3: pipeline.yaml', () => {
  it('parses the documented default file into the default template', () => {
    expect(parsePipelineYaml(DESIGN_DOC)).toEqual({ pipeline: defaultPipeline, issues: [] });
  });

  it('parses the flow style of the Classic example', () => {
    const text = 'version: 1\nstages:\n  - {id: in_progress, name: In Progress, skill: implementation, gate: human, writeScope: code}\n';
    expect(parsePipelineYaml(text).pipeline).toEqual(classicPipeline);
  });

  it('reports YAML syntax errors and structural issues without a pipeline', () => {
    const broken = parsePipelineYaml('version: 1\nstages: [\n');
    expect(broken.pipeline).toBeNull();
    expect(broken.issues[0]!.message).toMatch(/^The pipeline file is not valid YAML/);
    expect(parsePipelineYaml('').issues).toEqual([{ path: '', message: 'The pipeline file must be a YAML mapping.' }]);
  });

  it('serialises with version first and one block per stage', () => {
    const text = serializePipelineYaml(classicPipeline);
    expect(text).toBe(
      'version: 1\nstages:\n  - id: in_progress\n    name: In Progress\n    skill: implementation\n    gate: human\n    writeScope: code\n',
    );
  });

  it('round-trips any pipeline losslessly (property)', () => {
    const stage = fc.record(
      {
        id: fc.stringMatching(/^[a-z][a-z0-9]{0,6}([-_][a-z0-9]{1,4})?$/),
        name: fc.string({ minLength: 1, maxLength: 20 }),
        description: fc.string({ maxLength: 60 }),
        skill: fc.constantFrom('implementation', 'design-story', 'test', 'yes', 'null', '1.5'),
        gate: fc.constantFrom('human' as const, 'auto' as const),
        writeScope: fc.constantFrom('none' as const, 'code' as const),
        maxDurationS: fc.integer({ min: 1, max: 86_400 }),
      },
      { requiredKeys: ['id', 'name', 'skill', 'gate', 'writeScope'] },
    );
    const pipelines = fc
      .uniqueArray(stage, { minLength: 1, maxLength: MAX_PIPELINE_STAGES, selector: (s) => s.id })
      .map((stages): Pipeline => ({ version: 1, stages }));
    fc.assert(
      fc.property(pipelines, (p) => {
        const text = serializePipelineYaml(p);
        expect(parsePipelineYaml(text)).toEqual({ pipeline: p, issues: [] });
        expect(serializePipelineYaml(parsePipelineYaml(text).pipeline!)).toBe(text);
      }),
    );
  });
});
