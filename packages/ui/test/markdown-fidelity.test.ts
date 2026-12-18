// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// NFR-043 (US-216 AC-3, US-221): opening a file in the rendered editor and taking its Markdown back without edits
// changes 0 bytes — for every Markdown file of the repository and the imported-story fixture (CRLF, `*` bullets).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { spliceDocument, splitFrontMatter, stringifyOptions } from '../src/markdown/block-splice.js';
import { createRenderedEditor } from '../src/markdown/milkdown.js';

vi.setConfig({ testTimeout: 600_000 });

const root = resolve(import.meta.dirname, '../../..');
function mdFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? mdFiles(p) : n.endsWith('.md') ? [p] : [];
  });
}

describe('NFR-043: rendered round trip without edits is byte-identical', () => {
  it('spec/, the skills and the imported-story fixture', async () => {
    const files = [
      ...mdFiles(join(root, 'spec')),
      ...mdFiles(join(root, '.claude/skills')),
      ...mdFiles(join(root, 'packages/skills/skills')),
      join(import.meta.dirname, 'fixtures', 'imported-story.md'),
    ];
    const changed: string[] = [];
    for (const f of files) {
      const text = readFileSync(f, 'utf8');
      const { body } = splitFrontMatter(text);
      const host = document.createElement('div');
      const editor = await createRenderedEditor(host, {
        markdown: body,
        label: 'x',
        style: stringifyOptions(body),
        onChange: () => undefined,
      });
      if (spliceDocument(text, editor.markdown()) !== text) changed.push(f);
      await editor.destroy();
    }
    expect(changed).toEqual([]);
  });
});
