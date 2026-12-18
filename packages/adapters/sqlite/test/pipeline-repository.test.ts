// SPDX-License-Identifier: Apache-2.0
// US-165 AC-1: the cached project pipeline (`project_pipeline`, data_model.md §2.7, migration 47).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ProjectPipelineRecord } from '@specforge/application';
import { classicPipeline, defaultPipeline } from '@specforge/domain';
import { afterEach, describe, expect, it } from 'vitest';
import { MIGRATIONS, PipelineRepository, ProjectRepository, openDatabase, type OpenDatabase } from '../src/index.js';

const opened: OpenDatabase[] = [];
afterEach(() => {
  for (const db of opened.splice(0)) db.close();
});

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'sf-pipeline-'));
  const db = openDatabase({ dir });
  opened.push(db);
  await new ProjectRepository(db.db).create({ id: 'p1', name: 'P', workspacePath: `${dir}/ws`, vcsMode: 'git', baseBranch: 'main' });
  return { db, pipelines: new PipelineRepository(db.sqlite) };
}

const record = (overrides: Partial<ProjectPipelineRecord> = {}): ProjectPipelineRecord => ({
  projectId: 'p1',
  source: 'default',
  hash: 'h1',
  pipeline: defaultPipeline,
  valid: true,
  issues: [],
  lastValid: defaultPipeline,
  lastValidHash: 'h1',
  updatedAt: '2026-12-10T10:00:00.000Z',
  ...overrides,
});

describe('US-165 AC-1: project_pipeline', () => {
  it('migration 47 creates the table', () => {
    expect(MIGRATIONS.find((m) => m.version === 47)?.name).toBe('project_pipeline');
  });

  it('stores, replaces and reads the cached pipeline with its issues and the last valid one', async () => {
    const { pipelines } = await setup();
    expect(pipelines.get('p1')).toBeUndefined();
    pipelines.put(record());
    expect(pipelines.get('p1')).toEqual(record());
    const invalid = record({
      source: 'file',
      hash: 'h2',
      pipeline: null,
      valid: false,
      issues: [{ path: '', message: 'The pipeline file is not valid YAML.' }],
      lastValid: classicPipeline,
      lastValidHash: 'h0',
    });
    pipelines.put(invalid);
    expect(pipelines.get('p1')).toEqual(invalid);
  });

  it('rows go with their project', async () => {
    const { db, pipelines } = await setup();
    pipelines.put(record());
    db.sqlite.prepare('delete from project where id = ?').run('p1');
    expect(pipelines.get('p1')).toBeUndefined();
  });
});
