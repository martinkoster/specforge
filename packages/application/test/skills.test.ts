// SPDX-License-Identifier: Apache-2.0
// US-116: base skills and skill resolver (FR-123, FR-124, ADR-027).
import { specLayout } from '@specforge/domain';
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { SKILL_ARTIFACTS, SkillService, parseSkill, renderSkill, resolveSkills, type SkillArtifact } from '../src/index.js';
import { analyzeGuidance, qualityCriteria, targetGuidance } from './legacy-guidance.js';

const layout = specLayout('docs/spec');
const base = (artifact: SkillArtifact) =>
  resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: [] }).skills[artifact];

const projectSkill = (fields: Record<string, string>, body = 'Every story names its persona.') =>
  ['---', ...Object.entries(fields).map(([k, v]) => `${k}: ${v}`), '---', body, ''].join('\n');

const resolve = (projectFiles: { path: string; content: string }[]) =>
  resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles });

describe('US-116 AC-1: base skills cover the built-in conventions', () => {
  it('ships one valid base skill per artifact type', () => {
    // One base skill per artifact type plus the base stage skills (US-155).
    expect(Object.keys(BASE_SKILLS).sort()).toEqual([...SKILL_ARTIFACTS, 'design-story', 'test'].sort());
    for (const stage of ['design-story', 'test'])
      expect(parseSkill(BASE_SKILLS[stage]!, stage)).toMatchObject({ ok: true, skill: { artifact: 'stage', name: stage } });
    for (const artifact of SKILL_ARTIFACTS) {
      const parsed = parseSkill(BASE_SKILLS[artifact]!, `base/${artifact}`);
      expect(parsed.ok, artifact).toBe(true);
      if (parsed.ok) expect(parsed.skill.artifact).toBe(artifact);
    }
  });

  it('keeps every line of the specification-run guidance', () => {
    const guidance = targetGuidance(layout);
    for (const target of Object.keys(guidance) as (keyof typeof guidance)[]) {
      const text = renderSkill(base(target).text, layout);
      for (const line of guidance[target]!) expect(text, `${target}: ${line}`).toContain(line);
    }
    const analyze = renderSkill(base('analyze').text, layout);
    for (const line of analyzeGuidance(layout)) expect(analyze, line).toContain(line);
  });

  it('keeps the implementation rules and the quality criteria', () => {
    const implementation = renderSkill(base('implementation').text, layout);
    expect(implementation).toContain('You are working on one user story in an isolated workspace managed by SpecForge.');
    expect(implementation).toContain(
      'Implement only this story. Do not modify files in docs/spec/ or .specforge/; report missing specification changes or missing dependencies in your final message.',
    );
    expect(implementation).toContain('Run the project tests before you finish and summarise what you changed.');
    const quality = base('quality_check').text;
    for (const folder of ['01_intent', '02_requirements', '03_design', '04_user_stories', '05_test_concepts']) {
      for (const criterion of qualityCriteria(`spec/${folder}/x.md`)) expect(quality, criterion).toContain(criterion);
    }
  });

  it('gives the intent skill the base key points (D28)', () => {
    expect(base('intent').keyPoints.map((k) => k.id)).toEqual([
      'problem',
      'target_users',
      'goals',
      'scope',
      'constraints',
      'success_criteria',
      'risks',
      'open_questions',
    ]);
  });
});

describe('US-116 AC-2: project skill files are parsed and validated', () => {
  it('parses all SpecForge fields', () => {
    const parsed = parseSkill(
      [
        '---',
        'name: implementation',
        'description: Our definition of done',
        'artifact: implementation',
        'mode: replace',
        'requiredSections: [Notes]',
        'requiredFields: [size]',
        'dod:',
        '  - {id: tdd, text: Tests first}',
        'checks:',
        '  - {id: test, label: Tests, argv: [pnpm, test], timeoutSec: 120, passCondition: {pattern: "(\\\\d+)", min: 1}}',
        '---',
        'Rules.',
      ].join('\n'),
      '.specforge/skills/implementation/SKILL.md',
    );
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.skill).toMatchObject({
      artifact: 'implementation',
      mode: 'replace',
      requiredSections: ['Notes'],
      requiredFields: ['size'],
      dod: [{ id: 'tdd', text: 'Tests first' }],
      checks: [{ id: 'test', label: 'Tests', argv: ['pnpm', 'test'], timeoutSec: 120, passCondition: { pattern: '(\\d+)', min: 1 } }],
      body: 'Rules.',
    });
  });

  it('defaults to extend and empty lists', () => {
    const parsed = parseSkill(projectSkill({ name: 'stories', description: 'x', artifact: 'stories' }), 'p');
    expect(parsed.ok && parsed.skill).toMatchObject({ mode: 'extend', requiredSections: [], dod: [], checks: [] });
  });

  it.each([
    ['no front-matter', 'Just text'],
    ['malformed YAML', '---\nname: [\n---\nx'],
    ['unknown artifact', projectSkill({ name: 'x', description: 'x', artifact: 'deployment' })],
    ['missing description', projectSkill({ name: 'x', artifact: 'stories' })],
    [
      'duplicate DoD ids',
      projectSkill({ name: 'x', description: 'x', artifact: 'implementation', dod: '[{id: a, text: A}, {id: a, text: B}]' }),
    ],
    [
      'duplicate check ids',
      projectSkill({ name: 'x', description: 'x', artifact: 'implementation', checks: '[{id: t, argv: [a]}, {id: t, argv: [b]}]' }),
    ],
    ['empty argv', projectSkill({ name: 'x', description: 'x', artifact: 'implementation', checks: '[{id: t, argv: []}]' })],
  ])('rejects %s', (_, content) => {
    const parsed = parseSkill(content, 'p');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).not.toBe('');
  });
});

describe('US-116 AC-3: the effective skill', () => {
  it('is the base skill without a project skill', () => {
    const skill = resolve([]).skills.stories;
    expect(skill.uses).toMatchObject({ artifact: 'stories', source: 'base', mode: null, baseVersion: BASE_SKILLS_VERSION });
    expect(skill.text).toBe(base('stories').text);
  });

  it('appends the project rules and unions lists with mode extend', () => {
    const { skills } = resolve([
      {
        path: '.specforge/skills/stories/SKILL.md',
        content: projectSkill({
          name: 'stories',
          description: 'x',
          artifact: 'stories',
          requiredSections: '[Definition of Ready, Acceptance criteria]',
        }),
      },
    ]);
    const skill = skills.stories;
    expect(skill.uses).toMatchObject({ source: 'project', mode: 'extend' });
    expect(skill.text.startsWith(base('stories').text)).toBe(true);
    expect(skill.text).toMatch(/## Project rules\n\nEvery story names its persona\.$/);
    expect(skill.requiredSections).toEqual([...base('stories').requiredSections, 'Definition of Ready']);
  });

  it('uses the project skill alone with mode replace', () => {
    const { skills } = resolve([
      {
        path: '.specforge/skills/s/SKILL.md',
        content: projectSkill({ name: 's', description: 'x', artifact: 'stories', mode: 'replace' }),
      },
    ]);
    expect(skills.stories.text).toBe('Every story names its persona.');
    expect(skills.stories.requiredSections).toEqual([]);
    expect(skills.stories.uses).toMatchObject({ source: 'project', mode: 'replace' });
  });

  it('merges DoD items and checks by id, project entries winning', () => {
    const { skills } = resolve([
      {
        path: '.specforge/skills/implementation/SKILL.md',
        content: projectSkill({
          name: 'implementation',
          description: 'x',
          artifact: 'implementation',
          dod: '[{id: acceptance, text: All ACs done}, {id: docs, text: Docs updated}]',
          checks: '[{id: test, argv: [pnpm, test]}]',
        }),
      },
    ]);
    const ids = skills.implementation.dod.map((d) => d.id);
    expect(ids).toEqual([...base('implementation').dod.map((d) => d.id), 'docs']);
    expect(skills.implementation.dod.find((d) => d.id === 'acceptance')?.text).toBe('All ACs done');
    expect(skills.implementation.checks.map((c) => c.id)).toEqual(['test']);
  });

  it('renders placeholders from the specification layout', () => {
    expect(renderSkill('Write {{folders.stories}}/US-001.md, not in {{specRoot}}/ or {{intentPath}}; keep {{unknown}}.', layout)).toBe(
      'Write docs/spec/04_user_stories/US-001.md, not in docs/spec/ or docs/spec/01_intent/intent.md; keep {{unknown}}.',
    );
  });
});

describe('US-116 AC-4: invalid or conflicting project skills fall back to the base skill', () => {
  it('reports an invalid project skill', () => {
    const { skills, issues } = resolve([{ path: '.specforge/skills/bad/SKILL.md', content: 'no front-matter' }]);
    expect(issues).toEqual([{ path: '.specforge/skills/bad/SKILL.md', message: expect.stringContaining('front-matter') }]);
    expect(Object.values(skills).every((s) => s.uses.source === 'base')).toBe(true);
  });

  it('reports two project skills for one artifact type and uses the base skill', () => {
    const a = { path: '.specforge/skills/a/SKILL.md', content: projectSkill({ name: 'a', description: 'x', artifact: 'epics' }) };
    const b = { path: '.specforge/skills/b/SKILL.md', content: projectSkill({ name: 'b', description: 'x', artifact: 'epics' }) };
    const { skills, issues } = resolve([a, b]);
    expect(issues.map((i) => i.path)).toEqual([a.path, b.path]);
    expect(issues[0]!.message).toContain('epics');
    expect(skills.epics.uses.source).toBe('base');
  });

  it('ignores files that are not SKILL.md files', () => {
    const { issues, skills } = resolve([{ path: '.specforge/skills/notes.md', content: 'x' }]);
    expect(issues).toEqual([]);
    expect(skills.stories.uses.source).toBe('base');
  });
});

describe('US-116 AC-5: the effective skill is identified by a content hash', () => {
  it('is deterministic and changes with the content', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1 }).filter((s) => !s.includes('---')),
        fc.constantFrom('extend', 'replace'),
        (body, mode) => {
          const files = [
            {
              path: '.specforge/skills/x/SKILL.md',
              content: projectSkill({ name: 'x', description: 'x', artifact: 'design', mode }, body),
            },
          ];
          const first = resolve(files).skills.design.uses;
          const second = resolve(files).skills.design.uses;
          expect(first.contentHash).toBe(second.contentHash);
          expect(first.contentHash).toMatch(/^[0-9a-f]{64}$/);
          expect(first.contentHash).not.toBe(resolve([]).skills.design.uses.contentHash);
        },
      ),
      { numRuns: 50 },
    );
  });
});

describe('US-116: SkillService', () => {
  it('lists and resolves the skills of a project from its skill files', async () => {
    const service = new SkillService({
      skillFiles: async () => [
        { path: '.specforge/skills/stories/SKILL.md', content: projectSkill({ name: 'stories', description: 'x', artifact: 'stories' }) },
        { path: '.specforge/skills/broken/SKILL.md', content: 'x' },
      ],
    });
    const list = await service.list('p1');
    expect(list.issues).toHaveLength(1);
    expect(list.skills.find((s) => s.artifact === 'stories')).toMatchObject({
      source: 'project',
      mode: 'extend',
      path: '.specforge/skills/stories/SKILL.md',
    });
    expect(list.skills.find((s) => s.artifact === 'design')).toMatchObject({ source: 'base', mode: null, path: null });
    expect((await service.resolve('p1', 'stories')).uses.source).toBe('project');
  });
});
