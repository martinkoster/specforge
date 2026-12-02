// SPDX-License-Identifier: Apache-2.0
// CLI (part of `pnpm build`, US-147): bundles the core like the installers do, so the development app starts the core
// from one file (packages/core/dist/core.bundle.js) instead of thousands of ES modules.
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleEntry, resolvedExternals } from '../packaging/bundle.js';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', '..');
const dist = join(root, 'packages', 'core', 'dist');
await bundleEntry(join(dist, 'main.js'), join(dist, 'core.bundle.js'), {
  external: ['electron'],
  resolve: resolvedExternals(root),
  sourcemap: true,
});
console.log('✔ core bundled (packages/core/dist/core.bundle.js)');
