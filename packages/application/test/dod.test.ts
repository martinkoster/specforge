// SPDX-License-Identifier: Apache-2.0
// US-122: definition of done in the implementation prompt and the structured result (FR-129, ADR-028).
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { describe, expect, it } from 'vitest';
import { assembleContext, dodReports, parseRunResult, resolveSkills, type ContextInput } from '../src/index.js';

const IMPL_SKILL = {
  path: '.specforge/skills/impl/SKILL.md',
  content: [
    '---',
    'name: impl',
    'description: Our DoD',
    'artifact: implementation',
    'mode: replace',
    'dod:',
    '  - { id: tests, text: All tests are green. }',
    '  - { id: docs, text: README updated. }',
    '  - { id: review, text: No TODOs left. }',
    '---',
    'Use conventional commits.',
    '',
  ].join('\n'),
};
const skill = resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: [IMPL_SKILL] }).skills.implementation;

const input = (overrides: Partial<ContextInput> = {}): ContextInput => ({
  story: { id: 'US-002', title: 'Signup', content: '## Acceptance Criteria\n- [ ] AC-1: Works.\n' },
  startKind: 'implement',
  instructions: null,
  linked: [],
  epic: null,
  predecessors: [],
  concurrent: [],
  budget: 100_000,
  specRoot: 'spec',
  skill,
  ...overrides,
});

describe('US-122 AC-1: DoD items are part of the implementation and correction prompt', () => {
  it('lists every item and asks for a report per item; the items come back with the context', () => {
    for (const startKind of ['implement', 'correct'] as const) {
      const assembled = assembleContext(input({ startKind }));
      expect(assembled.systemAppend).toContain('## Definition of done');
      expect(assembled.systemAppend).toContain('- tests: All tests are green.\n- docs: README updated.\n- review: No TODOs left.');
      expect(assembled.systemAppend).toMatch(
        /"dod": \[\{"id": "<item id>", "status": "met" \| "not_met" \| "not_applicable", "note": "<short note>"\}\]/,
      );
      expect(assembled.dod.map((d) => d.id)).toEqual(['tests', 'docs', 'review']);
    }
  });

  it('the base skill brings its own DoD; a skill without DoD adds no section', () => {
    expect(assembleContext(input({ skill: undefined })).dod.map((d) => d.id)).toEqual([
      'acceptance',
      'tests',
      'coverage',
      'regressions',
      'placeholders',
    ]);
    const plain = resolveSkills({
      base: BASE_SKILLS,
      baseVersion: BASE_SKILLS_VERSION,
      projectFiles: [
        {
          path: '.specforge/skills/p/SKILL.md',
          content: '---\nname: p\ndescription: d\nartifact: implementation\nmode: replace\n---\nRules.\n',
        },
      ],
    }).skills.implementation;
    const assembled = assembleContext(input({ skill: plain }));
    expect(assembled.systemAppend).not.toContain('## Definition of done');
    expect(assembled.dod).toEqual([]);
  });
});

const fenced = (json: unknown) => `Done.\n\`\`\`specforge-result\n${JSON.stringify(json)}\n\`\`\`\n`;

describe('US-122 AC-2: the result schema accepts DoD reports', () => {
  it('parses dod entries; results without dod stay valid', () => {
    const parsed = parseRunResult(
      fenced({
        outcome: 'success',
        summary: 'S',
        dod: [
          { id: 'tests', status: 'met', note: '42 passed' },
          { id: 'docs', status: 'not_applicable' },
        ],
      }),
    );
    expect(parsed).toMatchObject({
      available: true,
      result: {
        dod: [
          { id: 'tests', status: 'met', note: '42 passed' },
          { id: 'docs', status: 'not_applicable' },
        ],
      },
    });
    expect(parseRunResult(fenced({ outcome: 'success', summary: 'S' }))).toMatchObject({ available: true });
    expect(parseRunResult(fenced({ outcome: 'success', summary: 'S', dod: [{ id: 'tests', status: 'done' }] }))).toMatchObject({
      available: false,
      reason: expect.stringMatching(/dod\.0\.status/),
    });
  });
});

describe('US-122 AC-3: missing items are not reported; unknown ids are ignored', () => {
  it('one report per DoD item in skill order', () => {
    const { reports, unknown } = dodReports(skill.dod, [
      { id: 'review', status: 'not_met', note: 'One TODO left' },
      { id: 'tests', status: 'met' },
      { id: 'lint', status: 'met' },
    ]);
    expect(reports).toEqual([
      { itemId: 'tests', text: skill.dod[0]!.text, status: 'met', note: null },
      { itemId: 'docs', text: skill.dod[1]!.text, status: 'not_reported', note: null },
      { itemId: 'review', text: skill.dod[2]!.text, status: 'not_met', note: 'One TODO left' },
    ]);
    expect(unknown).toEqual(['lint']);
  });

  it('without a result every item is not reported', () => {
    expect(dodReports(skill.dod, undefined).reports.map((r) => r.status)).toEqual(['not_reported', 'not_reported', 'not_reported']);
  });
});
