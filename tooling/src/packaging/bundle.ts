// SPDX-License-Identifier: Apache-2.0
// esbuild bundles of main/core (US-009) — shared by the installers and, since US-147 (NFR-036), the development core
// bundle: one file loads in ~0.1 s where the workspace's thousands of ES modules take 1–2 s on Windows.
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Metafile, type Plugin } from 'esbuild';
import { EXTERNAL_MODULES, type ExternalModule } from './stage.js';

/** The packages that depend on the external modules (pnpm installs them only there). */
export function moduleOwners(root: string): Record<ExternalModule, string> {
  return {
    'better-sqlite3': join(root, 'packages', 'adapters', 'sqlite'),
    '@anthropic-ai/claude-agent-sdk': join(root, 'packages', 'adapters', 'agent-claude-code'),
  };
}

/**
 * The external modules as file URLs of their entry in the owning package: a bundle outside those packages (the
 * development core bundle) cannot resolve them by name under pnpm's strict layout.
 */
export function resolvedExternals(root: string): Record<string, string> {
  const owners = moduleOwners(root);
  return Object.fromEntries(
    EXTERNAL_MODULES.flatMap((module) => {
      try {
        const entry = createRequire(join(owners[module], 'package.json')).resolve(module);
        return [[module, pathToFileURL(entry).href]];
      } catch {
        // Not installed (e.g. the Agent SDK on a machine without it): stays a bare external.
        return [];
      }
    }),
  );
}

const externalUrls = (urls: Record<string, string>): Plugin => ({
  name: 'specforge-external-urls',
  setup(b) {
    b.onResolve({ filter: /.*/ }, (args) => {
      const url = urls[args.path];
      return url ? { path: url, external: true } : undefined;
    });
  },
});

export interface BundleOptions {
  /** Modules left as bare imports (resolved next to the bundle, e.g. in the staged app). */
  external: string[];
  /** Modules imported from these file URLs instead (development bundle). */
  resolve?: Record<string, string>;
  sourcemap?: boolean;
}

export async function bundleEntry(entry: string, outfile: string, options: BundleOptions): Promise<Metafile> {
  const result = await build({
    entryPoints: [entry],
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node24',
    external: options.external,
    plugins: options.resolve ? [externalUrls(options.resolve)] : [],
    metafile: true,
    legalComments: 'none',
    sourcemap: options.sourcemap ? 'linked' : false,
    // CommonJS dependencies inside an ESM bundle need a real `require`.
    banner: { js: "import { createRequire as __sfCreateRequire } from 'node:module'; const require = __sfCreateRequire(import.meta.url);" },
    logLevel: 'warning',
  });
  return result.metafile;
}
