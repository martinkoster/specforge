// SPDX-License-Identifier: Apache-2.0
// US-119: managing project skills — list with status, customize from a template, edit via the front-matter form,
// effective text and base for the diff, reset to the base skill (FR-126, UF-21).
import { specLayout } from '@specforge/domain';
import { describe, expect, it } from 'vitest';
import { SKILL_ARTIFACTS, SkillService, baseSkill, parseSkill } from '../src/index.js';

function setup(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  let writes = 0;
  const service = new SkillService({
    skillFiles: async () =>
      [...files]
        .filter(([p]) => p.startsWith('.specforge/skills/'))
        .map(([path, content]) => ({ path, content, modifiedAt: '2026-11-30T09:00:00.000Z' })),
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h${files.get(path)!.length}` } : undefined),
      writeAtomic: async (path, content, { expectedHash }) => {
        const current = files.get(path);
        if (expectedHash !== null && current !== undefined && `h${current.length}` !== expectedHash) throw new Error('conflict');
        files.set(path, content);
        writes++;
        return `h${content.length}`;
      },
      remove: async (path) => void files.delete(path),
    }),
    layout: () => specLayout('docs/spec'),
  });
  return { service, files, writes: () => writes };
}

const STORIES = '.specforge/skills/stories/SKILL.md';
const project = (fields: string, body = 'Every story names its persona.') =>
  `---\nname: stories\ndescription: Our story rules\nartifact: stories\n${fields}---\n${body}\n`;

describe('US-119 AC-1: every artifact type with effective source, status and last change', () => {
  it('lists base, extended, replaced and invalid skills', async () => {
    const { service } = setup({
      [STORIES]: project(''),
      '.specforge/skills/design/SKILL.md': '---\nname: design\ndescription: d\nartifact: design\nmode: replace\n---\nOwn design rules.\n',
      '.specforge/skills/epics/SKILL.md': '---\nname: epics\nartifact: epics\n---\nNo description.\n',
    });
    const { skills, issues } = await service.list('p');
    const row = (artifact: string) => skills.find((s) => s.artifact === artifact)!;
    // Nine artifact skills, then the base stage skills design-story and test (US-155).
    expect(skills.map((s) => s.name)).toEqual([...SKILL_ARTIFACTS, 'design-story', 'test']);
    expect(row('intent')).toMatchObject({ source: 'base', mode: null, path: null, status: 'ok', error: null, modifiedAt: null });
    expect(row('stories')).toMatchObject({
      source: 'project',
      mode: 'extend',
      path: STORIES,
      status: 'ok',
      modifiedAt: '2026-11-30T09:00:00.000Z',
    });
    expect(row('design')).toMatchObject({ source: 'project', mode: 'replace' });
    expect(row('epics')).toMatchObject({
      source: 'base',
      status: 'invalid',
      path: '.specforge/skills/epics/SKILL.md',
      error: expect.stringMatching(/description/),
    });
    expect(issues).toHaveLength(1);
  });
});

describe('US-119 AC-2: customize creates the project skill from a template and the form edits it', () => {
  it('writes .specforge/skills/<artifact>/SKILL.md with mode extend; a second customize is refused', async () => {
    const { service, files } = setup();
    expect(await service.customize('p', 'stories')).toEqual({ ok: true, path: STORIES });
    const parsed = parseSkill(files.get(STORIES)!, STORIES);
    expect(parsed.ok && parsed.skill).toMatchObject({ artifact: 'stories', mode: 'extend', name: 'stories', requiredSections: [] });
    expect((await service.list('p')).skills.find((s) => s.artifact === 'stories')).toMatchObject({ source: 'project', mode: 'extend' });
    expect(await service.customize('p', 'stories')).toEqual({ ok: false, error: expect.stringMatching(/already has a project skill/) });
  });

  it('the implementation template includes DoD items and check commands', async () => {
    const { service, files } = setup();
    await service.customize('p', 'implementation');
    const content = files.get('.specforge/skills/implementation/SKILL.md')!;
    expect(content).toMatch(/^dod: \[\]$/m);
    expect(content).toMatch(/^checks: \[\]$/m);
  });

  it('saves the form (mode, sections, fields, DoD, checks, body) and keeps name, description and key points', async () => {
    const { service, files } = setup({
      '.specforge/skills/impl/SKILL.md':
        '---\nname: impl\ndescription: Our implementation rules\nartifact: implementation\nkeyPoints: []\n---\nOld body.\n',
    });
    const detail = await service.detail('p', 'implementation');
    const result = await service.save(
      'p',
      'implementation',
      {
        mode: 'replace',
        requiredSections: [],
        requiredFields: [],
        dod: [{ id: 'tests', text: 'Tests are green.' }],
        checks: [{ id: 'unit', argv: ['pnpm', 'test'], timeoutSec: 600, passCondition: { pattern: 'failed: (\\d+)', max: 0 } }],
        rules: [],
        body: 'Use conventional commits.',
      },
      detail.project!.hash,
    );
    expect(result).toEqual({ ok: true, hash: expect.any(String) });
    const parsed = parseSkill(files.get('.specforge/skills/impl/SKILL.md')!, 'impl');
    expect(parsed.ok && parsed.skill).toMatchObject({
      name: 'impl',
      description: 'Our implementation rules',
      mode: 'replace',
      dod: [{ id: 'tests', text: 'Tests are green.' }],
      checks: [{ id: 'unit', argv: ['pnpm', 'test'], timeoutSec: 600, passCondition: { pattern: 'failed: (\\d+)', max: 0 } }],
      body: 'Use conventional commits.',
    });
  });

  it('refuses an invalid form and a stale hash without writing', async () => {
    const { service, writes } = setup({ [STORIES]: project('') });
    const form = {
      mode: 'extend' as const,
      requiredSections: [],
      requiredFields: [],
      dod: [
        { id: 'a', text: 'x' },
        { id: 'a', text: 'y' },
      ],
      checks: [],
      rules: [],
      body: 'B',
    };
    expect(await service.save('p', 'stories', form, (await service.detail('p', 'stories')).project!.hash)).toEqual({
      ok: false,
      error: expect.stringMatching(/duplicate DoD item id/),
    });
    expect(await service.save('p', 'stories', { ...form, dod: [] }, 'stale')).toEqual({
      ok: false,
      error: expect.stringMatching(/conflict|changed/),
    });
    expect(writes()).toBe(0);
  });
});

describe('US-119 AC-3: effective text and base text for the diff', () => {
  it('returns the rendered effective text, the rendered base text and the project file', async () => {
    const { service } = setup({ [STORIES]: project('requiredSections: [Definition of Ready]\n') });
    const detail = await service.detail('p', 'stories');
    expect(detail.base).toContain('docs/spec/04_user_stories/US-001-<slug>.md');
    expect(detail.base).not.toContain('{{folders.stories}}');
    // US-149/US-153: both are full prompts; the effective text starts with the base text (before the rules section).
    expect(detail.effective.startsWith(detail.base.split('\n\n## Rules')[0]!)).toBe(true);
    expect(detail.effective).toContain('## Project rules\n\nEvery story names its persona.');
    expect(detail.project).toMatchObject({
      path: STORIES,
      hash: expect.any(String),
      form: { mode: 'extend', requiredSections: ['Definition of Ready'], body: 'Every story names its persona.' },
    });
    expect(detail.requiredSections).toEqual([...baseSkill('stories').requiredSections, 'Definition of Ready']);
  });

  it('shows the raw content and the error of an invalid project skill', async () => {
    const { service } = setup({ [STORIES]: '---\nname: stories\nartifact: stories\n---\nx\n' });
    const detail = await service.detail('p', 'stories');
    expect(detail.project).toMatchObject({ path: STORIES, form: null, content: expect.stringContaining('artifact: stories') });
    expect(detail.error).toMatch(/description/);
    expect(detail.effective).toBe(detail.base);
  });
});

describe('US-119 AC-4: reset to base deletes the project skill', () => {
  it('removes the file; the list shows Base again', async () => {
    const { service, files } = setup({ [STORIES]: project('') });
    expect(await service.reset('p', 'stories')).toEqual({ ok: true });
    expect(files.has(STORIES)).toBe(false);
    expect((await service.list('p')).skills.find((s) => s.artifact === 'stories')).toMatchObject({ source: 'base', path: null });
    expect(await service.reset('p', 'stories')).toEqual({ ok: false, error: expect.stringMatching(/no project skill/) });
  });
});
