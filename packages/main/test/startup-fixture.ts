// SPDX-License-Identifier: Apache-2.0
// The NFR-003 start project (US-065, US-148): 200 stories and 50 finished runs in a test profile.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ExecutionStore, ProjectRepository, openDatabase } from '@specforge/sqlite';
import type { Page } from 'playwright-core';
import { createProject, launch, storyFile } from './e2e-support.js';

export const STORIES = 200;
export const RUNS = 50;
const id = (n: number) => `US-${String(n).padStart(3, '0')}`;

/** 50 finished runs with some log lines each, written to the profile's execution store. */
async function seedRuns(profile: string): Promise<void> {
  const db = openDatabase({ dir: profile });
  try {
    const [project] = await new ProjectRepository(db.db).list();
    const store = new ExecutionStore(db.sqlite);
    for (let n = 1; n <= RUNS; n++) {
      const runId = store.createRun(project!.id, { storyId: id(n), kind: 'implement', startKind: 'implement', trigger: 'seed' });
      store.markStarted(runId, new Date().toISOString());
      store.appendEvents(
        runId,
        Array.from({ length: 50 }, (_, i) => ({
          seq: i + 1,
          ts: new Date().toISOString(),
          type: 'output',
          payload: { type: 'output', text: `line ${i}` },
        })),
      );
      store.setRunStatus(runId, 'completed');
    }
  } finally {
    db.close();
  }
}

/**
 * Creates the project in `profile` with the development build (it is the last-opened project afterwards), writes the
 * 200 stories and seeds the 50 runs. The app is closed again; the workspace path is returned.
 */
export async function seedNfr003Project(profile: string, name: string): Promise<string> {
  const parent = mkdtempSync(join(tmpdir(), 'sf-e2e-start-'));
  const { app } = await launch(profile);
  try {
    const page = (await app.firstWindow()) as Page;
    await createProject(app, page, parent, name);
  } finally {
    await app.close();
  }
  const workspace = join(parent, name.toLowerCase());
  for (let n = 1; n <= STORIES; n++)
    writeFileSync(join(workspace, 'spec', '04_user_stories', `${id(n)}.md`), storyFile(id(n), `Story ${n}`));
  await seedRuns(profile);
  return workspace;
}
