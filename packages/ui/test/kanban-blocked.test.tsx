// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-181: the Blocked marker on the board — badge with reason on card and drawer, Backlog count, Clear blocked and
// Mark as blocked…, independent of the dependency badges.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { KanbanBoard, type BoardData } from '../src/board/KanbanBoard.js';

afterEach(cleanupChecked);

type Card = BoardData['columns'][number]['cards'][number];
const card = (storyId: string, status: Card['status'], overrides: Partial<Card> = {}): Card => ({
  storyId,
  title: `Story ${storyId}`,
  size: 'M',
  approval: 'approved',
  status,
  subState: 'none',
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  dependsOn: [],
  related: [],
  ...overrides,
});

const board: BoardData = {
  columns: [
    {
      status: 'backlog',
      cards: [
        card('US-001', 'backlog', { blocked: 'Waiting for the API contract' }),
        card('US-002', 'backlog', { blocked: '', dependsOn: ['US-003'] }),
        card('US-004', 'backlog'),
      ],
    },
    { status: 'ready', cards: [card('US-003', 'ready')] },
    { status: 'in_progress', cards: [] },
    { status: 'review', cards: [] },
    { status: 'done', cards: [] },
  ],
  queue: [],
  slots: { active: 0, limit: 3 },
};

describe('US-181 AC-1/AC-4: the Blocked badge', () => {
  it('shows Blocked with the reason on the card, the count in Backlog, and keeps the dependency badge separate', () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} />);
    const first = screen.getByRole('article', { name: 'US-001 Story US-001' });
    expect(within(first).getByText('Blocked').closest('.badge')).toHaveAttribute('title', 'Blocked: Waiting for the API contract');
    expect(within(first).getByText('Waiting for the API contract')).toBeInTheDocument();
    const second = screen.getByRole('article', { name: 'US-002 Story US-002' });
    expect(within(second).getByText('Blocked').closest('.badge')).toHaveAttribute('title', 'Blocked');
    expect(within(second).getByText('Blocked by 1')).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'US-004 Story US-004' })).queryByText('Blocked')).toBeNull();
    expect(within(screen.getByRole('region', { name: 'Backlog (3)' })).getByText('2 blocked')).toBeInTheDocument();
  });
});

describe('US-181 AC-3: Clear blocked', () => {
  it('on the card and in the drawer calls the command; a refusal is shown', async () => {
    const onBlocked = vi.fn().mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, reason: 'The file changed.' });
    render(<KanbanBoard board={board} onMove={vi.fn()} onBlockedAction={onBlocked} />);
    await userEvent.click(screen.getByRole('button', { name: 'Clear blocked: US-001' }));
    expect(onBlocked).toHaveBeenCalledWith('US-001', { kind: 'clear' });

    await userEvent.click(screen.getByRole('button', { name: 'Open US-002' }));
    const drawer = screen.getByRole('dialog');
    expect(within(drawer).getByText('Blocked — no reason given')).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Clear blocked' }));
    expect(onBlocked).toHaveBeenLastCalledWith('US-002', { kind: 'clear' });
    expect(await screen.findByText('US-002: The file changed.')).toBeInTheDocument();
  });

  it('is not offered without the handler', () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Clear blocked: US-001' })).toBeNull();
  });
});

describe('US-181 AC-5: Mark as blocked…', () => {
  it('asks for a reason in the drawer of a Backlog story and sends it', async () => {
    const onBlocked = vi.fn().mockResolvedValue({ ok: true });
    render(<KanbanBoard board={board} onMove={vi.fn()} onBlockedAction={onBlocked} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-004' }));
    const drawer = screen.getByRole('dialog');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Mark as blocked…' }));
    const mark = within(drawer).getByRole('button', { name: 'Mark as blocked' });
    expect(mark).toBeDisabled();
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'Reason' }), 'Legal review');
    await userEvent.click(mark);
    expect(onBlocked).toHaveBeenCalledWith('US-004', { kind: 'mark', reason: 'Legal review' });
  });

  it('is not offered outside Backlog', async () => {
    render(<KanbanBoard board={board} onMove={vi.fn()} onBlockedAction={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-003' }));
    expect(within(screen.getByRole('dialog')).queryByRole('button', { name: 'Mark as blocked…' })).toBeNull();
  });
});
