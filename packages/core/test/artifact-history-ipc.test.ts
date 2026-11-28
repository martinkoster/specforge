// SPDX-License-Identifier: Apache-2.0
// US-106 over IPC (FR-015 acceptance): after two edits to a requirements file its history shows both revisions and a
// diff between them — in git mode from the commits (plus the working state), in non-git mode from local revisions.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type ContractClient, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';

vi.setConfig({ testTimeout: 120_000, hookTimeout: 60_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

const PATH = 'spec/02_requirements/functional_requirements.md';
const doc = (title: string) => `---\nkind: requirements\napproval: draft\n---\n### FR-001: ${title}\n`;

async function boot(initGit: boolean): Promise<{ client: ContractClient; projectId: string }> {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-history-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), core.handlers);
  const client = await connectClient(wrap(port1));
  const project = await client.command('projects.create', {
    name: 'History',
    path: join(mkdtempSync(join(tmpdir(), 'sf-history-ws-')), 'p'),
    initGit,
  });
  if (initGit) {
    // Commits use the user's own Git identity; CI runners have none configured globally.
    execFileSync('git', ['config', 'user.name', 'Spec Tester'], { cwd: project.path });
    execFileSync('git', ['config', 'user.email', 'spec.tester@example.com'], { cwd: project.path });
  }
  writeFileSync(join(project.path, ...PATH.split('/')), doc('Original'));
  await client.command('projects.openById', { projectId: project.id });
  return { client, projectId: project.id };
}

async function edit(client: ContractClient, projectId: string, title: string): Promise<void> {
  const { hash } = await client.query('artifact.read', { projectId, path: PATH });
  expect(await client.command('artifact.save', { projectId, path: PATH, content: doc(title), expectedHash: hash })).toMatchObject({
    ok: true,
  });
}

describe('US-106 over IPC', () => {
  it('FR-015 (non-git): every save is a local revision; two revisions can be compared', async () => {
    const { client, projectId } = await boot(false);
    await edit(client, projectId, 'First edit');
    await edit(client, projectId, 'Second edit');
    const history = await client.query('artifact.history', { projectId, path: PATH });
    expect(history.map((r) => [r.id, r.source])).toEqual([
      ['r3', 'local'],
      ['r2', 'local'],
      ['r1', 'local'],
    ]);
    const diff = await client.query('artifact.compare', { projectId, path: PATH, before: 'r2', after: 'r3' });
    expect(diff).toEqual({ before: doc('First edit'), after: doc('Second edit') });
    await expect(client.query('artifact.compare', { projectId, path: PATH, before: 'r9', after: 'r3' })).rejects.toThrow(
      'Unknown revision r9.',
    );
  });

  it('FR-015 (git): the commits of the file plus the uncommitted working state', async () => {
    const { client, projectId } = await boot(true);
    await edit(client, projectId, 'First edit');
    expect(await client.command('specCommit.commit', { projectId, paths: [PATH], message: 'First edit' })).toMatchObject({ ok: true });
    await edit(client, projectId, 'Second edit');
    expect(await client.command('specCommit.commit', { projectId, paths: [PATH], message: 'Second edit' })).toMatchObject({ ok: true });
    await edit(client, projectId, 'Third edit');
    const history = await client.query('artifact.history', { projectId, path: PATH });
    expect(history.slice(0, 3).map((r) => [r.source, r.label])).toEqual([
      ['working', 'Uncommitted changes'],
      ['commit', 'Second edit'],
      ['commit', 'First edit'],
    ]);
    const diff = await client.query('artifact.compare', { projectId, path: PATH, before: history[2]!.id, after: history[1]!.id });
    expect(diff).toEqual({ before: doc('First edit'), after: doc('Second edit') });
  });
});
