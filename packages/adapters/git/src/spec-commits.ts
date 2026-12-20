// SPDX-License-Identifier: Apache-2.0
// "Commit spec changes" (US-023, FR-072): status, diffs and commits limited to the specification root (US-078) and
// .specforge/ on the main workspace's current branch.
import { specLayout } from '@specforge/domain';
import { GitClient } from './git-client.js';

export interface SpecFileStatus {
  path: string;
  change: 'A' | 'M' | 'D';
}

export type SpecCommitResult = { ok: true; commit: string } | { ok: false; output: string };

const SETTINGS = '.specforge';
/**
 * US-199: status is read on every board load; a plain `git status` refreshes the index under `index.lock`, which the user's own
 * Git commands in the same repository then fail on.
 */
const READ_ONLY = ['--no-optional-locks'];
const FALLBACK_IDENTITY = ['-c', 'user.name=SpecForge', '-c', 'user.email=specforge@localhost'];
/** US-199 (FR-172): the project's Claude skills — runs in a worktree only see them when they are committed. */
const SKILLS = '.claude/skills';

export interface RunBase {
  /** The branch runs start from (the main workspace's current branch). */
  branch: string;
  /** Files under the specification root that were never committed. */
  untrackedSpec: number;
  /** New or changed files under `.claude/skills/`. */
  skills: number;
  /** Changed or new files outside the specification root, `.specforge/` and `.claude/`. */
  codeChanges: number;
  /** What *Commit specification* commits: the uncommitted spec and settings files plus the changed skills. */
  commitPaths: string[];
}

function isSpecPath(path: string, root: string): boolean {
  const segments = path.split('/');
  if (path.startsWith('/') || /^[a-zA-Z]:/.test(path) || segments.some((s) => s === '..' || s === '.' || s === '')) return false;
  return path.startsWith(`${root}/`) || path.startsWith(`${SETTINGS}/`) || path.startsWith(`${SKILLS}/`);
}

const byPath = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function changeOf(xy: string): SpecFileStatus['change'] {
  if (xy.includes('D')) return 'D';
  if (xy[0] === 'A') return 'A';
  return 'M';
}

export class SpecCommits {
  private readonly root: string;

  constructor(
    private readonly git = new GitClient(),
    /** The project's specification root (US-078); `spec` when absent. */
    specRoot?: string,
  ) {
    this.root = specLayout(specRoot).root;
  }

  /** Uncommitted files under the specification root and .specforge/ (staged, unstaged and untracked), sorted by path. */
  async status(repo: string): Promise<SpecFileStatus[]> {
    const out = await this.git.run(repo, [
      ...READ_ONLY,
      'status',
      '--porcelain=v2',
      '-z',
      '--no-renames',
      '--untracked-files=all',
      '--',
      this.root,
      SETTINGS,
    ]);
    const files: SpecFileStatus[] = [];
    for (const entry of out.split('\0').filter(Boolean)) {
      if (entry.startsWith('? ')) files.push({ path: entry.slice(2), change: 'A' });
      else if (entry.startsWith('1 ')) {
        // "1 XY sub mH mI mW hH hI path"
        const fields = entry.split(' ');
        files.push({ path: fields.slice(8).join(' '), change: changeOf(fields[1]!) });
      }
    }
    return files.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  }

  /**
   * US-199 (FR-172, D47): what a run's worktree will not contain — runs start from the last commit of the current
   * branch. One `git status` over the whole working copy (untracked files listed one by one).
   */
  async runBase(repo: string): Promise<RunBase> {
    const [branch, out] = await Promise.all([
      this.git.run(repo, ['branch', '--show-current']),
      this.git.run(repo, [...READ_ONLY, 'status', '--porcelain=v2', '-z', '--no-renames', '--untracked-files=all']),
    ]);
    let untrackedSpec = 0;
    let codeChanges = 0;
    const commitPaths: string[] = [];
    for (const entry of out.split('\0').filter(Boolean)) {
      const untracked = entry.startsWith('? ');
      if (!untracked && !entry.startsWith('1 ')) continue;
      const path = untracked ? entry.slice(2) : entry.split(' ').slice(8).join(' ');
      if (path.startsWith(`${this.root}/`)) {
        if (untracked) untrackedSpec++;
        commitPaths.push(path);
      } else if (path.startsWith(`${SETTINGS}/`) || path.startsWith(`${SKILLS}/`)) commitPaths.push(path);
      else if (!path.startsWith('.claude/')) codeChanges++;
    }
    const skills = commitPaths.filter((p) => p.startsWith(`${SKILLS}/`)).length;
    return { branch: branch.trim(), untrackedSpec, skills, codeChanges, commitPaths: commitPaths.sort(byPath) };
  }

  /** Unified diff of one file against HEAD; new files are shown as fully added. */
  async diff(repo: string, path: string): Promise<string> {
    const tracked = await this.git.run(repo, ['diff', 'HEAD', '--', path]);
    if (tracked !== '') return tracked;
    // Untracked: --no-index exits with 1 when the files differ.
    const added = await this.git.raw(repo, ['diff', '--no-index', '--', '/dev/null', path]);
    return added.stdout;
  }

  /**
   * Commits exactly `paths` (all under the specification root or .specforge/) on the current branch. A failing hook leaves nothing
   * committed and the index of these paths as before; its output is returned.
   */
  async commit(repo: string, paths: readonly string[], message: string): Promise<SpecCommitResult> {
    const invalid = paths.filter((p) => !isSpecPath(p, this.root));
    if (invalid.length > 0 || paths.length === 0) {
      throw new Error(
        `Commit spec changes may include only specification files (${this.root}/**, .specforge/**, .claude/skills/**): ${invalid.join(', ') || 'none given'}`,
      );
    }
    await this.git.run(repo, ['add', '-A', '--', ...paths]);
    // Without a configured identity (fresh machines, CI runners) the commit is made as SpecForge, as in Vcs and stage commits.
    const email = await this.git.raw(repo, ['config', 'user.email']);
    const identity = email.code === 0 && email.stdout.trim() !== '' ? [] : FALLBACK_IDENTITY;
    const result = await this.git.raw(repo, [...identity, 'commit', '-q', '-m', message, '--', ...paths]);
    if (result.code !== 0) {
      await this.git.raw(repo, ['reset', '-q', '--', ...paths]);
      return {
        ok: false,
        output:
          [result.stderr, result.stdout]
            .filter((s) => s.trim() !== '')
            .join('\n')
            .trim() || `git commit failed (${result.code}).`,
      };
    }
    return { ok: true, commit: await this.git.run(repo, ['rev-parse', 'HEAD']) };
  }
}
