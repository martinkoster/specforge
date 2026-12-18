// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { ChatCard } from '../src/dashboard/ChatCard.js';
import { ChatArea } from '../src/chat/ChatArea.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Message = QueryOutput<'chat.messages'>[number];
const msg = (over: Partial<Message>): Message => ({
  id: 'm',
  role: 'user',
  content: '',
  runId: null,
  toolUses: [],
  recommendations: [],
  error: false,
  createdAt: '2026-12-01T10:00:00.000Z',
  ...over,
});

const THREADS = [
  { id: 't1', title: 'Planning', updatedAt: '2026-12-01T09:00:00.000Z', active: false },
  { id: 't2', title: 'Release notes', updatedAt: '2026-12-02T08:30:00.000Z', active: false },
];

async function renderCard(handlers: ContractHandlers = {}, aiDisabledReason: string | null = null) {
  const messages = vi.fn(async ({ threadId }: { threadId: string }) =>
    threadId === 't2'
      ? [
          msg({ id: 'm1', content: 'Summarise the release.' }),
          msg({ id: 'm2', role: 'assistant', content: 'Three stories are done.\nDetails follow.' }),
        ]
      : [],
  );
  const core = await fakeCoreWithEvents({ 'chat.threads': async () => THREADS, 'chat.messages': messages as never, ...handlers });
  const onOpenChat = vi.fn();
  render(<ChatCard session={core.session} projectId="p1" aiDisabledReason={aiDisabledReason} onOpenChat={onOpenChat} />);
  const card = await screen.findByRole('region', { name: 'Project chat' });
  return { ...core, card, onOpenChat, messages };
}

describe('US-140 AC-1: the latest thread on the dashboard', () => {
  it('shows title, last use and the first line of the last answer', async () => {
    const { card } = await renderCard();
    expect(await within(card).findByText('Release notes')).toBeInTheDocument();
    expect(card).toHaveTextContent(/Last used/);
    expect(await within(card).findByText('Three stories are done.')).toBeInTheDocument();
    expect(card).not.toHaveTextContent('Details follow.');
  });

  it('invites a first question without threads', async () => {
    const { card } = await renderCard({ 'chat.threads': async () => [] });
    expect(await within(card).findByText('Ask the agent about this project')).toBeInTheDocument();
  });
});

describe('US-140 AC-2: Open chat and New question', () => {
  it('opens the latest thread or a new one', async () => {
    const { card, onOpenChat } = await renderCard();
    await within(card).findByText('Release notes');
    await userEvent.click(within(card).getByRole('button', { name: 'Open chat' }));
    expect(onOpenChat).toHaveBeenLastCalledWith({ threadId: 't2' });
    await userEvent.click(within(card).getByRole('button', { name: 'New question' }));
    expect(onOpenChat).toHaveBeenLastCalledWith('new');
  });

  it('the chat area starts a new thread with the input focused', async () => {
    const create = vi.fn(async () => ({ id: 't3', title: 'New thread' }));
    const core = await fakeCoreWithEvents({
      'chat.threads': async () => THREADS,
      'chat.messages': async () => [],
      'chat.createThread': create,
    });
    const onStarted = vi.fn();
    render(<ChatArea session={core.session} projectId="p1" startNewThread onStarted={onStarted} />);
    await waitFor(() => expect(create).toHaveBeenCalledTimes(1));
    const input = await screen.findByRole('textbox', { name: 'Message' });
    await waitFor(() => expect(input).toHaveFocus());
    expect(onStarted).toHaveBeenCalled();
  });
});

describe('US-140 AC-3: limited mode', () => {
  it('shows the reason; Open chat still works, New question is disabled', async () => {
    const { card, onOpenChat } = await renderCard({}, 'No agent runtime is available.');
    await within(card).findByText('Release notes');
    expect(card).toHaveTextContent('No agent runtime is available.');
    expect(within(card).getByRole('button', { name: 'New question' })).toBeDisabled();
    await userEvent.click(within(card).getByRole('button', { name: 'Open chat' }));
    expect(onOpenChat).toHaveBeenCalledWith({ threadId: 't2' });
  });
});

describe('US-140 AC-4: live updates', () => {
  it('shows a new answer while the dashboard is open', async () => {
    let answer = 'Three stories are done.';
    const { card, server } = await renderCard({
      'chat.messages': async () => [msg({ id: 'm2', role: 'assistant', content: answer })],
    });
    await within(card).findByText('Three stories are done.');
    answer = 'Four stories are done now.';
    act(() => server.emit('chat.message', { projectId: 'p1', threadId: 't2' }));
    expect(await within(card).findByText('Four stories are done now.')).toBeInTheDocument();
  });
});
