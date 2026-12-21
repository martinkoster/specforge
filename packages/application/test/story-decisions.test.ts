// SPDX-License-Identifier: Apache-2.0
// US-252 AC-1 (D53, FR-204): decisions that apply to a story — referenced in the story, its epic, or one trace hop away.
import { describe, expect, it } from 'vitest';
import { storyDecisions } from '../src/index.js';
import type { DecisionEntry } from '@specforge/domain';

const entry = (id: string, status: DecisionEntry['status'] = 'accepted'): DecisionEntry => ({
  id,
  kind: id.startsWith('ADR') ? 'adr' : 'intent',
  title: `Title ${id}`,
  status,
  date: null,
  path: id.startsWith('ADR') ? 'c4.md' : 'intent.md',
  line: 3,
});

describe('US-252 AC-1: storyDecisions', () => {
  it('collects direct, epic and one-hop references with via, each decision once, direct first', () => {
    const links: Record<string, string[]> = {
      'US-007': ['FR-012', 'ADR-004', 'EP-002', 'US-003'],
      'EP-002': ['ADR-009', 'FR-012'],
      'FR-012': ['D5', 'ADR-004', 'UC-003'],
      'UC-003': ['ADR-011'],
      'US-003': ['ADR-020'],
    };
    const register = [entry('ADR-004'), entry('ADR-009', 'proposed'), entry('ADR-011'), entry('ADR-020'), entry('D5')];
    const result = storyDecisions({ storyId: 'US-007', epicId: 'EP-002', linkTargets: (id) => links[id] ?? [], register });
    expect(result.map((d) => [d.id, d.via])).toEqual([
      ['ADR-004', null],
      ['ADR-009', 'EP-002'],
      ['D5', 'FR-012'],
    ]);
    expect(result[1]).toMatchObject({ status: 'proposed', title: 'Title ADR-009', path: 'c4.md', line: 3 });
  });

  it('nothing applies: an empty list; unknown ids are ignored', () => {
    expect(storyDecisions({ storyId: 'US-1', epicId: null, linkTargets: () => ['ADR-999'], register: [] })).toEqual([]);
  });
});
