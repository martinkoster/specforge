// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  STANDARD_MAPPING,
  declaredStatusValues,
  mappingFromDocument,
  mappingToDocument,
  withWrittenValue,
  writeIssues,
  type SpecMapping,
} from '../src/index.js';

const SKILL = [
  '---\nname: generate-userstories\n---',
  'status: ready for development',
  'If a story cannot start, set `status: blocked` and add a `## Blockers` section.',
  '- The `Status` column must match the `status` field exactly (`ready for development`, `blocked`, or `done`).',
  'Write `backlog.md` with the `README.md` link.',
].join('\n');

describe('US-185 AC-1: status values a project declares', () => {
  it('collects backticked or quoted words of lines mentioning status that suggest a column, in order, once', () => {
    expect(declaredStatusValues([SKILL, 'Status values: "in progress", `done`.'])).toEqual([
      'blocked',
      'ready for development',
      'done',
      'in progress',
    ]);
  });

  it('ignores lines without status, file names and words without a column', () => {
    expect(declaredStatusValues(['Use `ready` here.', 'Status of `backlog.md` and `foo`.'])).toEqual([]);
  });
});

describe('US-185 AC-3: a written value must read back into its column', () => {
  const mapping: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: { blocked: { status: 'backlog', blocked: true }, 'ready for development': { status: 'ready' } },
  };

  it('accepts values that read back, refuses another column, the Blocked marker for Backlog and unknown values', () => {
    expect(writeIssues({ ...mapping, write: { ready: 'ready for development', done: 'done' } })).toEqual([]);
    expect(writeIssues({ ...mapping, write: { ready: 'done' } })).toEqual([{ path: 'write.ready', message: '"done" reads back as Done.' }]);
    expect(writeIssues({ ...mapping, write: { backlog: 'blocked' } })).toEqual([
      { path: 'write.backlog', message: '"blocked" reads back as Backlog + Blocked.' },
    ]);
    expect(writeIssues({ ...mapping, write: { review: 'parked' } })).toEqual([
      { path: 'write.review', message: '"parked" is no known status value.' },
    ]);
  });

  it('the mapping file is refused with such a write value', () => {
    const doc = mappingToDocument({ ...mapping, write: { ready: 'done' } });
    expect(mappingFromDocument(doc)).toEqual({ mapping: null, issues: [{ path: 'write.ready', message: '"done" reads back as Done.' }] });
  });
});

describe('US-185 AC-1/AC-5: setting the value written for a column', () => {
  it("a new word becomes a status value of the column; SpecForge's own word needs no entry; an existing value is reused", () => {
    const typed = withWrittenValue(STANDARD_MAPPING, 'review', 'in review');
    expect(typed.write).toEqual({ review: 'in review' });
    expect(typed.storyStatus).toEqual({ 'in review': { status: 'review' } });
    expect(withWrittenValue(typed, 'review', 'review')).toMatchObject({
      write: { review: 'review' },
      storyStatus: { 'in review': { status: 'review' } },
    });
    expect(withWrittenValue(STANDARD_MAPPING, 'done', 'done').write).toEqual({});
    const done = withWrittenValue(STANDARD_MAPPING, 'ready', 'done');
    expect(done.storyStatus).toEqual({});
    expect(writeIssues(done)).toHaveLength(1);
    expect(withWrittenValue(STANDARD_MAPPING, 'ready', '  ').write).toEqual({});
  });
});
