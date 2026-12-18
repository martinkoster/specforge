// SPDX-License-Identifier: Apache-2.0
// US-120: importing Claude skills from `.claude/skills/` as project skills (FR-127, UC-051 2a, NFR-034).
import { describe, expect, it } from 'vitest';
import { SkillService, parseSkill } from '../src/index.js';

const CLAUDE = '.claude/skills/user-stories/SKILL.md';
const CLAUDE_SKILL =
  '---\nname: user-stories\ndescription: How we write stories\nallowed-tools: Bash(*)\n---\n# Stories\n\nUse the persona template.\n';

function setup(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries({ [CLAUDE]: CLAUDE_SKILL, ...initial }));
  const service = new SkillService({
    skillFiles: async () => [...files].filter(([p]) => p.startsWith('.specforge/skills/')).map(([path, content]) => ({ path, content })),
    claudeSkillFiles: async () => [...files].filter(([p]) => p.startsWith('.claude/skills/')).map(([path, content]) => ({ path, content })),
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: 'h' } : undefined),
      writeAtomic: async (path, content) => {
        files.set(path, content);
        return 'h2';
      },
      remove: async (path) => void files.delete(path),
    }),
  });
  return { service, files };
}

describe('US-120 AC-1: Claude skills are listed with a preview', () => {
  it('lists .claude/skills/*/SKILL.md with name, description and body', async () => {
    const { service } = setup({
      '.claude/skills/nameless/SKILL.md': 'Just text, no front-matter.\n',
      '.claude/skills/user-stories/reference.md': 'Not a skill file.\n',
    });
    expect(await service.importCandidates('p')).toEqual([
      { path: '.claude/skills/nameless/SKILL.md', name: 'nameless', description: null, preview: 'Just text, no front-matter.' },
      { path: CLAUDE, name: 'user-stories', description: 'How we write stories', preview: '# Stories\n\nUse the persona template.' },
    ]);
  });
});

describe('US-120 AC-2: import copies the skill with the SpecForge fields', () => {
  it('writes .specforge/skills/<name>/SKILL.md with artifact and mode; tool grants are dropped', async () => {
    const { service, files } = setup();
    expect(await service.import('p', [{ path: CLAUDE, artifact: 'stories', mode: 'replace' }], false)).toEqual({
      ok: true,
      imported: ['.specforge/skills/user-stories/SKILL.md'],
    });
    const content = files.get('.specforge/skills/user-stories/SKILL.md')!;
    const parsed = parseSkill(content, 'imported');
    expect(parsed.ok && parsed.skill).toMatchObject({
      name: 'user-stories',
      description: 'How we write stories',
      artifact: 'stories',
      mode: 'replace',
      body: '# Stories\n\nUse the persona template.',
    });
    expect(content).not.toContain('allowed-tools');
    expect((await service.list('p')).skills.find((s) => s.artifact === 'stories')).toMatchObject({ source: 'project', mode: 'replace' });
  });

  it('adds a description to a skill without front-matter and refuses unknown paths or two skills for one artifact', async () => {
    const { service, files } = setup({ '.claude/skills/nameless/SKILL.md': 'Just text.\n' });
    expect(
      await service.import('p', [{ path: '.claude/skills/nameless/SKILL.md', artifact: 'design', mode: 'extend' }], false),
    ).toMatchObject({ ok: true });
    expect(parseSkill(files.get('.specforge/skills/nameless/SKILL.md')!, 'x')).toMatchObject({
      ok: true,
      skill: { name: 'nameless', artifact: 'design' },
    });
    expect(await service.import('p', [{ path: '.claude/skills/missing/SKILL.md', artifact: 'intent', mode: 'extend' }], false)).toEqual({
      ok: false,
      error: expect.stringMatching(/not found/),
      conflicts: [],
    });
    expect(
      await service.import(
        'p',
        [
          { path: CLAUDE, artifact: 'epics', mode: 'extend' },
          { path: '.claude/skills/nameless/SKILL.md', artifact: 'epics', mode: 'extend' },
        ],
        false,
      ),
    ).toEqual({ ok: false, error: expect.stringMatching(/one skill per artifact/), conflicts: [] });
  });
});

describe('US-120 AC-3: originals stay unchanged; replacing a project skill needs confirmation', () => {
  it('reports the conflict without writing, replaces after confirmation and never touches .claude/', async () => {
    const existing = '---\nname: stories\ndescription: Old\nartifact: stories\n---\nOld rules.\n';
    const { service, files } = setup({ '.specforge/skills/stories/SKILL.md': existing });
    const item = { path: CLAUDE, artifact: 'stories' as const, mode: 'extend' as const };
    expect(await service.import('p', [item], false)).toEqual({
      ok: false,
      error: expect.stringMatching(/already have a project skill/),
      conflicts: ['stories'],
    });
    expect(files.get('.specforge/skills/stories/SKILL.md')).toBe(existing);
    expect(files.has('.specforge/skills/user-stories/SKILL.md')).toBe(false);

    expect(await service.import('p', [item], true)).toMatchObject({ ok: true });
    expect(files.has('.specforge/skills/stories/SKILL.md')).toBe(false);
    expect((await service.list('p')).skills.find((s) => s.artifact === 'stories')).toMatchObject({
      path: '.specforge/skills/user-stories/SKILL.md',
    });
    expect(files.get(CLAUDE)).toBe(CLAUDE_SKILL);
  });
});
