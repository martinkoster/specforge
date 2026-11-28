// SPDX-License-Identifier: Apache-2.0
// Artifact history in git mode (US-106, FR-015, UC-011): the commits that changed a file and its content at a commit.
import { GitClient } from './git-client.js';

export interface FileCommit {
  commit: string;
  at: string;
  author: string;
  subject: string;
}

const SEP = '\u001f';

export class FileHistory {
  constructor(private readonly git = new GitClient()) {}

  /** Commits that changed `path` (following renames), newest first; empty when the file was never committed. */
  async log(repo: string, path: string): Promise<FileCommit[]> {
    const result = await this.git.raw(repo, ['log', '--follow', `--format=%H${SEP}%aI${SEP}%an${SEP}%s`, '--', path]);
    if (result.code !== 0) return [];
    return result.stdout
      .split('\n')
      .filter((line) => line.includes(SEP))
      .map((line) => {
        const [commit, at, author, subject] = line.split(SEP) as [string, string, string, string];
        return { commit, at, author, subject };
      });
  }

  /** Content of `path` at `rev`, or null when the file did not exist there. */
  async fileAt(repo: string, rev: string, path: string): Promise<string | null> {
    const blob = await this.git.blob(repo, rev, path);
    return blob === undefined ? null : blob.toString('utf8');
  }
}
