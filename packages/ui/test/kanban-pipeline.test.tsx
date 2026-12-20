// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-168: board columns from the pipeline (FR-143) — one column per stage, gate icons, drag feedback with reasons,
// keyboard moves to allowed targets only, collapsed narrow columns.
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { KanbanArea } from '../src/board/KanbanArea.js';
import {
  COLUMN_MIN_WIDTH,
  COLUMN_STRIP_WIDTH,
  KanbanBoard,
  collapsedColumns,
  resolveDrop,
  type BoardData,
} from '../src/board/KanbanBoard.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Card = BoardData['columns'][number]['cards'][number];
const stages = [
  { id: 'design', name: 'Design', gate: 'human' as const },
  { id: 'build', name: 'Build', gate: 'auto' as const },
  { id: 'test', name: 'Test', gate: 'auto' as const },
];
const allowedFromReady = {
  backlog: null,
  ready: null,
  design: null,
  build: 'Stories start in Design, the first stage.',
  test: 'Stories start in Design, the first stage.',
  review: 'Moving a story from ready to review is not allowed.',
  done: 'Moving a story from ready to done is not allowed.',
};
const card = (storyId: string, status: Card['status'], overrides: Partial<Card> = {}): Card => ({
  storyId,
  title: `Story ${storyId}`,
  size: 'M',
  approval: 'approved',
  status,
  subState: status === 'in_progress' ? 'running' : 'none',
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  dependsOn: [],
  related: [],
  ...overrides,
});
const inStage = (storyId: string, stageId: string, seq: number, overrides: Partial<Card> = {}) =>
  card(storyId, 'in_progress', {
    stage: {
      id: stageId,
      name: stageId[0]!.toUpperCase() + stageId.slice(1),
      seq,
      total: 3,
      moveTo: null,
      continueAnyway: false,
      backToReady: false,
    },
    ...overrides,
  });

const board: BoardData = {
  columns: [
    { status: 'backlog', cards: [] },
    { status: 'ready', cards: [card('US-001', 'ready', { targets: allowedFromReady })] },
    {
      status: 'in_progress',
      cards: [
        inStage('US-002', 'design', 1),
        inStage('US-003', 'build', 2, { subState: 'awaiting_answer' }),
        inStage('US-004', 'build', 2),
      ],
    },
    { status: 'review', cards: [] },
    { status: 'done', cards: [] },
  ],
  stages,
  queue: [],
  slots: { active: 2, limit: 3 },
};

describe('US-168 AC-1: one column per pipeline state', () => {
  it('renders Backlog, Ready, the stages in order, Review and Done with counts and gate hints', () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} />);
    expect(screen.getAllByRole('region').map((c) => c.getAttribute('aria-label'))).toEqual([
      'Backlog (0)',
      'Ready (1)',
      'Design (1)',
      'Build (2)',
      'Test (0)',
      'Review (0)',
      'Done (0)',
    ]);
    expect(within(screen.getByRole('region', { name: 'Design (1)' })).getByLabelText('You move stories here')).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Build (2)' })).getByLabelText('Stories move here automatically after Design'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Build (2)' })).getByRole('article', { name: 'US-003 Story US-003' }),
    ).toBeInTheDocument();
  });

  it('the Classic pipeline keeps the single In Progress column', () => {
    render(<KanbanBoard board={{ ...board, stages: [{ id: 'in_progress', name: 'In Progress', gate: 'human' }] }} onMove={vi.fn()} />);
    expect(screen.getAllByRole('region').map((c) => c.getAttribute('aria-label'))).toEqual([
      'Backlog (0)',
      'Ready (1)',
      'In Progress (3)',
      'Review (0)',
      'Done (0)',
    ]);
  });

  it('a drop on a stage column moves the story to that stage', () => {
    expect(resolveDrop(board, 'US-001', 'column:design')).toEqual({ to: 'in_progress', stageId: 'design', beforeStoryId: null });
    expect(resolveDrop(board, 'US-001', 'column:review')).toEqual({ to: 'review', beforeStoryId: null });
    expect(resolveDrop(board, 'US-001', 'US-002')).toEqual({ to: 'in_progress', stageId: 'design', beforeStoryId: 'US-002' });
  });
});

describe('US-168 AC-2: card details', () => {
  it('shows Stage n of m as text and a segmented bar for screen readers and sighted users alike', () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} />);
    const article = screen.getByRole('article', { name: 'US-003 Story US-003' });
    expect(within(article).getByText('Stage 2 of 3 · Build')).toBeInTheDocument();
    expect(within(article).getByText('Awaiting answer')).toBeInTheDocument();
    expect(article.querySelectorAll('.stage-bar-segment-done')).toHaveLength(2);
  });
});

describe('US-168 AC-3: drag feedback', () => {
  it('highlights allowed targets and explains disallowed ones while a card is dragged', async () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} />);
    const handle = screen.getByRole('button', { name: 'Drag US-001' });
    handle.focus();
    fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
    const design = await screen.findByRole('region', { name: 'Design (1)' });
    expect(design).toHaveClass('column-allowed');
    const build = screen.getByRole('region', { name: 'Build (2)' });
    expect(build).toHaveClass('column-disallowed');
    expect(within(build).getByText('Stories start in Design, the first stage.')).toBeInTheDocument();
    expect(build).toHaveAttribute('title', 'Stories start in Design, the first stage.');
    fireEvent.keyDown(handle, { key: 'Escape', code: 'Escape' });
    expect(await screen.findByRole('region', { name: 'Build (2)' })).not.toHaveClass('column-disallowed');
  });
});

describe('US-168 AC-4: keyboard moves and narrow columns', () => {
  it('the Move to list offers only allowed targets; a stage target moves to that stage', async () => {
    const onMove = vi.fn(async () => ({ ok: true as const }));
    render(<KanbanBoard board={board} onMove={onMove} />);
    const select = screen.getByRole('combobox', { name: 'Move US-001 to' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Move to…', 'Backlog', 'Design']);
    await userEvent.selectOptions(select, 'design');
    expect(onMove).toHaveBeenCalledWith('US-001', 'in_progress', null, 'design');
  });

  it('collapses the emptiest columns that do not fit, never the expanded ones', () => {
    const columns = [
      { id: 'backlog', count: 3 },
      { id: 'ready', count: 0 },
      { id: 'design', count: 1 },
      { id: 'build', count: 0 },
      { id: 'review', count: 2 },
    ];
    expect(collapsedColumns(columns, 5 * COLUMN_MIN_WIDTH, new Set())).toEqual(new Set());
    // Room for three full columns besides the 40 px strips.
    expect(collapsedColumns(columns, 3 * COLUMN_MIN_WIDTH + 2 * COLUMN_STRIP_WIDTH, new Set())).toEqual(new Set(['ready', 'build']));
    expect(collapsedColumns(columns, 3 * COLUMN_MIN_WIDTH + 2 * COLUMN_STRIP_WIDTH, new Set(['ready']))).toEqual(
      new Set(['build', 'design']),
    );
  });

  it('a collapsed column is a strip with name and count that expands on click', async () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} width={4 * COLUMN_MIN_WIDTH + 3 * COLUMN_STRIP_WIDTH} />);
    const strip = screen.getByRole('button', { name: 'Expand Test (0)' });
    expect(screen.getByRole('button', { name: 'Expand Backlog (0)' })).toBeInTheDocument();
    await userEvent.click(strip);
    expect(screen.getByRole('region', { name: 'Test (0)' })).toBeInTheDocument();
  });
});

describe('US-168 AC-1: the board follows pipeline changes', () => {
  it('re-reads the board on pipeline.changed', async () => {
    let current: BoardData = { ...board, stages: [{ id: 'in_progress', name: 'In Progress', gate: 'human' }] };
    const { session, server } = await fakeCoreWithEvents({ 'board.get': async () => current });
    render(<KanbanArea session={session} projectId="p1" onChanged={() => undefined} />);
    expect(await screen.findByRole('region', { name: 'In Progress (3)' })).toBeInTheDocument();
    current = board;
    act(() => server.emit('pipeline.changed', { projectId: 'p1' }));
    expect(await screen.findByRole('region', { name: 'Build (2)' })).toBeInTheDocument();
  });
});

describe('US-171 AC-1: the stage timeline in the story drawer', () => {
  it('a story in a stage shows the compact timeline and the waiting human-gate action', async () => {
    const user = userEvent.setup();
    const onStageAction = vi.fn(async () => ({ ok: true as const }));
    const renderTimeline = vi.fn((c: Card) => <p>Timeline of {c.storyId}</p>);
    const waiting = inStage('US-002', 'design', 1, {
      subState: 'stage_done',
      stage: {
        id: 'design',
        name: 'Design',
        seq: 1,
        total: 3,
        moveTo: { id: 'build', name: 'Build' },
        continueAnyway: false,
        backToReady: true,
      },
    });
    const withWaiting: BoardData = {
      ...board,
      columns: board.columns.map((c) => (c.status === 'in_progress' ? { ...c, cards: [waiting] } : c)),
    };
    render(<KanbanBoard board={withWaiting} onMove={vi.fn()} onStageAction={onStageAction} renderTimeline={renderTimeline} />);
    await user.click(screen.getByRole('button', { name: 'Open US-002' }));
    const drawer = await screen.findByRole('dialog', { name: /US-002/ });
    await user.click(within(drawer).getByRole('tab', { name: 'Activity' }));
    expect(within(drawer).getByText('Timeline of US-002')).toBeInTheDocument();
    await user.click(within(drawer).getByRole('button', { name: 'Move to Build' }));
    expect(onStageAction).toHaveBeenCalledWith('US-002', { kind: 'moveTo', stageId: 'build' });
  });

  it('stories outside a stage show no drawer timeline', async () => {
    const user = userEvent.setup();
    const renderTimeline = vi.fn(() => <p>Timeline</p>);
    render(<KanbanBoard board={board} onMove={vi.fn()} renderTimeline={renderTimeline} />);
    await user.click(screen.getByRole('button', { name: 'Open US-001' }));
    await screen.findByRole('dialog', { name: /US-001/ });
    expect(screen.queryByText('Timeline')).toBeNull();
  });
});
