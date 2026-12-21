// SPDX-License-Identifier: Apache-2.0
// D51 editor tools over IPC (ADR-040): US-232 images (store, show, security), US-234 required sections, US-235 next ID
// and element search.
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { MessageChannel, type MessagePort } from 'node:worker_threads';
import { connectClient, serveContract, type PortLike } from '@specforge/ipc-contract';
import { afterEach, describe, expect, it } from 'vitest';
import { createCore } from '../src/index.js';

const open: Array<{ close(): void | Promise<void> }> = [];
afterEach(async () => {
  for (const o of open.splice(0).reverse()) await o.close();
});

const wrap = (port: MessagePort): PortLike => {
  open.push(port);
  return { postMessage: (m) => port.postMessage(m), onMessage: (l) => port.on('message', l) };
};

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7]);

async function setup() {
  const parent = mkdtempSync(join(tmpdir(), 'sf-tools-ws-'));
  const ws = join(parent, 'tools');
  mkdirSync(join(ws, '.specforge'), { recursive: true });
  writeFileSync(join(ws, '.specforge', 'project.yaml'), 'id: tools-1\nname: Tools\n');
  mkdirSync(join(ws, 'spec', '02_requirements'), { recursive: true });
  mkdirSync(join(ws, 'spec', '04_user_stories'), { recursive: true });
  writeFileSync(
    join(ws, 'spec', '02_requirements', 'functional_requirements.md'),
    '---\nkind: requirements\n---\n### FR-001: Create a project\n\n### FR-007: [DEPRECATED] Old export\n\n### FR-003: Formatting toolbar\n',
  );
  writeFileSync(join(parent, 'secret.png'), PNG);
  const core = await createCore({
    appDataDir: mkdtempSync(join(tmpdir(), 'sf-tools-app-')),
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
  await client.command('projects.open', { path: ws });
  return { client, ws, projectId: 'tools-1' };
}

describe('US-232: project images', () => {
  it('AC-1/AC-2: stores an image under <spec root>/assets with a unique, sanitised name; refuses bad files', async () => {
    const { client, ws, projectId } = await setup();
    const documentPath = 'spec/04_user_stories/US-001.md';
    const add = (name: string, bytes = PNG, mimeType = 'image/png') =>
      client.command('specs.addAsset', { projectId, documentPath, name, bytes, mimeType });

    expect(await add('Flow Diagram.png')).toEqual({
      ok: true,
      path: '../assets/flow-diagram.png',
      assetPath: 'spec/assets/flow-diagram.png',
    });
    expect(new Uint8Array(readFileSync(join(ws, 'spec', 'assets', 'flow-diagram.png')))).toEqual(PNG);
    expect(await add('flow diagram.png')).toMatchObject({ ok: true, path: '../assets/flow-diagram-2.png' });
    expect(await add('../../evil.png')).toMatchObject({ ok: true, assetPath: 'spec/assets/evil.png' });
    expect(await add('a.png', new Uint8Array([1, 2, 3]))).toEqual({ ok: false, reason: 'The file is not a PNG image.' });
    expect(await add('a.bmp', PNG, 'image/bmp')).toMatchObject({ ok: false });
  });

  it('AC-3: shows images inside the workspace as data URLs; nothing outside, no other files', async () => {
    const { client, projectId } = await setup();
    await client.command('specs.addAsset', { projectId, documentPath: 'spec/intent.md', name: 'x.png', bytes: PNG, mimeType: 'image/png' });
    const asset = (path: string, documentPath?: string) =>
      client.query('specs.asset', { projectId, path, ...(documentPath ? { documentPath } : {}) }).then((r) => r.url);

    expect(await asset('spec/assets/x.png')).toBe(`data:image/png;base64,${Buffer.from(PNG).toString('base64')}`);
    expect(await asset('../assets/x.png', 'spec/04_user_stories/US-001.md')).toMatch(/^data:image\/png;base64,/);
    expect(await asset('../secret.png')).toBeNull();
    expect(await asset('../../secret.png', 'spec/intent.md')).toBeNull();
    expect(await asset('spec/02_requirements/functional_requirements.md')).toBeNull();
    expect(await asset('spec/assets/missing.png')).toBeNull();
    expect(await asset(join(tmpdir(), 'x.png'))).toBeNull();
  });

  it('AC-5: images are not indexed as artifacts', async () => {
    const { client, projectId } = await setup();
    await client.command('specs.addAsset', { projectId, documentPath: 'spec/intent.md', name: 'x.png', bytes: PNG, mimeType: 'image/png' });
    const listed = (await client.query('artifacts.list', { projectId })).flatMap((g) => g.artifacts.map((a) => a.path));
    expect(listed.some((p) => p.includes('assets'))).toBe(false);
  });
});

describe('US-234 AC-1: required sections of a kind', () => {
  it('returns the effective skill sections in order; none for an unknown kind', async () => {
    const { client, projectId } = await setup();
    const story = await client.query('skills.sections', { projectId, kind: 'story' });
    expect(story.sections.length).toBeGreaterThan(0);
    expect(story.sections.every((s) => s.level === 2)).toBe(true);
    expect(await client.query('skills.sections', { projectId, kind: 'skill' })).toEqual({ sections: [] });
  });
});

describe('US-235: element IDs and references', () => {
  it('AC-1: the next ID counts deprecated elements and does not fill gaps', async () => {
    const { client, projectId } = await setup();
    expect(await client.query('elements.nextId', { projectId, prefix: 'FR' })).toEqual({ id: 'FR-008' });
    expect(await client.query('elements.nextId', { projectId, prefix: 'UC' })).toEqual({ id: 'UC-001' });
  });

  it('AC-3: searches by id or title', async () => {
    const { client, projectId } = await setup();
    const { results } = await client.query('elements.search', { projectId, query: 'toolbar', limit: 5 });
    expect(results).toEqual([
      {
        id: 'FR-003',
        title: 'Formatting toolbar',
        kind: 'functional_requirements',
        type: 'fr',
        path: 'spec/02_requirements/functional_requirements.md',
        line: 8,
      },
    ]);
  });
});
