// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-141 (FR-135, UF-12): the focus zone — next step and chips for everything waiting for the user.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { DashboardArea } from '../src/dashboard/DashboardArea.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const dashboard: QueryOutput<'dashboard.get'> = {
  storyCounts: { backlog: 2, ready: 1, in_progress: 1, review: 1, done: 3 },
  progress: { done: 3, total: 8 },
  runs: { active: 1, queued: 2 },
  pendingDecisions: 0,
  unmerged: 0,
  activity: [],
  artifacts: [],
  epics: [],
  kanbanEnabled: true,
};

const nextStep = {
  code: 'review_stories',
  label: 'Review US-003',
  reason: 'Completed implementations are waiting for your review.',
  target: { area: 'kanban', storyId: 'US-003' },
};

const workshop = {
  session: {
    id: 'w1',
    projectId: 'p1',
    intentPath: 'spec/01_intent/intent.md',
    state: 'paused' as const,
    agentSessionId: 's1',
    skillHash: 'h',
    keyPoints: [
      { id: 'problem', label: 'Problem', coverage: 'covered' as const },
      { id: 'goals', label: 'Goals', coverage: 'partial' as const },
      { id: 'risks', label: 'Risks', coverage: 'open' as const },
    ],
    summary: '',
    createdAt: 'now',
    updatedAt: 'now',
  },
  turns: [],
  running: false,
};

type Checklist = QueryOutput<'setupChecklist.get'>;
const checklist = (open: number, dismissed = false): Checklist => ({
  dismissed,
  items: [
    {
      id: 'spec_root',
      label: 'Specification folder',
      status: 'done',
      detail: 'spec/',
      action: 'Project settings',
      target: { area: 'settings', section: 'project' },
    },
    ...(['intent', 'skills', 'dod', 'checks', 'approval_rules', 'provider'] as const).slice(0, open).map((id, i) => ({
      id,
      label: `Item ${i}`,
      status: 'missing' as const,
      detail: 'Missing',
      action: 'Set up',
      target: { area: 'setup' as const },
    })),
  ],
});

const decision = (id: string): QueryOutput<'decisions.list'>[number] => ({
  id,
  type: 'adr',
  sourceRef: 'spec/03_design/technical_design/c4_architecture.md',
  title: `${id} title`,
  context: '',
  options: [],
  state: 'open',
  decision: null,
  decidedAt: null,
  optionsRunId: null,
});

interface Setup {
  next?: typeof nextStep | null;
  pending?: number;
  decisions?: number;
  paused?: boolean;
  drafts?: number;
  open?: number;
  handlers?: ContractHandlers;
}

async function renderFocus(setup: Setup = {}) {
  const props = {
    onNextStep: vi.fn(),
    onOpenArtifact: vi.fn(),
    onOpenEpic: vi.fn(),
    onOpenKanban: vi.fn(),
    onOpenPending: vi.fn(),
    onOpenPhase: vi.fn(),
    onAddFeature: vi.fn(),
    onResumeWorkshop: vi.fn(),
    onSetupItem: vi.fn(),
  };
  const session = await fakeCore({
    'dashboard.get': async () => ({ ...dashboard, pendingDecisions: setup.pending ?? 0 }),
    'workshop.current': async () => (setup.paused ? workshop : null),
    'features.wizard.drafts': async () =>
      Array.from({ length: setup.drafts ?? 0 }, (_, i) => ({
        id: `d${i}`,
        title: `Draft ${i}`,
        step: 'describe' as const,
        updatedAt: 'now',
      })),
    'decisions.list': async () => Array.from({ length: setup.decisions ?? 0 }, (_, i) => decision(`ADR-00${i}`)),
    'setupChecklist.get': async () => checklist(setup.open ?? 0),
    ...setup.handlers,
  });
  render(
    <DashboardArea session={session} projectId="p1" nextStep={setup.next === undefined ? nextStep : setup.next} phases={null} {...props} />,
  );
  const zone = await screen.findByRole('region', { name: 'Waiting for you' });
  await screen.findByRole('region', { name: 'Stories' });
  return { zone, props };
}

describe('US-141 AC-1: next step and chips in one focus zone', () => {
  it('shows the next step and a chip per waiting item', async () => {
    const { zone, props } = await renderFocus({ pending: 4, decisions: 2, paused: true, drafts: 1, open: 2 });
    const next = within(zone).getByRole('region', { name: 'Next step' });
    await userEvent.click(within(next).getByRole('button', { name: 'Review US-003' }));
    expect(props.onNextStep).toHaveBeenCalledWith(nextStep.target);

    await userEvent.click(within(zone).getByRole('button', { name: '4 pending decisions' }));
    expect(props.onOpenPending).toHaveBeenCalled();
    expect(await within(zone).findByRole('button', { name: 'Review decisions (2 open)' })).toBeInTheDocument();
    await userEvent.click(within(zone).getByRole('button', { name: 'Resume the paused workshop (1 of 3 key points)' }));
    expect(props.onResumeWorkshop).toHaveBeenCalled();
    await userEvent.click(within(zone).getByRole('button', { name: 'Resume Draft 0' }));
    expect(props.onAddFeature).toHaveBeenCalledWith('d0');

    const setupChip = await within(zone).findByRole('button', { name: 'Setup: 2 open' });
    expect(setupChip).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('region', { name: 'Set up this project' })).not.toBeInTheDocument();
    await userEvent.click(setupChip);
    expect(setupChip).toHaveAttribute('aria-expanded', 'true');
    const checklistCard = within(zone).getByRole('region', { name: 'Set up this project' });
    await userEvent.click(within(checklistCard).getAllByRole('button', { name: 'Set up' })[0]!);
    expect(props.onSetupItem).toHaveBeenCalledWith({ area: 'setup' });
  });

  it('shows up to three draft chips, then +n more', async () => {
    const { zone } = await renderFocus({ drafts: 5 });
    await within(zone).findByRole('button', { name: 'Resume Draft 2' });
    expect(within(zone).queryByRole('button', { name: 'Resume Draft 3' })).not.toBeInTheDocument();
    await userEvent.click(within(zone).getByRole('button', { name: 'Show 2 more draft features' }));
    expect(within(zone).getByRole('button', { name: 'Resume Draft 4' })).toBeInTheDocument();
  });
});

describe('US-141 AC-2: chips only for existing items', () => {
  it('says nothing is waiting without a next step and items', async () => {
    const { zone } = await renderFocus({ next: null });
    expect(await within(zone).findByText('Nothing is waiting for you')).toBeInTheDocument();
    expect(within(zone).queryAllByRole('button')).toHaveLength(0);
  });

  it('a dismissed setup checklist has no chip', async () => {
    const { zone } = await renderFocus({ next: null, handlers: { 'setupChecklist.get': async () => checklist(2, true) } });
    expect(await within(zone).findByText('Nothing is waiting for you')).toBeInTheDocument();
  });
});

describe('US-141 AC-3: no separate full-width blocks', () => {
  it('has no separate workshop, draft, decisions or setup blocks outside the zone', async () => {
    const { zone } = await renderFocus({ pending: 1, decisions: 1, paused: true, drafts: 1, open: 1 });
    await within(zone).findByRole('button', { name: 'Setup: 1 open' });
    expect(screen.queryByRole('region', { name: 'Intent workshop' })).not.toBeInTheDocument();
    expect(screen.queryByRole('list', { name: 'Draft features' })).not.toBeInTheDocument();
    expect(document.querySelector('.decisions-entry')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Set up this project' })).not.toBeInTheDocument();
    const runs = screen.getByRole('region', { name: 'Runs' });
    expect(within(runs).queryByRole('button', { name: /pending decision/ })).not.toBeInTheDocument();
  });
});

describe('US-141 AC-4: accessible chips', () => {
  it('chips are buttons named with their counts and reachable with the keyboard', async () => {
    const { zone } = await renderFocus({ next: null, pending: 1, decisions: 3, open: 1 });
    await within(zone).findByRole('button', { name: 'Setup: 1 open' });
    await within(zone).findByRole('button', { name: 'Review decisions (3 open)' });
    const chips = within(zone).getAllByRole('button');
    expect(chips.map((c) => c.getAttribute('aria-label') ?? c.textContent)).toEqual([
      '1 pending decision',
      'Review decisions (3 open)',
      'Setup: 1 open',
    ]);
    // The header action comes first; the chips follow in the tab order.
    for (let i = 0; i < 5 && !zone.contains(document.activeElement); i++) await userEvent.tab();
    await waitFor(() => expect(document.activeElement).toBe(chips[0]));
  });
});
