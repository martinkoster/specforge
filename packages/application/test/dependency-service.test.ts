// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { StoryDependencyService, type WorkspaceIndexer } from '../src/index.js';

describe('US-209 AC-3: a superseded story is no target for new dependencies', () => {
  it('refuses the dependency and names the parts', async () => {
    const service = new StoryDependencyService(
      {
        read: async () => ({ content: '---\nid: US-011\n---\n', hash: 'h' }),
        writeAtomic: async () => 'h2',
        list: async () => [],
      } as never,
      {
        storyIds: () => ['US-010', 'US-011', 'US-012', 'US-013'],
        storyPath: (_p, id) => `spec/${id}.md`,
        dependencies: () => [],
        stories: () => [{ storyId: 'US-010', supersededBy: ['US-012', 'US-013'] }],
      },
      { reindex: async () => undefined } as unknown as WorkspaceIndexer,
    );
    await expect(service.add('p1', { from: 'US-011', to: 'US-010', type: 'blocking' })).resolves.toEqual({
      ok: false,
      reason: 'US-010 was split into US-012, US-013 — depend on the new stories.',
    });
  });
});
