// SPDX-License-Identifier: Apache-2.0
// Watches the main workspace's artifacts and reports debounced batches of changed paths (FR-018, FR-116a).
import { DEFAULT_SPEC_ROOT } from '@specforge/domain';
import { existsSync, realpathSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { watch } from 'chokidar';

export interface WatchOptions {
  debounceMs?: number;
  artifactRoots?: string[];
  /** Absolute directories never to watch (e.g. a worktree root inside the workspace). */
  ignore?: string[];
  /** Workspace-relative non-Markdown files to report as well (e.g. `.specforge/pipeline.yaml`, US-165). */
  files?: string[];
}

export interface WorkspaceWatcher {
  close(): Promise<void>;
}

const SKIPPED = new Set(['node_modules', '.git', 'dist', 'coverage']);

export async function watchWorkspace(root: string, options: WatchOptions, onChange: (paths: string[]) => void): Promise<WorkspaceWatcher> {
  // Expand Windows 8.3 short names (e.g. JOHNDO~1): libuv's fs-event watcher asserts when reported
  // file names do not share the spelling of the watched directory.
  const base = realpathSync.native(resolve(root));
  const roots = options.artifactRoots ?? [DEFAULT_SPEC_ROOT, '.specforge'];
  const ignoreDirs = (options.ignore ?? []).map((p) => (existsSync(p) ? realpathSync.native(resolve(p)) : resolve(p)));
  const files = new Set(options.files ?? []);
  const reported = (rel: string) => rel.endsWith('.md') || files.has(rel);
  const pending = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  const ignored = (path: string, stats?: { isDirectory(): boolean; isFile(): boolean }): boolean => {
    const full = resolve(path);
    if (full === base) return false;
    if (ignoreDirs.some((d) => full === d || full.startsWith(d + sep))) return true;
    const parts = relative(base, full).split(sep);
    // Inside an artifact root, or a folder on the way to a nested one (`docs` for `docs/spec`, US-078).
    const rel = parts.join('/');
    if (!roots.some((r) => rel === r || rel.startsWith(`${r}/`) || (r.startsWith(`${rel}/`) && stats?.isFile() !== true))) return true;
    if (parts.some((p) => SKIPPED.has(p))) return true;
    if (stats?.isDirectory() && parts.length > 1 && existsSync(join(full, '.git'))) return true; // nested repository / worktree
    if (stats?.isFile() && !reported(rel)) return true;
    return false;
  };

  const record = (path: string) => {
    const rel = relative(base, resolve(path)).split(sep).join('/');
    if (!reported(rel)) return;
    pending.add(rel);
    clearTimeout(timer);
    timer = setTimeout(() => {
      const batch = [...pending].sort();
      pending.clear();
      onChange(batch);
    }, options.debounceMs ?? 200);
  };

  const watcher = watch(base, { ignored, ignoreInitial: true, awaitWriteFinish: false });
  watcher.on('add', record).on('change', record).on('unlink', record);
  await new Promise<void>((ready) => watcher.once('ready', ready));
  return {
    close: async () => {
      clearTimeout(timer);
      await watcher.close();
    },
  };
}
