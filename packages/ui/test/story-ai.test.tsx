// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-207 / US-208 (FR-178, FR-179, ui_design_concept.md §8.8): the story drawer's AI ▾ menu — Refine with AI with the
// Ready guard of `specs.keep`, the run row with Cancel, and the AI review with findings above the sections.
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { KanbanBoard, type BoardData } from '../src/board/KanbanBoard.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});
beforeEach(() => localStorage.clear());
vi.setConfig({ testTimeout: 60_000 });

type Card = BoardData['columns'][number]['cards'][number];
const card = (storyId: string, status: Card['status']): Card => ({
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
});

const board: BoardData = {
  columns: [
    { status: 'backlog', cards: [card('US-003', 'backlog')] },
    { status: 'ready', cards: [card('US-001', 'ready')] },
    { status: 'in_progress', cards: [] },
    { status: 'review', cards: [] },
    { status: 'done', cards: [] },
  ],
  queue: [],
  slots: { active: 0, limit: 3 },
};

type Details = QueryOutput<'stories.details'>;
const PATH = 'spec/04_user_stories/US-001.md';
const details = (patch: Partial<Details> = {}): Details => ({
  path: PATH,
  hash: 'h1',
  title: 'Story US-001',
  status: 'ready',
  approval: 'approved',
  sections: [
    { id: 'description', heading: 'Description', level: 2, body: 'As a user I log in.' },
    { id: 'acceptance-criteria', heading: 'Acceptance Criteria', level: 2, body: '- [ ] AC-1: password' },
  ],
  properties: { size: 'M', epic: 'EP-001', requirements: [], design: [], dependsOn: [], related: [], blocked: null },
  supersededBy: [],
  splitFrom: null,
  editable: null,
  aiActions: { refine: null, review: null, split: null, chat: null },
  readError: null,
  ...patch,
});

const finding = (id: string, severity: 'critical' | 'minor', elementId: string | null) => ({
  id,
  artifactPath: PATH,
  elementId,
  severity,
  category: 'testability',
  explanation: `Explanation ${id}`,
  suggestedFix: `Fix ${id}`,
  state: 'open' as const,
  dismissReason: null,
  fixRunId: null,
});

const review = (runId: string) => ({
  runId,
  projectId: 'p1',
  target: PATH,
  kind: 'refine',
  instruction: 'x',
  snapshotId: 's',
  parentRunId: null,
  state: 'open' as const,
  files: [{ path: PATH, change: 'M' as const, patch: '-old\n+new' }],
  issues: [],
  reason: null,
  createdAt: 't',
  openQuestions: 0,
});

async function setup(handlers: Record<string, unknown> = {}, current: { details: Details } = { details: details() }) {
  const core = await fakeCoreWithEvents({
    'stories.details': async () => current.details,
    'quality.findings': async () => [],
    'specs.review': async ({ runId }: { runId: string }) => review(runId),
    ...handlers,
  } as never);
  const view = render(<KanbanBoard board={board} onMove={vi.fn()} session={core.session} projectId="p1" />);
  const reloadBoard = () => view.rerender(<KanbanBoard board={{ ...board }} onMove={vi.fn()} session={core.session} projectId="p1" />);
  await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
  const drawer = await screen.findByRole('dialog', { name: /^US-001 / });
  await within(drawer).findByRole('region', { name: 'Description' });
  return { ...core, drawer, current, reloadBoard };
}

const openAiMenu = async (drawer: HTMLElement) => userEvent.click(within(drawer).getByRole('button', { name: 'AI actions' }));

describe('US-207: refine a story with AI', () => {
  it('AC-1: AI ▾ → Refine with AI opens the popover with scope and instruction and starts specs.refine', async () => {
    const refine = vi.fn(async () => ({ ok: true as const, runId: 'r1' }));
    const { drawer } = await setup({ 'specs.refine': refine });

    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Refine with AI…' }));
    const form = within(drawer).getByRole('form', { name: 'Refine with AI' });
    const scope = within(form).getByRole('combobox', { name: 'Scope' });
    expect(
      within(scope)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Whole story', 'Description', 'Acceptance Criteria']);
    await userEvent.selectOptions(scope, 'Acceptance Criteria');
    await userEvent.type(within(form).getByRole('textbox', { name: 'Instruction' }), 'Make AC-1 measurable.');
    await userEvent.click(within(form).getByRole('button', { name: 'Start' }));

    expect(refine).toHaveBeenCalledWith({
      projectId: 'p1',
      path: PATH,
      section: 'Acceptance Criteria',
      instruction: 'Make AC-1 measurable.',
    });
  });

  it("AC-1: a section's ⋯ menu opens the popover for that section", async () => {
    const { drawer } = await setup();
    await userEvent.click(within(drawer).getByRole('button', { name: 'More actions for Description' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Refine with AI…' }));
    expect(within(drawer).getByRole('combobox', { name: 'Scope' })).toHaveValue('Description');
  });

  it('AC-2/AC-3: run row with Cancel; the proposal opens in Review changes; Keep of a Ready story asks first', async () => {
    const cancel = vi.fn(async () => ({ ok: true as const }));
    const keep = vi.fn(async ({ backToBacklog }: { backToBacklog?: boolean }) =>
      backToBacklog
        ? { ok: true as const }
        : {
            ok: false as const,
            confirm: 'back_to_backlog' as const,
            stories: ['US-001'],
            reason: 'US-001 goes back to Backlog until you approve it again.',
          },
    );
    const { drawer, server } = await setup({
      'specs.refine': async () => ({ ok: true as const, runId: 'r1' }),
      'runs.cancel': cancel,
      'specs.keep': keep,
    });
    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Refine with AI…' }));
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'Instruction' }), 'Tighten.');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Start' }));

    const row = await within(drawer).findByRole('status', { name: 'AI run' });
    expect(row).toHaveTextContent('Refining with AI…');
    await userEvent.click(within(row).getByRole('button', { name: 'Cancel' }));
    expect(cancel).toHaveBeenCalledWith({ runId: 'r1' });

    act(() => server.emit('spec.reviewReady', { projectId: 'p1', runId: 'r1', state: 'open' }));
    const dialog = await screen.findByRole('dialog', { name: `Review changes in ${PATH}` });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep' }));
    const confirm = await within(dialog).findByRole('region', { name: 'Back to Backlog' });
    expect(confirm).toHaveTextContent('US-001 goes back to Backlog until you approve it again.');
    await userEvent.click(within(confirm).getByRole('button', { name: 'Keep and move to Backlog' }));
    expect(keep).toHaveBeenLastCalledWith({ runId: 'r1', backToBacklog: true });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: `Review changes in ${PATH}` })).toBeNull());
    expect(within(drawer).queryByRole('status', { name: 'AI run' })).toBeNull();
  });

  it('AC-4: Discard closes the review without keeping', async () => {
    const discard = vi.fn(async () => ({ ok: true as const }));
    const keep = vi.fn();
    const { drawer, server } = await setup({
      'specs.refine': async () => ({ ok: true as const, runId: 'r1' }),
      'specs.discard': discard,
      'specs.keep': keep,
    });
    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Refine with AI…' }));
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'Instruction' }), 'Tighten.');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Start' }));
    act(() => server.emit('spec.reviewReady', { projectId: 'p1', runId: 'r1', state: 'open' }));
    await userEvent.click(
      within(await screen.findByRole('dialog', { name: `Review changes in ${PATH}` })).getByRole('button', { name: 'Discard' }),
    );
    expect(discard).toHaveBeenCalledWith({ runId: 'r1' });
    expect(keep).not.toHaveBeenCalled();
  });

  it('AC-5: actions that are not offered are disabled with the reason', async () => {
    const reason = 'AI functions are unavailable: no agent runtime.';
    const { drawer } = await setup(
      {},
      { details: details({ aiActions: { refine: reason, review: reason, split: reason, chat: reason } }) },
    );
    await openAiMenu(drawer);
    const item = await screen.findByRole('menuitem', { name: new RegExp(`^Refine with AI…`) });
    expect(item).toHaveAttribute('data-disabled');
    expect(item).toHaveTextContent(reason);
    expect(within(drawer).queryByRole('button', { name: 'More actions for Description' })).toBeNull();
  });
});

describe('US-208: AI review of a story', () => {
  it('AC-1/AC-2: runs quality.check; findings by severity above the sections; the location outlines the section; the tab counts them', async () => {
    let findings: ReturnType<typeof finding>[] = [];
    const check = vi.fn(async () => ({ ok: true as const, runId: 'q1' }));
    const { drawer, server } = await setup({ 'quality.check': check, 'quality.findings': async () => findings });

    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'AI review' }));
    expect(check).toHaveBeenCalledWith({ projectId: 'p1', path: PATH });
    expect(await within(drawer).findByRole('status', { name: 'AI run' })).toHaveTextContent('AI review running…');

    findings = [finding('f1', 'minor', null), finding('f2', 'critical', 'AC-1')];
    act(() => server.emit('quality.checked', { projectId: 'p1', path: PATH, runId: 'q1' }));
    const callout = await within(drawer).findByRole('region', { name: 'AI review findings' });
    expect(
      within(callout)
        .getAllByRole('listitem')
        .map((li) => li.getAttribute('data-severity')),
    ).toEqual(['critical', 'minor']);
    expect(within(drawer).getByRole('tab', { name: /Details/ })).toHaveTextContent('2');

    await userEvent.click(within(callout).getByRole('button', { name: 'Go to AC-1' }));
    const section = within(drawer).getByRole('region', { name: 'Acceptance Criteria' });
    expect(section).toHaveClass('story-section-outlined');
    await waitFor(() => expect(section).not.toHaveClass('story-section-outlined'), { timeout: 3000 });
  });

  it('AC-3: Apply fix opens the proposal in Review changes', async () => {
    const applyFix = vi.fn(async () => ({ ok: true as const, runId: 'fix1' }));
    const { drawer, server } = await setup({
      'quality.findings': async () => [finding('f2', 'critical', 'AC-1')],
      'quality.applyFix': applyFix,
      'specs.keep': async () => ({ ok: true as const }),
    });
    const callout = await within(drawer).findByRole('region', { name: 'AI review findings' });
    await userEvent.click(within(callout).getByRole('button', { name: 'Apply fix' }));
    expect(applyFix).toHaveBeenCalledWith({ findingId: 'f2' });
    act(() => server.emit('spec.reviewReady', { projectId: 'p1', runId: 'fix1', state: 'open' }));
    expect(await screen.findByRole('dialog', { name: `Review changes in ${PATH}` })).toBeInTheDocument();
  });

  it('AC-4: a changed story file marks the remaining findings outdated', async () => {
    const current = { details: details() };
    const { drawer, server, reloadBoard } = await setup(
      {
        'quality.check': async () => ({ ok: true as const, runId: 'q1' }),
        'quality.findings': async () => [finding('f2', 'critical', 'AC-1')],
      },
      current,
    );
    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'AI review' }));
    act(() => server.emit('quality.checked', { projectId: 'p1', path: PATH, runId: 'q1' }));
    const callout = await within(drawer).findByRole('region', { name: 'AI review findings' });
    expect(within(callout).queryByText('Outdated')).toBeNull();

    // An external change reaches the drawer with the next board reload (US-204 AC-4).
    current.details = details({ hash: 'h2' });
    reloadBoard();
    // The details are read again after the reload: allow for a loaded CI runner.
    expect(await within(drawer).findByText('Outdated', {}, { timeout: 10_000 })).toBeInTheDocument();
  });
});

describe('US-210: split a story from the drawer', () => {
  const proposal = (state: 'open' | 'failed' = 'open') => ({
    runId: 's1',
    state,
    reason: state === 'failed' ? 'A split needs 2 to 4 parts (the agent proposed 1).' : null,
    storyId: 'US-001',
    parts: [
      { title: 'Login form', size: 'S' as const, body: '## Acceptance Criteria\n- [ ] AC-1: fields', dependsOn: [] },
      { title: 'Lockout', size: 'XS' as const, body: '## Acceptance Criteria\n- [ ] AC-1: three tries', dependsOn: [1] },
    ],
    dependents: ['US-003'],
  });

  it('AC-1/AC-2: asks for an instruction, shows the run row, reviews the parts and keeps them', async () => {
    const split = vi.fn(async () => ({ ok: true as const, runId: 's1' }));
    const keepSplit = vi.fn(async () => ({ ok: true as const, storyIds: ['US-006', 'US-007'] }));
    const { drawer, server } = await setup({
      'specs.split': split,
      'specs.splitProposal': async () => proposal(),
      'specs.keepSplit': keepSplit,
    });

    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Split story…' }));
    const form = within(drawer).getByRole('form', { name: 'Split story' });
    await userEvent.type(within(form).getByRole('textbox', { name: 'Instruction (optional)' }), 'By capability.');
    await userEvent.click(within(form).getByRole('button', { name: 'Start' }));
    expect(split).toHaveBeenCalledWith({ projectId: 'p1', storyId: 'US-001', instruction: 'By capability.' });
    expect(await within(drawer).findByRole('status', { name: 'AI run' })).toHaveTextContent('Splitting the story…');

    act(() => server.emit('spec.reviewReady', { projectId: 'p1', runId: 's1', state: 'open' }));
    const dialog = await screen.findByRole('dialog', { name: 'Split US-001 into 2 stories' });
    const parts = within(dialog).getAllByRole('article');
    expect(parts.map((p) => within(p).getByRole('heading', { level: 3 }).textContent)).toEqual(['Part 1: Login form', 'Part 2: Lockout']);
    expect(parts[1]).toHaveTextContent('Depends on part 1');
    expect(parts[1]).toHaveTextContent('three tries');
    expect(dialog).toHaveTextContent('US-001 will be marked as superseded by the new stories.');
    expect(dialog).toHaveTextContent('US-003 will depend on all parts.');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep' }));
    expect(keepSplit).toHaveBeenCalledWith({ runId: 's1' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^Split US-001/ })).toBeNull());
  });

  it('AC-3: the drawer stays open with the links to the parts when the board reload drops the split story', async () => {
    const current = { details: details() };
    const core = await fakeCoreWithEvents({
      'stories.details': async () => current.details,
      'quality.findings': async () => [],
      'specs.split': async () => ({ ok: true as const, runId: 's1' }),
      'specs.splitProposal': async () => proposal(),
      'specs.keepSplit': async () => {
        current.details = details({ supersededBy: ['US-006', 'US-007'], editable: 'Split into US-006, US-007 — edit the new stories.' });
        return { ok: true as const, storyIds: ['US-006', 'US-007'] };
      },
    } as never);
    const view = render(<KanbanBoard board={board} onMove={vi.fn()} session={core.session} projectId="p1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
    const drawer = await screen.findByRole('dialog', { name: /^US-001 / });
    await within(drawer).findByRole('region', { name: 'Description' });
    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Split story…' }));
    await userEvent.click(within(drawer).getByRole('button', { name: 'Start' }));
    act(() => core.server.emit('spec.reviewReady', { projectId: 'p1', runId: 's1', state: 'open' }));
    const dialog = await screen.findByRole('dialog', { name: 'Split US-001 into 2 stories' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Keep' }));

    // The board no longer lists the superseded story (US-209 AC-3).
    const withoutOriginal: BoardData = {
      ...board,
      columns: board.columns.map((c) => ({ ...c, cards: c.cards.filter((k) => k.storyId !== 'US-001') })),
    };
    view.rerender(<KanbanBoard board={withoutOriginal} onMove={vi.fn()} session={core.session} projectId="p1" />);
    const open = await screen.findByRole('dialog', { name: /^US-001 / });
    await waitFor(() => expect(open).toHaveTextContent('Split into US-006, US-007'));
  });

  it('AC-2: Discard changes nothing; a failed proposal shows the reason', async () => {
    const discardSplit = vi.fn(async () => ({ ok: true as const }));
    const keepSplit = vi.fn();
    const { drawer, server } = await setup({
      'specs.split': async () => ({ ok: true as const, runId: 's1' }),
      'specs.splitProposal': async () => proposal('failed'),
      'specs.discardSplit': discardSplit,
      'specs.keepSplit': keepSplit,
    });
    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Split story…' }));
    await userEvent.click(within(drawer).getByRole('button', { name: 'Start' }));
    act(() => server.emit('spec.reviewReady', { projectId: 'p1', runId: 's1', state: 'failed' }));
    const dialog = await screen.findByRole('dialog', { name: /^Split US-001/ });
    expect(dialog).toHaveTextContent('A split needs 2 to 4 parts (the agent proposed 1).');
    expect(within(dialog).queryByRole('button', { name: 'Keep' })).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Discard' }));
    expect(discardSplit).toHaveBeenCalledWith({ runId: 's1' });
    expect(keepSplit).not.toHaveBeenCalled();
  });

  it('AC-3: a superseded story links to its parts; a part links to its original', async () => {
    const core = await fakeCoreWithEvents({
      'stories.details': async () =>
        details({
          supersededBy: ['US-003', 'US-007'],
          editable: 'Split into US-003, US-007 — edit the new stories.',
          aiActions: { refine: 'x', review: null, split: 'x', chat: null },
        }),
      'quality.findings': async () => [],
    } as never);
    render(<KanbanBoard board={board} onMove={vi.fn()} session={core.session} projectId="p1" />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
    const drawer = await screen.findByRole('dialog', { name: /^US-001 / });
    expect(await within(drawer).findByText('Split into US-003, US-007 — edit the new stories.')).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'US-003' }));
    expect(await screen.findByRole('dialog', { name: /^US-003 / })).toBeInTheDocument();
  });
});

describe('US-211 AC-2/AC-4: Ask in chat', () => {
  it('opens the chat with the story; disabled with the capability explanation', async () => {
    const onAskInChat = vi.fn();
    const core = await fakeCoreWithEvents({ 'stories.details': async () => details(), 'quality.findings': async () => [] } as never);
    render(<KanbanBoard board={board} onMove={vi.fn()} session={core.session} projectId="p1" onAskInChat={onAskInChat} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
    const drawer = await screen.findByRole('dialog', { name: /^US-001 / });
    await within(drawer).findByRole('region', { name: 'Description' });
    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Ask in chat' }));
    expect(onAskInChat).toHaveBeenCalledWith({ storyId: 'US-001', title: 'Story US-001', path: PATH });
  });

  it('AC-4: not offered in limited mode (capability explanation)', async () => {
    const reason = 'Complete setup to use AI functions.';
    const core = await fakeCoreWithEvents({
      'stories.details': async () => details({ aiActions: { refine: null, review: null, split: null, chat: reason } }),
      'quality.findings': async () => [],
    } as never);
    render(<KanbanBoard board={board} onMove={vi.fn()} session={core.session} projectId="p1" onAskInChat={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
    const drawer = await screen.findByRole('dialog', { name: /^US-001 / });
    await within(drawer).findByRole('region', { name: 'Description' });
    await openAiMenu(drawer);
    const item = await screen.findByRole('menuitem', { name: /^Ask in chat/ });
    expect(item).toHaveAttribute('data-disabled');
    expect(item).toHaveTextContent(reason);
  });
});

describe('US-207 AC-2: a permission request of the drawer run is reachable from the run row', () => {
  it('shows Awaiting permission with a button that opens the pending decisions', async () => {
    const onOpenPending = vi.fn();
    let pending: unknown[] = [];
    const core = await fakeCoreWithEvents({
      'stories.details': async () => details(),
      'quality.findings': async () => [],
      'specs.refine': async () => ({ ok: true as const, runId: 'r1' }),
      'pending.list': async () => pending,
    } as never);
    render(<KanbanBoard board={board} onMove={vi.fn()} session={core.session} projectId="p1" onOpenPending={onOpenPending} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
    const drawer = await screen.findByRole('dialog', { name: /^US-001 / });
    await within(drawer).findByRole('region', { name: 'Description' });
    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Refine with AI…' }));
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'Instruction' }), 'Tighten.');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Start' }));
    const row = await within(drawer).findByRole('status', { name: 'AI run' });

    pending = [
      {
        storyId: null,
        runId: 'r1',
        title: 'Refine',
        items: [
          {
            kind: 'permission',
            permission: {
              id: 'p',
              runId: 'r1',
              projectId: 'p1',
              runKind: 'refine',
              toolName: 'Edit',
              input: {},
              cwd: '/',
              outsideWorkspace: false,
              requestedAt: 't',
            },
          },
        ],
      },
    ];
    act(() => core.server.emit('pending.changed', { projectId: 'p1' }));
    await userEvent.click(await within(row).findByRole('button', { name: 'Awaiting permission — review' }));
    expect(onOpenPending).toHaveBeenCalled();
  });

  it('shows a request the run raised before the drawer knew its run id (no later event)', async () => {
    const permission = {
      kind: 'permission',
      permission: {
        id: 'p',
        runId: 'r1',
        projectId: 'p1',
        runKind: 'refine',
        toolName: 'Edit',
        input: {},
        cwd: '/',
        outsideWorkspace: false,
        requestedAt: 't',
      },
    };
    const core = await fakeCoreWithEvents({
      'stories.details': async () => details(),
      'quality.findings': async () => [],
      'specs.refine': async () => ({ ok: true as const, runId: 'r1' }),
      'pending.list': async () => [{ storyId: null, runId: 'r1', title: 'Refine', items: [permission] }],
    } as never);
    render(<KanbanBoard board={board} onMove={vi.fn()} session={core.session} projectId="p1" onOpenPending={vi.fn()} />);
    await userEvent.click(screen.getByRole('button', { name: 'Open US-001' }));
    const drawer = await screen.findByRole('dialog', { name: /^US-001 / });
    await within(drawer).findByRole('region', { name: 'Description' });
    await openAiMenu(drawer);
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Refine with AI…' }));
    await userEvent.type(within(drawer).getByRole('textbox', { name: 'Instruction' }), 'Tighten.');
    await userEvent.click(within(drawer).getByRole('button', { name: 'Start' }));
    const row = await within(drawer).findByRole('status', { name: 'AI run' });
    expect(await within(row).findByRole('button', { name: 'Awaiting permission — review' })).toBeInTheDocument();
  });
});
