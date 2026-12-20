// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-183: name lanes on the board; *Create epic files for n epic names* drafts epics the user keeps or discards.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCore } from './fake-core.js';
import { EpicNamesDialog } from '../src/specs/EpicNamesDialog.js';
import { EpicsPanel } from '../src/specs/EpicsPanel.js';
import { ImportSummaryDialog } from '../src/projects/ImportSummaryDialog.js';
import { KanbanBoard, type BoardData } from '../src/board/KanbanBoard.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const DRAFTS = [
  {
    name: 'Audit',
    id: 'EP-001',
    path: 'spec/04_user_stories/epics/EP-001-audit.md',
    stories: ['US-003'],
    content: '---\nkind: epic\n---\n# EP-001: Audit\n',
  },
  {
    name: 'Plattform',
    id: 'EP-002',
    path: 'spec/04_user_stories/epics/EP-002-plattform.md',
    stories: ['US-001', 'US-002'],
    content: '# EP-002\n',
  },
];

describe('US-183 AC-1: name lanes', () => {
  it('a named lane is titled by the name and offers no epic actions; its cards carry the name', () => {
    const card = (storyId: string, epicId: string | null) => ({
      storyId,
      title: `Story ${storyId}`,
      size: null,
      approval: 'approved' as const,
      status: 'backlog' as const,
      subState: 'none' as const,
      queueReason: null,
      waitingFor: [],
      statusNotice: null,
      dependsOn: [],
      related: [],
      epicId,
    });
    const progress = { done: 0, total: 1, doneWeight: 0, totalWeight: 1 };
    const board: BoardData = {
      columns: [
        { status: 'backlog', cards: [card('US-001', 'Plattform'), card('US-002', 'EP-001')] },
        { status: 'ready', cards: [] },
        { status: 'in_progress', cards: [] },
        { status: 'review', cards: [] },
        { status: 'done', cards: [] },
      ],
      lanes: [
        { epicId: 'EP-001', title: 'Login', status: 'not_started', progress, colour: 0 },
        { epicId: 'Plattform', title: 'Plattform', status: 'not_started', progress, colour: 1, named: true },
        { epicId: null, title: 'No epic', status: 'not_started', progress: { ...progress, total: 0 }, colour: null },
      ],
      queue: [],
      slots: { active: 0, limit: 3 },
    };
    render(<KanbanBoard board={board} onMove={vi.fn()} layout="epic" onStartEpic={vi.fn()} onReorderLanes={vi.fn()} />);
    expect(screen.getByRole('region', { name: 'Lane Plattform' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start epic Plattform' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move lane Plattform up' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Start epic EP-001' })).toBeInTheDocument();
    expect(within(screen.getByRole('article', { name: 'US-001 Story US-001' })).getByText('Plattform')).toBeInTheDocument();
  });
});

describe('US-183 AC-2–AC-4: drafting, keeping and discarding epic files', () => {
  it('the dialog lists the drafts; Keep creates them, Discard writes nothing', async () => {
    const create = vi.fn(async () => ({ ok: true as const, created: DRAFTS.map(({ name, id, path }) => ({ name, id, path })) }));
    const session = await fakeCore({ 'epics.draftFromNames': async () => ({ drafts: DRAFTS }), 'epics.createFromNames': create as never });
    const onClose = vi.fn();
    const { unmount } = render(<EpicNamesDialog session={session} projectId="p1" onClose={onClose} />);
    const dialog = await screen.findByRole('dialog', { name: 'Create epic files for 2 epic names' });
    expect(within(dialog).getByText('EP-001 Audit')).toBeInTheDocument();
    expect(within(dialog).getByText('US-001, US-002')).toBeInTheDocument();
    expect(within(dialog).getByText(/no story file is changed/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep' }));
    expect(create).toHaveBeenCalledWith({ projectId: 'p1', names: ['Audit', 'Plattform'] });
    await waitFor(() => expect(onClose).toHaveBeenCalledWith(true));
    unmount();

    const discard = vi.fn();
    render(<EpicNamesDialog session={session} projectId="p1" onClose={discard} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Discard' }));
    expect(discard).toHaveBeenCalledWith(false);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('a refused Keep shows the reason and stays open', async () => {
    const session = await fakeCore({
      'epics.draftFromNames': async () => ({ drafts: DRAFTS }),
      'epics.createFromNames': async () => ({ ok: false as const, reason: 'The mapping file was changed meanwhile.' }),
    });
    const onClose = vi.fn();
    render(<EpicNamesDialog session={session} projectId="p1" onClose={onClose} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Keep' }));
    expect(await screen.findByText('The mapping file was changed meanwhile.')).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it('Specifications → Epics offers the action while names are left; the import summary too', async () => {
    const session = await fakeCore({
      'epics.list': async () => ({ epics: [], uncovered: [] }) as never,
      'epics.draftFromNames': async () => ({ drafts: DRAFTS }),
    });
    render(<EpicsPanel session={session} projectId="p1" onOpen={vi.fn()} onChanged={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Create epic files for 2 epic names' }));
    expect(await screen.findByRole('dialog', { name: 'Create epic files for 2 epic names' })).toBeInTheDocument();
  });

  it('the import summary offers it when epic names have no files', async () => {
    const onCreateEpics = vi.fn();
    render(
      <ImportSummaryDialog
        summary={{
          kinds: { story: 3 },
          unmatched: [],
          supporting: [],
          statusValues: [],
          columns: { backlog: 3, ready: 0, in_progress: 0, review: 0, done: 0 },
          blocked: [],
          dependencyWaits: [],
          epicNames: ['Audit', 'Plattform'],
          issues: [],
        }}
        onClose={vi.fn()}
        onCreateEpics={onCreateEpics}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Create epic files for 2 epic names' }));
    expect(onCreateEpics).toHaveBeenCalled();
  });
});
