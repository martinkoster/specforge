// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-251 (D53, FR-203): *Go to element* — a search over the element index; recent elements with an empty query.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { GoToElement, type ElementHit } from '../src/shell/GoToElement.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const hit = (id: string, title: string, type: string, path: string, line: number | null = 4): ElementHit => ({
  id,
  title,
  kind: 'design',
  type,
  path,
  line,
});
const ADR = hit('ADR-041', 'Tabbed layouts', 'adr', 'spec/03_design/technical_design/c4_architecture.md', 646);
const FR = hit('FR-194', 'Tabs per type', 'fr', 'spec/02_requirements/functional_requirements.md', 1200);
const US = hit('US-240', 'Shared tabs', 'story', 'spec/04_user_stories/US-240-area-tabs.md', null);

async function renderDialog(results: ElementHit[] = [ADR, FR, US]) {
  const search = vi.fn(async ({ query }: { query: string }) => ({
    results: results.filter((r) => `${r.id} ${r.title}`.toLowerCase().includes(query.toLowerCase())),
  }));
  const session = await fakeCore({ 'elements.search': search as never });
  const onOpen = vi.fn();
  const onClose = vi.fn();
  const view = render(<GoToElement session={session} projectId="p1" onOpen={onOpen} onClose={onClose} />);
  return { search, onOpen, onClose, view, session };
}

describe('US-251: Go to element', () => {
  it('AC-2: results show ID, title, kind and file (up to 20); arrows move and Enter opens', async () => {
    const { search, onOpen } = await renderDialog();
    const input = screen.getByRole('combobox', { name: 'Search elements' });
    expect(input).toHaveFocus();
    await userEvent.type(input, 'ta');
    const list = await screen.findByRole('listbox', { name: 'Elements' });
    await waitFor(() => expect(within(list).getAllByRole('option')).toHaveLength(3));
    expect(search).toHaveBeenLastCalledWith({ projectId: 'p1', query: 'ta', limit: 20 });
    const first = within(list).getAllByRole('option')[0]!;
    expect(first).toHaveTextContent('ADR-041');
    expect(first).toHaveTextContent('Tabbed layouts');
    expect(first).toHaveTextContent('ADR');
    expect(first).toHaveTextContent('c4_architecture.md');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(onOpen).toHaveBeenCalledWith(FR);
  });

  it('AC-2: an empty query lists the last 8 opened elements of the project', async () => {
    const first = await renderDialog();
    await userEvent.type(screen.getByRole('combobox', { name: 'Search elements' }), 'tabs');
    await userEvent.click(await screen.findByRole('option', { name: /FR-194/ }));
    expect(first.onOpen).toHaveBeenCalledWith(FR);
    first.view.unmount();

    const again = await renderDialog();
    const list = screen.getByRole('listbox', { name: 'Recently opened' });
    expect(
      within(list)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual([expect.stringContaining('FR-194')]);
    expect(again.search).not.toHaveBeenCalled();
    const stored = JSON.parse(localStorage.getItem('specforge.recentElements.p1')!) as unknown[];
    expect(stored).toHaveLength(1);
  });

  it('AC-3: Esc closes', async () => {
    const { onClose } = await renderDialog();
    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('no match says so', async () => {
    await renderDialog([]);
    await userEvent.type(screen.getByRole('combobox', { name: 'Search elements' }), 'zzz');
    expect(await screen.findByText('No element matches “zzz”.')).toBeInTheDocument();
  });
});
