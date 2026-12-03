// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-132: the project setup checklist — dashboard card while items are open (updates without reload), Dismiss, and the
// Setup checklist entry of the project overview (FR-122, UF-24).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { SetupChecklist } from '../src/dashboard/SetupChecklist.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Checklist = QueryOutput<'setupChecklist.get'>;
type Item = Checklist['items'][number];
const ITEMS: Item[] = [
  {
    id: 'spec_root',
    label: 'Specification folder',
    status: 'done',
    detail: 'spec/',
    action: 'Project settings',
    target: { area: 'settings', section: 'project' },
  },
  {
    id: 'intent',
    label: 'Intent',
    status: 'missing',
    detail: 'Not written yet',
    action: 'Write or develop with AI',
    target: { area: 'intent' },
  },
  {
    id: 'dod',
    label: 'Definition of done',
    status: 'recommended',
    detail: 'Base items only',
    action: 'Define',
    target: { area: 'settings', section: 'skills' },
  },
  {
    id: 'provider',
    label: 'AI provider',
    status: 'missing',
    detail: 'AI functions are disabled',
    action: 'Set up',
    target: { area: 'setup' },
  },
];

function backend(initial: Checklist) {
  let current = initial;
  const dismiss = vi.fn(async ({ dismissed }: { dismissed: boolean }) => {
    current = { ...current, dismissed };
    return { ok: true as const };
  });
  return {
    dismiss,
    set: (next: Checklist) => (current = next),
    handlers: { 'setupChecklist.get': async () => current, 'setupChecklist.dismiss': dismiss },
  };
}

describe('US-132 AC-1/AC-2: dashboard card', () => {
  it('lists every item with its status and a link to the setting; follows changes without reload', async () => {
    const b = backend({ items: ITEMS, dismissed: false });
    const { session, server } = await fakeCoreWithEvents(b.handlers as never);
    const onNavigate = vi.fn();
    render(<SetupChecklist session={session} projectId="p1" onNavigate={onNavigate} />);
    const card = await screen.findByRole('region', { name: 'Set up this project' });
    const rows = within(card).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Specification folder.*Done.*spec\//),
      expect.stringMatching(/Intent.*Missing.*Not written yet.*Write or develop with AI/),
      expect.stringMatching(/Definition of done.*Recommended.*Base items only.*Define/),
      expect.stringMatching(/AI provider.*Missing.*Set up/),
    ]);
    await userEvent.click(within(card).getByRole('button', { name: 'Define' }));
    expect(onNavigate).toHaveBeenCalledWith({ area: 'settings', section: 'skills' });

    // A skill change updates the item (event, no reload by the user).
    b.set({
      items: ITEMS.map((i) =>
        i.id === 'dod' ? { ...i, status: 'done', detail: 'Defined in the implementation skill', action: 'Open' } : i,
      ),
      dismissed: false,
    });
    server.emit('skills.changed', { projectId: 'p1' });
    await waitFor(() => expect(within(card).getByText('Defined in the implementation skill')).toBeInTheDocument());
  });

  it('is hidden when every item is done', async () => {
    const b = backend({ items: ITEMS.map((i) => ({ ...i, status: 'done' as const })), dismissed: false });
    const { session } = await fakeCoreWithEvents(b.handlers as never);
    const { container } = render(<SetupChecklist session={session} projectId="p1" onNavigate={vi.fn()} />);
    await waitFor(() => expect(container.querySelector('[data-loaded]')).not.toBeNull());
    expect(screen.queryByRole('region', { name: 'Set up this project' })).not.toBeInTheDocument();
  });
});

describe('US-132 AC-3: Dismiss and the project overview', () => {
  it('Dismiss hides the card; the overview keeps the checklist and can show it on the dashboard again', async () => {
    const b = backend({ items: ITEMS, dismissed: false });
    const { session } = await fakeCoreWithEvents(b.handlers as never);
    const { unmount } = render(<SetupChecklist session={session} projectId="p1" onNavigate={vi.fn()} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(b.dismiss).toHaveBeenCalledWith({ projectId: 'p1', dismissed: true });
    await waitFor(() => expect(screen.queryByRole('region', { name: 'Set up this project' })).not.toBeInTheDocument());
    unmount();

    render(<SetupChecklist session={session} projectId="p1" onNavigate={vi.fn()} mode="overview" />);
    const entry = await screen.findByRole('region', { name: 'Setup checklist' });
    expect(within(entry).getAllByRole('listitem')).toHaveLength(4);
    await userEvent.click(within(entry).getByRole('button', { name: 'Show on the dashboard' }));
    expect(b.dismiss).toHaveBeenLastCalledWith({ projectId: 'p1', dismissed: false });
  });
});
