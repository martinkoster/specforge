// SPDX-License-Identifier: Apache-2.0
// US-166 AC-4/AC-5 (ADR-033): stage commits on the story branch and restoring a stage's changes.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExecutionSpaceManager, GitClient } from '../src/index.js';
import { commitFile, makeRepo, sh, tempRoot } from './helpers.js';

vi.setConfig({ testTimeout: 120_000 });

const manager = () => new ExecutionSpaceManager(new GitClient());
const saved = { global: process.env.GIT_CONFIG_GLOBAL, nosystem: process.env.GIT_CONFIG_NOSYSTEM };
afterEach(() => {
  for (const [key, value] of [
    ['GIT_CONFIG_GLOBAL', saved.global],
    ['GIT_CONFIG_NOSYSTEM', saved.nosystem],
  ] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe('US-166 AC-5: commit per stage', () => {
  it('commits tracked and new files as "<story>: <stage>" with the summary as body, with the user identity', async () => {
    const repo = makeRepo();
    const head = await manager().head(repo);
    writeFileSync(join(repo, 'README.md'), 'changed\n');
    writeFileSync(join(repo, 'new.txt'), 'new\n');
    const sha = await manager().commitStage(repo, { storyId: 'US-001', stageName: 'Build', summary: 'Added the login form.' });
    expect(sha).toMatch(/^[0-9a-f]{40}$/);
    expect(await manager().head(repo)).toBe(sha);
    expect(sh(repo, 'log', '-1', '--format=%s%n%b%n%an <%ae>')).toBe(
      'US-001: Build\nAdded the login form.\n\nSpike <spike@specforge.local>',
    );
    expect(sh(repo, 'status', '--porcelain')).toBe('');
    expect(sh(repo, 'rev-parse', `${sha}~1`)).toBe(head);
  });

  it('a stage without changes makes no commit', async () => {
    const repo = makeRepo();
    expect(await manager().commitStage(repo, { storyId: 'US-001', stageName: 'Design', summary: 'Planned.' })).toBeNull();
  });

  it('without a configured identity the commit is made as SpecForge', async () => {
    const repo = makeRepo();
    sh(repo, 'config', '--unset', 'user.name');
    sh(repo, 'config', '--unset', 'user.email');
    sh(repo, 'config', 'user.useConfigOnly', 'true');
    const emptyConfig = join(tempRoot(), 'gitconfig');
    writeFileSync(emptyConfig, '');
    process.env.GIT_CONFIG_GLOBAL = emptyConfig;
    process.env.GIT_CONFIG_NOSYSTEM = '1';
    writeFileSync(join(repo, 'a.txt'), 'a\n');
    await manager().commitStage(repo, { storyId: 'US-002', stageName: 'Test', summary: 'Tests added.' });
    expect(sh(repo, 'log', '-1', '--format=%an <%ae>')).toBe('SpecForge <specforge@localhost>');
  });
});

describe('US-166 AC-4: restoring a stage', () => {
  it('resets tracked changes and removes new files back to the stage base', async () => {
    const repo = makeRepo();
    commitFile(repo, 'src/a.txt', 'one\n', 'stage 1');
    const base = await manager().head(repo);
    writeFileSync(join(repo, 'src', 'a.txt'), 'two\n');
    writeFileSync(join(repo, 'src', 'b.txt'), 'new\n');
    await manager().restore(repo, base);
    expect(readFileSync(join(repo, 'src', 'a.txt'), 'utf8')).toBe('one\n');
    expect(existsSync(join(repo, 'src', 'b.txt'))).toBe(false);
    expect(sh(repo, 'status', '--porcelain')).toBe('');
  });
});
