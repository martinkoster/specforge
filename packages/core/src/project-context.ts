// SPDX-License-Identifier: Apache-2.0
// The open project's workspace services: files, indexer, external-change reconciliation and watcher (US-019, US-021).
import {
  ExternalChangeReconciler,
  MAPPING_PATH,
  PIPELINE_PATH,
  SelfWriteRegistry,
  StoryDependencyService,
  WorkspaceIndexer,
  type ReconcileEvent,
} from '@specforge/application';
import { DEFAULT_SPEC_ROOT } from '@specforge/domain';
import { IpcError } from '@specforge/ipc-contract';
import type { IndexRepository } from '@specforge/sqlite';
import { WorkspaceFiles, watchWorkspace, type WorkspaceWatcher } from '@specforge/workspace-fs';

export interface ProjectContext {
  projectId: string;
  root: string;
  /** Specification root of the project (US-078). */
  specRoot: string;
  files: WorkspaceFiles;
  indexer: WorkspaceIndexer;
  dependencies: StoryDependencyService;
}

interface Active extends ProjectContext {
  watcher: WorkspaceWatcher | undefined;
  selfWrites: SelfWriteRegistry;
  running: Set<Promise<void>>;
}

export interface ProjectContextsOptions {
  index: IndexRepository;
  /** Watch the workspace for external edits (off in unit tests that do not need it). */
  watch: boolean;
  onReconcile?(projectId: string, event: ReconcileEvent): void;
  /** External changes were indexed (→ dashboard read model, US-060); `paths` are the changed workspace paths. */
  onIndexed?(projectId: string, paths: readonly string[]): void;
}

/** Exactly one project is open at a time; only the open project is watched and indexed (service_design.md). */
export class ProjectContexts {
  private active: Active | undefined;

  constructor(private readonly options: ProjectContextsOptions) {}

  get current(): ProjectContext | undefined {
    return this.active;
  }

  /** `deferWatch` (US-146, reopen at start): the watcher starts later with `startWatching`. */
  async activate(
    projectId: string,
    root: string,
    specRoot: string = DEFAULT_SPEC_ROOT,
    options: { deferWatch?: boolean } = {},
  ): Promise<ProjectContext> {
    await this.close();
    const selfWrites = new SelfWriteRegistry();
    const artifactRoots = [specRoot, '.specforge'];
    const files = new WorkspaceFiles(root, { onWrite: (path, hash) => selfWrites.register(path, hash), artifactRoots });
    const indexer = new WorkspaceIndexer(files, this.options.index, { specRoot });
    await indexer.indexAll(projectId);
    const running = new Set<Promise<void>>();
    const context: Active = {
      projectId,
      root,
      specRoot,
      files,
      indexer,
      dependencies: new StoryDependencyService(files, this.options.index, indexer),
      watcher: undefined,
      selfWrites,
      running,
    };
    if (this.options.watch && !options.deferWatch) await this.watch(context);
    this.active = context;
    return context;
  }

  /**
   * US-146 AC-2: starts the deferred watcher of the open project, then reconciles the index (fast path) so changes
   * made since the reopen are picked up and reported like watcher events.
   */
  async startWatching(projectId: string): Promise<void> {
    const active = this.active;
    if (!active || active.projectId !== projectId || active.watcher || !this.options.watch) return;
    await this.watch(active);
    if (this.active !== active) return;
    const { changed = [] } = await active.indexer.indexAll(projectId);
    if (changed.length > 0) this.options.onIndexed?.(projectId, changed);
  }

  private async watch(context: Active): Promise<void> {
    const { projectId, files, indexer, selfWrites, running } = context;
    const reconciler = new ExternalChangeReconciler(files, indexer, this.options.index, selfWrites, (event) =>
      this.options.onReconcile?.(projectId, event),
    );
    // US-165: the pipeline file is reported too; only Markdown artifacts are indexed. US-177 AC-4: a changed mapping
    // file re-indexes the project.
    const watched = { artifactRoots: [context.specRoot, '.specforge'], files: [PIPELINE_PATH, MAPPING_PATH] };
    context.watcher = await watchWorkspace(context.root, watched, (paths) => {
      const remap = paths.includes(MAPPING_PATH);
      const job = (
        remap
          ? indexer.indexAll(projectId).then(() => undefined)
          : reconciler.handle(
              projectId,
              paths.filter((p) => p.endsWith('.md')),
            )
      )
        .then(() => this.options.onIndexed?.(projectId, paths))
        .finally(() => running.delete(job));
      running.add(job);
    });
  }

  /** The open project, which must be `projectId`. */
  require(projectId: string): ProjectContext {
    if (this.active?.projectId !== projectId) throw new IpcError('PROJECT_NOT_OPEN', `Project ${projectId} is not open.`);
    return this.active;
  }

  async close(): Promise<void> {
    const active = this.active;
    this.active = undefined;
    if (!active) return;
    await active.watcher?.close();
    await Promise.allSettled([...active.running]);
  }
}
