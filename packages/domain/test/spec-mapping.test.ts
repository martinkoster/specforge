// SPDX-License-Identifier: Apache-2.0
// US-177: the specification mapping (D43, ADR-037, data model §1.9) — validation and the pure mapping functions.
import { describe, expect, it } from 'vitest';
import {
  STANDARD_MAPPING,
  classifyPath,
  mapStoryStatus,
  mappingFromDocument,
  mappingToDocument,
  isProjectStatusValue,
  ownsStatusValue,
  reverseStatus,
  suggestStatusTarget,
  type SpecMapping,
} from '../src/index.js';

const PMD: SpecMapping = {
  ...STANDARD_MAPPING,
  storyStatus: {
    'ready for development': { status: 'ready' },
    'in progress': { status: 'in_progress' },
    blocked: { status: 'backlog', blocked: true },
  },
};

describe('US-177 AC-1: the mapping file is validated', () => {
  it('accepts the standard layout and a foreign status vocabulary, filling defaults for missing keys', () => {
    const { mapping, issues } = mappingFromDocument({
      version: 1,
      artifacts: [{ pattern: 'stories/*.md', kind: 'story' }],
      storyStatus: { 'ready for development': 'ready', blocked: { status: 'backlog', blocked: true } },
    });
    expect(issues).toEqual([]);
    expect(mapping).toMatchObject({
      artifacts: [{ pattern: 'stories/*.md', kind: 'story' }],
      supporting: [],
      storyStatus: { 'ready for development': { status: 'ready' }, blocked: { status: 'backlog', blocked: true } },
      write: {},
      sections: { dependencies: 'Dependencies', blockers: 'Blockers' },
      approvalDefaults: {},
      epicFiles: {},
    });
    expect(mappingFromDocument(mappingToDocument(STANDARD_MAPPING))).toEqual({ mapping: STANDARD_MAPPING, issues: [] });
  });

  it('reports unknown kinds and statuses, blocked outside Backlog, patterns leaving the root and unknown keys', () => {
    const { mapping, issues } = mappingFromDocument({
      version: 1,
      artifacts: [
        { pattern: '../outside/*.md', kind: 'story' },
        { pattern: '/abs/*.md', kind: 'story' },
        { pattern: 'x/*.md', kind: 'novel' },
      ],
      storyStatus: { parked: 'icebox', waiting: { status: 'ready', blocked: true } },
      approvalDefaults: { story: 'maybe' },
      colour: 'red',
    });
    expect(mapping).toBeNull();
    expect(issues.map((i) => i.path)).toEqual([
      'artifacts[0].pattern',
      'artifacts[1].pattern',
      'artifacts[2].kind',
      'storyStatus.parked',
      'storyStatus.waiting',
      'approvalDefaults.story',
      'colour',
    ]);
    expect(issues[3]!.message).toMatch(/icebox/);
    expect(issues[4]!.message).toMatch(/only with backlog/i);
  });

  it('refuses a document that is no mapping or has another version', () => {
    expect(mappingFromDocument('text').issues[0]!.message).toMatch(/mapping/);
    expect(mappingFromDocument({ version: 2 }).issues.map((i) => i.path)).toEqual(['version']);
  });
});

describe('US-177 AC-3: classifyPath, mapStoryStatus and reverseStatus', () => {
  it('classifies paths relative to the specification root by the first matching pattern; supporting files win', () => {
    expect(classifyPath(STANDARD_MAPPING, '01_intent/intent.md')).toBe('intent');
    expect(classifyPath(STANDARD_MAPPING, '02_requirements/functional_requirements.md')).toBe('requirements');
    expect(classifyPath(STANDARD_MAPPING, '03_design/technical_design/module/catalog.md')).toBe('design');
    expect(classifyPath(STANDARD_MAPPING, '04_user_stories/US-003-backend.md')).toBe('story');
    expect(classifyPath(STANDARD_MAPPING, '04_user_stories/epics/EP-001-x.md')).toBe('epic');
    expect(classifyPath(STANDARD_MAPPING, '04_user_stories/README.md')).toBe('supporting');
    expect(classifyPath(STANDARD_MAPPING, '04_user_stories/backlog.md')).toBe('supporting');
    expect(classifyPath(STANDARD_MAPPING, '03_design/technical_design/module/_TEMPLATE.md')).toBe('supporting');
    expect(classifyPath(STANDARD_MAPPING, 'notes/random.md')).toBeNull();
    const first: SpecMapping = {
      ...STANDARD_MAPPING,
      artifacts: [
        { pattern: 'stories/US-?00.md', kind: 'epic' },
        { pattern: 'stories/**', kind: 'story' },
      ],
    };
    expect(classifyPath(first, 'stories/US-100.md')).toBe('epic');
    expect(classifyPath(first, 'stories/deep/US-1.md')).toBe('story');
  });

  it('maps own values to themselves, foreign values through the mapping and reports unknown values', () => {
    expect(mapStoryStatus(PMD, 'done')).toEqual({ status: 'done' });
    expect(mapStoryStatus(PMD, 'ready for development')).toEqual({ status: 'ready' });
    expect(mapStoryStatus(PMD, 'Blocked')).toEqual({ status: 'backlog', blocked: true });
    expect(mapStoryStatus(PMD, 'parked')).toBeNull();
  });

  it('writes the write override, else the first foreign value of the column, else the own value', () => {
    expect(reverseStatus(PMD, 'ready')).toBe('ready for development');
    expect(reverseStatus(PMD, 'in_progress')).toBe('in progress');
    expect(reverseStatus(PMD, 'done')).toBe('done');
    expect(reverseStatus(PMD, 'backlog')).toBe('backlog');
    expect(reverseStatus(PMD, 'backlog', { blocked: true })).toBe('blocked');
    expect(reverseStatus({ ...PMD, write: { ready: 'ready' } }, 'ready')).toBe('ready');
    expect(reverseStatus(STANDARD_MAPPING, 'backlog', { blocked: true })).toBe('backlog');
  });

  it('suggests a column for common foreign status words', () => {
    expect(suggestStatusTarget('ready for development')).toEqual({ status: 'ready' });
    expect(suggestStatusTarget('In Progress')).toEqual({ status: 'in_progress' });
    expect(suggestStatusTarget('blocked')).toEqual({ status: 'backlog', blocked: true });
    expect(suggestStatusTarget('in review')).toEqual({ status: 'review' });
    expect(suggestStatusTarget('todo')).toEqual({ status: 'backlog' });
    expect(suggestStatusTarget('something odd')).toBeNull();
  });
});

describe('US-192 (FR-165): does the project own a status value for a column?', () => {
  it('a write entry or a non-blocked status value mapped to the column counts; a Blocked value does not', () => {
    const pmd = {
      ...STANDARD_MAPPING,
      storyStatus: {
        blocked: { status: 'backlog' as const, blocked: true as const },
        'ready for development': { status: 'ready' as const },
      },
    };
    expect(ownsStatusValue(pmd, 'backlog')).toBe(false);
    expect(ownsStatusValue(pmd, 'ready')).toBe(true);
    expect(ownsStatusValue({ ...pmd, write: { backlog: 'offen' } }, 'backlog')).toBe(true);
    expect(ownsStatusValue({ ...pmd, storyStatus: { ...pmd.storyStatus, 'to do': { status: 'backlog' } } }, 'backlog')).toBe(true);
  });
});

describe('US-197 (FR-170, D46): a column without an own value is written in the project’s spelling', () => {
  const pmd: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: { 'ready for development': { status: 'ready' }, blocked: { status: 'backlog', blocked: true } },
  };

  it('AC-1: words with spaces → the board word with a space; with hyphens → a hyphen; otherwise unchanged', () => {
    expect(reverseStatus(pmd, 'in_progress')).toBe('in progress');
    expect(reverseStatus(pmd, 'review')).toBe('review');
    expect(reverseStatus({ ...STANDARD_MAPPING, storyStatus: { 'to-do': { status: 'backlog' } } }, 'in_progress')).toBe('in-progress');
    expect(reverseStatus({ ...STANDARD_MAPPING, storyStatus: { todo: { status: 'backlog' } } }, 'in_progress')).toBe('in_progress');
    expect(reverseStatus(STANDARD_MAPPING, 'in_progress')).toBe('in_progress');
    expect(reverseStatus({ ...pmd, write: { in_progress: 'in_progress' } }, 'in_progress')).toBe('in_progress');
  });

  it('AC-2: the spelled board word reads back into its column', () => {
    expect(mapStoryStatus(pmd, 'in progress')).toEqual({ status: 'in_progress' });
    expect(mapStoryStatus(pmd, 'In-Progress')).toEqual({ status: 'in_progress' });
    expect(mapStoryStatus(STANDARD_MAPPING, 'in_progress')).toEqual({ status: 'in_progress' });
  });

  it('AC-3: isProjectStatusValue knows the mapped and written values, not SpecForge’s fallback words', () => {
    expect(isProjectStatusValue(pmd, 'Ready for development')).toBe(true);
    expect(isProjectStatusValue(pmd, 'blocked')).toBe(true);
    expect(isProjectStatusValue({ ...pmd, write: { review: 'in review' } }, 'in review')).toBe(true);
    expect(isProjectStatusValue(pmd, 'in progress')).toBe(false);
    expect(isProjectStatusValue(pmd, 'review')).toBe(false);
  });
});
