// SPDX-License-Identifier: Apache-2.0
// US-235 AC-2 (FR-193): the prefix *Next ID* continues and local acceptance-criteria numbering.
import { describe, expect, it } from 'vitest';
import { blockText, idPrefixAt, nextLocalId } from '../src/markdown/element-ids.js';

describe('US-235 AC-2: prefix from the context at the cursor', () => {
  it('takes the nearest ID-bearing block above the cursor', () => {
    expect(idPrefixAt(['Requirements', 'FR-012: Login', 'Some text'], 'requirements', null)).toBe('FR');
    expect(idPrefixAt(['NFR-003: Fast', 'text'], 'requirements', 'spec/02_requirements/functional_requirements.md')).toBe('NFR');
    expect(idPrefixAt(['Acceptance Criteria', '[ ] AC-1: first', '[x] AC-2: second'], 'story', null)).toBe('AC');
  });

  it('falls back to the file name, then to the kind; null without either', () => {
    expect(idPrefixAt(['Intro'], 'design', 'spec/03_design/functional_design/use_cases.md')).toBe('UC');
    expect(idPrefixAt([], 'requirements', 'spec/02_requirements/other.md')).toBe('FR');
    expect(idPrefixAt(['Intro'], null, 'notes/skill.md')).toBeNull();
  });

  it('acceptance criteria are numbered inside the story', () => {
    expect(nextLocalId('- [ ] AC-1: a\n- [ ] AC-3: c\n- AC-2', 'AC')).toBe('AC-4');
    expect(nextLocalId('nothing yet', 'AC')).toBe('AC-1');
  });

  it('Source lines lose their Markdown prefixes', () => {
    expect(blockText('### FR-001: X')).toBe('FR-001: X');
    expect(blockText('- [ ] AC-1: a')).toBe('[ ] AC-1: a');
    expect(blockText('> 2. text')).toBe('text');
  });
});
