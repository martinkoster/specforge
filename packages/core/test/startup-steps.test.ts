// SPDX-License-Identifier: Apache-2.0
// US-144 AC-2 (FR-136, UF-25): the core reports its start steps — core, environment, project — as they happen.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore, type StartupReport } from '../src/index.js';

vi.setConfig({ testTimeout: 120_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

async function boot(appDataDir: string, reports: StartupReport[] = []) {
  const core = await createCore({
    appDataDir,
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch: false,
    onStartup: (report) => reports.push(report),
  });
  const { port1, port2 } = new MessageChannel();
  serveContract(wrap(port2), core.handlers);
  return { core, client: await connectClient(wrap(port1)), reports };
}

describe('US-144 AC-2: the core reports its start steps', () => {
  it('core → environment and the last project (with its name) → done', async () => {
    const appDataDir = mkdtempSync(join(tmpdir(), 'sf-startup-app-'));
    const first = await boot(appDataDir);
    await first.client.command('projects.create', {
      name: 'Task Manager',
      path: join(mkdtempSync(join(tmpdir(), 'sf-startup-ws-')), 'tm'),
      initGit: false,
    });
    await first.core.close();

    const { core, reports } = await boot(appDataDir);
    open.push(core);
    // US-145: environment and project finish in the background after the core is ready.
    await vi.waitFor(() => expect(reports.filter((r) => r.state === 'done')).toHaveLength(3), { timeout: 30_000 });
    expect(reports[0]).toEqual({ step: 'core', state: 'done' });
    expect(reports).toContainEqual({ step: 'environment', state: 'running' });
    expect(reports).toContainEqual({ step: 'environment', state: 'done' });
    expect(reports).toContainEqual({ step: 'project', state: 'running', project: 'Task Manager' });
    expect(reports).toContainEqual({ step: 'project', state: 'done', project: 'Task Manager' });
    expect(reports.findIndex((r) => r.step === 'project' && r.state === 'running')).toBeLessThan(
      reports.findIndex((r) => r.step === 'project' && r.state === 'done'),
    );
  });

  it('without a last project the project step is skipped', async () => {
    const { core, reports } = await boot(mkdtempSync(join(tmpdir(), 'sf-startup-app-')));
    open.push(core);
    expect(reports).toContainEqual({ step: 'project', state: 'skipped' });
    expect(reports.some((r) => r.step === 'project' && r.state === 'running')).toBe(false);
  });
});

describe('US-145: the core is ready before the environment check and the reopen', () => {
  it('serves shell.state at once (reopening), waits project requests for the reopen and shows the last capabilities', async () => {
    const appDataDir = mkdtempSync(join(tmpdir(), 'sf-staged-app-'));
    const first = await boot(appDataDir);
    const project = await first.client.command('projects.create', {
      name: 'Task Manager',
      path: join(mkdtempSync(join(tmpdir(), 'sf-staged-ws-')), 'tm'),
      initGit: false,
    });
    await first.client.command('capabilities.refresh', {});
    await first.core.close();

    let release!: () => void;
    const startupGate = new Promise<void>((resolve) => (release = resolve));
    const reports: StartupReport[] = [];
    const core = await createCore({
      appDataDir,
      platform: process.platform,
      pid: process.pid,
      testMode: false,
      exit: () => undefined,
      watch: false,
      onStartup: (report) => reports.push(report),
      startupGate,
    });
    open.push(core);
    const { port1, port2 } = new MessageChannel();
    serveContract(wrap(port2), core.handlers);
    const client = await connectClient(wrap(port1));

    // AC-1/AC-2: ready while the reopen has not run; the shell state says which project is being reopened.
    expect(reports.some((r) => r.step === 'project' && r.state === 'done')).toBe(false);
    const shell = await client.query('shell.state', {});
    expect(shell.reopening).toEqual({ projectId: project.id, name: 'Task Manager' });
    expect(shell.currentProjectId).toBeNull();
    // AC-3: the capabilities of the last start, unverified.
    expect(await client.query('capabilities.get', {})).toMatchObject({ verified: false });

    // AC-4: a project request waits for the reopen instead of failing.
    let answered = false;
    const dashboard = client.query('dashboard.get', { projectId: project.id }).then((d) => ((answered = true), d));
    await new Promise((r) => setTimeout(r, 200));
    expect(answered).toBe(false);
    release();
    expect((await dashboard).progress).toBeDefined();
    await vi.waitFor(async () => expect((await client.query('shell.state', {})).currentProjectId).toBe(project.id));
    expect((await client.query('shell.state', {})).reopening).toBeNull();
    await vi.waitFor(async () => expect(await client.query('capabilities.get', {})).toMatchObject({ verified: true }));
  });
});

describe('US-145 AC-2: a failed reopen names the reason', () => {
  it('reports the failure in the shell state', async () => {
    const appDataDir = mkdtempSync(join(tmpdir(), 'sf-reopen-fail-'));
    const first = await boot(appDataDir);
    const project = await first.client.command('projects.create', {
      name: 'Broken',
      path: join(mkdtempSync(join(tmpdir(), 'sf-reopen-ws-')), 'b'),
      initGit: false,
    });
    await first.core.close();
    // The descriptor is unreadable, so opening the project fails.
    writeFileSync(join(project.path, '.specforge', 'project.yaml'), ': not yaml : [');

    const { core, client } = await boot(appDataDir);
    open.push(core);
    await vi.waitFor(async () => expect((await client.query('shell.state', {})).reopening).toBeNull(), { timeout: 30_000 });
    const shell = await client.query('shell.state', {});
    expect(shell.currentProjectId).toBeNull();
    expect(shell.reopenFailed).toMatchObject({ name: 'Broken' });
    expect(shell.reopenFailed?.reason).toBeTruthy();
  });
});

describe('US-146 AC-2: the watcher of the reopened project starts after the first screen', () => {
  it('picks up a change made before it started and the ones after', async () => {
    const appDataDir = mkdtempSync(join(tmpdir(), 'sf-defer-app-'));
    const first = await boot(appDataDir);
    const project = await first.client.command('projects.create', {
      name: 'Watched',
      path: join(mkdtempSync(join(tmpdir(), 'sf-defer-ws-')), 'w'),
      initGit: false,
    });
    const storyPath = join(project.path, 'spec', '04_user_stories', 'US-001.md');
    const story = (title: string) => `---
kind: story
id: US-001
title: ${title}
approval: approved
status: backlog
---
`;
    writeFileSync(storyPath, story('First'));
    await first.client.command('projects.openById', { projectId: project.id });
    await first.core.close();

    const core = await createCore({ appDataDir, platform: process.platform, pid: process.pid, testMode: false, exit: () => undefined });
    open.push(core);
    const { port1, port2 } = new MessageChannel();
    serveContract(wrap(port2), core.handlers);
    const client = await connectClient(wrap(port1));
    const title = async () =>
      (await client.query('board.get', { projectId: project.id })).columns.flatMap((c) => c.cards).find((c) => c.storyId === 'US-001')
        ?.title;
    expect(await title()).toBe('First');

    // Changed after the reopen, before the watcher runs: picked up when it starts.
    writeFileSync(storyPath, story('Changed before the watcher'));
    core.firstScreen();
    await vi.waitFor(async () => expect(await title()).toBe('Changed before the watcher'), { timeout: 30_000 });
    // Later changes reach the index through the watcher.
    await new Promise((r) => setTimeout(r, 500));
    writeFileSync(storyPath, story('Changed later'));
    await vi.waitFor(async () => expect(await title()).toBe('Changed later'), { timeout: 30_000 });
  });
});

describe('US-148 AC-1: the core sets start marks', () => {
  it('database open and reopen done, in wall-clock time and in order', async () => {
    const appDataDir = mkdtempSync(join(tmpdir(), 'sf-marks-app-'));
    const first = await boot(appDataDir);
    await first.client.command('projects.create', {
      name: 'Marked',
      path: join(mkdtempSync(join(tmpdir(), 'sf-marks-ws-')), 'm'),
      initGit: false,
    });
    await first.core.close();

    const before = Date.now();
    const marks: { name: string; at: number }[] = [];
    const core = await createCore({
      appDataDir,
      platform: process.platform,
      pid: process.pid,
      testMode: false,
      exit: () => undefined,
      watch: false,
      onMark: (name, at) => marks.push({ name, at }),
    });
    open.push(core);
    expect(marks.map((m) => m.name)).toContain('database-open');
    await vi.waitFor(() => expect(marks.map((m) => m.name)).toContain('reopen-done'), { timeout: 30_000 });
    const at = (name: string) => marks.find((m) => m.name === name)!.at;
    expect(at('database-open')).toBeGreaterThanOrEqual(before);
    expect(at('reopen-done')).toBeGreaterThanOrEqual(at('database-open'));
    expect(at('reopen-done')).toBeLessThanOrEqual(Date.now());
  });
});
