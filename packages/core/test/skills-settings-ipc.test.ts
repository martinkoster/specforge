// SPDX-License-Identifier: Apache-2.0
// US-119 over IPC: list, customize, save, compare and reset project skills; external edits announce `skills.changed`.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCore } from '../src/index.js';

vi.setConfig({ testTimeout: 60_000 });

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

async function waitFor<T>(fn: () => T | undefined | Promise<T | undefined>, timeoutMs = 30_000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await fn();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 50));
  }
}

async function boot(watch: boolean) {
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-skills-app-')),
    platform: process.platform,
    pid: process.pid,
    testMode: false,
    exit: () => undefined,
    watch,
  });
  open.push(core);
  const { port1, port2 } = new MessageChannel();
  const server = serveContract(wrap(port2), core.handlers);
  core.setEmitter((name, payload) => server.emit(name, payload as never));
  const client = await connectClient(wrap(port1));
  const changed: string[] = [];
  client.subscribe('skills.changed', (e) => changed.push(e.projectId));
  const project = await client.command('projects.create', {
    name: 'Skills',
    path: join(mkdtempSync(join(tmpdir(), 'sf-skills-ws-')), 'skills'),
    initGit: false,
  });
  await client.command('projects.openById', { projectId: project.id });
  return { client, project, changed };
}

describe('US-119 over IPC', () => {
  it('AC-1–AC-4: customize, edit, compare and reset the stories skill', async () => {
    const { client, project, changed } = await boot(false);
    const projectId = project.id;
    const row = async () => (await client.query('skills.list', { projectId })).skills.find((s) => s.artifact === 'stories')!;
    expect((await client.query('skills.list', { projectId })).skills.filter((s) => s.artifact !== 'stage')).toHaveLength(9);
    expect(await row()).toMatchObject({ source: 'base', status: 'ok', path: null });

    expect(await client.command('skills.customize', { projectId, artifact: 'stories' })).toEqual({
      ok: true,
      path: '.specforge/skills/stories/SKILL.md',
    });
    const file = join(project.path, '.specforge', 'skills', 'stories', 'SKILL.md');
    expect(readFileSync(file, 'utf8')).toMatch(/^mode: extend$/m);
    expect(await row()).toMatchObject({ source: 'project', mode: 'extend', modifiedAt: expect.stringMatching(/^\d{4}-/) });

    const detail = await client.query('skills.get', { projectId, artifact: 'stories' });
    const saved = await client.command('skills.save', {
      projectId,
      artifact: 'stories',
      form: {
        ...detail.project!.form!,
        requiredSections: ['Definition of Ready'],
        rules: [{ id: 'PRJ-1', text: 'Name the persona.' }],
        body: 'Every story names its persona.',
      },
      expectedHash: detail.project!.hash,
    });
    expect(saved.ok).toBe(true);
    const after = await client.query('skills.get', { projectId, artifact: 'stories' });
    // US-150 AC-2/AC-3: the saved rule is effective, from the project, and part of the text the diff compares.
    expect(after.rules).toContainEqual({ id: 'PRJ-1', text: 'Name the persona.', source: 'project', overridesBase: false });
    expect(after.project?.form?.rules).toEqual([{ id: 'PRJ-1', text: 'Name the persona.' }]);
    expect(after.effective).toContain('- PRJ-1: Name the persona.');
    expect(after.base).toContain('spec/04_user_stories/US-001-<slug>.md');
    expect(after.effective).toContain('## Project rules\n\nEvery story names its persona.');
    expect(after.requiredSections).toContain('Definition of Ready');

    expect(await client.command('skills.reset', { projectId, artifact: 'stories' })).toEqual({ ok: true });
    expect(existsSync(file)).toBe(false);
    expect(await row()).toMatchObject({ source: 'base', path: null });
    await waitFor(() => (changed.length >= 3 ? true : undefined));
    expect(changed).toEqual([projectId, projectId, projectId]);
  });

  it('AC-5: an external edit of a skill file announces skills.changed and shows the validation error', async () => {
    const { client, project, changed } = await boot(true);
    const folder = join(project.path, '.specforge', 'skills', 'epics');
    mkdirSync(folder, { recursive: true });
    // Rewrite until the watcher reports it (macOS FSEvents can miss writes right after the watcher started).
    // Re-write less often than the watcher's debounce, or the batch would never be flushed.
    let last = 0;
    await waitFor(() => {
      if (changed.length > 0) return true;
      if (Date.now() - last > 1000) {
        last = Date.now();
        writeFileSync(join(folder, 'SKILL.md'), `---\nname: epics\nartifact: epics\n---\nNo description ${last}.\n`);
      }
      return undefined;
    });
    const epics = (await client.query('skills.list', { projectId: project.id })).skills.find((s) => s.artifact === 'epics');
    expect(epics).toMatchObject({ source: 'base', status: 'invalid', error: expect.stringMatching(/description/) });
  });
});

describe('US-120 over IPC', () => {
  it('AC-1–AC-3: lists a Claude skill, asks before replacing a project skill and copies it; the original stays', async () => {
    const { client, project } = await boot(false);
    const projectId = project.id;
    const original = '---\nname: user-stories\ndescription: How we write stories\n---\nUse the persona template.\n';
    const claude = join(project.path, '.claude', 'skills', 'user-stories');
    mkdirSync(claude, { recursive: true });
    writeFileSync(join(claude, 'SKILL.md'), original);
    await client.command('skills.customize', { projectId, artifact: 'stories' });

    expect(await client.query('skills.importCandidates', { projectId })).toEqual([
      {
        path: '.claude/skills/user-stories/SKILL.md',
        name: 'user-stories',
        description: 'How we write stories',
        preview: 'Use the persona template.',
      },
    ]);
    const items = [{ path: '.claude/skills/user-stories/SKILL.md', artifact: 'stories' as const, mode: 'replace' as const }];
    expect(await client.command('skills.import', { projectId, items, replace: false })).toMatchObject({
      ok: false,
      conflicts: ['stories'],
    });
    expect(await client.command('skills.import', { projectId, items, replace: true })).toEqual({
      ok: true,
      imported: ['.specforge/skills/user-stories/SKILL.md'],
    });

    expect(readFileSync(join(claude, 'SKILL.md'), 'utf8')).toBe(original);
    expect(existsSync(join(project.path, '.specforge', 'skills', 'stories', 'SKILL.md'))).toBe(false);
    const stories = (await client.query('skills.list', { projectId })).skills.find((s) => s.artifact === 'stories');
    expect(stories).toMatchObject({ source: 'project', mode: 'replace', path: '.specforge/skills/user-stories/SKILL.md' });
  });
});

describe('US-155 over IPC', () => {
  it('AC-4: lists the stage skills, creates one from a template and addresses it by name', async () => {
    const { client, project } = await boot(false);
    const projectId = project.id;
    const stages = async () =>
      (await client.query('skills.list', { projectId })).skills.filter((s) => s.artifact === 'stage').map((s) => s.name);
    expect(await stages()).toEqual(['design-story', 'test']);

    expect(await client.command('skills.createStage', { projectId, name: 'security-scan' })).toEqual({
      ok: true,
      path: '.specforge/skills/security-scan/SKILL.md',
    });
    expect(await client.command('skills.createStage', { projectId, name: 'security-scan' })).toMatchObject({ ok: false });
    expect(await stages()).toEqual(['design-story', 'security-scan', 'test']);

    const detail = await client.query('skills.get', { projectId, artifact: 'stage', name: 'security-scan' });
    expect(detail).toMatchObject({ artifact: 'stage', name: 'security-scan', base: '' });
    expect(detail.project?.form?.mode).toBe('replace');
    expect(readFileSync(join(project.path, '.specforge', 'skills', 'security-scan', 'SKILL.md'), 'utf8')).toMatch(/^questions: blocking$/m);

    expect(await client.command('skills.reset', { projectId, artifact: 'stage', name: 'security-scan' })).toMatchObject({ ok: true });
    expect(await stages()).toEqual(['design-story', 'test']);
  });
});
