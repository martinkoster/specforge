// SPDX-License-Identifier: Apache-2.0
// US-106 (FR-015, UC-011): artifact history and revision compare in git and non-git mode.
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { ArtifactHistoryService, type ArtifactHistoryDeps, type RevisionRecord } from '../src/specs/artifact-history.js';

const PATH = 'spec/02_requirements/fr.md';

function setup(mode: 'git' | 'none') {
  const files = new Map<string, string>();
  const blobs = new Map<string, string>();
  const revisions: RevisionRecord[] = [];
  const commits = [
    { commit: 'b'.repeat(40), at: '2026-11-02T00:00:00Z', author: 'Dev', subject: 'Second edit' },
    { commit: 'a'.repeat(40), at: '2026-11-01T00:00:00Z', author: 'Dev', subject: 'First edit' },
  ];
  const contentAt: Record<string, string> = { ['a'.repeat(40)]: 'one\n', ['b'.repeat(40)]: 'two\n' };
  let clock = 0;
  const deps: ArtifactHistoryDeps = {
    mode: () => mode,
    git: {
      log: async (_p, path) => (path === PATH ? commits : []),
      fileAt: async (_p, rev) => contentAt[rev] ?? null,
    },
    revisions: {
      list: (_p, path) => (path === PATH ? [...revisions] : []),
      add: (_p, path, r) => void (path === PATH && revisions.push(r)),
    },
    blobs: () => ({
      put: async (content) => {
        const hash = createHash('sha256').update(content).digest('hex');
        blobs.set(hash, content);
        return hash;
      },
      get: (hash) => blobs.get(hash),
    }),
    read: async (_p, path) => files.get(path),
    now: () => `2026-11-20T10:00:0${clock++}Z`,
  };
  return { service: new ArtifactHistoryService(deps), files, revisions };
}

describe('US-106 AC-1/AC-3 (git): commits plus the uncommitted working state', () => {
  it('lists the commits newest first and the working state when it differs from the last commit', async () => {
    const { service, files } = setup('git');
    files.set(PATH, 'two\n');
    expect((await service.history('p', PATH)).map((r) => [r.id.slice(0, 1), r.label])).toEqual([
      ['b', 'Second edit'],
      ['a', 'First edit'],
    ]);
    files.set(PATH, 'three\n');
    const history = await service.history('p', PATH);
    expect(history[0]).toEqual({ id: 'working', source: 'working', label: 'Uncommitted changes', at: null });
    expect(await service.compare('p', PATH, 'a'.repeat(40), 'working')).toEqual({ before: 'one\n', after: 'three\n' });
    await expect(service.content('p', PATH, 'nonsense')).rejects.toThrow('Unknown revision nonsense.');
  });

  it('a file that was never committed shows only its working state; recording is a no-op in git mode', async () => {
    const { service, files, revisions } = setup('git');
    files.set('new.md', 'x\n');
    expect((await service.history('p', 'new.md')).map((r) => r.id)).toEqual(['working']);
    await service.beforeWrite('p', 'new.md');
    await service.record('p', 'new.md');
    expect(revisions).toEqual([]);
  });
});

describe('US-106 AC-2/AC-4 (non-git): local revisions', () => {
  it('FR-015: after two edits the history shows both revisions and their diff', async () => {
    const { service, files, revisions } = setup('none');
    files.set(PATH, 'original\n');
    // First save: the content on disk becomes revision 1, the saved content revision 2.
    await service.beforeWrite('p', PATH);
    files.set(PATH, 'edit one\n');
    await service.record('p', PATH);
    await service.beforeWrite('p', PATH);
    files.set(PATH, 'edit two\n');
    await service.record('p', PATH, 'run-7');
    await service.record('p', PATH);
    expect(revisions.map((r) => [r.rev, r.runId])).toEqual([
      [1, null],
      [2, null],
      [3, 'run-7'],
    ]);
    const history = await service.history('p', PATH);
    expect(history.map((r) => [r.id, r.label])).toEqual([
      ['r3', 'Revision 3 (agent run)'],
      ['r2', 'Revision 2'],
      ['r1', 'Revision 1'],
    ]);
    expect(await service.compare('p', PATH, 'r2', 'r3')).toEqual({ before: 'edit one\n', after: 'edit two\n' });
    await expect(service.content('p', PATH, 'r9')).rejects.toThrow('Unknown revision r9.');
  });

  it('an external edit appears as the current file; a missing file has no history', async () => {
    const { service, files } = setup('none');
    files.set(PATH, 'a\n');
    await service.record('p', PATH);
    files.set(PATH, 'b\n');
    expect((await service.history('p', PATH)).map((r) => [r.id, r.label])).toEqual([
      ['working', 'Current file (not recorded)'],
      ['r1', 'Revision 1'],
    ]);
    expect(await service.compare('p', PATH, 'r1', 'working')).toEqual({ before: 'a\n', after: 'b\n' });
    expect(await service.history('p', 'missing.md')).toEqual([]);
    await service.beforeWrite('p', 'missing.md');
    await service.record('p', 'missing.md');
    expect(await service.content('p', 'missing.md', 'working')).toBeNull();
  });
});
