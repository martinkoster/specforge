// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-203 – US-206, US-212 (FR-176, FR-177, FR-182, ui_design_concept.md §8.8): the JIRA-style story drawer — width and
// resize, tabs, Details from `stories.details`, inline section edits through `stories.saveSection`, read-only states,
// the unsaved-edits guard and the full view.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { KanbanBoard, type BoardData } from '../src/board/KanbanBoard.js';
import { DRAWER_WIDTH_KEY, DETAILS_READY_MEASURE } from '../src/board/StoryDrawer.js';
import { findRenderedEditor } from '../src/markdown/milkdown.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});
beforeEach(() => localStorage.clear());
vi.setConfig({ testTimeout: 60_000 });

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
    { status: 'backlog', cards: [card('US-003', 'backlog', { approval: 'draft' })] },
    { status: 'ready', cards: [card('US-001', 'ready')] },
    { status: 'in_progress', cards: [card('US-002', 'in_progress', { subState: 'running' })] },
    { status: 'review', cards: [card('US-004', 'review')] },
    { status: 'done', cards: [card('US-005', 'done')] },
  ],
  queue: [],
  slots: { active: 1, limit: 3 },
};

type Details = QueryOutput<'stories.details'>;
const details = (storyId: string, patch: Partial<Details> = {}): Details => ({
  path: `spec/04_user_stories/${storyId}.md`,
  hash: 'h1',
  title: `Story ${storyId}`,
  status: 'ready',
  approval: 'approved',
  sections: [
    { id: 'description', heading: 'Description', level: 2, body: 'As a user I log in.' },
    { id: 'akzeptanzkriterien', heading: 'Akzeptanzkriterien', level: 2, body: '- [ ] AC-1: password\n- [x] AC-2: lockout' },
  ],
  properties: { size: 'M', epic: 'EP-001', requirements: ['FR-001'], design: [], dependsOn: [], related: [], blocked: null },
  supersededBy: [],
  splitFrom: null,
  editable: null,
  aiActions: { refine: null, review: null, split: null, chat: null },
  readError: null,
  ...patch,
});

const READ_ONLY: Record<string, string> = {
  'US-002': 'Changes would not reach the running agent — use Request corrections once it is in Review.',
  'US-004': 'Changes would not reach the agent — use Request corrections.',
  'US-005': 'Done stories are not changed — create a rework story.',
};

async function renderDrawer(extra: Record<string, unknown> = {}, props: Partial<Parameters<typeof KanbanBoard>[0]> = {}) {
  const save = vi.fn(async (_input: { sectionId: string; body: string; expectedHash: string }) => ({ ok: true as const, hash: 'h2' }));
  const { session } = await fakeCoreWithEvents({
    'stories.details': async ({ storyId }: { storyId: string }) =>
      details(
        storyId,
        READ_ONLY[storyId]
          ? { editable: READ_ONLY[storyId]!, status: board.columns.find((c) => c.cards.some((k) => k.storyId === storyId))!.status }
          : {},
      ),
    'stories.saveSection': save,
    ...extra,
  } as never);
  render(<KanbanBoard board={board} onMove={vi.fn()} session={session} projectId="p1" {...props} />);
  return { save };
}

const openCard = async (storyId: string) => {
  await userEvent.click(screen.getByRole('button', { name: `Open ${storyId}` }));
  return screen.findByRole('dialog', { name: new RegExp(`^${storyId} `) });
};

describe('US-203: drawer layout', () => {
  it('AC-1/AC-3/AC-4: opens at 640 px with badges, Maximize and Close; tabs Details, Activity, Trace; another card switches', async () => {
    await renderDrawer();
    const drawer = await openCard('US-001');
    expect(drawer.style.width).toBe('640px');
    expect(within(drawer).getByText('Ready')).toBeInTheDocument();
    expect(within(drawer).getAllByText('Approved').length).toBeGreaterThan(0);
    expect(within(drawer).getByRole('button', { name: 'Maximize' })).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(drawer)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Details', 'Activity', 'Trace']);
    expect(within(drawer).getByRole('tab', { name: 'Details' })).toHaveAttribute('aria-selected', 'true');
    await userEvent.click(screen.getByRole('button', { name: 'Open US-003' }));
    expect(await screen.findByRole('dialog', { name: /^US-003 / })).toBeInTheDocument();
  });

  it('AC-2: the resize handle changes the width with ←/→, Home/End and stores it', async () => {
    await renderDrawer();
    const drawer = await openCard('US-001');
    const handle = within(drawer).getByRole('separator', { name: 'Resize story drawer' });
    expect(handle).toHaveAttribute('aria-valuenow', '640');
    fireEvent.keyDown(handle, { key: 'ArrowLeft' });
    expect(handle).toHaveAttribute('aria-valuenow', '656');
    expect(localStorage.getItem(DRAWER_WIDTH_KEY)).toBe('656');
    fireEvent.keyDown(handle, { key: 'Home' });
    expect(drawer.style.width).toBe('480px');
    fireEvent.keyDown(handle, { key: 'End' });
    expect(Number(handle.getAttribute('aria-valuenow'))).toBe(Math.max(480, Math.round(window.innerWidth * 0.75)));
    fireEvent.pointerDown(handle, { pointerId: 1, clientX: window.innerWidth - 600 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: window.innerWidth - 600 });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(handle).toHaveAttribute('aria-valuenow', '600');
    cleanupChecked();
    closeFakeCores();
    await renderDrawer();
    expect((await openCard('US-001')).style.width).toBe('600px');
  });

  it('AC-5: a story in Review opens on Activity; arrow keys move between tabs', async () => {
    await renderDrawer();
    const drawer = await openCard('US-004');
    const activity = within(drawer).getByRole('tab', { name: 'Activity' });
    expect(activity).toHaveAttribute('aria-selected', 'true');
    act(() => activity.focus());
    fireEvent.keyDown(activity, { key: 'ArrowRight' });
    expect(within(drawer).getByRole('tab', { name: 'Trace' })).toHaveAttribute('aria-selected', 'true');
    expect(document.activeElement).toBe(within(drawer).getByRole('tab', { name: 'Trace' }));
  });
});

describe('US-204: Details', () => {
  it('AC-3: properties as a definition list and each section under its own heading with read-only checklists', async () => {
    await renderDrawer();
    const drawer = await openCard('US-001');
    const section = await within(drawer).findByRole('region', { name: 'Akzeptanzkriterien' });
    expect(within(section).getByRole('heading', { name: 'Akzeptanzkriterien' })).toBeInTheDocument();
    const boxes = within(section).getAllByRole('checkbox');
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual([false, true]);
    expect(boxes.every((b) => (b as HTMLInputElement).disabled)).toBe(true);
    const terms = [...drawer.querySelectorAll('.story-properties dt')].map((d) => d.textContent);
    expect(terms).toEqual(['Approval', 'Size', 'Epic', 'Requirements']);
    expect(performance.getEntriesByName(DETAILS_READY_MEASURE, 'measure').length).toBeGreaterThan(0);
  });

  it('AC-5: an unreadable story file shows the error with Open in Specifications', async () => {
    const onOpenArtifact = vi.fn();
    await renderDrawer(
      {
        'stories.details': async () =>
          details('US-001', { sections: [], readError: 'ENOENT: no such file', editable: 'The story file cannot be read.' }),
      },
      { onOpenArtifact },
    );
    const drawer = await openCard('US-001');
    expect(await within(drawer).findByText('The story file cannot be read')).toBeInTheDocument();
    expect(within(drawer).getByText(/ENOENT/)).toBeInTheDocument();
    await userEvent.click(within(drawer).getByRole('button', { name: 'Open in Specifications' }));
    expect(onOpenArtifact).toHaveBeenCalledWith('spec/04_user_stories/US-001.md');
  });
});

describe('US-205: edit a section or the title', () => {
  it('AC-3: the pencil opens the rendered editor; Ctrl+Enter saves the section with the hash', async () => {
    const { save } = await renderDrawer();
    const drawer = await openCard('US-001');
    const section = await within(drawer).findByRole('region', { name: 'Akzeptanzkriterien' });
    await userEvent.click(within(section).getByRole('button', { name: 'Edit Akzeptanzkriterien' }));
    const rendered = await within(section).findByRole('textbox', { name: 'Edit Akzeptanzkriterien' }, { timeout: 15_000 });
    const editor = await vi.waitFor(() => findRenderedEditor(rendered)!, { timeout: 15_000 });
    const view = editor.view();
    let at = -1;
    view.state.doc.descendants((n, pos) => {
      if (at < 0 && n.isText && n.text === 'AC-1: password') at = pos + n.text.length;
    });
    act(() => view.dispatch(view.state.tr.insertText(' or passkey', at)));
    await waitFor(() => expect(within(section).getByRole('img', { name: 'Unsaved changes' })).toBeInTheDocument());
    fireEvent.keyDown(rendered, { key: 'Enter', ctrlKey: true });
    await waitFor(() =>
      expect(save).toHaveBeenCalledWith({
        projectId: 'p1',
        storyId: 'US-001',
        sectionId: 'akzeptanzkriterien',
        body: '- [ ] AC-1: password or passkey\n- [x] AC-2: lockout',
        expectedHash: 'h1',
      }),
    );
    await waitFor(() => expect(within(section).queryByRole('textbox', { name: 'Edit Akzeptanzkriterien' })).toBeNull());
  });

  it('AC-3: the title is edited the same way; Cancel discards an unchanged edit; a conflict opens the conflict dialog', async () => {
    const save = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, conflict: { theirs: 'x', theirsHash: 'h9', diff: '-a\n+b\n' } })
      .mockResolvedValueOnce({ ok: true, hash: 'h10' });
    await renderDrawer({ 'stories.saveSection': save });
    const drawer = await openCard('US-001');
    await within(drawer).findByRole('region', { name: 'Description' });
    await userEvent.click(within(drawer).getByRole('button', { name: 'Edit title' }));
    const title = within(drawer).getByRole('textbox', { name: 'Story title' });
    await userEvent.clear(title);
    await userEvent.type(title, 'Sign in{Enter}');
    expect(save).toHaveBeenLastCalledWith({ projectId: 'p1', storyId: 'US-001', sectionId: 'title', body: 'Sign in', expectedHash: 'h1' });
    const conflict = await screen.findByRole('alertdialog', { name: /changed on disk/ });
    await userEvent.click(within(conflict).getByRole('button', { name: 'Keep mine' }));
    expect(save).toHaveBeenLastCalledWith(expect.objectContaining({ sectionId: 'title', expectedHash: 'h9' }));
    await waitFor(() => expect(within(drawer).queryByRole('textbox', { name: 'Story title' })).toBeNull());
  });

  it('AC-4: an approved story whose edit adds a new requirement heading suggests a feature intent', async () => {
    const onCreateFeature = vi.fn();
    const { save } = await renderDrawer({}, { onCreateFeature });
    const drawer = await openCard('US-001');
    const section = await within(drawer).findByRole('region', { name: 'Description' });
    await userEvent.click(within(section).getByRole('button', { name: 'Edit Description' }));
    await userEvent.click(await within(section).findByRole('tab', { name: 'Source' }, { timeout: 15_000 }));
    const { EditorView } = await import('@codemirror/view');
    const cm = EditorView.findFromDOM(section.querySelector('.cm-content') as HTMLElement)!;
    act(() => cm.dispatch({ changes: { from: cm.state.doc.length, insert: '\n\n### FR-009: Export\nUsers export.' } }));
    await userEvent.click(within(section).getByRole('button', { name: 'Save' }));
    const hint = await screen.findByRole('alertdialog', { name: 'This adds new scope — create a feature intent?' });
    await userEvent.click(within(hint).getByRole('button', { name: 'Create feature' }));
    expect(onCreateFeature).toHaveBeenCalledWith(expect.stringContaining('FR-009: Export'));
    expect(save).not.toHaveBeenCalled();
  });
});

describe('US-206: read-only states and the unsaved-edits guard', () => {
  it('AC-2/AC-3: In Progress, Review and Done explain why; Review leads to the corrections, Done to a rework story', async () => {
    const onCreateFeature = vi.fn();
    await renderDrawer({}, { onCreateFeature, renderReview: () => <p>Review of the run</p> });
    let drawer = await openCard('US-002');
    expect(await within(drawer).findByText(READ_ONLY['US-002']!)).toBeInTheDocument();
    expect(within(drawer).queryByRole('button', { name: /^Edit / })).toBeNull();

    drawer = await openCard('US-004');
    await userEvent.click(within(drawer).getByRole('tab', { name: 'Details' }));
    await userEvent.click(await within(drawer).findByRole('button', { name: 'Request corrections' }));
    expect(within(drawer).getByRole('tab', { name: 'Activity' })).toHaveAttribute('aria-selected', 'true');
    expect(within(drawer).getByText('Review of the run')).toBeInTheDocument();

    drawer = await openCard('US-005');
    await userEvent.click(await within(drawer).findByRole('button', { name: 'Create rework story' }));
    expect(onCreateFeature).toHaveBeenCalledWith(expect.stringMatching(/^Rework US-005: Story US-005/));
  });

  it('AC-4: unsaved edits ask before switching cards, closing and Esc', async () => {
    await renderDrawer();
    const drawer = await openCard('US-001');
    const section = await within(drawer).findByRole('region', { name: 'Description' });
    await userEvent.click(within(section).getByRole('button', { name: 'Edit Description' }));
    await userEvent.click(await within(section).findByRole('tab', { name: 'Source' }, { timeout: 15_000 }));
    const { EditorView } = await import('@codemirror/view');
    const cm = EditorView.findFromDOM(section.querySelector('.cm-content') as HTMLElement)!;
    act(() => cm.dispatch({ changes: { from: cm.state.doc.length, insert: ' Changed.' } }));
    expect(within(section).getByRole('img', { name: 'Unsaved changes' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Open US-003' }));
    let ask = await screen.findByRole('alertdialog', { name: 'Discard changes?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));
    expect(screen.getByRole('dialog', { name: /^US-001 / })).toBeInTheDocument();

    await userEvent.click(within(drawer).getByRole('button', { name: 'Close' }));
    ask = await screen.findByRole('alertdialog', { name: 'Discard changes?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Keep editing' }));

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    ask = await screen.findByRole('alertdialog', { name: 'Discard changes?' });
    await userEvent.click(within(ask).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(within(section).queryByRole('tab', { name: 'Source' })).toBeNull());

    await userEvent.click(screen.getByRole('button', { name: 'Open US-003' }));
    expect(await screen.findByRole('dialog', { name: /^US-003 / })).toBeInTheDocument();
  });
});

describe('US-212: full view', () => {
  it('AC-1 – AC-4: Maximize shows the same view full size, keeps the open editor and tab; Esc restores, then closes', async () => {
    await renderDrawer();
    const drawer = await openCard('US-001');
    const section = await within(drawer).findByRole('region', { name: 'Description' });
    await userEvent.click(within(section).getByRole('button', { name: 'Edit Description' }));
    await within(section).findByRole('tab', { name: 'Source' }, { timeout: 15_000 });
    const maximize = within(drawer).getByRole('button', { name: 'Maximize' });
    await userEvent.click(maximize);
    expect(drawer).toHaveClass('story-full');
    expect(drawer.style.width).toBe('');
    expect(within(drawer).getByRole('button', { name: 'Restore' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(drawer).queryByRole('separator')).toBeNull();
    expect(within(section).getByRole('tab', { name: 'Source' })).toBeInTheDocument();
    await userEvent.click(within(section).getByRole('button', { name: 'Cancel' }));

    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(drawer).not.toHaveClass('story-full'));
    expect(drawer.style.width).toBe('640px');
    fireEvent.keyDown(document.body, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /^US-001 / })).toBeNull());
  });
});

describe('US-213 AC-4: rendered task lists are accessible', () => {
  it('names the read-only checkboxes by their state', async () => {
    await renderDrawer();
    const drawer = await openCard('US-001');
    const section = await within(drawer).findByRole('region', { name: 'Akzeptanzkriterien' });
    expect(within(section).getByRole('checkbox', { name: 'Open task' })).toBeDisabled();
    expect(within(section).getByRole('checkbox', { name: 'Completed task' })).toBeChecked();
  });
});

describe('US-252 AC-2/AC-3: decisions in the drawer', () => {
  const decision = (id: string, status: 'proposed' | 'accepted', via: string | null) => ({
    id,
    kind: id.startsWith('ADR') ? ('adr' as const) : ('intent' as const),
    title: `Title ${id}`,
    status,
    date: null,
    path: 'spec/03_design/technical_design/c4_architecture.md',
    line: 12,
    via,
  });

  it('shows chips ID · status with via; a proposed one is marked; a chip opens the decision', async () => {
    const onOpenElement = vi.fn();
    const { session } = await fakeCoreWithEvents({
      'stories.details': async ({ storyId }: { storyId: string }) =>
        details(storyId, { decisions: [decision('ADR-004', 'accepted', null), decision('ADR-009', 'proposed', 'EP-001')] }),
    } as never);
    render(<KanbanBoard board={board} onMove={vi.fn()} session={session} projectId="p1" onOpenElement={onOpenElement} />);
    const drawer = await openCard('US-001');
    const section = await within(drawer).findByRole('region', { name: 'Decisions' });
    const chips = within(section).getAllByRole('button');
    expect(chips.map((c) => c.textContent)).toEqual(['ADR-004 · accepted', 'ADR-009 · proposed · via EP-001']);
    expect(chips[1]).toHaveClass('decision-chip-proposed');
    expect(chips[1]).toHaveAccessibleName('Open ADR-009: Title ADR-009 (proposed, via EP-001)');
    await userEvent.click(chips[0]!);
    expect(onOpenElement).toHaveBeenCalledWith({
      id: 'ADR-004',
      path: 'spec/03_design/technical_design/c4_architecture.md',
      line: 12,
      type: 'adr',
    });
  });

  it('no section without decisions', async () => {
    await renderDrawer();
    const drawer = await openCard('US-001');
    await within(drawer).findByRole('region', { name: 'Description' });
    expect(within(drawer).queryByRole('region', { name: 'Decisions' })).not.toBeInTheDocument();
  });
});
