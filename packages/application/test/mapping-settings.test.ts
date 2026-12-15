// SPDX-License-Identifier: Apache-2.0
// US-182 AC-3/AC-4: reading, saving and resetting `.specforge/mapping.yaml` from the settings.
import { STANDARD_MAPPING, type SpecMapping } from '@specforge/domain';
import { describe, expect, it, vi } from 'vitest';
import { ArtifactConflictError, MAPPING_PATH, MappingSettingsService, serializeMappingYaml } from '../src/index.js';

function setup(initial?: string) {
  const files = new Map<string, string>(initial === undefined ? [] : [[MAPPING_PATH, initial]]);
  const hash = (c: string) => `h${c.length}`;
  const reindexed: string[] = [];
  const changed = vi.fn();
  const service = new MappingSettingsService({
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: hash(files.get(path)!) } : undefined),
      writeAtomic: async (path, content, { expectedHash }) => {
        const current = files.has(path) ? hash(files.get(path)!) : null;
        if (current !== expectedHash) throw new ArtifactConflictError(path);
        files.set(path, content);
        return hash(content);
      },
      remove: async (path) => void files.delete(path),
    }),
    reindexAll: async (projectId) => void reindexed.push(projectId),
    onChanged: changed,
  });
  return { service, files, reindexed, changed };
}

const PMD: SpecMapping = { ...STANDARD_MAPPING, storyStatus: { blocked: { status: 'backlog', blocked: true } } };

describe('US-182: the specification mapping in the settings', () => {
  it('get: no file → front matter only, with the standard layout as the starting point', async () => {
    const { service } = setup();
    await expect(service.get('p1')).resolves.toEqual({
      mapping: null,
      source: 'none',
      hash: null,
      valid: true,
      issues: [],
      standard: STANDARD_MAPPING,
    });
  });

  it('get: a valid file and an invalid one (issues, mapping null)', async () => {
    const yaml = serializeMappingYaml(PMD);
    await expect(setup(yaml).service.get('p1')).resolves.toMatchObject({
      mapping: PMD,
      source: 'file',
      hash: `h${yaml.length}`,
      valid: true,
    });
    const invalid = await setup('version: 2\n').service.get('p1');
    expect(invalid).toMatchObject({ mapping: null, source: 'file', valid: false });
    expect(invalid.issues[0]).toMatchObject({ path: 'version' });
  });

  it('AC-3: save writes the file with optimistic concurrency, re-indexes and notifies', async () => {
    const { service, files, reindexed, changed } = setup();
    const saved = await service.save('p1', PMD, null);
    expect(saved).toEqual({ ok: true, hash: expect.any(String) });
    expect(files.get(MAPPING_PATH)).toBe(serializeMappingYaml(PMD));
    expect(reindexed).toEqual(['p1']);
    expect(changed).toHaveBeenCalledWith('p1');
    await expect(service.save('p1', PMD, null)).resolves.toMatchObject({ ok: false, kind: 'conflict' });
  });

  it('AC-2: an invalid draft is refused with the issues at their fields; nothing is written', async () => {
    const { service, files } = setup();
    const result = await service.save('p1', { ...PMD, artifacts: [{ pattern: '../x/*.md', kind: 'story' }] }, null);
    expect(result).toMatchObject({ ok: false, kind: 'invalid', issues: [{ path: 'artifacts[0].pattern' }] });
    expect(files.has(MAPPING_PATH)).toBe(false);
  });

  it('AC-4: reset removes the file (front matter only again); a changed file is a conflict', async () => {
    const yaml = serializeMappingYaml(PMD);
    const { service, files, reindexed, changed } = setup(yaml);
    await expect(service.reset('p1', 'stale')).resolves.toMatchObject({ ok: false, kind: 'conflict' });
    await expect(service.reset('p1', `h${yaml.length}`)).resolves.toEqual({ ok: true, hash: null });
    expect(files.has(MAPPING_PATH)).toBe(false);
    expect(reindexed).toEqual(['p1']);
    expect(changed).toHaveBeenCalledTimes(1);
    await expect(service.reset('p1', null)).resolves.toEqual({ ok: true, hash: null });
  });
});
