// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { CloseGuard, type CloseBridge } from '../src/shell/CloseGuard.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

function bridge() {
  let request: (() => void) | undefined;
  const b: CloseBridge & { request(): void } = {
    onCloseRequested: (listener) => void (request = listener),
    acknowledge: vi.fn(),
    confirm: vi.fn(),
    cancel: vi.fn(),
    request: () => request?.(),
  };
  return b;
}

describe('US-049 AC-2: close dialog', () => {
  it('closes immediately when no run is active', async () => {
    const b = bridge();
    const session = await fakeCore({ 'runs.active': async () => [] });
    render(<CloseGuard session={session} bridge={b} />);

    await act(async () => b.request());

    await vi.waitFor(() => expect(b.confirm).toHaveBeenCalled());
    expect(b.acknowledge).toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('lists active runs; confirming interrupts them and closes', async () => {
    const b = bridge();
    const interrupted: string[] = [];
    const session = await fakeCore({
      'runs.active': async () => [{ runId: 'r1', projectId: 'p1', storyId: 'US-001', title: 'Login', awaitingAnswer: false }],
      'runs.interruptAll': async () => {
        interrupted.push('all');
        return {};
      },
    });
    render(<CloseGuard session={session} bridge={b} />);

    await act(async () => b.request());
    const dialog = await screen.findByRole('alertdialog', { name: 'Runs are still active' });
    expect(within(dialog).getByText('US-001 Login')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stop runs and close' }));

    await vi.waitFor(() => expect(b.confirm).toHaveBeenCalled());
    expect(interrupted).toEqual(['all']);
  });

  it('"Keep running" cancels the close', async () => {
    const b = bridge();
    const session = await fakeCore({
      'runs.active': async () => [{ runId: 'r1', projectId: 'p1', storyId: 'US-001', title: 'Login', awaitingAnswer: false }],
    });
    render(<CloseGuard session={session} bridge={b} />);

    await act(async () => b.request());
    await userEvent.click(await screen.findByRole('button', { name: 'Keep running' }));

    expect(b.cancel).toHaveBeenCalled();
    expect(b.confirm).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('US-159 AC-4: a run awaiting an answer is listed like a running one, with a note that its questions stay open', async () => {
    const b = bridge();
    const session = await fakeCore({
      'runs.active': async () => [
        { runId: 'r1', projectId: 'p1', storyId: 'US-001', title: 'Login', awaitingAnswer: false },
        { runId: 'r2', projectId: 'p1', storyId: 'US-002', title: 'Logout', awaitingAnswer: true },
      ],
    });
    render(<CloseGuard session={session} bridge={b} />);

    await act(async () => b.request());
    const dialog = await screen.findByRole('alertdialog', { name: 'Runs are still active' });
    expect(within(dialog).getByText('US-001 Login')).toBeInTheDocument();
    expect(within(dialog).getByText('US-002 Logout · awaiting your answer')).toBeInTheDocument();
    expect(within(dialog).getByText(/open questions are kept: Resume asks them again/i)).toBeInTheDocument();
  });

  it('US-159 AC-4: without runs awaiting an answer the questions note is not shown', async () => {
    const b = bridge();
    const session = await fakeCore({
      'runs.active': async () => [{ runId: 'r1', projectId: 'p1', storyId: 'US-001', title: 'Login', awaitingAnswer: false }],
    });
    render(<CloseGuard session={session} bridge={b} />);

    await act(async () => b.request());
    const dialog = await screen.findByRole('alertdialog', { name: 'Runs are still active' });
    expect(within(dialog).queryByText(/open questions are kept/i)).not.toBeInTheDocument();
  });
});
