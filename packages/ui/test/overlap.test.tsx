// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-107: overlap warnings on the cards and in the review, with *Add dependency*.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { KanbanBoard } from '../src/board/KanbanBoard.js';
import { ReviewPanel } from '../src/review/ReviewPanel.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Board = QueryOutput<'board.get'>;
const card = (storyId: string, status: Board['columns'][number]['status'], other: string) => ({
  storyId,
  title: `Story ${storyId}`,
  size: 'S',
  approval: 'approved' as const,
  status,
  subState: 'none' as const,
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  dependsOn: [],
  related: [],
  overlaps: [{ storyId: other, files: ['src/auth/session.ts'] }],
});
const board: Board = {
  columns: [
    { status: 'backlog', cards: [] },
    { status: 'ready', cards: [] },
    { status: 'in_progress', cards: [card('US-003', 'in_progress', 'US-004')] },
    { status: 'review', cards: [card('US-004', 'review', 'US-003')] },
    { status: 'done', cards: [] },
  ],
  lanes: [],
  queue: [],
  slots: { active: 1, limit: 3 },
};

describe('US-107 AC-1/AC-3: overlap warning on the cards', () => {
  it('both cards name the other story and the file; Add dependency adds a pre-filled dependency', async () => {
    const onAddDependency = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: 'This dependency would create a cycle.' })
      .mockResolvedValueOnce({ ok: true });
    render(
      <KanbanBoard board={board} layout="flat" onMove={vi.fn(async () => ({ ok: true as const }))} onAddDependency={onAddDependency} />,
    );
    expect(screen.getByRole('list', { name: 'Overlaps of US-003' })).toHaveTextContent('Overlap with US-004: src/auth/session.ts');
    const us4 = screen.getByRole('list', { name: 'Overlaps of US-004' });
    expect(us4).toHaveTextContent('Overlap with US-003: src/auth/session.ts');

    await userEvent.click(within(us4).getByRole('button', { name: 'Add dependency on US-003' }));
    expect(onAddDependency).toHaveBeenCalledWith('US-004', {
      to: 'US-003',
      type: 'related',
      rationale: 'Overlap: both change src/auth/session.ts',
    });
    expect(await within(us4).findByRole('alert')).toHaveTextContent('This dependency would create a cycle.');
    await userEvent.selectOptions(within(us4).getByRole('combobox', { name: 'Dependency type for US-004 and US-003' }), 'blocking');
    await userEvent.click(within(us4).getByRole('button', { name: 'Add dependency on US-003' }));
    expect(onAddDependency).toHaveBeenLastCalledWith('US-004', {
      to: 'US-003',
      type: 'blocking',
      rationale: 'Overlap: both change src/auth/session.ts',
    });
    expect(await within(us4).findByRole('status')).toHaveTextContent('Dependency on US-003 added.');
    expect(within(us4).queryByRole('button', { name: 'Add dependency on US-003' })).not.toBeInTheDocument();
  });

  it('without a dependency handler the warning has no action', () => {
    render(<KanbanBoard board={board} layout="flat" onMove={vi.fn(async () => ({ ok: true as const }))} />);
    expect(within(screen.getByRole('list', { name: 'Overlaps of US-003' })).queryByRole('button')).not.toBeInTheDocument();
  });
});

describe('US-107 AC-1/AC-3: overlap warning in the review', () => {
  it('the review warns and adds the dependency through the core', async () => {
    const addDependency = vi.fn(async () => ({ ok: true as const }));
    const session = await fakeCore({
      'runs.result': async () => ({ result: null, unavailableReason: 'No result block.', computedFiles: [] }),
      'review.get': async () => ({ runId: 'r1', overlaps: [{ storyId: 'US-003', files: ['src/auth/session.ts'] }], gitMode: true }),
      'stories.addDependency': addDependency,
    });
    render(<ReviewPanel session={session} projectId="p1" storyId="US-004" />);
    const warnings = await screen.findByRole('region', { name: 'Warnings' });
    expect(warnings).toHaveTextContent('Overlap with US-003: src/auth/session.ts');
    await userEvent.click(within(warnings).getByRole('button', { name: 'Add dependency on US-003' }));
    await waitFor(() =>
      expect(addDependency).toHaveBeenCalledWith({
        projectId: 'p1',
        from: 'US-004',
        to: 'US-003',
        type: 'related',
        rationale: 'Overlap: both change src/auth/session.ts',
      }),
    );
  });

  it('shows a failing request as an error', async () => {
    const session = await fakeCore({
      'runs.result': async () => ({ result: null, unavailableReason: 'No result block.', computedFiles: [] }),
      'review.get': async () => ({ runId: 'r1', overlaps: [{ storyId: 'US-003', files: ['a.ts'] }], gitMode: true }),
      'stories.addDependency': async () => {
        throw new Error('Unknown story US-003.');
      },
    });
    render(<ReviewPanel session={session} projectId="p1" storyId="US-004" />);
    const warnings = await screen.findByRole('region', { name: 'Warnings' });
    await userEvent.click(within(warnings).getByRole('button', { name: 'Add dependency on US-003' }));
    expect(await within(warnings).findByRole('alert')).toHaveTextContent('Unknown story US-003.');
  });
});
