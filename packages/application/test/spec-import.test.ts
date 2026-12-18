// SPDX-License-Identifier: Apache-2.0
// US-179 (UC-060, FR-153/FR-156): the import preview of an existing specification and the pre-filled mapping.
import { STANDARD_MAPPING, type SpecMapping } from '@specforge/domain';
import { describe, expect, it } from 'vitest';
import { previewImport, suggestImportMapping } from '../src/index.js';

const skillStory = (id: string, status: string, extra = '') =>
  `---\nid: ${id}\ntitle: Story ${id}\nstatus: ${status}\nsize: S\n${extra}---\n\n## Business Value\nValue.\n`;

function folder(files: Record<string, string>) {
  return {
    list: async () => Object.keys(files).sort(),
    read: async (path: string) => (path in files ? { content: files[path]!, hash: `h${path}` } : undefined),
  };
}

const PMD = folder({
  'spec/01_intent/intent.md': '# Intent\n',
  'spec/02_requirements/functional_requirements.md': '# FR\n### FR-001 Login\n',
  'spec/04_user_stories/README.md': '# Index\n',
  'spec/04_user_stories/US-001-login.md': skillStory('US-001', 'ready for development', 'epic: Plattform\n'),
  'spec/04_user_stories/US-002-logout.md': skillStory('US-002', 'done', 'epic: Plattform\n'),
  'spec/04_user_stories/US-003-audit.md': `${skillStory('US-003', 'blocked', 'epic: Audit\n')}\n## Blockers\n- Waiting for legal\n`,
  'spec/04_user_stories/US-004-ux.md': skillStory('US-004', 'in review'),
  'spec/notes/random.md': '# Notes\n',
  'spec/04_user_stories/US-005-broken.md': '---\nid: [unclosed\n---\n',
});

describe('US-179 AC-2: the preview of an existing specification', () => {
  it('pre-fills the mapping with column suggestions for the status values it finds', async () => {
    const mapping = await suggestImportMapping(PMD, 'spec');
    expect(mapping.storyStatus).toMatchObject({
      'ready for development': { status: 'ready' },
      blocked: { status: 'backlog', blocked: true },
      'in review': { status: 'review' },
    });
    expect(mapping.storyStatus).not.toHaveProperty('done');
    expect(mapping.artifacts).toEqual(STANDARD_MAPPING.artifacts);
    // FR-156: stories count as approved when some status maps beyond Backlog, the intent too when stories exist.
    expect(mapping.approvalDefaults).toEqual({ intent: 'approved', story: 'approved' });
  });

  it('counts files per kind, lists unmatched and supporting files, status values, columns, blocked stories and epic names', async () => {
    const mapping = await suggestImportMapping(PMD, 'spec');
    const preview = await previewImport(PMD, 'spec', mapping);
    expect(preview.kinds).toMatchObject({ intent: 1, requirements: 1, story: 4 });
    expect(preview.supporting).toEqual(['spec/04_user_stories/README.md']);
    expect(preview.unmatched).toEqual(['spec/notes/random.md']);
    expect(preview.statusValues).toEqual([
      { value: 'blocked', count: 1, target: { status: 'backlog', blocked: true } },
      { value: 'done', count: 1, target: { status: 'done' } },
      { value: 'in review', count: 1, target: { status: 'review' } },
      { value: 'ready for development', count: 1, target: { status: 'ready' } },
    ]);
    expect(preview.columns).toEqual({ backlog: 1, ready: 1, in_progress: 0, review: 1, done: 1 });
    expect(preview.blocked).toEqual([{ storyId: 'US-003', reason: 'Waiting for legal' }]);
    expect(preview.epicNames).toEqual(['Audit', 'Plattform']);
    expect(preview.issues).toEqual([{ path: 'spec/04_user_stories/US-005-broken.md', message: expect.any(String) }]);
  });

  it('no story beyond Backlog: nothing is pre-selected as approved', async () => {
    const mapping = await suggestImportMapping(folder({ 'spec/04_user_stories/US-001.md': skillStory('US-001', 'todo') }), 'spec');
    expect(mapping.approvalDefaults).toEqual({});
    expect(mapping.storyStatus).toEqual({ todo: { status: 'backlog' } });
  });

  it('a status value without a target is reported with target null and its story counted in Backlog', async () => {
    const mapping: SpecMapping = { ...STANDARD_MAPPING, storyStatus: {} };
    const preview = await previewImport(PMD, 'spec', mapping);
    expect(preview.statusValues.find((v) => v.value === 'in review')).toEqual({ value: 'in review', count: 1, target: null });
    expect(preview.columns.backlog).toBe(3);
  });
});

describe('US-186 (FR-161) / US-189 (FR-164): blocker lines in the index and the preview', () => {
  const blockedStory = (id: string, deps: string, blockers: string) =>
    `${skillStory(id, 'blocked')}\n## Dependencies\n${deps}\n## Blockers\n${blockers}\n`;
  const files = folder({
    'spec/04_user_stories/US-001.md': skillStory('US-001', 'done'),
    'spec/04_user_stories/US-002.md': blockedStory('US-002', '- US-001 (Java)', '- US-001 ist noch nicht `done`.'),
    'spec/04_user_stories/US-003.md': blockedStory(
      'US-003',
      '- US-002',
      '- Abhängige Stories sind noch nicht `done`.\n- ADR-001 ist offen.\n- Team nicht entschieden.',
    ),
    'spec/04_user_stories/US-004.md': `${skillStory('US-004', 'blocked')}\n## Blockers\n`,
  });

  it('US-186 AC-1/AC-2/AC-3, US-189 AC-1: only real blocker lines block; several lines are newline-separated; story waits are counted', async () => {
    const mapping = await suggestImportMapping(files, 'spec');
    const preview = await previewImport(files, 'spec', mapping);
    expect(preview.blocked).toEqual([
      { storyId: 'US-003', reason: 'ADR-001 ist offen.\nTeam nicht entschieden.' },
      { storyId: 'US-004', reason: '' },
    ]);
    expect(preview.dependencyWaits).toEqual(['US-002']);
    expect(preview.columns).toMatchObject({ backlog: 3, done: 1 });
  });
});

describe('US-185 (FR-160): status values the project declares', () => {
  const declaring = (skills: string[]) => ({
    ...folder({
      'spec/04_user_stories/US-001.md': `${skillStory('US-001', 'blocked')}\n## Blockers\n- Legal\n`,
      'spec/04_user_stories/US-002.md': skillStory('US-002', 'done'),
      'spec/04_user_stories/README.md': '# Index\n\nStatus values: `ready for development`, `blocked`, `done`.\n',
    }),
    declarations: async () => skills,
  });

  it('AC-1/AC-2: declared values from supporting files and Claude skills join the status mapping; the counts stay', async () => {
    const files = declaring(['The status is `in progress` while implementing.']);
    const mapping = await suggestImportMapping(files, 'spec');
    expect(mapping.storyStatus).toEqual({
      blocked: { status: 'backlog', blocked: true },
      'ready for development': { status: 'ready' },
      'in progress': { status: 'in_progress' },
    });
    expect(mapping.write).toEqual({});
    const preview = await previewImport(files, 'spec', mapping);
    expect(preview.declaredStatusValues).toEqual(['ready for development', 'blocked', 'done', 'in progress']);
    expect(preview.statusValues.map((v) => v.value)).toEqual(['blocked', 'done']);
  });

  it('a folder without declarations works as before', async () => {
    const preview = await previewImport(PMD, 'spec', await suggestImportMapping(PMD, 'spec'));
    expect(preview.declaredStatusValues).toEqual([]);
  });
});
