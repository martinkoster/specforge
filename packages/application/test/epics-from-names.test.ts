// SPDX-License-Identifier: Apache-2.0
// US-183 AC-2 (FR-159): epic files drafted from the epic names of imported stories.
import { describe, expect, it } from 'vitest';
import { draftEpicsFromNames } from '../src/index.js';

describe('US-183 AC-2: epic drafts from names', () => {
  it('takes the next free EP ids in name order, titles from the names, lists the stories; paths below the epics folder', () => {
    const drafts = draftEpicsFromNames({
      names: ['Plattform', 'Audit & Logs'],
      existingIds: ['EP-001', 'EP-007'],
      storiesByName: { Plattform: ['US-002', 'US-001'], 'Audit & Logs': ['US-003'] },
      epicsFolder: 'spec/04_user_stories/epics',
    });
    expect(drafts.map((d) => [d.name, d.id, d.path, d.stories])).toEqual([
      ['Audit & Logs', 'EP-008', 'spec/04_user_stories/epics/EP-008-audit-logs.md', ['US-003']],
      ['Plattform', 'EP-009', 'spec/04_user_stories/epics/EP-009-plattform.md', ['US-001', 'US-002']],
    ]);
    expect(drafts[1]!.content).toBe(
      [
        '---',
        'kind: epic',
        'id: EP-009',
        'title: Plattform',
        'approval: draft',
        'requirements: []',
        '---',
        '# EP-009: Plattform',
        '',
        '## Goal',
        '',
        '## Stories',
        '- US-001',
        '- US-002',
        '',
      ].join('\n'),
    );
  });

  it('quotes a title that YAML would misread', () => {
    const [draft] = draftEpicsFromNames({ names: ['Phase: 2'], existingIds: [], storiesByName: {}, epicsFolder: 'e' });
    expect(draft!.content).toContain('title: "Phase: 2"');
    expect(draft!.id).toBe('EP-001');
  });
});
