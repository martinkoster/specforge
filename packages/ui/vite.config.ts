// SPDX-License-Identifier: Apache-2.0
// Renderer bundle, loaded by main over file:// (relative base, no crossorigin attributes).
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/** Module scripts with `crossorigin` fail to load from file:// URLs. */
const stripCrossorigin: Plugin = {
  name: 'specforge-strip-crossorigin',
  transformIndexHtml: (html) => html.replace(/ crossorigin(="[^"]*")?/g, ''),
};

/** US-143: the splash shows the app version (root package.json). */
const VERSION = (JSON.parse(readFileSync(join(import.meta.dirname, '..', '..', 'package.json'), 'utf8')) as { version: string }).version;
const splashVersion: Plugin = {
  name: 'specforge-splash-version',
  transformIndexHtml: (html) => html.replaceAll('%SPECFORGE_VERSION%', VERSION),
};

export default defineConfig({
  base: './',
  plugins: [react(), stripCrossorigin, splashVersion],
  build: { outDir: 'dist/app', emptyOutDir: true, modulePreload: { polyfill: false } },
});
