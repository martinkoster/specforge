// SPDX-License-Identifier: Apache-2.0
// US-147 AC-1 (NFR-036, ADR-031): the renderer bundle is split by area — CodeMirror, React Flow/dagre and dnd-kit are
// not in the start chunk, which is at most 40 % of the former single 2.1 MB bundle.
import { mkdtempSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

const UI = join(__dirname, '..');
const FORMER_BUNDLE = 2_101_594;
let out: string;
let start: { files: string[]; bytes: number; code: string };

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), 'sf-ui-build-'));
  await build({
    root: UI,
    configFile: join(UI, 'vite.config.ts'),
    mode: 'production',
    logLevel: 'silent',
    build: { outDir: out, emptyOutDir: true },
  });
  const html = readFileSync(join(out, 'index.html'), 'utf8');
  // The start chunk: the entry script and the modules preloaded with it.
  const files = [...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]!);
  start = {
    files,
    bytes: files.reduce((sum, f) => sum + statSync(join(out, f)).size, 0),
    code: files.map((f) => readFileSync(join(out, f), 'utf8')).join('\n'),
  };
}, 180_000);

describe('US-147 AC-1: the start chunk', () => {
  it('is at most 40 % of the former single bundle', () => {
    expect(start.files.length).toBeGreaterThan(0);
    expect(start.bytes).toBeLessThanOrEqual(FORMER_BUNDLE * 0.4);
  });

  it('does not contain CodeMirror, React Flow / dagre or dnd-kit', () => {
    const contains = (marker: string) => start.code.includes(marker);
    expect({ codemirror: contains('cm-scroller'), reactFlow: contains('react-flow__'), dndKit: contains('DndDescribedBy') }).toEqual({
      codemirror: false,
      reactFlow: false,
      dndKit: false,
    });
  });

  it('US-221 AC-3: does not contain Milkdown / ProseMirror (the rendered editor is its own chunk)', () => {
    expect({ prosemirror: start.code.includes('ProseMirror-separator'), milkdown: start.code.includes('milkdown') }).toEqual({
      prosemirror: false,
      milkdown: false,
    });
  });
});
