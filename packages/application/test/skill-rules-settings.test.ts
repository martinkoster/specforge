// SPDX-License-Identifier: Apache-2.0
// US-150: skill rules in Settings → Skills — the effective rules with their source, saving the `rules` list and the
// diff to base with rule changes (FR-149, FR-126).
import { specLayout } from '@specforge/domain';
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { describe, expect, it } from 'vitest';
import { SkillService, parseSkill, type SkillForm } from '../src/index.js';

/** The base stories skill with two rules, independent of the shipped content. */
const BASE = {
  ...BASE_SKILLS,
  stories: [
    '---',
    'name: stories',
    'description: Base stories',
    'artifact: stories',
    'rules:',
    '  - { id: STO-1, text: "Every story has acceptance criteria." }',
    '  - { id: STO-2, text: "Stories live in {{folders.stories}}." }',
    '---',
    'Base story rules.',
    '',
  ].join('\n'),
};

const STORIES = '.specforge/skills/stories/SKILL.md';

function setup(initial: Record<string, string> = {}) {
  const files = new Map(Object.entries(initial));
  const service = new SkillService({
    skillFiles: async () => [...files].map(([path, content]) => ({ path, content })),
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h${files.get(path)!.length}` } : undefined),
      writeAtomic: async (path, content) => {
        files.set(path, content);
        return `h${content.length}`;
      },
      remove: async (path) => void files.delete(path),
    }),
    layout: () => specLayout('docs/spec'),
    baseSkills: { skills: BASE, version: BASE_SKILLS_VERSION },
  });
  return { service, files };
}

const project = (rules: string, mode = 'extend') =>
  `---\nname: stories\ndescription: Ours\nartifact: stories\nmode: ${mode}\n${rules}---\nOur rules.\n`;

const form = (patch: Partial<SkillForm> = {}): SkillForm => ({
  mode: 'extend',
  requiredSections: [],
  requiredFields: [],
  dod: [],
  checks: [],
  rules: [],
  body: 'Our rules.',
  ...patch,
});

describe('US-150 AC-2: effective rules with their source', () => {
  it('lists base and project rules; a project rule with a base id is marked as overriding the base', async () => {
    const { service } = setup({
      [STORIES]: project('rules:\n  - { id: STO-2, text: "Stories live in our backlog." }\n  - { id: PRJ-1, text: "Name the persona." }\n'),
    });
    const detail = await service.detail('p', 'stories');
    expect(detail.rules).toEqual([
      { id: 'STO-1', text: 'Every story has acceptance criteria.', source: 'base', overridesBase: false },
      { id: 'STO-2', text: 'Stories live in our backlog.', source: 'project', overridesBase: true },
      { id: 'PRJ-1', text: 'Name the persona.', source: 'project', overridesBase: false },
    ]);
    expect(detail.project?.form?.rules).toEqual([
      { id: 'STO-2', text: 'Stories live in our backlog.' },
      { id: 'PRJ-1', text: 'Name the persona.' },
    ]);
    expect(detail.effectiveText).toContain('## Project rules\n\nOur rules.');
    expect(detail.effectiveText).not.toContain('STO-1');
  });

  it('a base skill shows its rules rendered with the layout; replace mode shows only the project rules', async () => {
    expect((await setup().service.detail('p', 'stories')).rules).toEqual([
      { id: 'STO-1', text: 'Every story has acceptance criteria.', source: 'base', overridesBase: false },
      { id: 'STO-2', text: 'Stories live in docs/spec/04_user_stories.', source: 'base', overridesBase: false },
    ]);
    const { service } = setup({ [STORIES]: project('rules:\n  - { id: STO-1, text: "Own." }\n', 'replace') });
    expect((await service.detail('p', 'stories')).rules).toEqual([{ id: 'STO-1', text: 'Own.', source: 'project', overridesBase: false }]);
  });
});

describe('US-150 AC-3: saving writes the rules; the diff to base shows rule changes', () => {
  it('writes the rules list in order into the project skill file and removes an empty list', async () => {
    const { service, files } = setup({ [STORIES]: project('') });
    const hash = (await service.detail('p', 'stories')).project!.hash;
    const rules = [
      { id: 'PRJ-2', text: 'Second first.' },
      { id: 'PRJ-1', text: 'Then the first.' },
    ];
    const saved = await service.save('p', 'stories', form({ rules }), hash);
    expect(saved).toEqual({ ok: true, hash: expect.any(String) });
    const parsed = parseSkill(files.get(STORIES)!, STORIES);
    expect(parsed.ok && parsed.skill.rules).toEqual(rules);

    await service.save('p', 'stories', form(), saved.ok ? saved.hash : null);
    expect(files.get(STORIES)).not.toMatch(/^rules:/m);
  });

  it('refuses duplicate rule ids without writing', async () => {
    const { service, files } = setup({ [STORIES]: project('') });
    const before = files.get(STORIES);
    const rules = [
      { id: 'PRJ-1', text: 'a' },
      { id: 'PRJ-1', text: 'b' },
    ];
    expect(await service.save('p', 'stories', form({ rules }), null)).toEqual({
      ok: false,
      error: expect.stringMatching(/duplicate rule id/),
    });
    expect(files.get(STORIES)).toBe(before);
  });

  it('base and effective texts for the diff contain the rules with their ids', async () => {
    const { service } = setup({ [STORIES]: project('rules:\n  - { id: STO-2, text: "Stories live in our backlog." }\n') });
    const detail = await service.detail('p', 'stories');
    expect(detail.base).toContain('- STO-2: Stories live in docs/spec/04_user_stories.');
    expect(detail.effective).toContain('- STO-2: Stories live in our backlog.');
    expect(detail.effective).toContain('- STO-1: Every story has acceptance criteria.');
  });
});
