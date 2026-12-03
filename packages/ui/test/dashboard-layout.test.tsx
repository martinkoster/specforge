// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-142 (FR-135, UF-12): the dashboard in a progress and a context column, artifacts and activity below.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { DashboardArea } from '../src/dashboard/DashboardArea.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const css = (file: string) => readFileSync(join(__dirname, '..', 'src', 'styles', file), 'utf8');

const dashboard: QueryOutput<'dashboard.get'> = {
  storyCounts: { backlog: 2, ready: 1, in_progress: 1, review: 1, done: 3 },
  progress: { done: 3, total: 8 },
  runs: { active: 1, queued: 2 },
  pendingDecisions: 0,
  unmerged: 0,
  activity: [],
  artifacts: [{ phase: 'intent', items: [{ path: 'spec/01_intent/intent.md', approval: 'approved', impacted: false }] }],
  epics: [],
  kanbanEnabled: true,
};

const onOpenPlan = vi.fn();

async function renderLayout() {
  const session = await fakeCore({
    'dashboard.get': async () => dashboard,
    'features.list': async () => [],
    'ideas.list': async () => ({ ideas: [], untriaged: 0 }),
    'baselines.list': async () => [],
    'chat.threads': async () => [],
  });
  render(
    <DashboardArea
      session={session}
      projectId="p1"
      nextStep={null}
      phases={null}
      intentApproved
      onNextStep={vi.fn()}
      onOpenArtifact={vi.fn()}
      onOpenEpic={vi.fn()}
      onOpenKanban={vi.fn()}
      onOpenPending={vi.fn()}
      onOpenPhase={vi.fn()}
      onOpenFeature={vi.fn()}
      onTurnIdeaIntoFeature={vi.fn()}
      onCreateBaseline={vi.fn()}
      onOpenChat={vi.fn()}
      onOpenPlan={onOpenPlan}
    />,
  );
  await screen.findByRole('region', { name: 'Stories' });
  await screen.findByRole('region', { name: 'Idea inbox' });
  await screen.findByRole('region', { name: 'Spec history' });
}

const regionNames = (group: HTMLElement) => Array.from(group.querySelectorAll(':scope > section')).map((s) => s.getAttribute('aria-label'));

describe('US-142 AC-1/AC-2: progress and context columns, artifacts and activity below', () => {
  it('places every widget in its column in order', async () => {
    await renderLayout();
    const progress = screen.getByRole('group', { name: 'Progress' });
    const context = screen.getByRole('group', { name: 'Context' });
    const below = screen.getByRole('group', { name: 'Artifacts and activity' });
    expect(regionNames(progress)).toEqual(['Stories', 'Active features', 'Epics', 'Runs']);
    expect(regionNames(context)).toEqual(['Project chat', 'Idea inbox', 'Usage', 'Spec history']);
    expect(regionNames(below)).toEqual(['Artifacts', 'Recent activity']);
    expect(progress.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(context.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const zone = screen.getByRole('region', { name: 'Waiting for you' });
    expect(zone.compareDocumentPosition(progress) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });
});

describe('US-142 AC-3: one column below 1280 px', () => {
  it('the stylesheet uses two columns from 1280 px and stacks the zones below', () => {
    const sheet = css('areas/dashboard.css');
    expect(sheet).toMatch(/\.dashboard-columns \{[^}]*grid-template-columns: minmax\(0, 2fr\) minmax\(0, 1fr\)/);
    expect(sheet).toMatch(/\.dashboard-bottom \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
    expect(sheet).toMatch(
      /@media \(max-width: 1279px\) \{\s*\.dashboard-columns,\s*\.dashboard-bottom \{[^}]*grid-template-columns: minmax\(0, 1fr\)/,
    );
  });
});

describe('US-142 AC-4: cards with a title; empty widgets shrink to one line', () => {
  it('every widget is a card with a title and at most one header action; empty ones say so', async () => {
    await renderLayout();
    const widgets = screen.getAllByRole('region').filter((r) => r.closest('.dashboard-columns, .dashboard-bottom'));
    expect(widgets.length).toBeGreaterThanOrEqual(10);
    for (const w of widgets) {
      expect(w).toHaveClass('dashboard-widget');
      const header = w.querySelector(':scope > .widget-header');
      expect(header?.querySelector('h2')?.textContent).toBeTruthy();
      expect(header!.querySelectorAll('button, select').length).toBeLessThanOrEqual(1);
    }
    expect(within(screen.getByRole('region', { name: 'Active features' })).getByText('No active features yet.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Epics' })).getByText('No epics yet.')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Idea inbox' })).getByText('No ideas yet.')).toBeInTheDocument();
  });
});

describe('US-142 AC-1: Stories with Open Kanban and View plan', () => {
  it('View plan opens the implementation plan', async () => {
    await renderLayout();
    const stories = screen.getByRole('region', { name: 'Stories' });
    expect(within(stories).getByRole('button', { name: 'Open Kanban' })).toBeInTheDocument();
    within(stories).getByRole('button', { name: 'View plan' }).click();
    expect(onOpenPlan).toHaveBeenCalled();
  });
});
