// SPDX-License-Identifier: Apache-2.0
// US-232 AC-1/AC-3/AC-5 (FR-191, ADR-040 (2)): binary files in the workspace — written atomically, read back as bytes,
// listed per folder, never listed as artifacts.
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { WorkspaceFiles } from '../src/index.js';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

describe('US-232: images in the workspace', () => {
  it('writes bytes atomically (new files only), reads them back and lists the folder', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sf-assets-'));
    const writes: string[] = [];
    const files = new WorkspaceFiles(root, { onWrite: (path) => writes.push(path) });
    expect(await files.fileNames('spec/assets')).toEqual([]);
    await files.writeBytes('spec/assets/flow.png', PNG);
    expect(writes).toEqual(['spec/assets/flow.png']);
    expect(await files.readBytes('spec/assets/flow.png')).toEqual(PNG);
    expect(await files.fileNames('spec/assets')).toEqual(['flow.png']);
    await expect(files.writeBytes('spec/assets/flow.png', PNG)).rejects.toThrow();
    expect(await files.readBytes('spec/assets/missing.png')).toBeUndefined();
    await expect(files.readBytes('../outside.png')).rejects.toThrow(/outside the workspace/);
  });

  it('AC-5: images under assets/ are no artifacts (only Markdown is listed for the index)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'sf-assets-'));
    mkdirSync(join(root, 'spec', 'assets'), { recursive: true });
    writeFileSync(join(root, 'spec', 'assets', 'flow.png'), PNG);
    writeFileSync(join(root, 'spec', 'intent.md'), '# Intent\n');
    expect(await new WorkspaceFiles(root).list()).toEqual(['spec/intent.md']);
  });
});
