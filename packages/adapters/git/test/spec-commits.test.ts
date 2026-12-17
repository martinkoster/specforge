// SPDX-License-Identifier: Apache-2.0
import { chmodSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SpecCommits } from '../src/index.js';
import { commitFile, makeRepo, sh, tempRoot } from './helpers.js';

// Many Git invocations per test (~0.4 s each on Windows), slower under the parallel suite.
vi.setConfig({ testTimeout: 120_000 });

function repoWithSpecs() {
  const repo = makeRepo('sf-speccommit-');
  commitFile(repo, 'spec/02_requirements/fr.md', '# FR\n', 'spec');
  commitFile(repo, 'spec/03_design/old.md', 'old\n', 'design');
  return repo;
}

const write = (repo: string, path: string, content: string) => {
  mkdirSync(join(repo, path, '..'), { recursive: true });
  writeFileSync(join(repo, path), content);
};

describe('US-023 AC-1: uncommitted specification files', () => {
  it('lists added, modified and deleted files under spec/ and .specforge/ only', async () => {
    const repo = repoWithSpecs();
    write(repo, 'spec/02_requirements/fr.md', '# FR\nchanged\n');
    write(repo, 'spec/02_requirements/new folder/nfr.md', '# NFR\n');
    rmSync(join(repo, 'spec/03_design/old.md'));
    write(repo, '.specforge/project.yaml', 'id: p\n');
    write(repo, 'src/app.ts', 'export {};\n');

    expect(await new SpecCommits().status(repo)).toEqual([
      { path: '.specforge/project.yaml', change: 'A' },
      { path: 'spec/02_requirements/fr.md', change: 'M' },
      { path: 'spec/02_requirements/new folder/nfr.md', change: 'A' },
      { path: 'spec/03_design/old.md', change: 'D' },
    ]);
  });

  it('is empty for a clean working copy', async () => {
    expect(await new SpecCommits().status(repoWithSpecs())).toEqual([]);
  });
});

describe('US-023 AC-2: diffs and commit of exactly these paths', () => {
  it('shows a unified diff for tracked and new files', async () => {
    const repo = repoWithSpecs();
    write(repo, 'spec/02_requirements/fr.md', '# FR\nchanged\n');
    write(repo, 'spec/02_requirements/nfr.md', '# NFR\n');
    const commits = new SpecCommits();

    expect(await commits.diff(repo, 'spec/02_requirements/fr.md')).toContain('+changed');
    const added = await commits.diff(repo, 'spec/02_requirements/nfr.md');
    expect(added).toContain('+++ b/spec/02_requirements/nfr.md');
    expect(added).toContain('+# NFR');
  });

  it('commits only the given spec paths on the current branch; other changes stay uncommitted', async () => {
    const repo = repoWithSpecs();
    write(repo, 'spec/02_requirements/fr.md', '# FR\nchanged\n');
    write(repo, 'spec/02_requirements/nfr.md', '# NFR\n');
    rmSync(join(repo, 'spec/03_design/old.md'));
    write(repo, 'src/app.ts', 'export {};\n');
    sh(repo, 'add', 'src/app.ts');

    const result = await new SpecCommits().commit(
      repo,
      ['spec/02_requirements/fr.md', 'spec/02_requirements/nfr.md', 'spec/03_design/old.md'],
      'Update specification',
    );

    expect(result).toEqual({ ok: true, commit: expect.stringMatching(/^[0-9a-f]{40}$/) });
    expect(sh(repo, 'log', '-1', '--format=%s')).toBe('Update specification');
    expect(sh(repo, 'show', '--name-status', '--format=', 'HEAD').split('\n').sort()).toEqual([
      'A\tspec/02_requirements/nfr.md',
      'D\tspec/03_design/old.md',
      'M\tspec/02_requirements/fr.md',
    ]);
    expect(sh(repo, 'status', '--porcelain')).toBe('A  src/app.ts');
    expect(sh(repo, 'branch', '--show-current')).toBe('main');
  });

  it('refuses paths outside spec/ and .specforge/', async () => {
    const repo = repoWithSpecs();
    await expect(new SpecCommits().commit(repo, ['src/app.ts'], 'x')).rejects.toThrow(/only specification files/);
    await expect(new SpecCommits().commit(repo, ['spec/../src/app.ts'], 'x')).rejects.toThrow(/only specification files/);
  });
});

describe('US-023 AC-3: failing Git hooks', () => {
  it('returns the hook output; nothing is committed and the index is left as it was', async () => {
    const repo = repoWithSpecs();
    const hook = join(repo, '.git', 'hooks', 'pre-commit');
    writeFileSync(hook, '#!/bin/sh\necho "lint failed: trailing whitespace" >&2\nexit 1\n');
    chmodSync(hook, 0o755);
    write(repo, 'spec/02_requirements/nfr.md', '# NFR\n');
    const head = sh(repo, 'rev-parse', 'HEAD');

    const result = await new SpecCommits().commit(repo, ['spec/02_requirements/nfr.md'], 'Update specification');

    expect(result).toEqual({ ok: false, output: expect.stringContaining('lint failed: trailing whitespace') });
    expect(sh(repo, 'rev-parse', 'HEAD')).toBe(head);
    expect(sh(repo, 'status', '--porcelain')).toBe('?? spec/02_requirements/nfr.md');
  });
});

describe('US-078 AC-2: spec commits below a configured specification root', () => {
  it('lists and commits files below docs/spec but not a top-level spec/ folder', async () => {
    const repo = makeRepo('sf-speccommit-root-');
    commitFile(repo, 'README.md', '# x\n', 'init');
    write(repo, 'docs/spec/02_requirements/fr.md', '# FR\n');
    write(repo, 'spec/user_spec.rb', 'describe\n');
    const commits = new SpecCommits(undefined, 'docs/spec');

    expect(await commits.status(repo)).toEqual([{ path: 'docs/spec/02_requirements/fr.md', change: 'A' }]);
    await expect(commits.commit(repo, ['spec/user_spec.rb'], 'x')).rejects.toThrow(/docs\/spec\/\*\*/);
    expect(await commits.commit(repo, ['docs/spec/02_requirements/fr.md'], 'Spec')).toMatchObject({ ok: true });
    expect(sh(repo, 'status', '--porcelain')).toBe('?? spec/');
  });
});

describe('US-199 (FR-172, D47): what runs do not see — the run base', () => {
  it('AC-1: counts spec files never committed, changed Claude skills and changed code; lists what Commit specification takes', async () => {
    const repo = repoWithSpecs();
    write(repo, 'spec/02_requirements/fr.md', '# FR\nstatus write\n');
    write(repo, 'spec/04_user_stories/US-001.md', '# US\n');
    write(repo, 'spec/04_user_stories/US-002.md', '# US\n');
    write(repo, '.specforge/project.yaml', 'id: p\n');
    write(repo, '.claude/skills/stories/SKILL.md', 'skill\n');
    write(repo, '.claude/settings.local.json', '{}\n');
    write(repo, 'src/app.ts', 'export {};\n');
    write(repo, 'README.md', 'changed\n');

    expect(await new SpecCommits().runBase(repo)).toEqual({
      branch: 'main',
      untrackedSpec: 2,
      skills: 1,
      codeChanges: 2,
      commitPaths: [
        '.claude/skills/stories/SKILL.md',
        '.specforge/project.yaml',
        'spec/02_requirements/fr.md',
        'spec/04_user_stories/US-001.md',
        'spec/04_user_stories/US-002.md',
      ],
    });
  });

  it('AC-3: Commit specification may include the Claude skills, nothing else under .claude/', async () => {
    const repo = repoWithSpecs();
    write(repo, '.claude/skills/stories/SKILL.md', 'skill\n');
    write(repo, 'spec/04_user_stories/US-001.md', '# US\n');
    const commits = new SpecCommits();
    const result = await commits.commit(repo, ['.claude/skills/stories/SKILL.md', 'spec/04_user_stories/US-001.md'], 'Specification');
    expect(result.ok).toBe(true);
    expect((await commits.runBase(repo)).commitPaths).toEqual([]);
    await expect(commits.commit(repo, ['.claude/settings.local.json'], 'x')).rejects.toThrow(/only specification files/);
  });
});

describe('US-199 AC-3 (FR-172): Commit specification without a Git identity', () => {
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

  it('commits as SpecForge when no user.email is configured', async () => {
    const repo = repoWithSpecs();
    sh(repo, 'config', '--unset', 'user.name');
    sh(repo, 'config', '--unset', 'user.email');
    sh(repo, 'config', 'user.useConfigOnly', 'true');
    const emptyConfig = join(tempRoot(), 'gitconfig');
    writeFileSync(emptyConfig, '');
    process.env.GIT_CONFIG_GLOBAL = emptyConfig;
    process.env.GIT_CONFIG_NOSYSTEM = '1';
    write(repo, 'spec/04_user_stories/US-001.md', '# US-001\n');

    const result = await new SpecCommits().commit(repo, ['spec/04_user_stories/US-001.md'], 'Specification');

    expect(result.ok).toBe(true);
    expect(sh(repo, 'log', '-1', '--format=%an <%ae>')).toBe('SpecForge <specforge@localhost>');
  });
});

describe('US-199 (FR-172): reading the run base takes no Git lock', () => {
  it("status and runBase leave the index untouched, so the user's own Git commands never meet SpecForge's index.lock", async () => {
    const repo = repoWithSpecs();
    // A tracked file with a new modification time makes a plain `git status` refresh and rewrite the index.
    const later = new Date(Date.now() + 60_000);
    utimesSync(join(repo, 'spec/02_requirements/fr.md'), later, later);
    const index = readFileSync(join(repo, '.git', 'index'));
    const commits = new SpecCommits();

    await commits.status(repo);
    await commits.runBase(repo);

    expect(readFileSync(join(repo, '.git', 'index')).equals(index)).toBe(true);
  });
});
