// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import { STANDARD_MAPPING } from '@specforge/domain';
import { ApprovalService, generationInputCheck, type IndexedArtifact } from '../src/index.js';

const artifacts: IndexedArtifact[] = [
  { path: 'spec/01_intent/intent.md', kind: 'intent', approval: 'approved', parseState: 'ok', parseError: null },
  { path: 'spec/02_requirements/fr.md', kind: 'requirements', approval: 'draft', parseState: 'ok', parseError: null },
  { path: 'spec/02_requirements/nfr.md', kind: 'requirements', approval: 'approved', parseState: 'ok', parseError: null },
  { path: 'spec/03_design/c4.md', kind: 'design', approval: 'approved', parseState: 'ok', parseError: null },
];

function setup() {
  const files = new Map<string, string>([
    ['spec/02_requirements/fr.md', '---\nkind: requirements\napproval: draft\n# keep\n---\n### FR-001\n'],
    ['spec/03_design/c4.md', '---\nkind: design\napproval: approved\napproved_at: 2026-10-01T00:00:00.000Z\n---\n# C4\n'],
  ]);
  const reindexed: string[] = [];
  const service = new ApprovalService({
    index: { artifacts: () => artifacts },
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h${files.get(path)!.length}` } : undefined),
      writeAtomic: async (path, content) => {
        files.set(path, content);
        return `h${content.length}`;
      },
    }),
    reindex: async (_p, path) => void reindexed.push(path),
    now: () => '2026-10-16T09:00:00.000Z',
  });
  return { service, files, reindexed };
}

describe('US-026 AC-1: approve an artifact', () => {
  it('writes approval: approved and approved_at, keeps the body, re-indexes', async () => {
    const { service, files, reindexed } = setup();

    await expect(service.approve('p1', 'spec/02_requirements/fr.md')).resolves.toEqual({ ok: true, hash: expect.any(String) });

    const content = files.get('spec/02_requirements/fr.md')!;
    expect(content).toContain('approval: approved');
    expect(content).toContain('approved_at: 2026-10-16T09:00:00.000Z');
    expect(content).toContain('# keep');
    expect(content.endsWith('### FR-001\n')).toBe(true);
    expect(reindexed).toEqual(['spec/02_requirements/fr.md']);
  });

  it('refuses paths that are not artifacts', async () => {
    const { service } = setup();
    await expect(service.approve('p1', 'src/index.ts')).rejects.toMatchObject({ code: 'NOT_AN_ARTIFACT' });
  });
});

describe('US-026 AC-2: an AI change makes the artifact Draft again', () => {
  it('sets approval: draft, removes approved_at and records the run', async () => {
    const { service, files } = setup();

    await service.markDraftAfterAiChange('p1', ['spec/03_design/c4.md', 'src/not-an-artifact.ts'], 'run-42');

    const content = files.get('spec/03_design/c4.md')!;
    expect(content).toContain('approval: draft');
    expect(content).not.toContain('approved_at');
    expect(content).toContain('generated_by: run-42');
  });
});

describe('US-026 AC-3: generating from Draft inputs needs confirmation', () => {
  it('lists the Draft inputs of a generation target with a warning', () => {
    expect(generationInputCheck('design', artifacts)).toEqual({
      drafts: ['spec/02_requirements/fr.md'],
      warning: 'Some inputs are still Draft: spec/02_requirements/fr.md. Generated design may need rework. Continue anyway?',
    });
    expect(generationInputCheck('requirements', artifacts)).toEqual({ drafts: [], warning: null });
    expect(generationInputCheck('stories', artifacts)).toEqual({ drafts: [], warning: null });
  });
});

describe('US-092 AC-1: approving a rework story validates its `reworks` targets', () => {
  function reworkSetup(reworks: string) {
    const path = 'spec/04_user_stories/US-023.md';
    const files = new Map([[path, `---\nkind: story\nid: US-023\ntitle: Rework\napproval: draft\nreworks: ${reworks}\n---\nBody\n`]]);
    const statuses = new Map([
      ['US-008', 'done'],
      ['US-009', 'ready'],
    ] as const);
    const service = new ApprovalService({
      index: { artifacts: () => [{ path, kind: 'story', approval: 'draft', parseState: 'ok', parseError: null }] },
      files: () => ({
        read: async (p) => (files.has(p) ? { content: files.get(p)!, hash: 'h' } : undefined),
        writeAtomic: async (p, content) => {
          files.set(p, content);
          return 'h2';
        },
      }),
      reindex: async () => undefined,
      now: () => '2026-11-20T09:00:00.000Z',
      storyStatus: (_p, id) => statuses.get(id as 'US-008'),
    });
    return { service, files, path };
  }

  it('approves a rework story of a Done story', async () => {
    const { service, files, path } = reworkSetup('[US-008]');
    await service.approve('p1', path);
    expect(files.get(path)).toContain('approval: approved');
  });

  it('refuses targets that do not exist or are not Done and leaves the file unchanged', async () => {
    const { service, files, path } = reworkSetup('[US-009, US-099]');
    await expect(service.approve('p1', path)).rejects.toThrow(
      'US-023 reworks US-009, which is not Done (Ready). US-023 reworks US-099, which does not exist.',
    );
    expect(files.get(path)).toContain('approval: draft');
  });
});

describe('US-180 AC-3: approving an imported artifact changes only `approval:`', () => {
  const imported = '---\r\nid: US-007\r\ntitle: "Story: login" # imported\r\nstatus: ready for development\r\n---\r\n\r\n# Login\r\n';
  function importedSetup() {
    const files = new Map([['spec/stories/US-007.md', imported]]);
    const service = new ApprovalService({
      index: {
        artifacts: () => [{ path: 'spec/stories/US-007.md', kind: 'story', approval: 'approved', parseState: 'ok', parseError: null }],
      },
      files: () => ({
        read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: 'h' } : undefined),
        writeAtomic: async (path, content) => {
          files.set(path, content);
          return 'h2';
        },
      }),
      reindex: async () => undefined,
      now: () => '2026-12-15T09:00:00.000Z',
      storyStatus: () => 'done',
    });
    return { service, files };
  }

  it('approve inserts one `approval: approved` line (no approved_at, no kind), CRLF and comments kept', async () => {
    const { service, files } = importedSetup();
    await service.approve('p1', 'spec/stories/US-007.md');
    expect(files.get('spec/stories/US-007.md')).toBe(
      imported.replace('ready for development\r\n---', 'ready for development\r\napproval: approved\r\n---'),
    );
  });

  it('an AI change writes only `approval: draft`', async () => {
    const { service, files } = importedSetup();
    await service.markDraftAfterAiChange('p1', ['spec/stories/US-007.md'], 'run-1');
    expect(files.get('spec/stories/US-007.md')).toBe(
      imported.replace('ready for development\r\n---', 'ready for development\r\napproval: draft\r\n---'),
    );
  });
});

describe('US-180 AC-5: own-format files keep their approval writes', () => {
  it('approve changes approval in place and adds approved_at; the comment stays', async () => {
    const { service, files } = setup();
    await service.approve('p1', 'spec/02_requirements/fr.md');
    expect(files.get('spec/02_requirements/fr.md')).toBe(
      '---\nkind: requirements\napproval: approved\n# keep\napproved_at: 2026-10-16T09:00:00.000Z\n---\n### FR-001\n',
    );
  });
});

describe('US-207 AC-3: Draft and Backlog in one front-matter write', () => {
  it('own-format story: approval draft and status backlog are written together', async () => {
    const path = 'spec/04_user_stories/US-001.md';
    const files = new Map([[path, '---\nkind: story\nid: US-001\nstatus: ready\napproval: approved\n---\nBody\n']]);
    const writes: string[] = [];
    const service = new ApprovalService({
      index: { artifacts: () => [{ path, kind: 'story', approval: 'approved', parseState: 'ok', parseError: null }] },
      files: () => ({
        read: async (p) => (files.has(p) ? { content: files.get(p)!, hash: 'h' } : undefined),
        writeAtomic: async (p, content) => {
          writes.push(p);
          files.set(p, content);
          return 'h2';
        },
      }),
      reindex: async () => undefined,
      now: () => '2026-12-17T09:00:00.000Z',
    });

    await service.markDraftAfterAiChange('p1', [path], 'run-7', { backToBacklog: [path] });

    expect(writes).toEqual([path]);
    expect(files.get(path)).toContain('status: backlog');
    expect(files.get(path)).toContain('approval: draft');
  });

  it('imported story: the Backlog status in its own vocabulary next to approval', async () => {
    const path = 'spec/stories/US-007.md';
    const files = new Map([[path, '---\nid: US-007\nstatus: ready for development\n---\n# Login\n']]);
    const service = new ApprovalService({
      index: { artifacts: () => [{ path, kind: 'story', approval: 'approved', parseState: 'ok', parseError: null }] },
      files: () => ({
        read: async (p) => (files.has(p) ? { content: files.get(p)!, hash: 'h' } : undefined),
        writeAtomic: async (p, content) => {
          files.set(p, content);
          return 'h2';
        },
      }),
      reindex: async () => undefined,
      now: () => '2026-12-17T09:00:00.000Z',
      mapping: () => ({ ...STANDARD_MAPPING, write: { ...STANDARD_MAPPING.write, backlog: 'to do' } }),
    });

    await service.markDraftAfterAiChange('p1', [path], 'run-7', { backToBacklog: [path] });

    expect(files.get(path)).toBe('---\nid: US-007\nstatus: to do\napproval: draft\n---\n# Login\n');
  });
});
