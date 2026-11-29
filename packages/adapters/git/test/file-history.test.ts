// SPDX-License-Identifier: Apache-2.0
// US-106 AC-1: the commits of a file (git log) and its content at a commit.
import { describe, expect, it, vi } from 'vitest';
import { FileHistory } from '../src/index.js';
import { commitFile, makeRepo, sh } from './helpers.js';

vi.setConfig({ testTimeout: 120_000 });

describe('US-106: file history (git)', () => {
  it('lists the commits that changed a file, newest first, and reads the file at a commit', async () => {
    const repo = makeRepo('sf-history-');
    commitFile(repo, 'spec/02_requirements/fr.md', '### FR-001: One\n', 'first edit');
    commitFile(repo, 'other.md', 'x\n', 'unrelated');
    commitFile(repo, 'spec/02_requirements/fr.md', '### FR-001: Two\n', 'second edit');
    const history = new FileHistory();
    const commits = await history.log(repo, 'spec/02_requirements/fr.md');
    expect(commits.map((c) => c.subject)).toEqual(['second edit', 'first edit']);
    expect(commits[0]).toMatchObject({ commit: sh(repo, 'rev-parse', 'HEAD'), at: expect.any(String), author: expect.any(String) });
    expect(await history.fileAt(repo, commits[1]!.commit, 'spec/02_requirements/fr.md')).toBe('### FR-001: One\n');
    expect(await history.fileAt(repo, 'HEAD', 'missing.md')).toBeNull();
    expect(await history.log(repo, 'missing.md')).toEqual([]);
  });
});
