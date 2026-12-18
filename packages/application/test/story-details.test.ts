// SPDX-License-Identifier: Apache-2.0
// US-204 AC-2, US-205 AC-2/AC-4 (FR-176, FR-177, ADR-038): story details for the drawer and section saves.
import { describe, expect, it, vi } from 'vitest';
import { StoryDetailsError, StoryDetailsService, type StoryDetailsDeps } from '../src/stories/story-details.js';
import type { BoardStoryRow } from '../src/board/board-service.js';

const PATH = 'spec/04_user_stories/US-7-login.md';
const FILE =
  '---\nid: US-7\ntitle: Log in\nstatus: ready\napproval: approved\nsize: M\nepic: EP-1\nrequirements: [FR-3, FR-4]\ndesign: [UC-2]\nsplit_from: US-2\n---\n' +
  '## Description\nAs a user I log in.\n\n## Acceptance criteria\n- [ ] AC-1: password\n';

const row = (patch: Partial<BoardStoryRow> = {}): BoardStoryRow => ({
  storyId: 'US-7',
  title: 'Log in',
  size: 'M',
  approval: 'approved',
  status: 'ready',
  subState: 'none',
  order: null,
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  authorisedAt: null,
  epicId: 'EP-1',
  blocked: null,
  ...patch,
});

function service(patch: Partial<StoryDetailsDeps> = {}, file = FILE) {
  let content = file;
  let hash = 'h1';
  const save = vi.fn(async (_p: string, _path: string, next: string, expected: string | null) => {
    if (expected !== hash) return { ok: false as const, conflict: { theirs: content, theirsHash: hash, diff: 'diff' } };
    content = next;
    hash = `h${Number(hash.slice(1)) + 1}`;
    return { ok: true as const, hash };
  });
  const deps: StoryDetailsDeps = {
    story: () => row(),
    storyPath: () => PATH,
    dependencies: () => [
      { from: 'US-7', to: 'US-5', type: 'blocking' },
      { from: 'US-7', to: 'US-6', type: 'related' },
      { from: 'US-8', to: 'US-7', type: 'blocking' },
    ],
    read: async () => ({ content, hash }),
    save,
    aiDisabledReason: () => null,
    ...patch,
  };
  return { svc: new StoryDetailsService(deps), save, content: () => content, setDisk: (c: string) => ((content = c), (hash = 'h9')) };
}

describe('US-204 AC-2: stories.details', () => {
  it('returns path, hash, title, sections, properties, split links, editability and AI actions', async () => {
    const { svc } = service();
    expect(await svc.details('p1', 'US-7')).toEqual({
      path: PATH,
      hash: 'h1',
      title: 'Log in',
      status: 'ready',
      approval: 'approved',
      sections: [
        { id: 'description', heading: 'Description', level: 2, body: 'As a user I log in.' },
        { id: 'acceptance-criteria', heading: 'Acceptance criteria', level: 2, body: '- [ ] AC-1: password' },
      ],
      properties: {
        size: 'M',
        epic: 'EP-1',
        requirements: ['FR-3', 'FR-4'],
        design: ['UC-2'],
        dependsOn: ['US-5'],
        related: ['US-6'],
        blocked: null,
      },
      supersededBy: [],
      splitFrom: 'US-2',
      editable: null,
      aiActions: { refine: null, review: null, split: null, chat: null },
      readError: null,
    });
  });

  it('US-204 AC-5: an unreadable file returns its path and the error instead of sections', async () => {
    const { svc } = service({
      read: async () => {
        throw new Error('EACCES: permission denied');
      },
    });
    expect(await svc.details('p1', 'US-7')).toMatchObject({
      path: PATH,
      hash: '',
      sections: [],
      readError: 'EACCES: permission denied',
      editable: 'The story file cannot be read.',
    });
    expect(await svc.saveSection('p1', 'US-7', 'description', 'x', 'h1')).toEqual({ ok: false, reason: 'The story file cannot be read.' });
  });

  it('limited mode and non-editable stories give the reasons; an epic name stands in for a missing epic id', async () => {
    const { svc } = service({
      story: () => row({ status: 'in_progress', epicId: null, epicName: 'Reporting', blocked: '' }),
      aiDisabledReason: () => 'No AI runtime.',
    });
    const details = await svc.details('p1', 'US-7');
    expect(details.editable).toMatch(/running agent/);
    expect(details.properties).toMatchObject({ epic: 'Reporting', blocked: '' });
    expect(details.aiActions).toEqual({
      refine: 'No AI runtime.',
      review: 'No AI runtime.',
      split: 'No AI runtime.',
      chat: 'No AI runtime.',
    });
    const local = service({ story: () => row({ status: 'done' }) }).svc;
    const done = await local.details('p1', 'US-7');
    expect(done.aiActions).toEqual({ refine: done.editable, review: null, split: done.editable, chat: null });
  });

  it('a superseded story is read-only; an unknown story is NOT_FOUND', async () => {
    const { svc } = service({}, FILE.replace('split_from: US-2\n', 'superseded_by: [US-9, US-10]\n'));
    const details = await svc.details('p1', 'US-7');
    expect(details.supersededBy).toEqual(['US-9', 'US-10']);
    expect(details.editable).toBe('Split into US-9, US-10 — edit the new stories.');
    const missing = service({ story: () => undefined }).svc;
    await expect(missing.details('p1', 'US-99')).rejects.toEqual(new StoryDetailsError('NOT_FOUND', 'Unknown story US-99.'));
  });
});

describe('US-205 AC-2: stories.saveSection', () => {
  it('replaces one section and keeps every other byte, approval and status', async () => {
    const { svc, content } = service();
    expect(await svc.saveSection('p1', 'US-7', 'acceptance-criteria', '- [ ] AC-1: password or passkey', 'h1')).toEqual({
      ok: true,
      hash: 'h2',
    });
    expect(content()).toBe(FILE.replace('AC-1: password', 'AC-1: password or passkey'));
  });

  it('edits the title key; refuses unknown sections and stories that are not editable', async () => {
    const { svc, content } = service();
    await svc.saveSection('p1', 'US-7', 'title', 'Sign in', 'h1');
    expect(content()).toBe(FILE.replace('title: Log in', 'title: Sign in'));
    expect(await svc.saveSection('p1', 'US-7', 'nope', 'x', 'h2')).toEqual({
      ok: false,
      reason: 'The section nope does not exist (any more).',
    });
    const review = service({ story: () => row({ status: 'review' }) });
    expect(await review.svc.saveSection('p1', 'US-7', 'description', 'x', 'h1')).toEqual({
      ok: false,
      reason: 'Changes would not reach the agent — use Request corrections.',
    });
    expect(review.save).not.toHaveBeenCalled();
  });

  it('a file changed on disk returns the conflict with the section applied to the disk version', async () => {
    const { svc, setDisk, save } = service();
    setDisk(FILE.replace('As a user I log in.', 'As a member I log in.'));
    const result = await svc.saveSection('p1', 'US-7', 'acceptance-criteria', '- [ ] AC-1: passkey', 'h1');
    expect(result).toEqual({ ok: false, conflict: { theirs: expect.stringContaining('As a member'), theirsHash: 'h9', diff: 'diff' } });
    expect(save).toHaveBeenLastCalledWith('p1', PATH, expect.stringContaining('AC-1: passkey'), 'h1');
  });
});
