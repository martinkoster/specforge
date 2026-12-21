// SPDX-License-Identifier: Apache-2.0
// US-241 / US-242 (D53, FR-194, FR-195): the specification types as tabs and the file choice within a tab.
import { describe, expect, it } from 'vitest';
import { CHIP_LIMIT, filterFiles, specTabs, tabOfPath } from '../src/specs/spec-tabs.js';

const file = (path: string, approval: 'draft' | 'approved' = 'approved') => ({ path, approval, invalid: null });
const GROUPS = [
  { kind: 'intent', label: 'Intent', artifacts: [file('spec/01_intent/intent.md')] },
  {
    kind: 'requirements',
    label: 'Requirements',
    artifacts: [file('spec/02_requirements/fr.md', 'draft'), file('spec/02_requirements/nfr.md')],
  },
  { kind: 'design', label: 'Design', artifacts: [file('spec/03_design/c4.md')] },
  { kind: 'adr', label: 'ADRs', artifacts: [file('spec/03_design/adr.md')] },
  { kind: 'epic', label: 'Epics', artifacts: [file('spec/04_user_stories/EP-001.md')] },
  { kind: 'story', label: 'Stories', artifacts: [file('spec/04_user_stories/US-001.md', 'draft')] },
];

describe('US-241: specification tabs', () => {
  it('AC-1: one tab per type with counts and draft markers; supporting files only when present', () => {
    const tabs = specTabs(GROUPS, { decisionCount: 12 });
    expect(tabs.map((t) => [t.id, t.label, t.count, t.draft])).toEqual([
      ['requirements', 'Requirements', 2, true],
      ['design', 'Design', 2, false],
      ['stories', 'Epics & Stories', 2, true],
      ['tests', 'Test concepts', 0, false],
      ['decisions', 'Decisions', 12, false],
      ['other', 'Intent & other', 1, false],
    ]);
    expect(tabs.find((t) => t.id === 'design')!.files.map((f) => f.path)).toEqual(['spec/03_design/c4.md', 'spec/03_design/adr.md']);
    expect(tabs.find((t) => t.id === 'stories')!.generate).toEqual(['epics', 'stories']);
    const supporting = specTabs(
      [...GROUPS, { kind: 'supporting', label: 'Supporting files', artifacts: [file('spec/README.md', 'draft')] }],
      {
        decisionCount: 0,
      },
    );
    expect(supporting.find((t) => t.id === 'supporting')).toMatchObject({ label: 'Supporting files', count: 1, draft: false });
  });

  it('AC-2: a type without files is muted with the reason and its creating action', () => {
    const tests = specTabs(GROUPS, { decisionCount: 0 }).find((t) => t.id === 'tests')!;
    expect(tests.emptyReason).toBe('No test concepts yet');
    expect(tests.emptyAction).toBe('Generate test concepts');
    expect(specTabs(GROUPS, { decisionCount: 0 }).find((t) => t.id === 'decisions')!.emptyReason).toBeNull();
    expect(specTabs([], { decisionCount: 0 }).find((t) => t.id === 'requirements')!.emptyAction).toBe('Generate requirements');
  });

  it('AC-4: a path opens the tab of its kind', () => {
    expect(tabOfPath(GROUPS, 'spec/04_user_stories/US-001.md')).toBe('stories');
    expect(tabOfPath(GROUPS, 'spec/03_design/adr.md')).toBe('design');
    expect(tabOfPath(GROUPS, 'spec/01_intent/intent.md')).toBe('other');
    expect(tabOfPath(GROUPS, 'missing.md')).toBeNull();
  });

  it('a phase limits the phase tab to the phase folder', () => {
    const tabs = specTabs(
      [{ kind: 'requirements', label: 'R', artifacts: [file('docs/spec/02_requirements/fr.md'), file('spec/02_requirements/x.md')] }],
      { decisionCount: 0, folderOf: { requirements: 'docs/spec/02_requirements' } },
    );
    expect(tabs[0]!.files.map((f) => f.path)).toEqual(['docs/spec/02_requirements/fr.md']);
  });
});

describe('US-242: file choice', () => {
  it('AC-1/AC-2: chips up to the limit, a picker beyond it; the picker filters by id and title words', () => {
    expect(CHIP_LIMIT).toBe(8);
    const files = [
      { path: 'spec/04_user_stories/US-001-login-form.md', title: 'US-001 login form' },
      { path: 'spec/04_user_stories/US-002-session.md', title: 'US-002 session' },
      { path: 'spec/04_user_stories/US-010-logout.md', title: 'US-010 logout' },
    ];
    expect(filterFiles(files, 'log').map((f) => f.path)).toEqual([files[0]!.path, files[2]!.path]);
    expect(filterFiles(files, 'us-002').map((f) => f.path)).toEqual([files[1]!.path]);
    expect(filterFiles(files, 'login form')).toHaveLength(1);
    expect(filterFiles(files, '')).toHaveLength(3);
  });
});
