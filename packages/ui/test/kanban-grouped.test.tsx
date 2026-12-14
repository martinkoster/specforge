// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-169: grouped board view for long pipelines (FR-143, ui_design_concept.md §8) — more than five work stages can be
// shown as one In Progress column with stage chips, a chip filter and a drop menu for the stage.
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { KanbanArea } from '../src/board/KanbanArea.js';
import { KanbanBoard, StageDropMenu, canGroup, resolveDrop, viewColumns, type BoardData } from '../src/board/KanbanBoard.js';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Card = BoardData['columns'][number]['cards'][number];
const names = ['Design', 'Build', 'Test', 'Docs', 'Security', 'Release'];
const stages = names.map((name, i) => ({ id: name.toLowerCase(), name, gate: i === 0 ? ('human' as const) : ('auto' as const) }));
const startsInDesign = 'Stories start in Design, the first stage.';
const targetsFromReady = {
  backlog: null,
  ready: null,
  ...Object.fromEntries(stages.map((s) => [s.id, s.id === 'design' ? null : startsInDesign])),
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
const inStage = (storyId: string, stageId: string) => {
  const seq = stages.findIndex((s) => s.id === stageId) + 1;
  return card(storyId, 'in_progress', {
    stage: { id: stageId, name: stages[seq - 1]!.name, seq, total: stages.length, moveTo: null, continueAnyway: false, backToReady: false },
  });
};

const board: BoardData = {
  columns: [
    { status: 'backlog', cards: [] },
    { status: 'ready', cards: [card('US-001', 'ready', { targets: targetsFromReady })] },
    { status: 'in_progress', cards: [inStage('US-002', 'design'), inStage('US-003', 'build'), inStage('US-004', 'build')] },
    { status: 'review', cards: [] },
    { status: 'done', cards: [] },
  ],
  stages,
  queue: [],
  slots: { active: 3, limit: 3 },
};

describe('US-169 AC-1: one In Progress column with stage chips', () => {
  it('groups only pipelines with more than five work stages', () => {
    expect(canGroup(board)).toBe(true);
    expect(canGroup({ ...board, stages: stages.slice(0, 5) })).toBe(false);
    expect(canGroup({ ...board, stages: [{ id: 'in_progress', name: 'In Progress', gate: 'human' }] })).toBe(false);
    expect(viewColumns(board, { grouped: true }).map((c) => c.id)).toEqual(['backlog', 'ready', 'in_progress', 'review', 'done']);
    // A short pipeline keeps its stage columns even when grouping was chosen.
    expect(viewColumns({ ...board, stages: stages.slice(0, 5) }, { grouped: true }).map((c) => c.id)).toContain('design');
  });

  it('a five-column board (Classic or grouped) keeps every column in a 1000 px wide board area', () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} grouped width={1000} />);
    expect(screen.queryAllByRole('button', { name: /^Expand / })).toHaveLength(0);
    expect(screen.getAllByRole('region')).toHaveLength(5);
  });

  it('renders the grouped column; every card shows its stage as a chip', () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} grouped />);
    expect(screen.getAllByRole('region').map((c) => c.getAttribute('aria-label'))).toEqual([
      'Backlog (0)',
      'Ready (1)',
      'In Progress (3)',
      'Review (0)',
      'Done (0)',
    ]);
    const article = screen.getByRole('article', { name: 'US-003 Story US-003' });
    expect(within(article).getByText('Build', { selector: '.stage-chip' })).toBeInTheDocument();
    // The stage columns view has no chips (the column names the stage).
    cleanupChecked();
    render(<KanbanBoard board={board} onMove={vi.fn()} />);
    expect(document.querySelector('.stage-chip')).toBeNull();
  });
});

describe('US-169 AC-2: remembered toggle and chip filter', () => {
  it('filters the column by a stage chip with counts; clicking it again shows every stage', async () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} grouped />);
    const filter = screen.getByRole('group', { name: 'Stage filter' });
    expect(within(filter).getByRole('button', { name: 'Build (2)' })).toHaveAttribute('aria-pressed', 'false');
    expect(within(filter).getByRole('button', { name: 'Release (0)' })).toBeInTheDocument();
    await userEvent.click(within(filter).getByRole('button', { name: 'Build (2)' }));
    const column = screen.getByRole('region', { name: 'In Progress (3)' });
    expect(
      within(column)
        .getAllByRole('article')
        .map((a) => a.getAttribute('aria-label')),
    ).toEqual(['US-003 Story US-003', 'US-004 Story US-004']);
    expect(within(filter).getByRole('button', { name: 'Build (2)' })).toHaveAttribute('aria-pressed', 'true');
    await userEvent.click(within(filter).getByRole('button', { name: 'Build (2)' }));
    expect(within(column).getAllByRole('article')).toHaveLength(3);
  });

  it('the Stages / Grouped toggle appears for long pipelines and is remembered per project', async () => {
    const { session } = await fakeCoreWithEvents({ 'board.get': async () => board });
    const { unmount } = render(<KanbanArea session={session} projectId="p1" onChanged={() => undefined} />);
    const toggle = await screen.findByRole('radiogroup', { name: 'Stage view' });
    expect(within(toggle).getByRole('radio', { name: 'Stages' })).toBeChecked();
    await userEvent.click(within(toggle).getByRole('radio', { name: 'Grouped' }));
    expect(await screen.findByRole('region', { name: 'In Progress (3)' })).toBeInTheDocument();
    unmount();

    render(<KanbanArea session={session} projectId="p1" onChanged={() => undefined} />);
    expect(await screen.findByRole('region', { name: 'In Progress (3)' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Grouped' })).toBeChecked();
    cleanupChecked();

    render(<KanbanArea session={session} projectId="p2" onChanged={() => undefined} />);
    expect(await screen.findByRole('region', { name: 'Design (1)' })).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Stages' })).toBeChecked();
  });

  it('no toggle for pipelines with five or fewer stages', async () => {
    const { session } = await fakeCoreWithEvents({ 'board.get': async () => ({ ...board, stages: stages.slice(0, 5) }) });
    render(<KanbanArea session={session} projectId="p1" onChanged={() => undefined} />);
    await screen.findByRole('region', { name: /^Design/ });
    expect(screen.queryByRole('radiogroup', { name: 'Stage view' })).toBeNull();
  });
});

describe('US-169 AC-3: drop menu for the stage', () => {
  it('a drop from outside on the grouped column asks for the stage; a reorder inside keeps the stage', () => {
    expect(resolveDrop(board, 'US-001', 'column:in_progress', { grouped: true })).toEqual({
      to: 'in_progress',
      beforeStoryId: null,
      chooseStage: true,
    });
    expect(resolveDrop(board, 'US-001', 'US-003', { grouped: true })).toEqual({
      to: 'in_progress',
      beforeStoryId: 'US-003',
      chooseStage: true,
    });
    expect(resolveDrop(board, 'US-004', 'US-003', { grouped: true })).toEqual({ to: 'in_progress', beforeStoryId: 'US-003' });
  });

  it('the menu offers the allowed stages and explains the others', async () => {
    const onChoose = vi.fn();
    const onCancel = vi.fn();
    render(<StageDropMenu card={board.columns[1]!.cards[0]!} stages={stages} onChoose={onChoose} onCancel={onCancel} />);
    const menu = screen.getByRole('menu', { name: 'Stage for US-001' });
    expect(within(menu).getByRole('menuitem', { name: 'Design' })).toBeEnabled();
    const build = within(menu).getByRole('menuitem', { name: /^Build/ });
    expect(build).toBeDisabled();
    expect(build).toHaveTextContent(startsInDesign);
    await userEvent.click(within(menu).getByRole('menuitem', { name: 'Design' }));
    expect(onChoose).toHaveBeenCalledWith('design');
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('drag feedback on the grouped column: allowed when any stage is', async () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} grouped />);
    const handle = screen.getByRole('button', { name: 'Drag US-001' });
    handle.focus();
    fireEvent.keyDown(handle, { key: ' ', code: 'Space' });
    expect(await screen.findByRole('region', { name: 'In Progress (3)' })).toHaveClass('column-allowed');
    expect(screen.getByRole('region', { name: 'Review (0)' })).toHaveClass('column-disallowed');
    fireEvent.keyDown(handle, { key: 'Escape', code: 'Escape' });
  });

  it('the Move to list still names each allowed stage', () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} grouped />);
    const select = screen.getByRole('combobox', { name: 'Move US-001 to' });
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Move to…', 'Backlog', 'Design']);
  });
});
