// SPDX-License-Identifier: Apache-2.0
// US-153: SpecForge-edition base skills for requirements, design and stories (FR-152, ADR-036, D41).
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { describe, expect, it } from 'vitest';
import { parseSkill, resolveSkills, validateSpecFiles } from '../src/index.js';

const SPEC_SKILLS = ['requirements', 'design', 'stories'] as const;
const parsed = (artifact: string) => {
  const result = parseSkill(BASE_SKILLS[artifact as keyof typeof BASE_SKILLS], artifact);
  if (!result.ok) throw new Error(result.error);
  return result.skill;
};

/** A literal `spec/` path (not `.specforge/`, not inside a placeholder). */
const LITERAL_SPEC_PATH = /(?<![\w.{}-])spec\//;

describe('US-153 AC-1: the method of SpecForge’s own skills, with rule ids', () => {
  it('every spec base skill declares rules with prefixed ids', () => {
    const prefixes = { requirements: 'REQ', design: 'DES', stories: 'ST' };
    for (const artifact of SPEC_SKILLS) {
      const rules = parsed(artifact).rules;
      expect(rules.length, artifact).toBeGreaterThanOrEqual(4);
      for (const r of rules) expect(r.id, artifact).toMatch(new RegExp(`^${prefixes[artifact]}-\\d+$`));
    }
  });

  it('carries the structure, ID conventions and quality checks of the method', () => {
    const req = BASE_SKILLS.requirements;
    for (const s of ['FR-001', 'NFR-001', 'CON-001', '**Priority**', '**Release**', '**Acceptance**', '**Measure**', '[DEPRECATED]'])
      expect(req, s).toContain(s);
    const design = BASE_SKILLS.design;
    for (const s of [
      'UC-001',
      'ADR-001',
      'use_cases.md',
      'domain_model.md',
      'c4_architecture.md',
      'data_model.md',
      '**Related Requirements**',
    ])
      expect(design, s).toContain(s);
    const stories = BASE_SKILLS.stories;
    for (const s of ['INVEST', 'XS', 'XL', 'As a', 'AC-1', 'depends_on']) expect(stories, s).toContain(s);
  });
});

describe('US-153 AC-2: layout placeholders only', () => {
  it('no base skill contains a literal spec/ path; the spec skills use placeholders', () => {
    for (const [name, text] of Object.entries(BASE_SKILLS)) expect(LITERAL_SPEC_PATH.test(text), name).toBe(false);
    expect(BASE_SKILLS.requirements).toContain('{{folders.requirements}}');
    expect(BASE_SKILLS.design).toContain('{{folders.design}}');
    expect(BASE_SKILLS.stories).toContain('{{folders.stories}}');
  });

  it('the guard catches a literal path but not .specforge/ or a placeholder', () => {
    expect(LITERAL_SPEC_PATH.test('Write spec/02_requirements/fr.md')).toBe(true);
    expect(LITERAL_SPEC_PATH.test('`spec/` folder')).toBe(true);
    expect(LITERAL_SPEC_PATH.test('Never write .specforge/ files')).toBe(false);
    expect(LITERAL_SPEC_PATH.test('{{specRoot}}/ and {{folders.stories}}/')).toBe(false);
  });
});

describe('US-153 AC-3: no interactive questions, status changes or index files', () => {
  it('contains no such instruction', () => {
    for (const artifact of SPEC_SKILLS) {
      const text = BASE_SKILLS[artifact];
      expect(text, artifact).not.toMatch(/ask the user|tell the user|stop and ask/i);
      expect(text, artifact).not.toMatch(/approval:\s*approved|status:\s*(ready|done|in_progress)|mark .* (done|approved)/i);
      expect(text, artifact).not.toMatch(/backlog\.md|README\.md|requirements_summary/);
      expect(text, artifact).toMatch(/Open questions/);
    }
  });
});

describe('US-153 AC-4: compatible with the spec validation and the story front matter', () => {
  it('keeps the required sections and fields', () => {
    expect(parsed('requirements').requiredFields).toEqual(['kind']);
    expect(parsed('design').requiredFields).toEqual(['kind']);
    expect(parsed('stories').requiredSections).toEqual(['Acceptance criteria']);
    expect(parsed('stories').requiredFields).toEqual(['kind', 'id', 'title']);
  });

  it('a story written by the skill’s template passes the validation', () => {
    const template = /```markdown\n([\s\S]*?)```/.exec(BASE_SKILLS.stories)?.[1];
    expect(template).toBeDefined();
    const story = template!
      .replace(/US-\[NNN\]|US-001/g, 'US-001')
      .replace('EP-…', 'EP-001')
      .replace(/FR-…/g, 'FR-001');
    const issues = validateSpecFiles([{ path: 'spec/04_user_stories/US-001-login.md', content: story }], {
      elements: [
        { id: 'FR-001', path: 'spec/02_requirements/functional_requirements.md' },
        { id: 'EP-001', path: 'spec/04_user_stories/epics/EP-001.md' },
      ],
      dependencies: [],
    });
    expect(issues).toEqual([]);
  });
});

describe('US-153 AC-5: new base content and version', () => {
  it('raises the base skill version', () => {
    expect(BASE_SKILLS_VERSION).not.toBe('0cd199e22a36');
  });

  it('an extend project skill keeps the new base rules and adds its own', () => {
    const { skills } = resolveSkills({
      base: BASE_SKILLS,
      baseVersion: BASE_SKILLS_VERSION,
      projectFiles: [
        {
          path: '.specforge/skills/stories/SKILL.md',
          content: '---\nname: stories\ndescription: x\nartifact: stories\nrules: [{id: ST-90, text: Name the persona}]\n---\nOurs.\n',
        },
      ],
    });
    const ids = skills.stories.rules.map((r) => r.id);
    expect(ids).toContain('ST-1');
    expect(ids.at(-1)).toBe('ST-90');
    expect(skills.stories.text).toContain('INVEST');
  });
});

// US-154: the base implementation (Build) skill with strict TDD rules (FR-152, FR-129, ADR-036).
describe('US-154 AC-1: red → green → refactor for one story, each as a rule', () => {
  it('declares the TDD, regression and coverage rules with IMP ids', () => {
    const rules = parsed('implementation').rules;
    for (const r of rules) expect(r.id).toMatch(/^IMP-\d+$/);
    const text = rules.map((r) => r.text).join('\n');
    expect(text).toMatch(/failing test.*acceptance criterion/i);
    expect(text).toMatch(/minimum (production )?code/i);
    expect(text).toMatch(/refactor/i);
    expect(text).toMatch(/full test suite|regression/i);
    expect(text).toMatch(/75 %/);
    expect(BASE_SKILLS.implementation).toMatch(/one (user )?story/i);
  });
});

describe('US-154 AC-2: definition of done without check commands', () => {
  it('lists acceptance, tests, coverage, no regressions and no placeholders; no checks', () => {
    const skill = parsed('implementation');
    expect(skill.dod.map((d) => d.id)).toEqual(expect.arrayContaining(['acceptance', 'tests', 'coverage', 'regressions', 'placeholders']));
    expect(skill.checks).toEqual([]);
  });
});

describe('US-154 AC-3: no writes to the specification, settings or story files', () => {
  it('only forbids them', () => {
    const text = BASE_SKILLS.implementation;
    expect(text).toContain('Do not modify files in {{specRoot}}/ or .specforge/');
    expect(text).not.toMatch(/update the story|set (the )?(story )?status|status: done|Implementation Details|mark .* done/i);
  });
});

describe('US-154 AC-4: extend skills keep their own DoD items and rules on top', () => {
  it('merges base and project DoD items and rules', () => {
    const { skills } = resolveSkills({
      base: BASE_SKILLS,
      baseVersion: BASE_SKILLS_VERSION,
      projectFiles: [
        {
          path: '.specforge/skills/impl/SKILL.md',
          content:
            '---\nname: impl\ndescription: x\nartifact: implementation\ndod: [{id: docs, text: README updated}]\n' +
            'rules: [{id: IMP-90, text: Use conventional commits}]\n---\nOurs.\n',
        },
      ],
    });
    const impl = skills.implementation;
    expect(impl.dod.map((d) => d.id)).toEqual(['acceptance', 'tests', 'coverage', 'regressions', 'placeholders', 'docs']);
    expect(impl.rules.map((r) => r.id)).toContain('IMP-1');
    expect(impl.rules.at(-1)).toEqual({ id: 'IMP-90', text: 'Use conventional commits' });
  });
});
