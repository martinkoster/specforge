// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// D53 in the Specifications area: US-241 type tabs, US-242 file chips and picker, US-248 decision register.
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { SpecificationsArea, type SpecificationsAreaProps } from '../src/specs/SpecificationsArea.js';
import { FileChoice } from '../src/specs/FileChoice.js';
import { DecisionRegister, filterDecisions, type DecisionEntry } from '../src/specs/DecisionRegister.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { cleanupChecked } from './styled-controls.js';

vi.setConfig({ testTimeout: 60_000 });
beforeAll(async () => {
  await import('../src/markdown/milkdown.js');
});
beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const file = (path: string, approval: 'draft' | 'approved' = 'approved') => ({ path, approval, invalid: null });
const FR = 'spec/02_requirements/functional_requirements.md';
const NFR = 'spec/02_requirements/non_functional_requirements.md';
const UC = 'spec/03_design/functional_design/use_cases.md';
const C4 = 'spec/03_design/technical_design/c4_architecture.md';
const stories = Array.from({ length: 12 }, (_, i) =>
  file(`spec/04_user_stories/US-${String(i + 1).padStart(3, '0')}-story-${i + 1}.md`, 'draft'),
);

const ENTRIES: DecisionEntry[] = [
  { id: 'ADR-001', kind: 'adr', title: 'Electron', status: 'accepted', date: '2026-10-13', path: C4, line: 3 },
  { id: 'ADR-002', kind: 'adr', title: 'Pipeline model', status: 'proposed', date: null, path: C4, line: 7 },
  {
    id: 'D36',
    kind: 'intent',
    title: 'Configurable pipeline',
    status: 'accepted',
    date: '2026-12-08',
    path: 'spec/01_intent/intent.md',
    line: 40,
  },
];

async function setup(overrides: Record<string, unknown> = {}, props: Partial<SpecificationsAreaProps> = {}) {
  const read = vi.fn(async ({ path }: { path: string }) => ({
    content: path === C4 ? '# C4\n\n### ADR-001: Electron\n\nText.\n\n### ADR-002: Pipeline model\n\nMore.\n' : `# ${path}\n\nText.\n`,
    hash: `h:${path}`,
  }));
  const { session, server } = await fakeCoreWithEvents({
    'artifacts.list': async () => [
      { kind: 'intent', label: 'Intent', artifacts: [file('spec/01_intent/intent.md')] },
      { kind: 'requirements', label: 'Requirements', artifacts: [file(FR, 'draft'), file(NFR)] },
      { kind: 'design', label: 'Design', artifacts: [file(UC), file(C4)] },
      { kind: 'story', label: 'Stories', artifacts: stories },
    ],
    'trace.issues': async () => [],
    'artifact.read': read as never,
    'decisions.register': async () => ({ entries: ENTRIES, files: [{ path: C4, adrCount: 2 }], nextAdrId: 'ADR-003' }),
    'decisions.list': async () => [],
    'specs.openReview': async () => null,
    'epics.list': async () => [],
    ...overrides,
  } as never);
  const view = render(<SpecificationsArea session={session} projectId="p1" {...props} />);
  return { read, session, view, server };
}

describe('US-241: specification types as tabs', () => {
  it('AC-1: six tabs with counts and draft markers; no artifact list on the left', async () => {
    await setup();
    const list = await screen.findByRole('tablist', { name: 'Specification types' });
    expect(
      within(list)
        .getAllByRole('tab')
        .map((t) => t.childNodes[0]!.textContent),
    ).toEqual(['Requirements', 'Design', 'Epics & Stories', 'Test concepts', 'Decisions', 'Intent & other']);
    expect(within(list).getByRole('tab', { name: 'Requirements' })).toHaveAttribute('aria-description', '2 files, drafts');
    expect(within(list).getByRole('tab', { name: 'Decisions' })).toHaveAttribute('aria-description', '3 files');
    expect(screen.queryByRole('navigation', { name: 'Specifications' })).toBeNull();
    expect(document.querySelector('.artifact-list')).toBeNull();
  });

  it('AC-2: an empty type is muted with its reason and offers the creating action', async () => {
    await setup();
    const tests = await screen.findByRole('tab', { name: 'Test concepts' });
    expect(tests).toHaveClass('area-tab-muted');
    expect(tests).toHaveAttribute('aria-description', 'No test concepts yet');
    fireEvent.click(tests);
    const panel = screen.getByRole('tabpanel');
    expect(within(panel).getByText('No test concepts yet')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Generate test concepts' })).toBeInTheDocument();
  });

  it('AC-3: the Generate panel sits in its tab (collapsed when the tab has files); Epics only in Epics & Stories', async () => {
    await setup();
    const requirements = await screen.findByRole('tabpanel');
    const generate = await within(requirements).findByRole('region', { name: 'Generate with AI' });
    await userEvent.click(within(generate).getByRole('button', { name: 'Generate with AI…' }));
    expect(within(generate).queryByRole('combobox', { name: 'Target' })).toBeNull();
    expect(within(generate).getByRole('button', { name: 'Generate requirements' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Epics' })).toBeNull();
    fireEvent.click(screen.getByRole('tab', { name: 'Epics & Stories' }));
    const panel = screen.getByRole('tabpanel');
    await userEvent.click(within(panel).getByRole('button', { name: 'Generate with AI…' }));
    expect(within(panel).getByRole('combobox', { name: 'Target' })).toHaveTextContent('EpicsUser stories');
  });

  it('AC-4: the chosen tab and file are remembered per project; a requested path opens its tab', async () => {
    const { read } = await setup();
    await waitFor(() => expect(read).toHaveBeenCalledWith({ projectId: 'p1', path: FR }));
    fireEvent.click(await screen.findByRole('tab', { name: 'Design' }));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith({ projectId: 'p1', path: UC }));
    fireEvent.click(screen.getByRole('tab', { name: 'c4_architecture.md' }));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith({ projectId: 'p1', path: C4 }));
    expect(localStorage.getItem('specforge.specs.tab.p1')).toBe('design');
    cleanupChecked();
    const again = await setup();
    await waitFor(() => expect(again.read).toHaveBeenCalledWith({ projectId: 'p1', path: C4 }));
    expect(await screen.findByRole('tab', { name: 'Design' })).toHaveAttribute('aria-selected', 'true');
  });

  it('AC-5: the document column has no list column next to it', async () => {
    await setup();
    await screen.findByRole('textbox', { name: `Edit ${FR}` }, { timeout: 15_000 });
    const layout = document.querySelector('.specifications-layout')!;
    expect(layout.children).toHaveLength(2);
    expect(layout.firstElementChild).toHaveClass('artifact-editor');
  });
});

describe('US-242: file chips and picker', () => {
  it('AC-1: up to eight files are chips with the status as description', () => {
    const onSelect = vi.fn();
    render(<FileChoice files={[file(FR, 'draft'), file(NFR)]} selected={NFR} onSelect={onSelect} />);
    const chips = screen.getByRole('tablist', { name: 'Files' });
    const fr = within(chips).getByRole('tab', { name: 'functional_requirements.md' });
    expect(fr).toHaveAttribute('aria-description', 'Draft');
    expect(fr.querySelector('.file-dot-draft')).not.toBeNull();
    expect(within(chips).getByRole('tab', { name: 'non_functional_requirements.md' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(fr, { key: 'ArrowRight' });
    expect(onSelect).toHaveBeenCalledWith(NFR);
    fireEvent.click(fr);
    expect(onSelect).toHaveBeenLastCalledWith(FR);
  });

  it('AC-2: more files are chosen in a searchable picker with ↑/↓/Enter and Esc', async () => {
    const onSelect = vi.fn();
    render(<FileChoice files={stories} selected={stories[0]!.path} onSelect={onSelect} />);
    expect(screen.queryByRole('tablist', { name: 'Files' })).toBeNull();
    const button = screen.getByRole('button', { name: /US-001-story-1/ });
    await userEvent.click(button);
    const search = screen.getByRole('combobox', { name: 'Search files' });
    expect(search).toHaveFocus();
    await userEvent.type(search, 'story-1');
    const options = within(screen.getByRole('listbox', { name: 'Files' })).getAllByRole('option');
    expect(options.map((o) => o.textContent)).toEqual([
      'US-001-story-1Draft',
      'US-010-story-10Draft',
      'US-011-story-11Draft',
      'US-012-story-12Draft',
    ]);
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{ArrowUp}{Enter}');
    expect(onSelect).toHaveBeenCalledWith(stories[9]!.path);
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox')).toBeNull();
  });

  it('AC-3: 500 files filter fast and at most 200 rows render', async () => {
    const many = Array.from({ length: 500 }, (_, i) => file(`spec/04_user_stories/US-${i + 1}-item.md`));
    render(<FileChoice files={many} selected={null} onSelect={() => undefined} />);
    await userEvent.click(screen.getByRole('button', { name: 'Choose a file (500)' }));
    expect(screen.getAllByRole('option')).toHaveLength(200);
    expect(screen.getByText('300 more — type to narrow the list.')).toBeInTheDocument();
    const search = screen.getByRole('combobox', { name: 'Search files' });
    const start = performance.now();
    fireEvent.change(search, { target: { value: 'US-49' } });
    expect(performance.now() - start).toBeLessThan(100);
    expect(screen.getAllByRole('option')).toHaveLength(11);
  });

  it('AC-4: with unsaved changes another file asks Discard changes? first', async () => {
    const { read } = await setup();
    const editor = await screen.findByRole('tablist', { name: 'Editor view' }, { timeout: 15_000 });
    fireEvent.click(within(editor).getByRole('tab', { name: 'Source' }));
    const source = await screen.findByRole('textbox', { name: `Edit ${FR}` });
    const { EditorView } = await import('@codemirror/view');
    const cm = EditorView.findFromDOM(source)!;
    act(() => cm.dispatch({ changes: { from: 0, insert: 'X' } }));
    await screen.findByText('Unsaved changes');
    fireEvent.click(screen.getByRole('tab', { name: 'non_functional_requirements.md' }));
    const dialog = await screen.findByRole('alertdialog', { name: 'Discard changes?' });
    expect(read).not.toHaveBeenCalledWith({ projectId: 'p1', path: NFR });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith({ projectId: 'p1', path: NFR }));
  });
});

describe('US-248: decision register', () => {
  it('AC-1: filters by type and status with counts and by search words', () => {
    expect(filterDecisions(ENTRIES, { kinds: ['adr'], statuses: [], query: '' }).map((e) => e.id)).toEqual(['ADR-001', 'ADR-002']);
    expect(filterDecisions(ENTRIES, { kinds: [], statuses: ['proposed'], query: '' }).map((e) => e.id)).toEqual(['ADR-002']);
    expect(filterDecisions(ENTRIES, { kinds: [], statuses: [], query: 'pipeline' }).map((e) => e.id)).toEqual(['ADR-002', 'D36']);
    render(<DecisionRegister entries={ENTRIES} selectedId={null} onOpen={() => undefined} onReview={() => undefined} />);
    const status = screen.getByRole('group', { name: 'Decision status' });
    fireEvent.click(within(status).getByRole('button', { name: 'Proposed (1)' }));
    expect(within(status).getByRole('button', { name: 'Proposed (1)' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getAllByRole('button', { name: /^Open / }).map((b) => b.textContent)).toEqual(['ADR-002']);
    fireEvent.click(within(status).getByRole('button', { name: 'Proposed (1)' }));
    fireEvent.click(within(screen.getByRole('group', { name: 'Decision type' })).getByRole('button', { name: 'Intent (1)' }));
    expect(screen.getAllByRole('button', { name: /^Open / }).map((b) => b.textContent)).toEqual(['D36']);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search decisions' }), { target: { value: 'nothing' } });
    expect(screen.getByText('No decision matches the filters.')).toBeInTheDocument();
  });

  it('AC-2/AC-3: choosing an entry opens the file at its line; a proposed ADR links to the decision review', async () => {
    const decisionList = vi.fn(async () => [
      {
        id: 'd1',
        type: 'adr' as const,
        sourceRef: `${C4}#ADR-002`,
        title: 'ADR-002: Pipeline model',
        context: 'Context of the pipeline.',
        options: [],
        state: 'open' as const,
        decision: null,
        decidedAt: null,
        optionsRunId: null,
      },
    ]);
    const { read } = await setup({ 'decisions.list': decisionList });
    fireEvent.click(await screen.findByRole('tab', { name: 'Decisions' }));
    const register = await screen.findByRole('region', { name: 'Decision register' });
    expect(within(register).getByText('Proposed', { selector: '.badge span' })).toBeInTheDocument();
    await userEvent.click(within(register).getByRole('button', { name: 'Open ADR-002: Pipeline model' }));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith({ projectId: 'p1', path: C4 }));
    expect(screen.getByRole('tab', { name: 'Decisions' })).toHaveAttribute('aria-selected', 'true');
    const rendered = await screen.findByRole('textbox', { name: `Edit ${C4}` }, { timeout: 15_000 });
    await waitFor(() => expect(rendered.querySelector('.rendered-focus')).toHaveTextContent('ADR-002: Pipeline model'), {
      timeout: 15_000,
    });
    expect(within(register).getByRole('button', { name: 'Open ADR-002: Pipeline model' }).closest('tr')).toHaveAttribute(
      'aria-current',
      'true',
    );

    await userEvent.click(within(register).getByRole('button', { name: 'Review in decision review' }));
    expect(await screen.findByText('Context of the pipeline.')).toBeInTheDocument();
  });

  it('AC-4: without decisions the tab shows the empty state', async () => {
    render(
      <DecisionRegister entries={[]} selectedId={null} onOpen={() => undefined} onReview={() => undefined} onNewAdr={() => undefined} />,
    );
    expect(screen.getByText('No decisions recorded yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'New ADR' })).toBeInTheDocument();
  });

  it('AC-5: the register is keyboard operable', async () => {
    const onOpen = vi.fn();
    render(<DecisionRegister entries={ENTRIES} selectedId={null} onOpen={onOpen} onReview={() => undefined} />);
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'ADR (2)' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'ADR (2)' })).toHaveAttribute('aria-pressed', 'true');
    screen.getByRole('button', { name: 'Open ADR-001: Electron' }).focus();
    await userEvent.keyboard('{Enter}');
    expect(onOpen).toHaveBeenCalledWith(ENTRIES[0]);
  });
});

describe('US-249: New ADR', () => {
  const NEW_TEXT =
    '# C4\n\n### ADR-001: Electron\n\nText.\n\n### ADR-002: Pipeline model\n\nMore.\n\n### ADR-003: Use tabs\n**Status**: Proposed (2026-12-21)\n';

  it('AC-1: asks for a title and the file (two files with ADRs), defaulting to the one with most ADRs, with a preview', async () => {
    const newAdr = vi.fn(async () => ({ ok: true, id: 'ADR-003', path: C4, line: 11, text: NEW_TEXT, hash: `h:${C4}` }));
    await setup({
      'decisions.register': async () => ({
        entries: ENTRIES,
        files: [
          { path: UC, adrCount: 1 },
          { path: C4, adrCount: 2 },
        ],
        nextAdrId: 'ADR-003',
      }),
      'decisions.newAdr': newAdr,
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Decisions' }));
    await userEvent.click(await screen.findByRole('button', { name: 'New ADR' }));
    const dialog = screen.getByRole('dialog', { name: 'New ADR' });
    const fileSelect = within(dialog).getByRole('combobox', { name: 'File' });
    expect(fileSelect).toHaveValue(C4);
    expect(dialog).toHaveTextContent('Will be ADR-003 in 03_design/technical_design/c4_architecture.md');
    const create = within(dialog).getByRole('button', { name: 'Create ADR' });
    expect(create).toBeDisabled();
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Use tabs');
    await userEvent.selectOptions(fileSelect, UC);
    expect(dialog).toHaveTextContent('Will be ADR-003 in 03_design/functional_design/use_cases.md');
    await userEvent.click(create);
    expect(newAdr).toHaveBeenCalledWith({ projectId: 'p1', title: 'Use tabs', path: UC });
  });

  it('AC-3: the editor opens at the new heading with the change unsaved; saving writes it with the conflict check', async () => {
    const save = vi.fn(async () => ({ ok: true, hash: 'h2' }));
    await setup({
      'decisions.newAdr': async () => ({ ok: true, id: 'ADR-003', path: C4, line: 11, text: NEW_TEXT, hash: `h:${C4}` }),
      'artifact.save': save,
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Decisions' }));
    await userEvent.click(await screen.findByRole('button', { name: 'New ADR' }));
    const dialog = screen.getByRole('dialog', { name: 'New ADR' });
    expect(within(dialog).queryByRole('combobox', { name: 'File' })).not.toBeInTheDocument();
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'Use tabs{Enter}');

    expect(await screen.findByText('Unsaved changes')).toBeInTheDocument();
    const rendered = await screen.findByRole('textbox', { name: `Edit ${C4}` }, { timeout: 15_000 });
    await waitFor(() => expect(rendered.querySelector('.rendered-focus')).toHaveTextContent('ADR-003: Use tabs'), { timeout: 15_000 });
    await userEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(save).toHaveBeenCalledWith({ projectId: 'p1', path: C4, content: NEW_TEXT, expectedHash: `h:${C4}` });
  });

  it('a refusal is shown in the dialog', async () => {
    await setup({ 'decisions.newAdr': async () => ({ ok: false, reason: 'No design file with ADRs yet — choose a file.' }) });
    fireEvent.click(await screen.findByRole('tab', { name: 'Decisions' }));
    await userEvent.click(await screen.findByRole('button', { name: 'New ADR' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Title' }), 'Anything{Enter}');
    expect(await within(screen.getByRole('dialog', { name: 'New ADR' })).findByRole('alert')).toHaveTextContent(
      'No design file with ADRs yet',
    );
  });
});

describe('US-249: New ADR without any ADR yet', () => {
  it('offers the design files', async () => {
    const newAdr = vi.fn(async () => ({ ok: false, reason: 'stop' }));
    await setup({ 'decisions.register': async () => ({ entries: [], files: [], nextAdrId: 'ADR-001' }), 'decisions.newAdr': newAdr });
    fireEvent.click(await screen.findByRole('tab', { name: 'Decisions' }));
    await userEvent.click(await screen.findByRole('button', { name: 'New ADR' }));
    const dialog = screen.getByRole('dialog', { name: 'New ADR' });
    expect(
      within(within(dialog).getByRole('combobox', { name: 'File' }))
        .getAllByRole('option')
        .map((o) => o.getAttribute('value')),
    ).toEqual([UC, C4]);
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Title' }), 'First{Enter}');
    expect(newAdr).toHaveBeenCalledWith({ projectId: 'p1', title: 'First', path: UC });
  });
});

describe('US-250 AC-1/AC-2: opened from the dashboard card', () => {
  it('opens the register, an ADR at its line, or the decision review', async () => {
    const done = vi.fn();
    const { read } = await setup({}, { decisionRequest: { id: 'ADR-002', review: false }, onDecisionRequestDone: done });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Decisions' })).toHaveAttribute('aria-selected', 'true'));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith({ projectId: 'p1', path: C4 }));
    const register = screen.getByRole('region', { name: 'Decision register' });
    expect(within(register).getByRole('button', { name: 'Open ADR-002: Pipeline model' }).closest('tr')).toHaveAttribute(
      'aria-current',
      'true',
    );
    expect(done).toHaveBeenCalled();
  });

  it('review: true opens the decision review at the ADR', async () => {
    await setup(
      {
        'decisions.list': async () => [
          {
            id: 'd1',
            type: 'adr',
            sourceRef: `${C4}#ADR-002`,
            title: 'ADR-002: Pipeline model',
            context: 'Context of the pipeline.',
            options: [],
            state: 'open',
            decision: null,
            decidedAt: null,
            optionsRunId: null,
          },
        ],
      },
      { decisionRequest: { id: 'ADR-002', review: true } },
    );
    expect(await screen.findByText('Context of the pipeline.')).toBeInTheDocument();
  });

  it('id: null shows the register', async () => {
    await setup({}, { decisionRequest: { id: null, review: false } });
    expect(await screen.findByRole('region', { name: 'Decision register' })).toBeInTheDocument();
  });
});

describe('US-251 AC-3/AC-4: an element from Go to element', () => {
  it('opens its tab and file at the line; unsaved changes ask Discard changes? first', async () => {
    const { read, session, view } = await setup();
    const editor = await screen.findByRole('tablist', { name: 'Editor view' }, { timeout: 15_000 });
    fireEvent.click(within(editor).getByRole('tab', { name: 'Source' }));
    const source = await screen.findByRole('textbox', { name: `Edit ${FR}` });
    const { EditorView } = await import('@codemirror/view');
    act(() => EditorView.findFromDOM(source)!.dispatch({ changes: { from: 0, insert: 'X' } }));
    await screen.findByText('Unsaved changes');

    const done = vi.fn();
    view.rerender(
      <SpecificationsArea
        session={session}
        projectId="p1"
        elementRequest={{ path: C4, id: 'ADR-002', line: 7 }}
        onElementRequestDone={done}
      />,
    );
    const dialog = await screen.findByRole('alertdialog', { name: 'Discard changes?' });
    expect(read).not.toHaveBeenCalledWith({ projectId: 'p1', path: C4 });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(read).toHaveBeenLastCalledWith({ projectId: 'p1', path: C4 }));
    expect(screen.getByRole('tab', { name: 'Design' })).toHaveAttribute('aria-selected', 'true');
    expect(done).toHaveBeenCalled();
  });
});

describe('US-248 AC-4: the register reloads when the index changes', () => {
  it('re-reads the register on project.changed', async () => {
    let entries = ENTRIES;
    const { server } = await setup({
      'decisions.register': async () => ({ entries, files: [{ path: C4, adrCount: 2 }], nextAdrId: 'ADR-003' }),
    });
    fireEvent.click(await screen.findByRole('tab', { name: 'Decisions' }));
    const register = await screen.findByRole('region', { name: 'Decision register' });
    expect(within(register).queryByRole('button', { name: 'Open ADR-003: Tabs' })).toBeNull();
    entries = [...ENTRIES, { id: 'ADR-003', kind: 'adr', title: 'Tabs', status: 'proposed', date: null, path: C4, line: 12 }];
    await vi.waitFor(() => {
      act(() => server.emit('project.changed', { projectId: 'p1' }));
      expect(within(register).getByRole('button', { name: 'Open ADR-003: Tabs' })).toBeInTheDocument();
    });
  });
});
