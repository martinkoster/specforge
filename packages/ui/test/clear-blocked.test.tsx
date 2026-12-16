// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-187 (FR-162): Clear blocked of a story whose file has a blocker section asks whether to remove the section too.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { KanbanArea } from '../src/board/KanbanArea.js';
import type { BoardData } from '../src/board/KanbanBoard.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Card = BoardData['columns'][number]['cards'][number];
const card: Card = {
  storyId: 'US-003',
  title: 'Modules',
  size: 'M',
  approval: 'approved',
  status: 'backlog',
  subState: 'none',
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  dependsOn: [],
  related: [],
  blocked: 'ADR-001 offen',
};
const board: BoardData = {
  columns: [
    { status: 'backlog', cards: [card] },
    { status: 'ready', cards: [] },
    { status: 'in_progress', cards: [] },
    { status: 'review', cards: [] },
    { status: 'done', cards: [] },
  ],
  queue: [],
  slots: { active: 0, limit: 3 },
};

async function renderArea(section: { heading: string; text: string } | null) {
  const clear = vi.fn(async () => ({ ok: true as const }));
  const { session } = await fakeCoreWithEvents({
    'board.get': async () => board,
    'stories.blockerSection': async () => ({ section }),
    'stories.clearBlocked': clear,
  });
  render(<KanbanArea session={session} projectId="p1" onChanged={() => undefined} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Clear blocked: US-003' }));
  return clear;
}

describe('US-187: Clear blocked with a Blockers section', () => {
  it('AC-1/AC-2: asks with the section text and the checked checkbox; confirming removes the section', async () => {
    const clear = await renderArea({ heading: 'Blockers', text: '- ADR-001 offen' });
    const dialog = await screen.findByRole('dialog', { name: 'Clear the Blocked marker of US-003?' });
    expect(within(dialog).getByText('- ADR-001 offen')).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Also remove the Blockers section' })).toBeChecked();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Clear blocked' }));
    expect(clear).toHaveBeenCalledWith({ projectId: 'p1', storyId: 'US-003', removeSection: true });
  });

  it('AC-3: unchecked keeps the section; Cancel changes nothing', async () => {
    const clear = await renderArea({ heading: 'Blockers', text: '- ADR-001 offen' });
    let dialog = await screen.findByRole('dialog', { name: 'Clear the Blocked marker of US-003?' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(clear).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Clear blocked: US-003' }));
    dialog = await screen.findByRole('dialog', { name: 'Clear the Blocked marker of US-003?' });
    await userEvent.click(within(dialog).getByRole('checkbox', { name: 'Also remove the Blockers section' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Clear blocked' }));
    expect(clear).toHaveBeenCalledWith({ projectId: 'p1', storyId: 'US-003', removeSection: false });
  });

  it('AC-4: without a section (own format) the marker is cleared without the question', async () => {
    const clear = await renderArea(null);
    await vi.waitFor(() => expect(clear).toHaveBeenCalledWith({ projectId: 'p1', storyId: 'US-003' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('US-192 (FR-165): Clear blocked without a Backlog status value', () => {
  async function renderAsk(section: { heading: string; text: string } | null) {
    const clear = vi.fn(async () => ({ ok: true as const }));
    const { session } = await fakeCoreWithEvents({
      'board.get': async () => board,
      'stories.blockerSection': async () => ({ section, askThen: { backlog: 'backlog', ready: 'ready for development' } }),
      'stories.clearBlocked': clear,
    });
    render(<KanbanArea session={session} projectId="p1" onChanged={() => undefined} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Clear blocked: US-003' }));
    return clear;
  }

  it('AC-1/AC-2: offers Move to Ready (selected) and Keep in Backlog; confirming moves to Ready', async () => {
    const clear = await renderAsk({ heading: 'Blockers', text: '- ADR-001 offen' });
    const dialog = await screen.findByRole('dialog', { name: 'Clear the Blocked marker of US-003?' });
    const then = within(dialog).getByRole('radiogroup', { name: 'Then' });
    expect(within(then).getByRole('radio', { name: 'Move to Ready (writes "ready for development")' })).toBeChecked();
    expect(within(then).getByRole('radio', { name: 'Keep in Backlog (writes "backlog", not used by the project)' })).not.toBeChecked();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Clear blocked' }));
    expect(clear).toHaveBeenCalledWith({ projectId: 'p1', storyId: 'US-003', removeSection: true, then: 'ready' });
  });

  it('AC-3: Keep in Backlog clears only; the question also comes without a section', async () => {
    const clear = await renderAsk(null);
    const dialog = await screen.findByRole('dialog', { name: 'Clear the Blocked marker of US-003?' });
    expect(within(dialog).queryByRole('checkbox')).toBeNull();
    await userEvent.click(within(dialog).getByRole('radio', { name: /^Keep in Backlog/ }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Clear blocked' }));
    expect(clear).toHaveBeenCalledWith({ projectId: 'p1', storyId: 'US-003' });
  });
});
