// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-250 (D53, FR-202): the dashboard card *Architecture decisions*.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { DashboardArea } from '../src/dashboard/DashboardArea.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Dashboard = QueryOutput<'dashboard.get'>;
const C4 = 'spec/03_design/technical_design/c4_architecture.md';
const adr = (n: number, status: 'proposed' | 'accepted', title: string) => ({
  id: `ADR-00${n}`,
  kind: 'adr' as const,
  title,
  status,
  date: null,
  path: C4,
  line: n * 10,
});

const base: Dashboard = {
  storyCounts: { backlog: 0, ready: 0, in_progress: 0, review: 0, done: 0 },
  progress: { done: 0, total: 0 },
  runs: { active: 0, queued: 0 },
  pendingDecisions: 0,
  unmerged: 0,
  activity: [],
  artifacts: [],
  epics: [],
  kanbanEnabled: false,
};

async function renderCard(decisions: Dashboard['decisions']) {
  const onOpenDecisions = vi.fn();
  const session = await fakeCore({
    'dashboard.get': async () => ({ ...base, decisions }),
    'features.list': async () => [],
    'chat.threads': async () => [],
  });
  render(
    <DashboardArea
      session={session}
      projectId="p1"
      nextStep={null}
      phases={null}
      onNextStep={vi.fn()}
      onOpenArtifact={vi.fn()}
      onOpenEpic={vi.fn()}
      onOpenKanban={vi.fn()}
      onOpenPending={vi.fn()}
      onOpenPhase={vi.fn()}
      onOpenDecisions={onOpenDecisions}
    />,
  );
  await screen.findByRole('group', { name: 'Context' });
  return { onOpenDecisions };
}

describe('US-250: Architecture decisions on the dashboard', () => {
  it('AC-1: counts per status, proposed ADRs with Review, the latest with Open, in the context column', async () => {
    const { onOpenDecisions } = await renderCard({
      byStatus: { proposed: 1, accepted: 2, deprecated: 0, superseded: 0, unknown: 0 },
      proposed: [adr(3, 'proposed', 'Pipeline')],
      latest: [adr(3, 'proposed', 'Pipeline'), adr(2, 'accepted', 'SQLite'), adr(1, 'accepted', 'Electron')],
    });
    const card = await screen.findByRole('region', { name: 'Architecture decisions' });
    expect(screen.getByRole('group', { name: 'Context' })).toContainElement(card);
    expect(within(card).getByRole('list', { name: 'ADRs per status' })).toHaveTextContent('1 proposed');
    expect(within(card).getByRole('list', { name: 'ADRs per status' })).toHaveTextContent('2 accepted');
    expect(within(card).getByRole('list', { name: 'ADRs per status' })).not.toHaveTextContent('deprecated');
    const waiting = within(card).getByRole('list', { name: 'Proposed ADRs' });
    expect(waiting).toHaveClass('decisions-waiting');
    await userEvent.click(within(waiting).getByRole('button', { name: 'Review ADR-003: Pipeline' }));
    expect(onOpenDecisions).toHaveBeenLastCalledWith({ id: 'ADR-003', review: true });
    const latest = within(card).getByRole('list', { name: 'Latest ADRs' });
    expect(
      within(latest)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual(['Open ADR-003: Pipeline', 'Open ADR-002: SQLite', 'Open ADR-001: Electron']);
    await userEvent.click(within(latest).getByRole('button', { name: 'Open ADR-002: SQLite' }));
    expect(onOpenDecisions).toHaveBeenLastCalledWith({ id: 'ADR-002', review: false });
  });

  it('AC-2: Open register opens the Decisions tab; before the design phase the card is hidden', async () => {
    const { onOpenDecisions } = await renderCard({
      byStatus: { proposed: 0, accepted: 0, deprecated: 0, superseded: 0, unknown: 0 },
      proposed: [],
      latest: [],
    });
    const card = await screen.findByRole('region', { name: 'Architecture decisions' });
    expect(card).toHaveTextContent('No ADRs recorded yet');
    await userEvent.click(within(card).getByRole('button', { name: 'Open register' }));
    expect(onOpenDecisions).toHaveBeenLastCalledWith({ id: null, review: false });
    cleanupChecked();
    closeFakeCores();

    await renderCard(null);
    await screen.findByRole('region', { name: 'Usage' });
    expect(screen.queryByRole('region', { name: 'Architecture decisions' })).not.toBeInTheDocument();
  });
});
