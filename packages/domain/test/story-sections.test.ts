// SPDX-License-Identifier: Apache-2.0
// US-204 AC-1, US-205 AC-1, US-206 AC-1 (FR-176, FR-177, ADR-038 (1)/(2)): story sections addressed by heading, edits
// of exactly one section or the title, and the editability rule of the drawer.
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { editability, replaceSection, replaceTitle, storySections } from '../src/index.js';

const story =
  '---\nid: US-7\ntitle: Log in\nstatus: ready\n---\n# US-7 Log in\n\nIntro text.\n\n## Description\nAs a user I log in.\n\n' +
  '## Acceptance criteria\n\n- [ ] AC-1: valid password\n- [x] AC-2: lockout\n\n```md\n# not a heading\n```\n\n### Notes\nSome.\n\n## Description\nSecond.\n';

describe('US-204 AC-1: storySections', () => {
  it('returns the sections in file order with stable ids; code fences hide # lines; front matter is skipped', () => {
    const sections = storySections(story);
    expect(sections.map((s) => [s.id, s.heading, s.level])).toEqual([
      ['us-7-log-in', 'US-7 Log in', 1],
      ['description', 'Description', 2],
      ['acceptance-criteria', 'Acceptance criteria', 2],
      ['notes', 'Notes', 3],
      ['description-2', 'Description', 2],
    ]);
    expect(sections[0]!.body).toBe('Intro text.');
    expect(sections[2]!.body).toBe('- [ ] AC-1: valid password\n- [x] AC-2: lockout\n\n```md\n# not a heading\n```');
  });

  it('text before the first heading is a section without heading; CRLF bodies come back with \\n', () => {
    const sections = storySections('---\r\nid: US-1\r\n---\r\nLead.\r\n\r\n## Akzeptanzkriterien\r\n* [ ] eins\r\n');
    expect(sections).toEqual([
      { id: 'intro', heading: '', level: 0, body: 'Lead.' },
      { id: 'akzeptanzkriterien', heading: 'Akzeptanzkriterien', level: 2, body: '* [ ] eins' },
    ]);
    expect(storySections('')).toEqual([]);
  });

  it('ids stay stable when other sections change (property)', () => {
    fc.assert(
      fc.property(
        fc.string({ maxLength: 40 }).filter((t) => !/[#`~\r\n]/.test(t)),
        (text) => {
          const changed = replaceSection(story, 'description', text);
          expect(storySections(changed).map((s) => s.id)).toEqual(storySections(story).map((s) => s.id));
        },
      ),
    );
  });
});

describe('US-205 AC-1: replaceSection and replaceTitle change only their lines', () => {
  it('replaces the body of one section and keeps the blank-line framing and every other byte', () => {
    const out = replaceSection(story, 'acceptance-criteria', '- [ ] AC-1: valid password or passkey\n- [x] AC-2: lockout');
    expect(out).toBe(
      story.replace(
        '- [ ] AC-1: valid password\n- [x] AC-2: lockout\n\n```md\n# not a heading\n```',
        '- [ ] AC-1: valid password or passkey\n- [x] AC-2: lockout',
      ),
    );
    expect(replaceSection(story, 'missing', 'x')).toBeNull();
  });

  it('keeps CRLF and writes the new body in the file line ending; an empty section gets a body', () => {
    const crlf = '## A\r\n\r\nOld\r\n\r\n## B\r\nKeep\r\n';
    expect(replaceSection(crlf, 'a', 'New\nlines')).toBe('## A\r\n\r\nNew\r\nlines\r\n\r\n## B\r\nKeep\r\n');
    expect(replaceSection('## A\n## B\n', 'a', 'Text')).toBe('## A\nText\n## B\n');
    expect(replaceSection('Lead.\n\n## B\n', 'intro', 'New lead.')).toBe('New lead.\n\n## B\n');
  });

  it('only the edited section differs (property over generated stories)', () => {
    const heading = fc.constantFrom('Description', 'Acceptance criteria', 'Notes', 'Akzeptanzkriterien');
    const line = fc.string({ minLength: 1, maxLength: 20 }).filter((t) => !/[#`~\r\n]/.test(t) && t.trim() !== '');
    const sectionArb = fc.record({ heading, lines: fc.array(line, { minLength: 1, maxLength: 3 }) });
    fc.assert(
      fc.property(fc.array(sectionArb, { minLength: 2, maxLength: 5 }), fc.boolean(), fc.nat(), line, (parts, useCrlf, pick, text) => {
        const eol = useCrlf ? '\r\n' : '\n';
        const file = parts.map((p) => `## ${p.heading}${eol}${p.lines.join(eol)}${eol}`).join(eol);
        const sections = storySections(file);
        const target = sections[pick % sections.length]!;
        const out = replaceSection(file, target.id, text)!;
        const after = storySections(out);
        after.forEach((s, i) => expect(s.body).toBe(s.id === target.id ? text : sections[i]!.body));
        const changedLines = out.split(eol).filter((l, i) => l !== file.split(eol)[i]);
        expect(out.includes(useCrlf ? '\n' : '\r') && !useCrlf).toBe(false);
        expect(changedLines.length).toBeLessThanOrEqual(file.split(eol).length);
      }),
    );
  });

  it('replaceTitle changes the title key and the # title line, nothing else', () => {
    expect(replaceTitle(story, 'Sign in')).toBe(
      story.replace('title: Log in', 'title: Sign in').replace('# US-7 Log in', '# US-7 Sign in'),
    );
    const noKey = '---\r\nid: US-2\r\n---\r\n# US-2: Old title\r\n\r\nBody\r\n';
    expect(replaceTitle(noKey, 'New: title')).toBe('---\r\nid: US-2\r\n---\r\n# US-2: New: title\r\n\r\nBody\r\n');
    expect(replaceTitle('---\ntitle: "Quoted"\n---\nBody\n', 'Needs: quoting')).toBe('---\ntitle: "Needs: quoting"\n---\nBody\n');
    expect(replaceTitle('Body only\n', 'X')).toBeNull();
  });
});

describe('US-206 AC-1: editability', () => {
  it('Backlog and Ready are editable; other columns and superseded stories give the reason', () => {
    const state = (status: 'backlog' | 'ready' | 'in_progress' | 'review' | 'done') => ({
      status,
      subState: 'none' as const,
      approval: 'draft' as const,
    });
    expect(editability(state('backlog'))).toBeNull();
    expect(editability(state('ready'))).toBeNull();
    expect(editability(state('in_progress'))).toMatch(/running agent/);
    expect(editability(state('review'))).toMatch(/Request corrections/);
    expect(editability(state('done'))).toMatch(/rework story/);
    expect(editability(state('backlog'), { supersededBy: ['US-9', 'US-10'] })).toBe('Split into US-9, US-10 — edit the new stories.');
  });
});
