// SPDX-License-Identifier: Apache-2.0
// US-078 AC-1: project.yaml carries the specification root; the structure is created below it.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ProjectFolderProbe } from '../src/index.js';

const temp = () => mkdtempSync(join(tmpdir(), 'sf-folders-'));

describe('US-078 AC-1: specification root in project.yaml', () => {
  it('writes specRoot and creates the phase folders below it', async () => {
    const dir = join(temp(), 'p');
    await new ProjectFolderProbe().createStructure(dir, { id: 'p1', name: 'P', specRoot: 'docs/spec' });
    expect(readFileSync(join(dir, '.specforge', 'project.yaml'), 'utf8')).toMatch(/specRoot: docs\/spec/);
    expect(existsSync(join(dir, 'docs', 'spec', '04_user_stories', '.gitkeep'))).toBe(true);
    expect(existsSync(join(dir, 'spec'))).toBe(false);
  });

  it('defaults to spec when no root is given', async () => {
    const dir = join(temp(), 'p');
    await new ProjectFolderProbe().createStructure(dir, { id: 'p1', name: 'P' });
    expect(readFileSync(join(dir, '.specforge', 'project.yaml'), 'utf8')).toMatch(/specRoot: spec/);
    expect(existsSync(join(dir, 'spec', '01_intent', '.gitkeep'))).toBe(true);
  });

  it('reads specRoot from project.yaml; Release 1 descriptors have none', async () => {
    const dir = temp();
    mkdirSync(join(dir, '.specforge'));
    writeFileSync(join(dir, '.specforge', 'project.yaml'), 'id: p1\nname: P\nschemaVersion: 1\nspecRoot: docs/spec\n');
    expect(await new ProjectFolderProbe().readDescriptor(dir)).toEqual({ id: 'p1', name: 'P', specRoot: 'docs/spec' });
    writeFileSync(join(dir, '.specforge', 'project.yaml'), 'id: p1\nname: P\nschemaVersion: 1\n');
    expect(await new ProjectFolderProbe().readDescriptor(dir)).toEqual({ id: 'p1', name: 'P' });
  });
});

describe('US-080 AC-1: top-level entries of a workspace', () => {
  it('lists the entries; a missing folder has none', async () => {
    const dir = temp();
    mkdirSync(join(dir, 'app'));
    writeFileSync(join(dir, 'Gemfile'), '');
    expect((await new ProjectFolderProbe().entries(dir)).sort()).toEqual(['Gemfile', 'app']);
    expect(await new ProjectFolderProbe().entries(join(dir, 'missing'))).toEqual([]);
  });
});

describe('US-165 AC-2: project.yaml records the release a project was created with', () => {
  it('writes createdWith when given and reads it back; older descriptors have none', async () => {
    const dir = join(temp(), 'p');
    await new ProjectFolderProbe().createStructure(dir, { id: 'p1', name: 'P', createdWith: 'R4' });
    expect(readFileSync(join(dir, '.specforge', 'project.yaml'), 'utf8')).toMatch(/^createdWith: R4$/m);
    expect(await new ProjectFolderProbe().readDescriptor(dir)).toEqual({ id: 'p1', name: 'P', specRoot: 'spec', createdWith: 'R4' });
    writeFileSync(join(dir, '.specforge', 'project.yaml'), 'id: p1\nname: P\nschemaVersion: 1\ncreatedWith: 7\n');
    expect(await new ProjectFolderProbe().readDescriptor(dir)).toEqual({ id: 'p1', name: 'P', createdWith: '7' });
  });
});

describe('US-179: import writes only the two .specforge files', () => {
  it('hasMarkdown finds Markdown at any depth, skipping node_modules and .git', async () => {
    const dir = temp();
    const probe = new ProjectFolderProbe();
    mkdirSync(join(dir, 'spec', 'node_modules'), { recursive: true });
    writeFileSync(join(dir, 'spec', 'node_modules', 'x.md'), '');
    writeFileSync(join(dir, 'spec', 'schema.json'), '{}');
    expect(await probe.hasMarkdown(join(dir, 'spec'))).toBe(false);
    expect(await probe.hasMarkdown(join(dir, 'missing'))).toBe(false);
    mkdirSync(join(dir, 'spec', '04_user_stories'), { recursive: true });
    writeFileSync(join(dir, 'spec', '04_user_stories', 'US-001.md'), '# US-001\n');
    expect(await probe.hasMarkdown(join(dir, 'spec'))).toBe(true);
  });

  it('writeImport writes project.yaml (with specRoot) and mapping.yaml, refuses to overwrite; removeImport takes them away', async () => {
    const dir = temp();
    const probe = new ProjectFolderProbe();
    await probe.writeImport(dir, { id: 'p1', name: 'PMD', specRoot: 'spec', createdWith: 'R4' }, 'version: 1\n');
    expect(readFileSync(join(dir, '.specforge', 'project.yaml'), 'utf8')).toMatch(/specRoot: spec/);
    expect(readFileSync(join(dir, '.specforge', 'mapping.yaml'), 'utf8')).toBe('version: 1\n');
    expect(existsSync(join(dir, 'spec'))).toBe(false);
    await expect(probe.writeImport(dir, { id: 'p2', name: 'X', specRoot: 'spec' }, 'v')).rejects.toThrow();
    await probe.removeImport(dir);
    expect(existsSync(join(dir, '.specforge'))).toBe(false);
  });

  it('US-188 AC-2: writeImport with a pipeline writes .specforge/pipeline.yaml; removeImport removes it too', async () => {
    const dir = temp();
    const probe = new ProjectFolderProbe();
    await probe.writeImport(dir, { id: 'p1', name: 'PMD', specRoot: 'spec' }, 'version: 1\n', 'stages: []\n');
    expect(readFileSync(join(dir, '.specforge', 'pipeline.yaml'), 'utf8')).toBe('stages: []\n');
    await probe.removeImport(dir);
    expect(existsSync(join(dir, '.specforge'))).toBe(false);
  });

  it('removeImport keeps other files of an existing .specforge folder', async () => {
    const dir = temp();
    mkdirSync(join(dir, '.specforge'));
    writeFileSync(join(dir, '.specforge', 'keep.txt'), 'x');
    const probe = new ProjectFolderProbe();
    await probe.writeImport(dir, { id: 'p1', name: 'P', specRoot: 'spec' }, 'v');
    await probe.removeImport(dir);
    expect(existsSync(join(dir, '.specforge', 'keep.txt'))).toBe(true);
    expect(existsSync(join(dir, '.specforge', 'project.yaml'))).toBe(false);
  });
});
