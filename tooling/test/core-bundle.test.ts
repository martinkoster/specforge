// SPDX-License-Identifier: Apache-2.0
// US-147 AC-3 (NFR-036, ADR-031): the development build runs the core from an esbuild bundle like the installers; its
// external modules (native better-sqlite3, the Agent SDK) are imported from the packages that depend on them.
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { bundleEntry, resolvedExternals } from '../src/packaging/bundle.js';

const root = join(__dirname, '..', '..');

describe('US-147 AC-3: the development core bundle', () => {
  it('imports the external modules from the packages that own them', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'sf-core-bundle-'));
    const entry = join(dir, 'entry.mjs');
    writeFileSync(entry, "import Database from 'better-sqlite3';\nexport const isConstructor = typeof Database === 'function';\n");
    const outfile = join(dir, 'out.js');
    await bundleEntry(entry, outfile, { external: ['electron'], resolve: resolvedExternals(root) });

    const code = readFileSync(outfile, 'utf8');
    expect(code).toMatch(/from "file:\/\/\/[^"]*better-sqlite3[^"]*"/);
    expect(code).not.toMatch(/from "better-sqlite3"/);
    const bundled = (await import(pathToFileURL(outfile).href)) as { isConstructor: boolean };
    expect(bundled.isConstructor).toBe(true);
  }, 60_000);

  it('`pnpm build` bundles the core and main forks the bundle', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(manifest.scripts.build).toContain('tooling/src/cli/bundle-core.ts');
  });
});
