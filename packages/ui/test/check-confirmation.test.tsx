// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-124: unconfirmed check commands are listed with their exact argument lists; Confirm (settings) and
// Confirm and run checks (review).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { CheckConfirmation } from '../src/review/CheckConfirmation.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Pending = QueryOutput<'checks.pending'>;
type Result = QueryOutput<'runs.checks'>[number];
const CHECKS = [
  { id: 'unit', argv: ['node', 'test.js'] },
  { id: 'lint', argv: ['node', 'lint.js', '--max-warnings', '0'] },
];
const result = (attempt: number, status: Result['status']): Result => ({
  runId: 'run-1',
  attempt,
  checkId: 'unit',
  argv: ['node', 'test.js'],
  status,
  exitCode: status === 'passed' ? 0 : null,
  measuredValue: null,
  durationMs: 10,
  outputRef: null,
  createdAt: 'now',
});

function backend(state: Pending['state']) {
  let pending: Pending = { checks: CHECKS, fingerprint: 'fp1', state, confirmedAt: null };
  let results: Result[] = [result(1, 'awaiting_confirmation')];
  const confirm = vi.fn(async ({ fingerprint }: { fingerprint: string }) => {
    pending = { ...pending, state: 'confirmed', confirmedAt: '2026-11-30T12:00:00.000Z' };
    return fingerprint === 'fp1' ? { ok: true as const } : { ok: false as const, error: 'changed' };
  });
  const runNow = vi.fn(async () => {
    results = [...results, result(2, 'passed')];
    return { ok: true as const, results: [result(2, 'passed')] };
  });
  return {
    confirm,
    runNow,
    handlers: {
      'checks.pending': async () => pending,
      'runs.checks': async () => results,
      'checks.confirm': confirm,
      'checks.runNow': runNow,
    },
  };
}

describe('US-124 AC-1/AC-3: review callout', () => {
  it('lists the exact argument lists; Confirm and run checks confirms, runs attempt 2 and reports it (US-125: results in the DoD panel)', async () => {
    const b = backend('unconfirmed');
    const { session } = await fakeCoreWithEvents(b.handlers as never);
    const onRan = vi.fn();
    render(<CheckConfirmation session={session} projectId="p1" runId="run-1" onRan={onRan} />);

    const callout = await screen.findByRole('region', { name: 'Check commands' });
    expect(within(callout).getByText('Check commands await confirmation')).toBeInTheDocument();
    expect(within(callout).getByText('["node","lint.js","--max-warnings","0"]')).toBeInTheDocument();
    expect(within(callout).getByText('["node","test.js"]')).toBeInTheDocument();

    await userEvent.click(within(callout).getByRole('button', { name: 'Confirm and run checks' }));
    await waitFor(() => expect(b.confirm).toHaveBeenCalledWith({ projectId: 'p1', fingerprint: 'fp1' }));
    await waitFor(() => expect(b.runNow).toHaveBeenCalledWith({ runId: 'run-1' }));
    await waitFor(() => expect(screen.queryByText('Check commands await confirmation')).not.toBeInTheDocument());
    expect(onRan).toHaveBeenCalled();
  });

  it('a changed list says so', async () => {
    const { session } = await fakeCoreWithEvents(backend('changed').handlers as never);
    render(<CheckConfirmation session={session} projectId="p1" runId="run-1" />);
    expect(await screen.findByText('Check commands changed since they were confirmed')).toBeInTheDocument();
  });
});

describe('US-124 AC-1/AC-2: settings (implementation skill)', () => {
  it('Confirm stores the confirmation without running anything; confirmed lists show when', async () => {
    const b = backend('unconfirmed');
    const { session, server } = await fakeCoreWithEvents(b.handlers as never);
    render(<CheckConfirmation session={session} projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm' }));
    await waitFor(() => expect(b.confirm).toHaveBeenCalled());
    expect(b.runNow).not.toHaveBeenCalled();
    expect(await screen.findByText(/Check commands confirmed on 2026-11-30/)).toBeInTheDocument();
    server.emit('skills.changed', { projectId: 'p1' });
  });

  it('renders nothing without declared checks', async () => {
    const b = backend('none');
    const { session } = await fakeCoreWithEvents({
      ...b.handlers,
      'checks.pending': async () => ({ checks: [], fingerprint: 'x', state: 'none', confirmedAt: null }),
    } as never);
    const { container } = render(<CheckConfirmation session={session} projectId="p1" />);
    await waitFor(() => expect(container.querySelector('[data-loaded]')).not.toBeNull());
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });
});
