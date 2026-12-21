// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-245 (D53, FR-198): the chat thread list collapses to a rail; a thread switcher in the conversation header.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { ChatArea } from '../src/chat/ChatArea.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const seed = [
  { id: 't1', title: 'Planning', updatedAt: '2026-10-16T10:00:00.000Z', active: false },
  { id: 't2', title: 'Database questions', updatedAt: '2026-10-18T10:00:00.000Z', active: false },
  { id: 't3', title: 'Release notes', updatedAt: '2026-10-17T10:00:00.000Z', active: false },
];

async function renderChat(created: string[] = []) {
  const threads = [...seed];
  const core = await fakeCoreWithEvents({
    'chat.threads': async () => threads,
    'chat.messages': async () => [],
    'chat.createThread': async ({ title }) => {
      created.push(title);
      threads.push({ id: 't9', title, updatedAt: '2026-10-19T10:00:00.000Z', active: false });
      return { id: 't9', title };
    },
  });
  const view = render(<ChatArea session={core.session} projectId="p1" />);
  return { core, view };
}

describe('US-245: collapsible thread list and thread switcher', () => {
  it('AC-1: the thread list collapses to a rail; the state is remembered per user', async () => {
    const { core, view } = await renderChat();
    const nav = await screen.findByRole('navigation', { name: 'Chat threads' });
    expect(await within(nav).findByRole('button', { name: 'Planning' })).toBeInTheDocument();
    await userEvent.click(within(nav).getByRole('button', { name: 'Hide threads' }));

    expect(within(nav).queryByRole('button', { name: 'Planning' })).not.toBeInTheDocument();
    expect(nav).toHaveClass('chat-threads-rail');
    expect(document.querySelector('.chat-layout')).toHaveClass('threads-collapsed');
    expect(within(nav).getByRole('button', { name: 'Show threads' })).toHaveAttribute('aria-expanded', 'false');
    expect(localStorage.getItem('specforge.chatThreads')).toBe('collapsed');

    view.unmount();
    render(<ChatArea session={core.session} projectId="p2" />);
    const again = await screen.findByRole('navigation', { name: 'Chat threads' });
    expect(within(again).getByRole('button', { name: 'Show threads' })).toBeInTheDocument();
    await userEvent.click(within(again).getByRole('button', { name: 'Show threads' }));
    expect(await within(again).findByRole('button', { name: 'Planning' })).toBeInTheDocument();
    expect(localStorage.getItem('specforge.chatThreads')).toBe('open');
  });

  it('AC-2: the switcher lists threads by last activity, filters by search and opens the chosen one with Enter', async () => {
    await renderChat();
    await userEvent.click(await screen.findByRole('button', { name: 'Planning' }));
    const header = await screen.findByRole('button', { name: 'Thread: Planning' });
    await userEvent.click(header);

    const list = screen.getByRole('listbox', { name: 'Threads' });
    expect(
      within(list)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Database questions', 'Release notes', 'Planning']);
    const search = screen.getByRole('combobox', { name: 'Search threads' });
    expect(search).toHaveFocus();
    await userEvent.type(search, 'rel');
    expect(
      within(list)
        .getAllByRole('option')
        .map((o) => o.textContent),
    ).toEqual(['Release notes']);
    await userEvent.keyboard('{Enter}');

    expect(screen.queryByRole('listbox', { name: 'Threads' })).not.toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Thread: Release notes' })).toHaveFocus();
  });

  it('AC-2: *New thread* in the switcher creates a thread', async () => {
    const created: string[] = [];
    await renderChat(created);
    await userEvent.click(await screen.findByRole('button', { name: 'Planning' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Thread: Planning' }));
    await userEvent.click(within(screen.getByRole('dialog', { name: 'Switch thread' })).getByRole('button', { name: 'New thread' }));
    expect(created).toEqual(['New thread']);
    expect(await screen.findByRole('button', { name: 'Thread: New thread' })).toBeInTheDocument();
  });

  it('AC-3: keyboard only — arrows pick, Escape closes and returns the focus; the rail keeps New thread', async () => {
    await renderChat();
    await userEvent.click(await screen.findByRole('button', { name: 'Planning' }));
    await userEvent.click(screen.getByRole('button', { name: 'Hide threads' }));
    const nav = screen.getByRole('navigation', { name: 'Chat threads' });
    expect(within(nav).getByRole('button', { name: 'New thread' })).toBeInTheDocument();

    const header = screen.getByRole('button', { name: 'Thread: Planning' });
    header.focus();
    await userEvent.keyboard('{Enter}');
    const search = screen.getByRole('combobox', { name: 'Search threads' });
    expect(search).toHaveFocus();
    await userEvent.keyboard('{ArrowDown}');
    expect(search).toHaveAttribute('aria-activedescendant', expect.stringContaining('t3'));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('listbox', { name: 'Threads' })).not.toBeInTheDocument();
    expect(header).toHaveFocus();

    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{ArrowDown}{Enter}');
    expect(await screen.findByRole('button', { name: 'Thread: Release notes' })).toBeInTheDocument();
  });
});
