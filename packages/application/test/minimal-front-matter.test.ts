// SPDX-License-Identifier: Apache-2.0
// US-180 (FR-157, NFR-041, ADR-037 (4)): the minimal front-matter editor changes exactly the keys it is given and
// preserves every other byte — line endings, comments, key order, quoting and the body.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { FrontMatterError, isOwnFormat, removeSection, sectionText, setFrontMatterKeys } from '../src/index.js';

const SKILL_STORY = [
  '---',
  'id: US-003',
  'title: "Backend-Pakete: nach Modulen"',
  'status: blocked',
  '# set by the generate-userstories skill',
  'size: L',
  'epic: modularisierung',
  'tags:',
  '  - backend',
  '  - modules',
  '---',
  '',
  '## Business Value',
  'Status: blocked is mentioned in the body too.',
  '',
].join('\n');

describe('US-180 AC-1: one key line is replaced or inserted; everything else stays byte for byte', () => {
  it('replaces a value in place and keeps comments, quoting, order, lists and the body', () => {
    const after = setFrontMatterKeys(SKILL_STORY, { status: 'ready for development' });
    expect(after).toBe(SKILL_STORY.replace('status: blocked\n#', 'status: ready for development\n#'));
  });

  it('inserts a missing key before the closing line and removes a key with its continuation lines', () => {
    const inserted = setFrontMatterKeys(SKILL_STORY, { stage: 'build' });
    expect(inserted).toBe(SKILL_STORY.replace('  - modules\n---', '  - modules\nstage: build\n---'));
    const removed = setFrontMatterKeys(SKILL_STORY, { tags: null });
    expect(removed).toBe(SKILL_STORY.replace('tags:\n  - backend\n  - modules\n', ''));
    expect(setFrontMatterKeys(SKILL_STORY, { missing: null, other: undefined })).toBe(SKILL_STORY);
  });

  it('keeps CRLF line endings and quotes values that need it', () => {
    const crlf = SKILL_STORY.replace(/\n/g, '\r\n');
    const after = setFrontMatterKeys(crlf, { status: 'in progress', blocked: 'ADR-001: not approved' });
    expect(after).toBe(
      crlf
        .replace('status: blocked\r\n', 'status: in progress\r\n')
        .replace('  - modules\r\n---', '  - modules\r\nblocked: "ADR-001: not approved"\r\n---'),
    );
    expect(setFrontMatterKeys(SKILL_STORY, { blocked: true })).toContain('\nblocked: true\n---');
  });

  it('gives a file without front matter a minimal one only when a key must be written', () => {
    const plain = '# Intent – PNR Management Dashboard\n\nText.\n';
    expect(setFrontMatterKeys(plain, { approval: null })).toBe(plain);
    expect(setFrontMatterKeys(plain, { approval: 'approved' })).toBe(`---\napproval: approved\n---\n${plain}`);
    expect(setFrontMatterKeys(plain.replace(/\n/g, '\r\n'), { approval: 'approved' })).toBe(
      `---\r\napproval: approved\r\n---\r\n${plain.replace(/\n/g, '\r\n')}`,
    );
  });

  it('refuses a front matter that is not closed', () => {
    expect(() => setFrontMatterKeys('---\nid: US-1\n', { status: 'done' })).toThrow(FrontMatterError);
  });

  it('tells SpecForge-format files (with `kind:`) from imported ones', () => {
    expect(isOwnFormat('---\nkind: story\nid: US-1\n---\n')).toBe(true);
    expect(isOwnFormat(SKILL_STORY)).toBe(false);
    expect(isOwnFormat('# no front matter\n')).toBe(false);
  });
});

describe('US-180 AC-4: property — only the target key line changes', () => {
  const key = fc.constantFrom('id', 'title', 'size', 'epic', 'owner', 'priority');
  const value = fc.oneof(
    fc.constantFrom('plain', '"quoted: value"', "'single'", 'with # hash', 'üñíçødé'),
    fc.stringMatching(/^[a-z][a-z0-9 -]{0,15}$/),
  );
  const line = fc.oneof(
    fc.tuple(key, value).map(([k, v]) => `${k}: ${v}`),
    fc.constantFrom('# a comment', '  # indented comment', ''),
  );
  const file = fc.record({
    lines: fc.array(line, { maxLength: 8 }),
    statusAt: fc.nat(8),
    eol: fc.constantFrom('\n', '\r\n'),
    body: fc.constantFrom('', 'Body\n', '## status: done\nstatus: done in the body\n'),
  });

  it('a status change differs from the input in exactly the status line', () => {
    fc.assert(
      fc.property(file, fc.constantFrom('ready', 'ready for development', 'in progress', 'done'), (f, next) => {
        const lines = [...f.lines];
        lines.splice(Math.min(f.statusAt, lines.length), 0, 'status: backlog');
        const content = ['---', ...lines, '---', f.body].join(f.eol);
        const after = setFrontMatterKeys(content, { status: next });
        const before = content.split(f.eol);
        const changed = after.split(f.eol);
        expect(changed).toHaveLength(before.length);
        const diff = before.flatMap((l, i) => (l === changed[i] ? [] : [[l, changed[i]]]));
        expect(diff).toEqual([['status: backlog', `status: ${next}`]]);
      }),
      { numRuns: 300 },
    );
  });

  it('inserting a key adds exactly one line before the closing ---', () => {
    fc.assert(
      fc.property(file, (f) => {
        const content = ['---', ...f.lines, '---', f.body].join(f.eol);
        const after = setFrontMatterKeys(content, { approval: 'approved' });
        const before = content.split(f.eol);
        const changed = after.split(f.eol);
        const closing = f.lines.length + 1;
        expect(changed).toEqual([...before.slice(0, closing), 'approval: approved', ...before.slice(closing)]);
      }),
      { numRuns: 300 },
    );
  });
});

describe('US-187 (FR-162): removing the blocker section', () => {
  const story = [
    '---',
    'id: US-003',
    'status: blocked',
    '---',
    '',
    '## Description',
    'Text.',
    '',
    '## Blockers',
    '- ADR-001 offen',
    '',
    '### Detail',
    'More.',
    '',
    '## Implementation Details',
    '_tbd_',
    '',
  ];

  it('AC-2: removes the heading and its lines up to the next heading of the same or a higher level (subsections included)', () => {
    const content = story.join('\r\n');
    const after = removeSection(content, 'Blockers');
    expect(after).toBe(
      ['---', 'id: US-003', 'status: blocked', '---', '', '## Description', 'Text.', '', '## Implementation Details', '_tbd_', ''].join(
        '\r\n',
      ),
    );
    expect(sectionText(content, 'blockers')).toBe('- ADR-001 offen\r\n\r\n### Detail\r\nMore.');
  });

  it('a section at the end of the file and a missing section', () => {
    const content = 'Intro\n\n# Blockers\n- x\n';
    expect(removeSection(content, 'Blockers')).toBe('Intro\n');
    expect(removeSection('Intro\n', 'Blockers')).toBe('Intro\n');
    expect(sectionText('Intro\n', 'Blockers')).toBeNull();
  });
});
