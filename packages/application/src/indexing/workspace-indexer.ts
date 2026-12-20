// SPDX-License-Identifier: Apache-2.0
// Keeps the database index consistent with the workspace artifacts (ADR-004, FR-016, FR-018).
import { DEFAULT_SPEC_ROOT, type MappingIssue, type SpecMapping } from '@specforge/domain';
import { MAPPING_PATH, parseMappingYaml } from './mapping-yaml.js';
import { ArtifactParseError, parseArtifact, type ParseContext, type ParsedArtifact } from './parse-artifact.js';

/** Port: workspace files (main workspace only, FR-116a). */
export interface ArtifactSource {
  /** Relative POSIX paths of all indexable artifacts. */
  list(): Promise<string[]>;
  read(path: string): Promise<{ content: string; hash: string } | undefined>;
  /** US-146: size and modification time, so unchanged files need not be read on a reopen. */
  stamp?(path: string): Promise<FileStamp | undefined>;
}

export interface FileStamp {
  size: number;
  mtimeMs: number;
}

/** Port: index persistence. Synchronous so a full index runs in one fast transaction. */
export interface IndexStore {
  save(projectId: string, path: string, hash: string, artifact: ParsedArtifact): void;
  markInvalid(projectId: string, path: string, hash: string, error: string): void;
  remove(projectId: string, path: string): void;
  paths(projectId: string): string[];
  transaction<T>(fn: () => T): T;
  /** US-146: the file stamps recorded with the index (missing for files indexed without one). */
  stamps?(projectId: string): Map<string, FileStamp>;
  setStamp?(projectId: string, path: string, stamp: FileStamp): void;
  /** US-177: the hash of the mapping file the index was built with (null = none). */
  mappingHash?(projectId: string): string | null;
  setMappingHash?(projectId: string, hash: string | null): void;
}

export interface WorkspaceIndexerOptions {
  /** Specification root of the project (US-078); the mapping's patterns are relative to it. */
  specRoot?: string;
}

/** US-177: the mapping in force — `none` without a file; issues of an invalid file (the last valid one stays). */
export interface MappingState {
  source: 'none' | 'file';
  issues: MappingIssue[];
}

export interface IndexAllResult {
  indexed: number;
  invalid: number;
  removed: number;
  /** US-146: files read (the rest was unchanged by size and modification time). */
  read?: number;
  /** US-146: paths that were (re)indexed or removed. */
  changed?: string[];
}

export type ReindexResult = { status: 'indexed' } | { status: 'invalid'; error: string } | { status: 'removed' };

type Parsed = { path: string; hash: string } & ({ ok: true; artifact: ParsedArtifact } | { ok: false; error: string });

function parse(path: string, content: string, hash: string, context: ParseContext): Parsed {
  try {
    return { path, hash, ok: true, artifact: parseArtifact(path, content, context) };
  } catch (e) {
    if (e instanceof ArtifactParseError) return { path, hash, ok: false, error: e.message };
    throw e;
  }
}

export class WorkspaceIndexer {
  private mapping: SpecMapping | null = null;
  /** Hash of the file whose mapping is in force (null = no mapping). */
  private inForce: string | null = null;
  /** Hash of the file last read, valid or not. */
  private lastRead: string | null = null;
  private issues: MappingIssue[] = [];
  /** Size and modification time of the mapping file last read (US-146: unchanged files are not read again). */
  private mappingStamp: FileStamp | null = null;
  private loaded = false;

  constructor(
    private readonly source: ArtifactSource,
    private readonly store: IndexStore,
    private readonly options: WorkspaceIndexerOptions = {},
  ) {}

  /** US-177: the mapping in force and the issues of the current file. */
  mappingState(): MappingState {
    return { source: this.lastRead ? 'file' : 'none', issues: [...this.issues] };
  }

  /** The mapping used for parsing (null = front matter only). */
  currentMapping(): SpecMapping | null {
    return this.mapping;
  }

  private context(): ParseContext {
    return { specRoot: this.options.specRoot ?? DEFAULT_SPEC_ROOT, mapping: this.mapping };
  }

  /**
   * US-177: reads `.specforge/mapping.yaml`. An invalid file keeps the last valid mapping in force (AC-1). Returns
   * whether the mapping differs from the one the index was built with (→ every file is parsed again, AC-4).
   */
  private async loadMapping(projectId: string): Promise<boolean> {
    const stamp = this.source.stamp ? ((await this.source.stamp(MAPPING_PATH)) ?? null) : undefined;
    const sameStamp =
      stamp === null
        ? this.lastRead === null
        : stamp !== undefined && stamp.size === this.mappingStamp?.size && stamp.mtimeMs === this.mappingStamp.mtimeMs;
    if (!this.loaded || !sameStamp) {
      const file = stamp === null ? undefined : await this.source.read(MAPPING_PATH);
      this.mappingStamp = stamp ?? null;
      if (!file) {
        this.mapping = null;
        this.inForce = null;
        this.lastRead = null;
        this.issues = [];
      } else if (file.hash !== this.lastRead) {
        const { mapping, issues } = parseMappingYaml(file.content);
        this.lastRead = file.hash;
        this.issues = issues;
        if (mapping) {
          this.mapping = mapping;
          this.inForce = file.hash;
        }
      }
    }
    this.loaded = true;
    const changed = (this.store.mappingHash?.(projectId) ?? null) !== this.inForce;
    if (changed) this.store.setMappingHash?.(projectId, this.inForce);
    return changed;
  }

  async indexAll(projectId: string): Promise<IndexAllResult> {
    const remap = await this.loadMapping(projectId);
    const paths = await this.source.list();
    // US-146 AC-1: files whose size and modification time match the index are not read, hashed or parsed again —
    // unless the mapping changed (US-177 AC-4).
    const known = this.source.stamp && this.store.stamps && !remap ? this.store.stamps(projectId) : new Map<string, FileStamp>();
    const stamps = new Map<string, FileStamp>();
    const toRead = (
      await Promise.all(
        paths.map(async (path) => {
          const stamp = await this.source.stamp?.(path);
          if (stamp) stamps.set(path, stamp);
          const before = known.get(path);
          return stamp && before && before.size === stamp.size && before.mtimeMs === stamp.mtimeMs ? null : path;
        }),
      )
    ).filter((path): path is string => path !== null);
    const files = await Promise.all(toRead.map(async (path) => ({ path, file: await this.source.read(path) })));
    const context = this.context();
    const parsed = files.flatMap(({ path, file }) => (file ? [parse(path, file.content, file.hash, context)] : []));
    const present = new Set(paths);
    return this.store.transaction(() => {
      let invalid = 0;
      for (const p of parsed) {
        if (p.ok) this.store.save(projectId, p.path, p.hash, p.artifact);
        else {
          invalid += 1;
          this.store.markInvalid(projectId, p.path, p.hash, p.error);
        }
        const stamp = stamps.get(p.path);
        if (stamp) this.store.setStamp?.(projectId, p.path, stamp);
      }
      const stale = this.store.paths(projectId).filter((path) => !present.has(path));
      for (const path of stale) this.store.remove(projectId, path);
      const indexed = this.store.paths(projectId).length;
      return {
        indexed: indexed - invalid,
        invalid,
        removed: stale.length,
        read: toRead.length,
        changed: [...parsed.map((p) => p.path), ...stale],
      };
    });
  }

  async reindex(projectId: string, path: string): Promise<ReindexResult> {
    const file = await this.source.read(path);
    if (!file) {
      this.store.transaction(() => this.store.remove(projectId, path));
      return { status: 'removed' };
    }
    if (!this.loaded) await this.loadMapping(projectId);
    const p = parse(path, file.content, file.hash, this.context());
    const stamp = await this.source.stamp?.(path);
    return this.store.transaction(() => {
      const result = p.ok ? ({ status: 'indexed' } as const) : ({ status: 'invalid', error: p.error } as const);
      if (p.ok) this.store.save(projectId, path, p.hash, p.artifact);
      else this.store.markInvalid(projectId, path, p.hash, p.error);
      if (stamp) this.store.setStamp?.(projectId, path, stamp);
      return result;
    });
  }
}
