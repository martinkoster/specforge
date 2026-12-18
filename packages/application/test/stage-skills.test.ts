// SPDX-License-Identifier: Apache-2.0
// US-155: stage skills — artifact type `stage`, resolved by name; base stage skills design-story and test (FR-140,
// FR-152, ADR-036).
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { describe, expect, it } from 'vitest';
import { SKILL_ARTIFACTS, SkillService, parseSkill, resolveSkills, resolveStage, type SkillFiles } from '../src/index.js';

const stageFile = (folder: string, front: string[], body = 'Stage body.') => ({
  path: `.specforge/skills/${folder}/SKILL.md`,
  content: ['---', `name: ${folder}`, 'description: x', 'artifact: stage', ...front, '---', body, ''].join('\n'),
});
const resolve = (projectFiles: { path: string; content: string }[]) =>
  resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles });

describe('US-155 AC-1: stage skills are resolved by name', () => {
  it('base design-story and test, implementation and several project stage skills', () => {
    const resolved = resolve([stageFile('review-ui', []), stageFile('security-scan', ['mode: replace'])]);
    expect(Object.keys(resolved.stages).sort()).toEqual(['design-story', 'review-ui', 'security-scan', 'test']);
    expect(resolveStage(resolved, 'design-story')?.uses).toMatchObject({ artifact: 'stage', source: 'base' });
    expect(resolveStage(resolved, 'review-ui')).toMatchObject({ name: 'review-ui', path: '.specforge/skills/review-ui/SKILL.md' });
    expect(resolveStage(resolved, 'review-ui')?.uses).toMatchObject({ artifact: 'stage', source: 'project' });
    expect(resolveStage(resolved, 'implementation')).toBe(resolved.skills.implementation);
    expect(resolveStage(resolved, 'nope')).toBeUndefined();
    expect(resolved.issues).toEqual([]);
  });

  it('a project stage skill with a base name extends that base stage skill', () => {
    const resolved = resolve([stageFile('test', ['rules: [{id: TST-90, text: Run the e2e suite too}]'], 'Also run e2e.')]);
    const test = resolveStage(resolved, 'test')!;
    expect(test.uses).toMatchObject({ source: 'project', mode: 'extend' });
    expect(test.rules.map((r) => r.id)).toContain('TST-1');
    expect(test.rules.at(-1)?.id).toBe('TST-90');
    expect(test.text).toContain('## Project rules\n\nAlso run e2e.');
  });

  it('two project stage skills with the same name are reported; the base skill (or none) applies', () => {
    const one = stageFile('test', [], 'One.');
    const two = { ...stageFile('test', [], 'Two.'), path: '.specforge/skills/test-2/SKILL.md' };
    const resolved = resolve([one, two]);
    expect(resolved.issues.map((i) => i.path).sort()).toEqual([one.path, two.path].sort());
    expect(resolveStage(resolved, 'test')?.uses.source).toBe('base');
  });
});

describe('US-155 AC-2: base design-story', () => {
  it('plans one story without writing files, asks about unclear criteria, returns the plan; rules with ids', () => {
    const skill = resolveStage(resolve([]), 'design-story')!;
    expect(skill.writeScope).toBe('none');
    expect(skill.rules.length).toBeGreaterThanOrEqual(4);
    for (const r of skill.rules) expect(r.id).toMatch(/^DS-\d+$/);
    expect(skill.text).toMatch(/components/i);
    expect(skill.text).toMatch(/files/i);
    expect(skill.text).toMatch(/tests/i);
    expect(skill.text).toMatch(/risks/i);
    expect(skill.text).toMatch(/"plan"/);
    expect(skill.text).toMatch(/do not (write|change|create)/i);
    expect(skill.text).toMatch(/question/i);
  });
});

describe('US-155 AC-3: base test', () => {
  it('verifies every criterion by a test, runs the regression suite and coverage, may fix defects; rules and DoD', () => {
    const skill = resolveStage(resolve([]), 'test')!;
    expect(skill.writeScope).toBe('code');
    for (const r of skill.rules) expect(r.id).toMatch(/^TST-\d+$/);
    const rules = skill.rules.map((r) => r.text).join('\n');
    expect(rules).toMatch(/every acceptance criterion/i);
    expect(rules).toMatch(/full test suite|regression/i);
    expect(rules).toMatch(/coverage/i);
    expect(rules).toMatch(/fix/i);
    expect(skill.dod.length).toBeGreaterThanOrEqual(3);
  });
});

describe('US-155 AC-4: questions and writeScope fields', () => {
  it('questions defaults to blocking; non_blocking and the write-scope hint are read; invalid values are issues', () => {
    expect(resolveStage(resolve([stageFile('a', [])]), 'a')?.questions).toBe('blocking');
    const b = resolveStage(resolve([stageFile('b', ['questions: non_blocking', 'writeScope: none'])]), 'b')!;
    expect(b).toMatchObject({ questions: 'non_blocking', writeScope: 'none' });
    expect(parseSkill(stageFile('c', ['questions: sometimes']).content, 'c')).toMatchObject({
      ok: false,
      error: expect.stringContaining('questions'),
    });
    expect(parseSkill(stageFile('d', ['writeScope: everything']).content, 'd')).toMatchObject({ ok: false });
    expect(resolve([]).skills.implementation.questions).toBe('blocking');
  });
});

function memoryFiles(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const access: SkillFiles = {
    read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h${files.get(path)!.length}` } : undefined),
    writeAtomic: async (path, content) => {
      files.set(path, content);
      return `h${content.length}`;
    },
    remove: async (path) => void files.delete(path),
  };
  const service = new SkillService({
    skillFiles: async () => [...files].map(([path, content]) => ({ path, content, modifiedAt: null })),
    files: () => access,
  });
  return { files, service };
}

describe('US-155 AC-4: stage skills in Settings → Skills', () => {
  it('lists the stage skills with name and source after the artifact skills', async () => {
    const { service } = memoryFiles({ '.specforge/skills/review-ui/SKILL.md': stageFile('review-ui', []).content });
    const { skills } = await service.list('p');
    expect(skills.slice(0, SKILL_ARTIFACTS.length).map((s) => s.artifact)).toEqual([...SKILL_ARTIFACTS]);
    expect(skills.slice(SKILL_ARTIFACTS.length).map((s) => [s.artifact, s.name, s.source])).toEqual([
      ['stage', 'design-story', 'base'],
      ['stage', 'review-ui', 'project'],
      ['stage', 'test', 'base'],
    ]);
  });

  it("US-173 AC-2: the list gives the pipeline editor each skill's description and write-scope hint (not part of the hash)", async () => {
    const { service } = memoryFiles({
      '.specforge/skills/review-ui/SKILL.md': stageFile('review-ui', ['writeScope: none']).content.replace(
        'description: x',
        'description: Reviews the UI.',
      ),
    });
    const { skills } = await service.list('p');
    const byName = new Map(skills.map((s) => [s.name, s]));
    expect(byName.get('review-ui')).toMatchObject({ description: 'Reviews the UI.', writeScope: 'none' });
    expect(byName.get('design-story')).toMatchObject({
      description: expect.stringMatching(/^Plans the implementation/),
      writeScope: 'none',
    });
    expect(byName.get('implementation')).toMatchObject({ description: expect.any(String) });
    // The description does not change the content hash (no false "skill changed since this run").
    const plain = resolve([stageFile('review-ui', [])]);
    const described = resolve([
      { ...stageFile('review-ui', []), content: stageFile('review-ui', []).content.replace('description: x', 'description: y') },
    ]);
    expect(resolveStage(described, 'review-ui')!.uses.contentHash).toBe(resolveStage(plain, 'review-ui')!.uses.contentHash);
  });

  it('creates a stage skill from a template and refuses invalid or taken names', async () => {
    const { files, service } = memoryFiles();
    expect(await service.createStage('p', 'security-scan')).toEqual({ ok: true, path: '.specforge/skills/security-scan/SKILL.md' });
    const created = parseSkill(files.get('.specforge/skills/security-scan/SKILL.md')!, 'x');
    expect(created).toMatchObject({
      ok: true,
      skill: { artifact: 'stage', name: 'security-scan', mode: 'replace', questions: 'blocking' },
    });
    expect(await service.resolveStage('p', 'security-scan')).toMatchObject({ name: 'security-scan' });
    for (const name of ['security-scan', 'test', 'design-story', 'implementation', 'Bad Name', '']) {
      expect(await service.createStage('p', name), name).toMatchObject({ ok: false });
    }
  });

  it('detail, save and reset address a stage skill by name', async () => {
    const { files, service } = memoryFiles({ '.specforge/skills/review-ui/SKILL.md': stageFile('review-ui', []).content });
    const detail = await service.detail('p', 'stage', 'review-ui');
    expect(detail).toMatchObject({ artifact: 'stage', name: 'review-ui', source: 'project' });
    const saved = await service.save('p', 'stage', { ...detail.project!.form!, body: 'Check the UI.' }, detail.project!.hash, 'review-ui');
    expect(saved.ok).toBe(true);
    expect(files.get('.specforge/skills/review-ui/SKILL.md')).toContain('Check the UI.');
    expect(files.get('.specforge/skills/review-ui/SKILL.md')).toContain('artifact: stage');
    expect((await service.detail('p', 'stage', 'test')).source).toBe('base');
    expect(await service.reset('p', 'stage', 'review-ui')).toEqual({ ok: true });
    expect(files.size).toBe(0);
  });
});

describe('US-155 AC-5: artifact skills of spec runs are unchanged', () => {
  it('resolves one skill per artifact type; stage skills never take an artifact slot', () => {
    const resolved = resolve([stageFile('stories', [], 'A stage named like an artifact.')]);
    expect(Object.keys(resolved.skills).sort()).toEqual([...SKILL_ARTIFACTS].sort());
    expect(resolved.skills.stories.uses.source).toBe('base');
    expect(resolved.skills.stories.text).not.toContain('A stage named like an artifact.');
  });
});
