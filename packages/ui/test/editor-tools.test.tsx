// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// D51 (ADR-040): the toolbar's project services map onto the core's queries and commands (US-232 – US-235).
import { render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CoreSession } from '../src/core/core-session.js';
import { EditorToolsProvider, useEditorTools, type EditorTools } from '../src/markdown/editor-tools.js';

function capture(session: CoreSession, projectId: string | null): EditorTools | null {
  let tools: EditorTools | null = null;
  function Probe() {
    tools = useEditorTools();
    return null;
  }
  render(
    <EditorToolsProvider session={session} projectId={projectId}>
      <Probe />
    </EditorToolsProvider>,
  );
  return tools;
}

describe('EditorToolsProvider', () => {
  it('offers no tools without an open project', () => {
    expect(capture({ client: vi.fn() } as unknown as CoreSession, null)).toBeNull();
  });

  it('maps every tool onto the core contract of the open project', async () => {
    const query = vi.fn(async (name: string) => {
      switch (name) {
        case 'skills.sections':
          return { sections: [{ heading: 'Description', level: 2 }] };
        case 'elements.nextId':
          return { id: 'FR-003' };
        case 'elements.search':
          return { results: [{ id: 'FR-001', title: 'Login', kind: 'requirement', path: 'r.md' }] };
        default:
          return { url: 'data:,' };
      }
    });
    const command = vi.fn(async () => ({ ok: true, path: '../assets/a.png', assetPath: 'spec/assets/a.png' }));
    const tools = capture({ client: () => ({ query, command }) } as unknown as CoreSession, 'p1')!;

    expect(await tools.sections('story')).toEqual([{ heading: 'Description', level: 2 }]);
    expect(query).toHaveBeenLastCalledWith('skills.sections', { projectId: 'p1', kind: 'story' });
    expect(await tools.nextId('FR')).toBe('FR-003');
    expect(query).toHaveBeenLastCalledWith('elements.nextId', { projectId: 'p1', prefix: 'FR' });
    expect((await tools.search('log'))[0]!.id).toBe('FR-001');
    expect(query).toHaveBeenLastCalledWith('elements.search', { projectId: 'p1', query: 'log', limit: 10 });
    expect(await tools.asset('spec/r.md', 'a.png')).toBe('data:,');
    expect(query).toHaveBeenLastCalledWith('specs.asset', { projectId: 'p1', path: 'a.png', documentPath: 'spec/r.md' });
    const bytes = new Uint8Array([1]);
    expect(await tools.addAsset({ documentPath: 'spec/r.md', name: 'a.png', bytes, mimeType: 'image/png' })).toMatchObject({ ok: true });
    expect(command).toHaveBeenCalledWith('specs.addAsset', {
      projectId: 'p1',
      documentPath: 'spec/r.md',
      name: 'a.png',
      bytes,
      mimeType: 'image/png',
    });
  });
});
