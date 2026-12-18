// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-111 (counter, options run) and US-112 (one decision per screen, summary with diffs, apply).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { ReviewDecisionsButton } from '../src/decisions/ReviewDecisionsButton.js';
import { DecisionReview } from '../src/decisions/DecisionReview.js';
import { closeFakeCores, fakeCore, fakeCoreWithEvents } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Item = QueryOutput<'decisions.list'>[number];
const ACCEPT = [
  { label: 'Accept', description: "The ADR becomes Accepted with today's date.", recommended: true },
  { label: 'Reject', description: 'The ADR becomes Rejected.', recommended: false },
];
const item = (id: string, patch: Partial<Item> = {}): Item => ({
  id,
  type: 'adr',
  sourceRef: `spec/03_design/adr.md#${id}`,
  title: `${id}: Title`,
  context: `**Status**: Proposed (${id})`,
  options: ACCEPT,
  state: 'open',
  decision: null,
  decidedAt: null,
  optionsRunId: null,
  ...patch,
});

describe('US-111 AC-2: Review decisions (n open)', () => {
  it('shows the open count and opens the review; nothing is shown without open items', async () => {
    const session = await fakeCore({ 'decisions.list': async () => [item('ADR-006'), item('ADR-007')] });
    render(<ReviewDecisionsButton session={session} projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Review decisions (2 open)' }));
    expect(await screen.findByRole('dialog', { name: 'Review decisions' })).toBeInTheDocument();
    cleanupChecked();
    const empty = await fakeCore({ 'decisions.list': async () => [] });
    const { container } = render(<ReviewDecisionsButton session={empty} projectId="p1" />);
    await waitFor(() => expect(container.querySelector('button')).toBeNull());
  });
});

describe('US-112 AC-1..AC-3: one decision per screen', () => {
  it('FR-083: recommended option preselected, Next, Defer, own answer; summary with diffs; Apply', async () => {
    const decide = vi.fn(async (input: { itemId: string }) => item(input.itemId, { state: 'decided' }));
    const apply = vi.fn(async () => ({ applied: 2, files: ['spec/03_design/adr.md'] }));
    const onApplied = vi.fn();
    const session = await fakeCore({
      'decisions.list': async () => [item('ADR-006'), item('ADR-007', { state: 'deferred' }), item('ADR-008')],
      'decisions.decide': decide,
      'decisions.preview': async () => ({
        decisions: [
          item('ADR-006', { state: 'decided', decision: 'Accept' }),
          item('ADR-008', { state: 'decided', decision: 'Use sqlite' }),
        ],
        changes: [{ path: 'spec/03_design/adr.md', before: '**Status**: Proposed\n', after: '**Status**: Accepted (2026-11-22)\n' }],
      }),
      'decisions.apply': apply,
    });
    render(<DecisionReview session={session} projectId="p1" onClose={vi.fn()} onApplied={onApplied} />);
    const first = await screen.findByRole('region', { name: 'Decision 1 of 3' });
    expect(first).toHaveTextContent('Proposed ADR');
    await waitFor(() => expect(within(first).getByRole('radio', { name: /Accept/ })).toBeChecked());
    expect(within(first).getByText('Recommended')).toBeInTheDocument();
    await userEvent.click(within(first).getByRole('button', { name: 'Next' }));
    expect(decide).toHaveBeenCalledWith({ itemId: 'ADR-006', option: 'Accept' });

    const second = await screen.findByRole('region', { name: 'Decision 2 of 3' });
    expect(second).toHaveTextContent('deferred earlier');
    await userEvent.click(within(second).getByRole('button', { name: 'Defer' }));
    expect(decide).toHaveBeenLastCalledWith({ itemId: 'ADR-007', defer: true });
    expect(screen.getByText('1 decided · 1 deferred · 1 remaining')).toBeInTheDocument();

    const third = await screen.findByRole('region', { name: 'Decision 3 of 3' });
    await userEvent.type(within(third).getByRole('textbox', { name: 'Enter own answer' }), 'Use sqlite');
    await userEvent.click(within(third).getByRole('button', { name: 'Finish' }));
    expect(decide).toHaveBeenLastCalledWith({ itemId: 'ADR-008', answer: 'Use sqlite' });

    const summary = await screen.findByRole('region', { name: 'Summary' });
    expect(within(summary).getByRole('list', { name: 'Decisions' })).toHaveTextContent('ADR-006: Title: Accept');
    expect(await within(summary).findByLabelText('Changes to spec/03_design/adr.md', {}, { timeout: 5000 })).toBeInTheDocument();
    await userEvent.click(within(summary).getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('2 decisions applied to spec/03_design/adr.md.')).toBeInTheDocument();
    expect(apply).toHaveBeenCalledWith({ projectId: 'p1' });
    expect(onApplied).toHaveBeenCalled();
  });

  it('US-111 AC-3: an item without options asks the agent; the proposed options appear when ready', async () => {
    let current = [item('Q-1', { type: 'question', title: 'Which formatting?', options: [] })];
    const propose = vi.fn(async () => ({ ok: true as const, runId: 'r1' }));
    const { session, server } = await fakeCoreWithEvents({ 'decisions.list': async () => current, 'decisions.proposeOptions': propose });
    render(<DecisionReview session={session} projectId="p1" onClose={vi.fn()} />);
    const region = await screen.findByRole('region', { name: 'Decision 1 of 1' });
    expect(within(region).getByRole('button', { name: 'Finish' })).toBeDisabled();
    await userEvent.click(within(region).getByRole('button', { name: 'Propose options' }));
    expect(propose).toHaveBeenCalledWith({ itemId: 'Q-1' });
    expect(await within(region).findByRole('button', { name: 'Proposing options…' })).toBeDisabled();
    current = [
      item('Q-1', {
        type: 'question',
        title: 'Which formatting?',
        options: [
          { label: 'Markdown', description: 'Rich.', recommended: true },
          { label: 'Plain text', description: 'Simple.', recommended: false },
        ],
      }),
    ];
    await vi.waitFor(async () => {
      server.emit('decisions.changed', { projectId: 'p1' });
      expect(await within(region).findByRole('radio', { name: /Markdown/ }, { timeout: 200 })).toBeChecked();
    });
  });

  it('shows refused option runs, decide errors and an empty review', async () => {
    const session = await fakeCore({
      'decisions.list': async () => [item('Q-1', { type: 'question', options: [] })],
      'decisions.proposeOptions': async () => ({ ok: false as const, reason: 'Limited mode.' }),
      'decisions.decide': async () => {
        throw new Error('Unknown decision item Q-1.');
      },
    });
    render(<DecisionReview session={session} projectId="p1" onClose={vi.fn()} />);
    const region = await screen.findByRole('region', { name: 'Decision 1 of 1' });
    await userEvent.click(within(region).getByRole('button', { name: 'Propose options' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Limited mode.');
    await userEvent.click(within(region).getByRole('button', { name: 'Defer' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Unknown decision item Q-1.');
    cleanupChecked();
    const empty = await fakeCore({ 'decisions.list': async () => [] });
    render(<DecisionReview session={empty} projectId="p1" onClose={vi.fn()} />);
    expect(await screen.findByText('No open decisions.')).toBeInTheDocument();
  });
});
