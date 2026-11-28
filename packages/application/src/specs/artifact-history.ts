// SPDX-License-Identifier: Apache-2.0
// Artifact history and revision compare (US-106, FR-015, UC-011): in git mode the commits that changed the file plus
// the uncommitted working state; in non-git mode the local revisions SpecForge records on every save and every accepted
// spec-run/delta write (`artifact_revision`, blobs in the snapshot object store).

export interface ArtifactRevision {
  /** Commit SHA, `r<n>` for a local revision, or `working` for the current file. */
  id: string;
  source: 'working' | 'commit' | 'local';
  label: string;
  at: string | null;
  author?: string;
  runId?: string | null;
}

export interface RevisionRecord {
  rev: number;
  contentHash: string;
  createdAt: string;
  runId: string | null;
}

export interface ArtifactHistoryDeps {
  mode(projectId: string): 'git' | 'none';
  git: {
    log(projectId: string, path: string): Promise<{ commit: string; at: string; author: string; subject: string }[]>;
    fileAt(projectId: string, rev: string, path: string): Promise<string | null>;
  };
  revisions: {
    /** Local revisions of a file, oldest first. */
    list(projectId: string, path: string): RevisionRecord[];
    add(projectId: string, path: string, record: RevisionRecord): void;
  };
  blobs(projectId: string): { put(content: string): Promise<string>; get(hash: string): string | undefined };
  read(projectId: string, path: string): Promise<string | undefined>;
  now(): string;
}

export const WORKING = 'working';

export class ArtifactHistoryService {
  constructor(private readonly deps: ArtifactHistoryDeps) {}

  /** Revisions newest first (AC-1); the working state only when it differs from the newest revision. */
  async history(projectId: string, path: string): Promise<ArtifactRevision[]> {
    const current = await this.deps.read(projectId, path);
    const working: ArtifactRevision = { id: WORKING, source: 'working', label: 'Uncommitted changes', at: null };
    if (this.deps.mode(projectId) === 'git') {
      const commits = await this.deps.git.log(projectId, path);
      const head = commits[0] ? await this.deps.git.fileAt(projectId, commits[0].commit, path) : null;
      const list: ArtifactRevision[] = commits.map((c) => ({
        id: c.commit,
        source: 'commit',
        label: c.subject,
        at: c.at,
        author: c.author,
      }));
      return current !== undefined && current !== head ? [working, ...list] : list;
    }
    const records = this.deps.revisions.list(projectId, path);
    const latest = records.at(-1);
    const list: ArtifactRevision[] = [...records].reverse().map((r) => ({
      id: `r${r.rev}`,
      source: 'local',
      label: `Revision ${r.rev}${r.runId ? ' (agent run)' : ''}`,
      at: r.createdAt,
      runId: r.runId,
    }));
    const changed = current !== undefined && (!latest || this.deps.blobs(projectId).get(latest.contentHash) !== current);
    return changed ? [{ ...working, label: 'Current file (not recorded)' }, ...list] : list;
  }

  /** Content of one revision; null when the file did not exist there. */
  async content(projectId: string, path: string, id: string): Promise<string | null> {
    if (id === WORKING) return (await this.deps.read(projectId, path)) ?? null;
    if (this.deps.mode(projectId) === 'git') {
      if (!/^[0-9a-f]{7,64}$/i.test(id)) throw new Error(`Unknown revision ${id}.`);
      return this.deps.git.fileAt(projectId, id, path);
    }
    const record = this.deps.revisions.list(projectId, path).find((r) => `r${r.rev}` === id);
    if (!record) throw new Error(`Unknown revision ${id}.`);
    return this.deps.blobs(projectId).get(record.contentHash) ?? null;
  }

  /** Both revisions' content for the diff view (AC-3). */
  async compare(projectId: string, path: string, before: string, after: string): Promise<{ before: string; after: string }> {
    const [a, b] = await Promise.all([this.content(projectId, path, before), this.content(projectId, path, after)]);
    return { before: a ?? '', after: b ?? '' };
  }

  /**
   * Before SpecForge writes a file in non-git mode: the content on disk becomes the first revision if none exists yet,
   * so the first edit can be compared too.
   */
  async beforeWrite(projectId: string, path: string): Promise<void> {
    if (this.deps.mode(projectId) !== 'none' || this.deps.revisions.list(projectId, path).length > 0) return;
    const current = await this.deps.read(projectId, path);
    if (current !== undefined) await this.store(projectId, path, current, null);
  }

  /** After a save or an accepted spec-run/delta write in non-git mode (AC-2): a new revision unless unchanged. */
  async record(projectId: string, path: string, runId: string | null = null): Promise<void> {
    if (this.deps.mode(projectId) !== 'none') return;
    const current = await this.deps.read(projectId, path);
    if (current !== undefined) await this.store(projectId, path, current, runId);
  }

  private async store(projectId: string, path: string, content: string, runId: string | null): Promise<void> {
    const blobs = this.deps.blobs(projectId);
    const records = this.deps.revisions.list(projectId, path);
    const hash = await blobs.put(content);
    if (records.at(-1)?.contentHash === hash) return;
    this.deps.revisions.add(projectId, path, { rev: (records.at(-1)?.rev ?? 0) + 1, contentHash: hash, createdAt: this.deps.now(), runId });
  }
}
