// SPDX-License-Identifier: Apache-2.0
import {
  STANDARD_MAPPING,
  mapStoryStatus,
  defaultPipeline,
  type BoardStatus,
  type ExecSubState,
  type SpecMapping,
  type StoryCommand,
  type StoryDependency,
} from '@specforge/domain';
import { describe, expect, it } from 'vitest';
import { BoardService, type BoardIndex, type BoardStoryRow } from '../src/index.js';

function setup(
  rows: BoardStoryRow[],
  dependencies: StoryDependency[] = [],
  aiDisabledReason: () => string | null = () => null,
  stageStartBlock?: () => Promise<string | null>,
  options: { mapping?: SpecMapping; content?: (row: BoardStoryRow) => string; supporting?: Record<string, string> } = {},
) {
  const passes: string[] = [];
  const writes: string[] = [];
  const stories = new Map(rows.map((r) => [r.storyId, { ...r }]));
  const files = new Map(
    rows.map((r) => [
      `spec/04_user_stories/${r.storyId}.md`,
      options.content?.(r) ?? `---\nid: ${r.storyId}\nstatus: ${r.status}\n# keep\n---\nBody\n`,
    ]),
  );
  for (const [path, content] of Object.entries(options.supporting ?? {})) files.set(path, content);
  const index: BoardIndex = {
    stories: () => [...stories.values()],
    storyPath: (_p, id) => (stories.has(id) ? `spec/04_user_stories/${id}.md` : undefined),
    setSubState: (_p, id, sub) => void (stories.get(id)!.subState = sub),
    setOrder: (_p, id, order) => void (stories.get(id)!.order = order),
    setAuthorisedAt: (_p, id, at) => void (stories.get(id)!.authorisedAt = at),
    dependencies: () => dependencies,
  };
  const transitions: Array<[string, StoryCommand]> = [];
  const service = new BoardService({
    index,
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h-${files.get(path)!.length}` } : undefined),
      writeAtomic: async (path, content) => {
        writes.push(path);
        files.set(path, content);
        return 'new-hash';
      },
    }),
    reindex: async (_p, path) => {
      const id = /US-\d+/.exec(path)![0];
      const value = /status: ([^\r\n]+)/.exec(files.get(path)!)![1]!.trim();
      const mapped = options.mapping ? mapStoryStatus(options.mapping, value) : null;
      stories.get(id)!.status = (mapped && 'status' in mapped ? mapped.status : value) as BoardStatus;
      const stage = /\nstage: ([\w-]+)/.exec(files.get(path)!)?.[1];
      if (stage) stories.get(id)!.stageId = stage;
      else delete stories.get(id)!.stageId;
      const marker = /\nblocked: ([^\r\n]*)/.exec(files.get(path)!)?.[1];
      const row = stories.get(id)!;
      if (marker !== undefined) row.blocked = marker.replace(/^"|"$/g, '');
      else if (mapped && 'blocked' in mapped && mapped.blocked) row.blocked = '';
      else delete row.blocked;
    },
    now: () => '2026-10-15T12:00:00.000Z',
    queueOrder: () => ['US-002'],
    slots: () => ({ active: 1, limit: 3 }),
    onTransition: (_p, storyId, command) => void transitions.push([storyId, command]),
    aiDisabledReason,
    ...(stageStartBlock ? { stageStartBlock } : {}),
    ...(options.mapping ? { mapping: () => options.mapping! } : {}),
    ...(options.supporting ? { supportingFiles: () => Object.keys(options.supporting!) } : {}),
    passes: {
      start: async (_p, storyId) => void passes.push(`start ${storyId}`),
      end: (_p, storyId, outcome) => void passes.push(`end ${storyId} ${outcome}`),
    },
  });
  return { service, stories, files, transitions, passes, writes };
}

const story = (storyId: string, status: BoardStatus, overrides: Partial<BoardStoryRow> = {}): BoardStoryRow => ({
  storyId,
  title: `Story ${storyId}`,
  size: 'M',
  approval: 'approved',
  status,
  subState: (status === 'in_progress' ? 'queued' : 'none') as ExecSubState,
  order: null,
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  authorisedAt: null,
  ...overrides,
});

describe('US-038 AC-1: five columns with cards', () => {
  it('groups cards into Backlog, Ready, In Progress, Review, Done with their indicators', () => {
    const { service } = setup([
      story('US-001', 'done'),
      story('US-002', 'in_progress', { subState: 'queued', queueReason: 'dependency', waitingFor: ['US-001'] }),
      story('US-003', 'backlog', { approval: 'draft', size: null }),
    ]);

    const board = service.board('p1');

    expect(board.columns.map((c) => c.status)).toEqual(['backlog', 'ready', 'in_progress', 'review', 'done']);
    expect(board.columns[2]!.cards).toEqual([
      {
        storyId: 'US-002',
        title: 'Story US-002',
        size: 'M',
        approval: 'approved',
        status: 'in_progress',
        subState: 'queued',
        queueReason: 'dependency',
        waitingFor: ['US-001'],
        statusNotice: null,
        epicId: null,
        blocked: null,
        dependsOn: [],
        related: [],
        impact: null,
        inFlight: null,
        reworks: [],
        reworkedBy: [],
        overlaps: [],
        assumptions: 0,
      },
    ]);
    expect(board.columns[0]!.cards[0]).toMatchObject({ storyId: 'US-003', approval: 'draft', size: null });
  });
});

describe('US-038 AC-2: moves go through the state machine and write the front-matter', () => {
  it('moving Backlog → Ready writes status, keeps comments and body, and re-indexes', async () => {
    const { service, files, stories, transitions } = setup([story('US-001', 'backlog')]);

    await expect(service.move('p1', 'US-001', 'ready')).resolves.toEqual({ ok: true });

    const written = files.get('spec/04_user_stories/US-001.md')!;
    expect(written).toMatch(/^---\nid: US-001\nstatus: ready\n/);
    expect(written).toContain('# keep');
    expect(written.endsWith('---\nBody\n')).toBe(true);
    expect(stories.get('US-001')!.status).toBe('ready');
    expect(transitions).toEqual([['US-001', 'approveForReady']]);
  });

  it('Ready → In Progress records the authorisation and the queued sub-state before notifying the scheduler', async () => {
    const { service, stories, transitions } = setup([story('US-001', 'ready')]);

    await service.move('p1', 'US-001', 'in_progress');

    expect(stories.get('US-001')).toMatchObject({ status: 'in_progress', subState: 'queued', authorisedAt: '2026-10-15T12:00:00.000Z' });
    expect(transitions).toEqual([['US-001', 'startImplementation']]);
  });

  it('removing a queued story from In Progress returns it to Ready', async () => {
    const { service, stories, transitions } = setup([story('US-001', 'in_progress')]);
    await service.move('p1', 'US-001', 'ready');
    expect(stories.get('US-001')).toMatchObject({ status: 'ready', subState: 'none' });
    expect(transitions).toEqual([['US-001', 'removeFromQueue']]);
  });
});

describe('US-038 AC-4: rejected moves explain why', () => {
  it('an unapproved story cannot move to Ready', async () => {
    const { service, files } = setup([story('US-001', 'backlog', { approval: 'draft' })]);
    const before = files.get('spec/04_user_stories/US-001.md');

    await expect(service.move('p1', 'US-001', 'ready')).resolves.toEqual({
      ok: false,
      reason: 'Approve this story before moving it to Ready.',
    });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe(before);
  });

  it('illegal jumps are refused with a hint; unknown stories are refused', async () => {
    const { service } = setup([story('US-001', 'backlog')]);
    await expect(service.move('p1', 'US-001', 'done')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringMatching(/Only stories in Review/),
    });
    await expect(service.move('p1', 'US-404', 'ready')).resolves.toEqual({ ok: false, reason: 'Unknown story US-404.' });
  });

  it('moving within the same column is a reorder, not a transition', async () => {
    const { service, transitions } = setup([story('US-001', 'ready'), story('US-002', 'ready')]);
    await expect(service.move('p1', 'US-002', 'ready', 'US-001')).resolves.toEqual({ ok: true });
    expect(transitions).toEqual([]);
    expect(service.board('p1').columns[1]!.cards.map((c) => c.storyId)).toEqual(['US-002', 'US-001']);
  });
});

describe('US-038 AC-3: card order within a column', () => {
  it('orders by stored position, unordered cards last by id; inserting before a card gets a position between neighbours', async () => {
    const { service, stories } = setup([
      story('US-001', 'ready'),
      story('US-002', 'ready'),
      story('US-003', 'ready'),
      story('US-004', 'backlog'),
    ]);

    await service.move('p1', 'US-003', 'ready', 'US-001');
    expect(service.board('p1').columns[1]!.cards.map((c) => c.storyId)).toEqual(['US-003', 'US-001', 'US-002']);

    await service.move('p1', 'US-002', 'ready', 'US-001');
    expect(service.board('p1').columns[1]!.cards.map((c) => c.storyId)).toEqual(['US-003', 'US-002', 'US-001']);

    await service.move('p1', 'US-004', 'ready', 'US-002');
    expect(service.board('p1').columns[1]!.cards.map((c) => c.storyId)).toEqual(['US-003', 'US-004', 'US-002', 'US-001']);

    await service.move('p1', 'US-003', 'ready', null);
    expect(service.board('p1').columns[1]!.cards.map((c) => c.storyId)).toEqual(['US-004', 'US-002', 'US-001', 'US-003']);
    expect(stories.get('US-003')!.order).toEqual(expect.any(Number));
  });
});

describe('US-048 AC-4: system transitions after a run', () => {
  it('completeRun moves a running story to Review, writes the status and clears the sub-state', async () => {
    const { service, stories, files } = setup([story('US-001', 'in_progress', { subState: 'running' })]);

    await expect(service.system('p1', 'US-001', 'completeRun')).resolves.toEqual({ ok: true });

    expect(stories.get('US-001')).toMatchObject({ status: 'review', subState: 'none' });
    expect(files.get('spec/04_user_stories/US-001.md')).toContain('status: review');
  });

  it('refuses system transitions that are not allowed from the current state', async () => {
    const { service } = setup([story('US-001', 'backlog')]);
    await expect(service.system('p1', 'US-001', 'completeRun')).resolves.toMatchObject({ ok: false });
    await expect(service.system('p1', 'US-404', 'completeRun')).resolves.toEqual({ ok: false, reason: 'Unknown story US-404.' });
  });
});

describe('US-041 / US-043: dependency and queue data on the board', () => {
  it('cards carry blocking predecessors and related stories (both directions); the board reports queue order and slots', () => {
    const { service } = setup(
      [story('US-001', 'done'), story('US-002', 'in_progress'), story('US-003', 'backlog')],
      [
        { from: 'US-002', to: 'US-001', type: 'blocking' },
        { from: 'US-003', to: 'US-002', type: 'blocking' },
        { from: 'US-003', to: 'US-001', type: 'related' },
      ],
    );

    const board = service.board('p1');
    const card = (id: string) => board.columns.flatMap((c) => c.cards).find((c) => c.storyId === id)!;

    expect(card('US-002')).toMatchObject({ dependsOn: ['US-001'], related: [] });
    expect(card('US-003')).toMatchObject({ dependsOn: ['US-002'], related: ['US-001'] });
    expect(card('US-001')).toMatchObject({ dependsOn: [], related: ['US-003'] });
    expect(board.queue).toEqual(['US-002']);
    expect(board.slots).toEqual({ active: 1, limit: 3 });
  });
});

describe('US-043 AC-4: Re-check of a blocked (conflict) story', () => {
  it('moves it back to queued and notifies the scheduler', async () => {
    const { service, stories, transitions } = setup([story('US-001', 'in_progress', { subState: 'blocked_conflict' })]);

    await expect(service.recheck('p1', 'US-001')).resolves.toEqual({ ok: true });

    expect(stories.get('US-001')).toMatchObject({ status: 'in_progress', subState: 'queued' });
    expect(transitions).toEqual([['US-001', 'recheckConflict']]);
  });

  it('is refused when the story is not blocked', async () => {
    const { service } = setup([story('US-001', 'ready')]);
    await expect(service.recheck('p1', 'US-001')).resolves.toMatchObject({ ok: false });
  });
});

describe('US-013 AC-2/AC-4: moving to In Progress needs the AI capability', () => {
  it('refuses the move with the reason while AI functions are disabled; other moves still work', async () => {
    let reason: string | null = 'AI functions are disabled: No AI provider is configured. Complete the setup to enable them.';
    const { service, stories, transitions } = setup([story('US-001', 'ready'), story('US-002', 'backlog')], [], () => reason);

    await expect(service.move('p1', 'US-001', 'in_progress')).resolves.toEqual({ ok: false, reason });
    expect(stories.get('US-001')!.status).toBe('ready');
    expect(transitions).toEqual([]);
    await expect(service.move('p1', 'US-002', 'ready')).resolves.toEqual({ ok: true });

    reason = null;
    await expect(service.move('p1', 'US-001', 'in_progress')).resolves.toEqual({ ok: true });
  });
});

describe('US-055 AC-1/AC-3: retry, resume and discard of failed or interrupted runs', () => {
  it('retry and resume put the story back into the queue; discard returns it to Ready', async () => {
    const { service, stories, transitions } = setup([
      story('US-001', 'in_progress', { subState: 'failed' }),
      story('US-002', 'in_progress', { subState: 'interrupted' }),
      story('US-003', 'in_progress', { subState: 'failed' }),
    ]);

    await expect(service.runAction('p1', 'US-001', 'retry')).resolves.toEqual({ ok: true });
    await expect(service.runAction('p1', 'US-002', 'resume')).resolves.toEqual({ ok: true });
    await expect(service.runAction('p1', 'US-003', 'discard')).resolves.toEqual({ ok: true });

    expect(stories.get('US-001')).toMatchObject({ status: 'in_progress', subState: 'queued' });
    expect(stories.get('US-002')).toMatchObject({ status: 'in_progress', subState: 'queued' });
    expect(stories.get('US-003')).toMatchObject({ status: 'ready', subState: 'none' });
    expect(transitions).toEqual([
      ['US-001', 'retryRun'],
      ['US-002', 'resumeRun'],
      ['US-003', 'discardRun'],
    ]);
  });

  it('is refused for stories without a stopped run, and retry/resume need the AI capability', async () => {
    const { service } = setup(
      [story('US-001', 'ready'), story('US-002', 'in_progress', { subState: 'failed' })],
      [],
      () => 'AI functions are disabled.',
    );
    await expect(service.runAction('p1', 'US-001', 'retry')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringMatching(/not allowed/),
    });
    await expect(service.runAction('p1', 'US-404', 'retry')).resolves.toEqual({ ok: false, reason: 'Unknown story US-404.' });
    await expect(service.runAction('p1', 'US-002', 'retry')).resolves.toEqual({ ok: false, reason: 'AI functions are disabled.' });
    await expect(service.runAction('p1', 'US-002', 'discard')).resolves.toEqual({ ok: true });
  });
});

describe('US-039 AC-1/AC-4: epic lanes', () => {
  it('builds one lane per epic in lane order plus No epic, with derived status, progress and colour; cards carry their epic', () => {
    const rows = [
      story('US-001', 'done', { epicId: 'EP-001', size: 'S' }),
      story('US-002', 'in_progress', { epicId: 'EP-001', size: 'L', subState: 'running' }),
      story('US-003', 'backlog', { epicId: 'EP-002' }),
      story('US-004', 'ready', { epicId: null }),
    ];
    const { service } = setup(rows);
    const withEpics = new BoardService({
      ...(service as unknown as { deps: ConstructorParameters<typeof BoardService>[0] }).deps,
      epics: () => [
        { id: 'EP-002', title: 'Profile', laneOrder: 0, reviewOutcome: null },
        { id: 'EP-001', title: 'Login', laneOrder: 1, reviewOutcome: null },
      ],
      merged: () => false,
    });

    const board = withEpics.board('p1');
    expect(board.lanes).toEqual([
      {
        epicId: 'EP-002',
        title: 'Profile',
        status: 'not_started',
        progress: { done: 0, total: 1, doneWeight: 0, totalWeight: 3 },
        colour: 1,
        dependsOn: [],
      },
      {
        epicId: 'EP-001',
        title: 'Login',
        status: 'in_progress',
        progress: { done: 1, total: 2, doneWeight: 2, totalWeight: 7 },
        colour: 0,
        dependsOn: [],
      },
      {
        epicId: null,
        title: 'No epic',
        status: 'not_started',
        progress: { done: 0, total: 1, doneWeight: 0, totalWeight: 3 },
        colour: null,
        dependsOn: [],
      },
    ]);
    expect(board.columns.flatMap((c) => c.cards).map((c) => [c.storyId, c.epicId])).toEqual([
      ['US-003', 'EP-002'],
      ['US-004', null],
      ['US-002', 'EP-001'],
      ['US-001', 'EP-001'],
    ]);
  });

  it('has no lanes without epics', () => {
    expect(setup([story('US-001', 'ready')]).service.board('p1').lanes).toEqual([]);
  });
});

describe('US-065 AC-3 / US-038: moves of one project are serialised', () => {
  it('a repeated move that arrives while the first is being written starts the story only once', async () => {
    const { service, stories, transitions } = setup([story('US-001', 'ready')]);
    const [first, second] = await Promise.all([service.move('p1', 'US-001', 'in_progress'), service.move('p1', 'US-001', 'in_progress')]);
    expect(first).toEqual({ ok: true });
    expect(second).toEqual({ ok: true });
    expect(transitions).toEqual([['US-001', 'startImplementation']]);
    expect(stories.get('US-001')).toMatchObject({ status: 'in_progress', subState: 'queued' });
  });
});

describe('US-086 AC-4: Potentially impacted flags on cards', () => {
  it('cards carry the impact flag of their story', () => {
    const rows = [story('US-001', 'backlog'), story('US-002', 'backlog')];
    const index: BoardIndex = {
      stories: () => rows,
      storyPath: () => undefined,
      setSubState: () => undefined,
      setOrder: () => undefined,
      setAuthorisedAt: () => undefined,
      dependencies: () => [],
    };
    const service = new BoardService({
      index,
      files: () => ({ read: async () => undefined, writeAtomic: async () => '' }),
      reindex: async () => undefined,
      now: () => 't',
      impacts: () => new Map([['US-002', { sourceRef: 'FR-003', reason: 'FR-003 changed after it was approved.' }]]),
    });
    const cards = service.board('p1').columns[0]!.cards;
    expect(cards.find((c) => c.storyId === 'US-002')?.impact).toEqual({
      sourceRef: 'FR-003',
      reason: 'FR-003 changed after it was approved.',
    });
    expect(cards.find((c) => c.storyId === 'US-001')?.impact).toBeNull();
  });
});

describe('US-092: rework stories on the board', () => {
  it('AC-2: the original story stays Done and its card shows the stories reworking it', () => {
    const { service } = setup([
      story('US-008', 'done'),
      story('US-023', 'backlog', { reworks: ['US-008'] }),
      story('US-024', 'ready', { reworks: ['US-008'] }),
    ]);
    const cards = service.board('p1').columns.flatMap((c) => c.cards);
    expect(cards.find((c) => c.storyId === 'US-008')).toMatchObject({ status: 'done', reworkedBy: ['US-023', 'US-024'] });
    expect(cards.find((c) => c.storyId === 'US-023')).toMatchObject({ reworks: ['US-008'], reworkedBy: [] });
  });

  it('AC-4: a rework story moves through the board like any other story', async () => {
    const { service, stories, transitions } = setup([story('US-008', 'done'), story('US-023', 'ready', { reworks: ['US-008'] })]);
    await expect(service.move('p1', 'US-023', 'in_progress')).resolves.toEqual({ ok: true });
    expect(stories.get('US-023')!.status).toBe('in_progress');
    expect(transitions).toEqual([['US-023', 'startImplementation']]);
    expect(stories.get('US-008')!.status).toBe('done');
  });
});

describe('US-101 AC-2: lane headers show derived epic dependencies', () => {
  it('a lane depends on the epics its stories block on (FR-097 acceptance)', () => {
    const rows = [story('US-003', 'done', { epicId: 'EP-001' }), story('US-012', 'backlog', { epicId: 'EP-002' })];
    const index: BoardIndex = {
      stories: () => rows,
      storyPath: () => undefined,
      setSubState: () => undefined,
      setOrder: () => undefined,
      setAuthorisedAt: () => undefined,
      dependencies: () => [{ from: 'US-012', to: 'US-003', type: 'blocking' }],
    };
    const service = new BoardService({
      index,
      files: () => ({ read: async () => undefined, writeAtomic: async () => '' }),
      reindex: async () => undefined,
      now: () => 't',
      onTransition: () => undefined,
      epics: () => [
        { id: 'EP-001', title: 'Accounts', laneOrder: 1, reviewOutcome: null },
        { id: 'EP-002', title: 'Tasks', laneOrder: 2, reviewOutcome: null },
      ],
    });
    expect(service.board('p1').lanes.map((l) => [l.epicId, l.dependsOn])).toEqual([
      ['EP-001', []],
      ['EP-002', ['EP-001']],
      [null, []],
    ]);
  });
});

describe('US-107 AC-1: overlap warnings on the cards', () => {
  it('a card names the other active or unmerged stories changing the same files (FR-070)', () => {
    const rows = [story('US-003', 'in_progress'), story('US-004', 'review'), story('US-005', 'ready')];
    const index: BoardIndex = {
      stories: () => rows,
      storyPath: () => undefined,
      setSubState: () => undefined,
      setOrder: () => undefined,
      setAuthorisedAt: () => undefined,
      dependencies: () => [],
    };
    const service = new BoardService({
      index,
      files: () => ({ read: async () => undefined, writeAtomic: async () => '' }),
      reindex: async () => undefined,
      now: () => 't',
      onTransition: () => undefined,
      overlaps: () =>
        new Map([
          ['US-003', [{ storyId: 'US-004', files: ['src/auth/session.ts'] }]],
          ['US-004', [{ storyId: 'US-003', files: ['src/auth/session.ts'] }]],
        ]),
    });
    const cards = Object.fromEntries(
      service
        .board('p1')
        .columns.flatMap((c) => c.cards)
        .map((c) => [c.storyId, c.overlaps]),
    );
    expect(cards).toEqual({
      'US-003': [{ storyId: 'US-004', files: ['src/auth/session.ts'] }],
      'US-004': [{ storyId: 'US-003', files: ['src/auth/session.ts'] }],
      'US-005': [],
    });
  });
});

describe('US-161 AC-3: the board card counts unconfirmed assumptions', () => {
  it('cards carry the number of unconfirmed assumptions of their story', () => {
    const rows = [story('US-003', 'in_progress'), story('US-004', 'review')];
    const service = new BoardService({
      index: {
        stories: () => rows,
        storyPath: () => undefined,
        setSubState: () => undefined,
        setOrder: () => undefined,
        setAuthorisedAt: () => undefined,
        dependencies: () => [],
      },
      files: () => ({ read: async () => undefined, writeAtomic: async () => '' }),
      reindex: async () => undefined,
      now: () => 't',
      onTransition: () => undefined,
      assumptions: () => new Map([['US-004', 2]]),
    });
    const counts = Object.fromEntries(
      service
        .board('p1')
        .columns.flatMap((c) => c.cards)
        .map((c) => [c.storyId, c.assumptions]),
    );
    expect(counts).toEqual({ 'US-003': 0, 'US-004': 2 });
  });
});

describe('US-164 AC-4: stage commands write status and stage to the story file', () => {
  const stages = defaultPipeline.stages;

  it('Ready → first stage writes `status: in_progress` and `stage: design`, records the authorisation and notifies', async () => {
    const { service, stories, files, transitions } = setup([story('US-001', 'ready')]);
    await expect(service.stage('p1', 'US-001', 'moveToStage', 'human', { stages, targetStageId: 'design' })).resolves.toEqual({ ok: true });
    const file = files.get('spec/04_user_stories/US-001.md')!;
    expect(file).toContain('status: in_progress');
    expect(file).toContain('stage: design');
    expect(file).toContain('# keep');
    expect(stories.get('US-001')).toMatchObject({ subState: 'queued', authorisedAt: '2026-10-15T12:00:00.000Z' });
    expect(transitions).toEqual([['US-001', 'moveToStage']]);
  });

  it('leaving the work stages removes `stage`; a refused move says why and writes nothing', async () => {
    const { service, files } = setup([story('US-001', 'in_progress', { subState: 'running', stageId: 'test' })]);
    const path = 'spec/04_user_stories/US-001.md';
    files.set(path, '---\nid: US-001\nstatus: in_progress\nstage: test\n---\nBody\n');
    await expect(service.stage('p1', 'US-001', 'moveToStage', 'human', { stages, targetStageId: 'build' })).resolves.toEqual({
      ok: false,
      reason: 'Test is still in progress (running).',
    });
    expect(files.get(path)).toContain('stage: test');
    await expect(service.stage('p1', 'US-001', 'completeStage', 'system', { stages })).resolves.toEqual({ ok: true });
    expect(files.get(path)).toContain('status: review');
    expect(files.get(path)).not.toContain('stage:');
  });

  it('a finished non-last stage keeps the file and only records stage_done; unknown stories are refused', async () => {
    const { service, stories, files } = setup([story('US-001', 'in_progress', { subState: 'checking', stageId: 'design' })]);
    const path = 'spec/04_user_stories/US-001.md';
    files.set(path, '---\nid: US-001\nstatus: in_progress\nstage: design\n---\nBody\n');
    await expect(service.stage('p1', 'US-001', 'completeStage', 'system', { stages })).resolves.toEqual({ ok: true });
    expect(stories.get('US-001')!.subState).toBe('stage_done');
    expect(files.get(path)).toContain('stage: design');
    await expect(service.stage('p1', 'US-404', 'backToReady', 'human', { stages })).resolves.toEqual({
      ok: false,
      reason: 'Unknown story US-404.',
    });
  });
});

describe('US-165 AC-3: an invalid pipeline file blocks new stage starts; running stages continue', () => {
  const stages = defaultPipeline.stages;
  const block = 'The pipeline file has 1 problem, so new stage starts are blocked until it is fixed; running stages continue.';

  it('refuses a move to In Progress and a stage command that queues a run, and writes nothing', async () => {
    const { service, files, transitions } = setup(
      [story('US-001', 'ready'), story('US-002', 'in_progress', { subState: 'stage_done', stageId: 'design' })],
      [],
      () => null,
      async () => block,
    );
    await expect(service.move('p1', 'US-001', 'in_progress')).resolves.toEqual({ ok: false, reason: block });
    await expect(service.stage('p1', 'US-001', 'moveToStage', 'human', { stages, targetStageId: 'design' })).resolves.toEqual({
      ok: false,
      reason: block,
    });
    const humanGates = stages.map((s) => ({ ...s, gate: 'human' as const }));
    await expect(service.stage('p1', 'US-002', 'moveToStage', 'human', { stages: humanGates, targetStageId: 'build' })).resolves.toEqual({
      ok: false,
      reason: block,
    });
    expect(files.get('spec/04_user_stories/US-001.md')).toContain('status: ready');
    expect(transitions).toEqual([]);
  });

  it('a running stage still completes and stories can go back to Ready', async () => {
    const { service, stories } = setup(
      [
        story('US-001', 'in_progress', { subState: 'checking', stageId: 'test' }),
        story('US-002', 'in_progress', { subState: 'failed', stageId: 'build' }),
      ],
      [],
      () => null,
      async () => block,
    );
    await expect(service.stage('p1', 'US-001', 'completeStage', 'system', { stages })).resolves.toEqual({ ok: true });
    expect(stories.get('US-001')!.status).toBe('review');
    await expect(service.stage('p1', 'US-002', 'backToReady', 'human', { stages })).resolves.toEqual({ ok: true });
  });
});

describe('US-166 AC-2: leaving Ready starts a pipeline pass; Review or Ready ends it', () => {
  const stages = defaultPipeline.stages;

  it('the first stage starts the pass before the transition is announced', async () => {
    const { service, passes, transitions } = setup([story('US-001', 'ready')]);
    await service.stage('p1', 'US-001', 'moveToStage', 'human', { stages, targetStageId: 'design' });
    expect(passes).toEqual(['start US-001']);
    expect(transitions).toEqual([['US-001', 'moveToStage']]);
  });

  it('completing the last stage ends the pass with review, back to Ready with ready; other commands leave it open', async () => {
    const { service, passes } = setup([
      story('US-001', 'in_progress', { subState: 'checking', stageId: 'test' }),
      story('US-002', 'in_progress', { subState: 'stage_done', stageId: 'design' }),
      story('US-003', 'in_progress', { subState: 'checking', stageId: 'design' }),
    ]);
    await service.stage('p1', 'US-001', 'completeStage', 'system', { stages });
    await service.stage('p1', 'US-002', 'backToReady', 'human', { stages });
    await service.stage('p1', 'US-003', 'completeStage', 'system', { stages });
    expect(passes).toEqual(['end US-001 review', 'end US-002 ready']);
  });
});

describe('US-180 AC-2: board moves of imported stories write the reverse-mapped status, one line at a time', () => {
  const mapping: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: { 'ready for development': { status: 'ready' }, 'in progress': { status: 'in_progress' } },
  };
  const skillFile = (r: BoardStoryRow) =>
    `---\r\nid: ${r.storyId}\r\ntitle: "Story: ${r.storyId}"\r\nstatus: ${r.status}\r\nsize: S # estimate\r\nepic: plattform\r\n---\r\n\r\n## Business Value\r\nstatus: backlog in the body\r\n`;

  it('Backlog → Ready writes `status: ready for development` and changes nothing else (CRLF kept, no kind added)', async () => {
    const { service, files } = setup([story('US-001', 'backlog')], [], () => null, undefined, { mapping, content: skillFile });
    const before = files.get('spec/04_user_stories/US-001.md')!;
    await expect(service.move('p1', 'US-001', 'ready')).resolves.toEqual({ ok: true });
    const after = files.get('spec/04_user_stories/US-001.md')!;
    expect(after).toBe(before.replace('\r\nstatus: backlog\r\nsize', '\r\nstatus: ready for development\r\nsize'));
    expect(after).not.toMatch(/kind:|specforge:/);
  });

  it('Ready → first stage writes the mapped In Progress value and `stage:`; Back to Ready writes the mapped Ready value and drops the stage', async () => {
    const stages = defaultPipeline.stages;
    const { service, files } = setup([story('US-001', 'ready')], [], () => null, undefined, { mapping, content: skillFile });
    const before = files.get('spec/04_user_stories/US-001.md')!;
    await service.stage('p1', 'US-001', 'moveToStage', 'human', { stages, targetStageId: 'design' });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe(
      before
        .replace('\r\nstatus: ready\r\n', '\r\nstatus: in progress\r\n')
        .replace('epic: plattform\r\n---', 'epic: plattform\r\nstage: design\r\n---'),
    );
    await service.stage('p1', 'US-001', 'backToReady', 'human', { stages });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe(
      before.replace('\r\nstatus: ready\r\n', '\r\nstatus: ready for development\r\n'),
    );
  });
});

describe('US-181: the Blocked marker on the board (FR-155)', () => {
  const mapping: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: {
      'to do': { status: 'backlog' },
      blocked: { status: 'backlog', blocked: true },
      'ready for development': { status: 'ready' },
    },
  };
  const imported = (r: BoardStoryRow) => `---\r\nid: ${r.storyId}\r\nstatus: blocked\r\n---\r\n\r\n## Blockers\r\n- legal\r\n`;

  it('AC-2: moving a blocked story to Ready is refused with the reason; the file is unchanged', async () => {
    const { service, files } = setup([story('US-001', 'backlog', { blocked: 'Waiting for legal' })]);
    const before = files.get('spec/04_user_stories/US-001.md');
    await expect(service.move('p1', 'US-001', 'ready')).resolves.toEqual({
      ok: false,
      reason: 'Blocked: Waiting for legal. Clear the Blocked marker before moving it to Ready.',
    });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe(before);
  });

  it('AC-1/AC-4: cards carry the marker, independent of dependency badges', () => {
    const { service } = setup(
      [story('US-001', 'backlog', { blocked: 'legal' }), story('US-002', 'backlog')],
      [{ from: 'US-002', to: 'US-001', type: 'blocking', rationale: null }],
    );
    const cards = service.board('p1').columns[0]!.cards;
    expect(cards.map((c) => [c.storyId, c.blocked, c.dependsOn])).toEqual([
      ['US-001', 'legal', []],
      ['US-002', null, ['US-001']],
    ]);
  });

  it('AC-3: Clear blocked on an imported file writes the reverse-mapped Backlog value (one line); then Ready is allowed', async () => {
    const { service, files, stories } = setup([story('US-001', 'backlog', { blocked: 'legal' })], [], () => null, undefined, {
      mapping,
      content: imported,
    });
    const before = files.get('spec/04_user_stories/US-001.md')!;
    await expect(service.clearBlocked('p1', 'US-001')).resolves.toEqual({ ok: true });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe(before.replace('status: blocked', 'status: to do'));
    expect(stories.get('US-001')!.blocked).toBeUndefined();
    await expect(service.move('p1', 'US-001', 'ready')).resolves.toEqual({ ok: true });
    expect(files.get('spec/04_user_stories/US-001.md')).toContain('status: ready for development\r\n');
  });

  it('AC-3/AC-5: in the own format Mark as blocked writes `blocked: "reason"` and Clear blocked removes it', async () => {
    const { service, files, stories } = setup([story('US-001', 'backlog')], [], () => null, undefined, {
      content: (r) => `---\nkind: story\nid: ${r.storyId}\nstatus: backlog\n# keep\n---\nBody\n`,
    });
    const before = files.get('spec/04_user_stories/US-001.md')!;
    await expect(service.markBlocked('p1', 'US-001', 'Waiting for the API contract')).resolves.toEqual({ ok: true });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe(before.replace('# keep\n', '# keep\nblocked: Waiting for the API contract\n'));
    expect(stories.get('US-001')!.blocked).toBe('Waiting for the API contract');
    await service.clearBlocked('p1', 'US-001');
    expect(files.get('spec/04_user_stories/US-001.md')).toBe(before);
  });

  it('refuses the marker outside Backlog, an empty reason, and clearing a story that is not blocked', async () => {
    const { service } = setup([story('US-001', 'ready'), story('US-002', 'backlog')]);
    await expect(service.markBlocked('p1', 'US-001', 'x')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('Backlog'),
    });
    await expect(service.markBlocked('p1', 'US-002', '  ')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('reason'),
    });
    await expect(service.clearBlocked('p1', 'US-002')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('not blocked'),
    });
    await expect(service.clearBlocked('p1', 'US-404')).resolves.toMatchObject({ ok: false });
  });

  it('Mark as blocked on an imported file uses the mapped Blocked value; a mapping without one refuses', async () => {
    const { service, files } = setup([story('US-001', 'backlog')], [], () => null, undefined, {
      mapping,
      content: (r) => `---\nid: ${r.storyId}\nstatus: to do\n---\n`,
    });
    await expect(service.markBlocked('p1', 'US-001', 'legal')).resolves.toEqual({ ok: true });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe('---\nid: US-001\nstatus: blocked\n---\n');
    const other = setup([story('US-001', 'backlog')], [], () => null, undefined, {
      mapping: { ...mapping, storyStatus: { 'to do': { status: 'backlog' } } },
      content: (r) => `---\nid: ${r.storyId}\nstatus: to do\n---\n`,
    });
    await expect(other.service.markBlocked('p1', 'US-001', 'legal')).resolves.toMatchObject({
      ok: false,
      reason: expect.stringContaining('no Blocked status'),
    });
  });
});

describe('US-187 (FR-162): Clear blocked can remove the Blockers section', () => {
  const mapping: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: { 'to do': { status: 'backlog' }, blocked: { status: 'backlog', blocked: true } },
  };
  const imported = (r: BoardStoryRow) =>
    `---\r\nid: ${r.storyId}\r\nstatus: blocked\r\n---\r\n\r\n## Blockers\r\n- ADR-001 offen\r\n\r\n## Notes\r\nKeep.\r\n`;
  const blocked = () =>
    setup([story('US-001', 'backlog', { blocked: 'ADR-001 offen' })], [], () => null, undefined, { mapping, content: imported });

  it('AC-1: blockerSection returns the heading and text of the section; null in the own format', async () => {
    const { service } = blocked();
    await expect(service.blockerSection('p1', 'US-001')).resolves.toEqual({ heading: 'Blockers', text: '- ADR-001 offen' });
    const own = setup([story('US-001', 'backlog', { blocked: 'x' })], [], () => null, undefined, {
      content: (r) => `---\nkind: story\nid: ${r.storyId}\nstatus: backlog\nblocked: x\n---\nBody\n`,
    });
    await expect(own.service.blockerSection('p1', 'US-001')).resolves.toBeNull();
    await expect(own.service.blockerSection('p1', 'US-404')).resolves.toBeNull();
  });

  it('AC-2: with removeSection the status line changes and the section is removed; nothing else', async () => {
    const { service, files } = blocked();
    await expect(service.clearBlocked('p1', 'US-001', { removeSection: true })).resolves.toEqual({ ok: true });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe('---\r\nid: US-001\r\nstatus: to do\r\n---\r\n\r\n## Notes\r\nKeep.\r\n');
  });

  it('AC-3: without it only the status line changes', async () => {
    const { service, files } = blocked();
    const before = files.get('spec/04_user_stories/US-001.md')!;
    await service.clearBlocked('p1', 'US-001', { removeSection: false });
    expect(files.get('spec/04_user_stories/US-001.md')).toBe(before.replace('status: blocked', 'status: to do'));
  });
});

describe('US-183 AC-1: swimlanes by epic name (FR-158)', () => {
  it('stories with an epic name get lanes named after it (after the epic lanes, before No epic); cards carry the name', () => {
    const rows = [
      story('US-001', 'done', { epicId: null, epicName: 'Plattform', size: 'S' }),
      story('US-002', 'backlog', { epicId: null, epicName: 'Audit' }),
      story('US-003', 'ready', { epicId: 'EP-001' }),
      story('US-004', 'ready', { epicId: null }),
      story('US-005', 'ready', { epicId: 'EP-001', epicName: 'Login' }),
    ];
    const { service } = setup(rows);
    const named = new BoardService({
      ...(service as unknown as { deps: ConstructorParameters<typeof BoardService>[0] }).deps,
      epics: () => [{ id: 'EP-001', title: 'Login', laneOrder: 0, reviewOutcome: null }],
    });
    const board = named.board('p1');
    expect(board.lanes.map((l) => [l.epicId, l.title, l.named ?? false, l.progress.total])).toEqual([
      ['EP-001', 'Login', false, 2],
      ['Audit', 'Audit', true, 1],
      ['Plattform', 'Plattform', true, 1],
      [null, 'No epic', false, 1],
    ]);
    expect(board.lanes.find((l) => l.epicId === 'Plattform')).toMatchObject({ status: 'ready_for_review', colour: expect.any(Number) });
    const cards = new Map(board.columns.flatMap((c) => c.cards).map((c) => [c.storyId, c.epicId]));
    expect(cards.get('US-001')).toBe('Plattform');
    expect(cards.get('US-005')).toBe('EP-001');
    expect(cards.get('US-004')).toBeNull();
  });

  it('without epic files, epic names alone still make lanes', () => {
    const { service } = setup([story('US-001', 'ready', { epicId: null, epicName: 'Plattform' })]);
    expect(service.board('p1').lanes.map((l) => l.title)).toEqual(['Plattform', 'No epic']);
  });
});

describe('US-192 (FR-165): Clear blocked in a vocabulary without a Backlog value', () => {
  const pmd: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: { blocked: { status: 'backlog', blocked: true }, 'ready for development': { status: 'ready' } },
  };
  const imported = (r: BoardStoryRow) => `---\r\nid: ${r.storyId}\r\nstatus: blocked\r\n---\r\n\r\n## Blockers\r\n- ADR-001 offen\r\n`;
  const blocked = (mapping: SpecMapping, overrides: Partial<BoardStoryRow> = {}, more: BoardStoryRow[] = []) =>
    setup([story('US-003', 'backlog', { blocked: 'ADR-001 offen', ...overrides }), ...more], [], () => null, undefined, {
      mapping,
      content: imported,
    });

  it('AC-1: clearOptions asks *Then* with the Backlog and Ready values when the project owns no Backlog value', async () => {
    await expect(blocked(pmd).service.clearOptions('p1', 'US-003')).resolves.toEqual({
      section: { heading: 'Blockers', text: '- ADR-001 offen' },
      askThen: { backlog: 'backlog', ready: 'ready for development' },
    });
  });

  it('AC-4: an own Backlog value (mapping entry or an unblocked Backlog story) needs no question', async () => {
    const withWord = { ...pmd, storyStatus: { ...pmd.storyStatus, 'to do': { status: 'backlog' as const } } };
    expect((await blocked(withWord).service.clearOptions('p1', 'US-003')).askThen).toBeNull();
    expect((await blocked(pmd, {}, [story('US-009', 'backlog')]).service.clearOptions('p1', 'US-003')).askThen).toBeNull();
  });

  it('AC-2: then ready writes the Ready value in the same write as the section removal', async () => {
    const { service, files } = blocked(pmd);
    await expect(service.clearBlocked('p1', 'US-003', { removeSection: true, then: 'ready' })).resolves.toEqual({ ok: true });
    expect(files.get('spec/04_user_stories/US-003.md')).toBe('---\r\nid: US-003\r\nstatus: ready for development\r\n---\r\n');
  });

  it('AC-2: an unapproved story is refused and the file stays unchanged; AC-3: keep writes the Backlog value', async () => {
    const draft = blocked(pmd, { approval: 'draft' });
    const before = draft.files.get('spec/04_user_stories/US-003.md');
    const refused = await draft.service.clearBlocked('p1', 'US-003', { then: 'ready' });
    expect(refused.ok).toBe(false);
    expect(draft.files.get('spec/04_user_stories/US-003.md')).toBe(before);
    const keep = blocked(pmd);
    await keep.service.clearBlocked('p1', 'US-003', {});
    expect(keep.files.get('spec/04_user_stories/US-003.md')).toContain('status: backlog\r\n');
  });
});

describe('US-194 (FR-167): index files follow the status writes of imported stories', () => {
  const pmd: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: {
      'to do': { status: 'backlog' },
      blocked: { status: 'backlog', blocked: true },
      'ready for development': { status: 'ready' },
    },
  };
  const backlogMd = [
    '| Status | Count |',
    '|---|---|',
    '| to do | 1 |',
    '| blocked | 1 |',
    '| ready for development | 0 |',
    '| **Total** | **2** |',
    '',
    '| ID | Title | Status |',
    '|---|---|---|',
    '| US-003 | Modules | blocked |',
    '| US-004 | Docs | to do |',
    '',
  ].join('\r\n');
  const supporting = { 'spec/04_user_stories/backlog.md': backlogMd, 'spec/README.md': '# Spec\r\n\r\nUS-003 and US-004.\r\n' };
  const imported = (r: BoardStoryRow) =>
    `---\r\nid: ${r.storyId}\r\nstatus: ${r.storyId === 'US-003' ? 'blocked' : 'to do'}\r\n---\r\nBody\r\n`;
  const project = (content = imported) =>
    setup([story('US-003', 'backlog', { blocked: '' }), story('US-004', 'backlog')], [], () => null, undefined, {
      mapping: pmd,
      content,
      supporting,
    });

  it('AC-1/AC-2: a move updates the row and the counts; AC-3: other supporting files are not written', async () => {
    const { service, files, writes } = project();
    await expect(service.move('p1', 'US-004', 'ready')).resolves.toEqual({ ok: true });
    const lines = files.get('spec/04_user_stories/backlog.md')!.split('\r\n');
    expect(lines).toContain('| US-004 | Docs | ready for development |');
    expect(lines).toContain('| to do | 0 |');
    expect(lines).toContain('| ready for development | 1 |');
    expect(writes).toEqual(['spec/04_user_stories/US-004.md', 'spec/04_user_stories/backlog.md']);
  });

  it('AC-1: Clear blocked (and Mark as blocked) update the index too', async () => {
    const { service, files } = project();
    await service.clearBlocked('p1', 'US-003', {});
    expect(files.get('spec/04_user_stories/backlog.md')).toContain('| US-003 | Modules | to do |');
    expect(files.get('spec/04_user_stories/backlog.md')).toContain('| blocked | 0 |\r\n');
    await service.markBlocked('p1', 'US-004', 'Waiting for legal');
    expect(files.get('spec/04_user_stories/backlog.md')).toContain('| US-004 | Docs | blocked |');
  });

  it("AC-4: stories in SpecForge's own format never touch supporting files", async () => {
    const { service, writes } = project((r) => `---\nkind: story\nid: ${r.storyId}\nstatus: backlog\n---\nBody\n`);
    await service.move('p1', 'US-004', 'ready');
    expect(writes).toEqual(['spec/04_user_stories/US-004.md']);
  });
});

describe('US-196 (FR-169, D46): stories waiting only for dependencies do not count as an own Backlog value', () => {
  const pmd: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: { blocked: { status: 'backlog', blocked: true }, 'ready for development': { status: 'ready' } },
  };
  const imported = (r: BoardStoryRow) => `---\r\nid: ${r.storyId}\r\nstatus: ${r.statusValue ?? r.status}\r\n---\r\n`;
  const options = (rows: BoardStoryRow[]) =>
    setup([story('US-003', 'backlog', { blocked: 'ADR-001 offen', statusValue: 'blocked' }), ...rows], [], () => null, undefined, {
      mapping: pmd,
      content: imported,
    }).service.clearOptions('p1', 'US-003');

  it('AC-1: a dependency wait (file value blocked, no marker) still asks *Then*', async () => {
    expect((await options([story('US-018', 'backlog', { statusValue: 'blocked' })])).askThen).toEqual({
      backlog: 'backlog',
      ready: 'ready for development',
    });
  });

  it('AC-2: a story whose file holds an unblocked Backlog value still counts', async () => {
    expect((await options([story('US-018', 'backlog', { statusValue: 'blocked' }), story('US-009', 'backlog')])).askThen).toBeNull();
  });
});

describe('US-198 (FR-171, D46): count rows of SpecForge’s own words go when they drop to 0', () => {
  const pmd: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: { blocked: { status: 'backlog', blocked: true }, 'ready for development': { status: 'ready' } },
  };
  const backlogMd = [
    '| Status | Count |',
    '|---|---|',
    '| blocked | 1 |',
    '| ready for development | 0 |',
    '| backlog | 1 |',
    '| **Total** | **2** |',
    '',
    '| ID | Title | Status |',
    '|---|---|---|',
    '| US-003 | Modules | blocked |',
    '| US-004 | Docs | backlog |',
    '',
  ].join('\r\n');

  it('AC-1: the fallback row is removed, the project’s own rows stay', async () => {
    const { service, files } = setup([story('US-003', 'backlog', { blocked: '' }), story('US-004', 'backlog')], [], () => null, undefined, {
      mapping: pmd,
      content: (r) => `---\r\nid: ${r.storyId}\r\nstatus: ${r.storyId === 'US-003' ? 'blocked' : 'backlog'}\r\n---\r\n`,
      supporting: { 'spec/04_user_stories/backlog.md': backlogMd },
    });
    await expect(service.move('p1', 'US-004', 'ready')).resolves.toEqual({ ok: true });
    const md = files.get('spec/04_user_stories/backlog.md')!;
    expect(md).not.toContain('| backlog |');
    expect(md).toContain('| ready for development | 1 |\r\n| **Total** | **2** |');
    expect(md).toContain('| US-004 | Docs | ready for development |');
  });
});

describe('US-201 (FR-174, D47): Move to Ready offers to remove a settled Blockers section', () => {
  const pmd: SpecMapping = {
    ...STANDARD_MAPPING,
    storyStatus: { blocked: { status: 'backlog', blocked: true }, 'ready for development': { status: 'ready' } },
  };
  const file = (r: BoardStoryRow) =>
    r.storyId === 'US-018'
      ? '---\r\nid: US-018\r\nstatus: blocked\r\n---\r\n\r\n## Dependencies\r\n- US-017\r\n\r\n## Blockers\r\n- US-017 ist noch nicht `done`.\r\n\r\n## Notes\r\nKeep.\r\n'
      : `---\r\nid: ${r.storyId}\r\nstatus: ${r.status}\r\n---\r\n`;
  const project = (predecessor: BoardStatus = 'done', content = file) =>
    setup(
      [story('US-017', predecessor), story('US-018', 'backlog', { statusValue: 'blocked' })],
      [{ from: 'US-018', to: 'US-017', type: 'blocking' }],
      () => null,
      undefined,
      { mapping: pmd, content },
    );

  it('AC-1: moveOptions names the section and the Done stories it waited for', async () => {
    await expect(project().service.moveOptions('p1', 'US-018')).resolves.toEqual({
      staleBlockers: { heading: 'Blockers', text: '- US-017 ist noch nicht `done`.', waitsFor: ['US-017'] },
    });
  });

  it('AC-2: a predecessor not yet Done, a Blocked marker or SpecForge’s own format → no offer', async () => {
    expect((await project('review').service.moveOptions('p1', 'US-018')).staleBlockers).toBeNull();
    const marked = setup([story('US-017', 'done'), story('US-018', 'backlog', { blocked: 'x' })], [], () => null, undefined, {
      mapping: pmd,
      content: file,
    });
    expect((await marked.service.moveOptions('p1', 'US-018')).staleBlockers).toBeNull();
    const own = project('done', (r) => `---\nkind: story\nid: ${r.storyId}\nstatus: backlog\n---\n## Blockers\n- US-017 open\n`);
    expect((await own.service.moveOptions('p1', 'US-018')).staleBlockers).toBeNull();
  });

  it('AC-3: move with removeBlockerSection writes the Ready value and drops the section in one write; without it the section stays', async () => {
    const { service, files, writes } = project();
    await expect(service.move('p1', 'US-018', 'ready', null, { removeBlockerSection: true })).resolves.toEqual({ ok: true });
    expect(files.get('spec/04_user_stories/US-018.md')).toBe(
      '---\r\nid: US-018\r\nstatus: ready for development\r\n---\r\n\r\n## Dependencies\r\n- US-017\r\n\r\n## Notes\r\nKeep.\r\n',
    );
    expect(writes).toEqual(['spec/04_user_stories/US-018.md']);
    const kept = project();
    await kept.service.move('p1', 'US-018', 'ready', null);
    expect(kept.files.get('spec/04_user_stories/US-018.md')).toContain('## Blockers');
  });
});

describe('US-209 AC-3: superseded stories are off the board and cannot move', () => {
  it('leaves a split story out of the columns and refuses to move it', async () => {
    const { service } = setup([story('US-010', 'ready', { supersededBy: ['US-012', 'US-013'] }), story('US-012', 'backlog')]);
    expect(service.board('p1').columns.flatMap((c) => c.cards.map((k) => k.storyId))).toEqual(['US-012']);
    await expect(service.move('p1', 'US-010', 'in_progress')).resolves.toEqual({
      ok: false,
      reason: 'US-010 was split into US-012, US-013 — work on the new stories.',
    });
  });
});
