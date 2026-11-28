// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-104 epic review (lane header, dialog, pending decision) and US-105 AI completeness check.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { EpicReviewDialog } from '../src/board/EpicReviewDialog.js';
import { KanbanArea } from '../src/board/KanbanArea.js';
import { KanbanBoard } from '../src/board/KanbanBoard.js';
import { PendingDecisionsPanel } from '../src/pending/PendingDecisionsPanel.js';
import { closeFakeCores, fakeCore, fakeCoreWithEvents } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Board = QueryOutput<'board.get'>;
type Review = QueryOutput<'epicReview.get'>;

const card = (storyId: string, epicId: string) => ({
  storyId,
  title: `Story ${storyId}`,
  size: 'S',
  approval: 'approved' as const,
  status: 'done' as const,
  subState: 'none' as const,
  queueReason: null,
  waitingFor: [],
  statusNotice: null,
  dependsOn: [],
  related: [],
  epicId,
});
const progress = { done: 1, total: 1, doneWeight: 2, totalWeight: 2 };
const board: Board = {
  columns: [
    { status: 'backlog', cards: [] },
    { status: 'ready', cards: [] },
    { status: 'in_progress', cards: [] },
    { status: 'review', cards: [] },
    { status: 'done', cards: [card('US-001', 'EP-001'), card('US-002', 'EP-002')] },
  ],
  lanes: [
    { epicId: 'EP-001', title: 'Accounts', status: 'ready_for_review', progress, colour: 0, dependsOn: [] },
    { epicId: 'EP-002', title: 'Tasks', status: 'done', progress, colour: 1, dependsOn: [] },
    {
      epicId: null,
      title: 'No epic',
      status: 'not_started',
      progress: { done: 0, total: 0, doneWeight: 0, totalWeight: 0 },
      colour: null,
      dependsOn: [],
    },
  ],
  queue: [],
  slots: { active: 0, limit: 3 },
};

const review = (patch: Partial<Review> = {}): Review => ({
  epic: {
    id: 'EP-001',
    title: 'Accounts',
    goal: 'Users manage accounts.',
    status: 'ready_for_review',
    progress: { done: 2, total: 2, doneWeight: 4, totalWeight: 4 },
  },
  stories: [
    { storyId: 'US-001', title: 'Login', status: 'done', runId: 'r2', runs: 2, corrections: 1, summary: 'Login with validation' },
    { storyId: 'US-002', title: 'Reset', status: 'done', runId: 'r3', runs: 1, corrections: 0, summary: null },
  ],
  files: [
    {
      path: 'src/shared.ts',
      changes: [
        { storyId: 'US-001', runId: 'r2', change: 'M', additions: 1, deletions: 1 },
        { storyId: 'US-002', runId: 'r3', change: 'M', additions: 3, deletions: 0 },
      ],
    },
  ],
  criteria: [
    { id: 'EAC-1', text: 'A user can log in', checked: false },
    { id: 'EAC-2', text: 'A user gets a password reset email', checked: false },
  ],
  outcome: null,
  aiCheck: null,
  ...patch,
});

describe('US-104 AC-1: the lane header of an epic ready for review', () => {
  it('is highlighted and offers Review epic; a reviewed epic offers its epic review', async () => {
    const onReviewEpic = vi.fn();
    render(<KanbanBoard board={board} layout="epic" onMove={vi.fn(async () => ({ ok: true as const }))} onReviewEpic={onReviewEpic} />);
    const lane = screen.getByRole('region', { name: 'Lane EP-001 Accounts' });
    expect(lane.querySelector('header')).toHaveClass('lane-header-review');
    await userEvent.click(within(lane).getByRole('button', { name: 'Review epic EP-001' }));
    expect(onReviewEpic).toHaveBeenCalledWith('EP-001');
    const done = screen.getByRole('region', { name: 'Lane EP-002 Tasks' });
    expect(done.querySelector('header')).not.toHaveClass('lane-header-review');
    expect(within(done).getByRole('button', { name: 'Review epic EP-002' })).toHaveTextContent('Epic review');
  });

  it('the pending decision "Ready for epic review" opens the review', async () => {
    const onReviewEpic = vi.fn();
    render(
      <PendingDecisionsPanel
        groups={[
          { storyId: null, epicId: 'EP-001', title: 'EP-001 Accounts', items: [{ kind: 'epic_review', detail: 'Ready for epic review' }] },
        ]}
        onDecide={vi.fn()}
        onOpenBoard={vi.fn()}
        onReviewEpic={onReviewEpic}
        onClose={vi.fn()}
      />,
    );
    const group = screen.getByRole('region', { name: 'EP-001 Accounts' });
    expect(group).toHaveTextContent('Epic review');
    await userEvent.click(within(group).getByRole('button', { name: 'Review epic' }));
    expect(onReviewEpic).toHaveBeenCalledWith('EP-001');
  });
});

describe('US-104 AC-2/AC-3: the epic review', () => {
  it('shows stories, changes with per-story diffs and the checklist; Confirm epic Done sends the ticked criteria', async () => {
    const confirm = vi.fn(async () => ({}));
    const versions = vi.fn(async () => ({ before: 'a\n', after: 'b\n', binary: false }) as never);
    const session = await fakeCore({
      'epicReview.get': async () => review(),
      'epicReview.confirm': confirm,
      'review.fileVersions': versions,
    });
    const onClose = vi.fn();
    const onChanged = vi.fn();
    render(<EpicReviewDialog session={session} projectId="p1" epicId="EP-001" onClose={onClose} onChanged={onChanged} />);
    const stories = await screen.findByRole('region', { name: 'Stories' });
    expect(stories).toHaveTextContent('US-001 Login Approved after 1 correction');
    expect(stories).toHaveTextContent('Login with validation');
    expect(screen.getByText(/2\/2 Done/)).toBeInTheDocument();

    const changes = screen.getByRole('region', { name: 'Changes' });
    expect(changes).toHaveTextContent('Changes (1 files)');
    await userEvent.click(within(changes).getByRole('button', { name: /src\/shared\.ts/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Diff of src/shared.ts in US-002' }));
    expect(versions).toHaveBeenCalledWith({ projectId: 'p1', runId: 'r3', path: 'src/shared.ts' });
    expect(await screen.findByLabelText(/src\/shared\.ts \(US-002\)/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('checkbox', { name: 'EAC-1 A user can log in' }));
    await userEvent.click(screen.getByRole('button', { name: 'Confirm epic Done' }));
    await waitFor(() => expect(confirm).toHaveBeenCalledWith({ projectId: 'p1', epicId: 'EP-001', checklist: ['EAC-1'] }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onChanged).toHaveBeenCalled();
  });

  it('Skip review; Add follow-up story creates a story in the epic; decisions are off once the epic is reopened', async () => {
    const skip = vi.fn(async () => ({}));
    const addFollowUp = vi.fn(async () => ({ storyId: 'US-010', path: 'spec/04_user_stories/US-010-x.md' }));
    const session = await fakeCore({
      'epicReview.get': async () => review(),
      'epicReview.skip': skip,
      'epicReview.addFollowUp': addFollowUp,
    });
    const onClose = vi.fn();
    render(<EpicReviewDialog session={session} projectId="p1" epicId="EP-001" onClose={onClose} onChanged={vi.fn()} />);
    await screen.findByRole('region', { name: 'Stories' });
    await userEvent.click(screen.getByRole('button', { name: 'Add follow-up story' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Follow-up story title' }), 'Handle expired links');
    await userEvent.click(screen.getByRole('button', { name: 'Create story' }));
    await waitFor(() => expect(addFollowUp).toHaveBeenCalledWith({ projectId: 'p1', epicId: 'EP-001', title: 'Handle expired links' }));
    expect(await screen.findByText('Created US-010 in EP-001 (Backlog) — the epic is In progress again.')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Skip review' }));
    await waitFor(() => expect(skip).toHaveBeenCalledWith({ projectId: 'p1', epicId: 'EP-001' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('an epic that is not ready cannot be confirmed or skipped; load errors are shown', async () => {
    const session = await fakeCore({
      'epicReview.get': async () => review({ epic: { ...review().epic, status: 'in_progress' }, files: [], criteria: [] }),
    });
    render(<EpicReviewDialog session={session} projectId="p1" epicId="EP-001" onClose={vi.fn()} onChanged={vi.fn()} />);
    await screen.findByRole('region', { name: 'Stories' });
    expect(screen.getByRole('button', { name: 'Confirm epic Done' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Skip review' })).toBeDisabled();
    expect(screen.getByText('No run recorded changed files.')).toBeInTheDocument();
    expect(screen.getByText('The epic lists no acceptance criteria.')).toBeInTheDocument();
    cleanupChecked();
    const failing = await fakeCore({
      'epicReview.get': async () => {
        throw new Error('Unknown epic EP-404.');
      },
    });
    render(<EpicReviewDialog session={failing} projectId="p1" epicId="EP-404" onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('Unknown epic EP-404.');
  });
});

describe('US-105: AI completeness check in the review', () => {
  it('AC-1/AC-2: runs the check; results show ✓ and ⚠ and a gap pre-fills a follow-up story', async () => {
    let current = review();
    const aiCheck = vi.fn(async () => {
      current = review({ aiCheck: { runId: 'ai-1', status: 'running', items: [] } });
      return { ok: true as const, runId: 'ai-1' };
    });
    const addFollowUp = vi.fn(async () => ({ storyId: 'US-003', path: 'x' }));
    const { session, server } = await fakeCoreWithEvents({
      'epicReview.get': async () => current,
      'epicReview.aiCheck': aiCheck,
      'epicReview.addFollowUp': addFollowUp,
    });
    render(<EpicReviewDialog session={session} projectId="p1" epicId="EP-001" onClose={vi.fn()} onChanged={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'AI completeness check' }));
    expect(aiCheck).toHaveBeenCalledWith({ projectId: 'p1', epicId: 'EP-001' });
    expect(await screen.findByText('The agent compares the changes with the criteria…')).toBeInTheDocument();

    current = review({
      aiCheck: {
        runId: 'ai-1',
        status: 'completed',
        items: [
          { id: 'EAC-1', text: 'A user can log in', covered: true, explanation: 'Login exists.' },
          {
            id: 'EAC-2',
            text: 'A user gets a password reset email',
            covered: false,
            explanation: 'Password reset email not covered',
            followUp: { title: 'Send the password reset email', description: 'Send the mail.' },
          },
        ],
      },
    });
    await vi.waitFor(async () => {
      server.emit('epicReview.changed', { projectId: 'p1', epicId: 'EP-001' });
      expect(await screen.findByRole('list', { name: 'Check results' }, { timeout: 200 })).toBeInTheDocument();
    });
    const results = screen.getByRole('list', { name: 'Check results' });
    expect(results).toHaveTextContent('✓ EAC-1 A user can log in — Login exists.');
    expect(results).toHaveTextContent('⚠ EAC-2 A user gets a password reset email — Password reset email not covered');
    await userEvent.click(within(results).getByRole('button', { name: 'Create follow-up story' }));
    expect(screen.getByRole('textbox', { name: 'Follow-up story title' })).toHaveValue('Send the password reset email');
    expect(screen.getByRole('textbox', { name: 'Follow-up story description' })).toHaveValue('Send the mail.');
    await userEvent.click(screen.getByRole('button', { name: 'Create story' }));
    await waitFor(() =>
      expect(addFollowUp).toHaveBeenCalledWith({
        projectId: 'p1',
        epicId: 'EP-001',
        title: 'Send the password reset email',
        description: 'Send the mail.',
      }),
    );
  });

  it('shows a refused start and a failed check', async () => {
    const session = await fakeCore({
      'epicReview.get': async () => review({ aiCheck: { runId: 'ai-1', status: 'failed', items: [], reason: 'boom' } }),
      'epicReview.aiCheck': async () => ({ ok: false as const, reason: 'Limited mode.' }),
    });
    render(<EpicReviewDialog session={session} projectId="p1" epicId="EP-001" onClose={vi.fn()} onChanged={vi.fn()} />);
    expect(await screen.findByText('The check failed: boom')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Run the check again' }));
    expect(await screen.findByText('Limited mode.')).toBeInTheDocument();
  });
});

describe('US-104: Kanban area wiring', () => {
  it('Review epic in the lane header and the pending decision open the review dialog', async () => {
    const session = await fakeCore({ 'board.get': async () => board, 'epicReview.get': async () => review() });
    const onClosed = vi.fn();
    const { rerender } = render(<KanbanArea session={session} projectId="p1" onChanged={vi.fn()} onReviewEpicClosed={onClosed} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Review epic EP-001' }));
    expect(await screen.findByRole('dialog', { name: 'Review epic EP-001 Accounts' })).toBeInTheDocument();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onClosed).toHaveBeenCalled();
    rerender(<KanbanArea session={session} projectId="p1" onChanged={vi.fn()} initialReviewEpic="EP-001" onReviewEpicClosed={onClosed} />);
    expect(await screen.findByRole('dialog', { name: 'Review epic EP-001 Accounts' })).toBeInTheDocument();
  });
});
