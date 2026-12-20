// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-162: confirm or override the assumptions of a run in the review (FR-148, UF-28, ui_design_concept §8.6).
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { AssumptionList } from '../src/review/AssumptionList.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Listed = QueryOutput<'assumptions.list'>;
type Item = Listed['assumptions'][number];

const item = (id: string, over: Partial<Item> = {}): Item => ({
  id,
  text: `Question ${id}?`,
  chosen: `Choice ${id}`,
  rationale: `Because ${id}.`,
  ruleIds: ['IMP-2'],
  options: [],
  status: 'assumed',
  override: null,
  decidedAt: null,
  ...over,
});

async function renderList(initial: Item[], handlers: ContractHandlers = {}, onChanged = vi.fn()) {
  let state: Listed = { assumptions: initial, needsCorrection: false, feedback: '' };
  const confirm = vi.fn(async ({ questionIds }: { runId: string; questionIds?: string[] }) => {
    const ids = questionIds ?? state.assumptions.filter((a) => a.status === 'assumed').map((a) => a.id);
    state = {
      ...state,
      assumptions: state.assumptions.map((a) => (ids.includes(a.id) ? { ...a, status: 'confirmed', decidedAt: 'now' } : a)),
    };
    return { ok: true as const, confirmed: ids.length };
  });
  const override = vi.fn(async (input: { questionId: string; optionId?: string; text?: string }) => {
    state = {
      assumptions: state.assumptions.map((a) =>
        a.id === input.questionId ? { ...a, status: 'overridden', override: input.text ?? input.optionId ?? null } : a,
      ),
      needsCorrection: true,
      feedback: `These assumptions were overridden:\n- ${input.questionId}`,
    };
    return { ok: true as const };
  });
  const core = await fakeCoreWithEvents({
    'assumptions.list': async () => state,
    'assumptions.confirm': confirm as never,
    'assumptions.override': override as never,
    ...handlers,
  });
  render(<AssumptionList session={core.session} runId="run-1" onChanged={onChanged} />);
  return { ...core, confirm, override, onChanged };
}

describe('US-162 AC-1: the assumption list', () => {
  it('shows the callout with Confirm all and one row per assumption with choice, rationale, rule and status', async () => {
    await renderList([item('a1'), item('a2', { status: 'confirmed', decidedAt: '2026-12-10T11:00:00.000Z' })]);
    const callout = await screen.findByRole('region', { name: 'Assumptions' });
    expect(within(callout).getByText('1 assumption made by the AI — please confirm')).toBeInTheDocument();
    const rows = within(callout).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Question a1?');
    expect(rows[0]).toHaveTextContent('Assumed: Choice a1');
    expect(rows[0]).toHaveTextContent('Because a1.');
    expect(rows[0]).toHaveTextContent('IMP-2');
    expect(within(rows[0]!).getByText('Assumed', { selector: '.badge *' })).toBeInTheDocument();
    expect(within(rows[1]!).getByText('Confirmed', { selector: '.badge *' })).toBeInTheDocument();
    expect(within(rows[1]!).queryByRole('button', { name: /Confirm/ })).toBeNull();
  });

  it('Confirm all and the row action confirm through the core', async () => {
    const s = await renderList([item('a1'), item('a2')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm Question a1?' }));
    expect(s.confirm).toHaveBeenCalledWith({ runId: 'run-1', questionIds: ['a1'] });
    await userEvent.click(await screen.findByRole('button', { name: 'Confirm all' }));
    expect(s.confirm).toHaveBeenLastCalledWith({ runId: 'run-1' });
    expect(await screen.findByText('All assumptions are confirmed.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Confirm all' })).toBeNull();
  });

  it('renders nothing for a run without assumptions', async () => {
    await renderList([]);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('region', { name: 'Assumptions' })).toBeNull();
  });
});

describe('US-162 AC-2: overriding', () => {
  it('Override… offers the original options and an own answer; saving marks Needs correction and reports the feedback', async () => {
    const options = [
      { id: 'a', label: 'SQLite', tradeoffs: 'fast' },
      { id: 'b', label: 'Files' },
    ];
    const s = await renderList([item('a1', { options, chosen: 'SQLite' })]);
    await userEvent.click(await screen.findByRole('button', { name: 'Override Question a1?' }));
    const form = screen.getByRole('group', { name: 'Override Question a1?' });
    // The agent's own choice is not offered again.
    expect(within(form).queryByRole('radio', { name: /SQLite/ })).toBeNull();
    await userEvent.click(within(form).getByRole('radio', { name: /Files/ }));
    await userEvent.click(within(form).getByRole('button', { name: 'Save override' }));
    expect(s.override).toHaveBeenCalledWith({ questionId: 'a1', optionId: 'b' });
    expect(await screen.findByText('Needs correction')).toBeInTheDocument();
    expect(s.onChanged).toHaveBeenLastCalledWith({ unconfirmed: 0, feedback: 'These assumptions were overridden:\n- a1' });
  });

  it('an own answer is sent as text; an empty one cannot be saved; Cancel closes the form', async () => {
    const s = await renderList([item('a1')]);
    await userEvent.click(await screen.findByRole('button', { name: 'Override Question a1?' }));
    const form = screen.getByRole('group', { name: 'Override Question a1?' });
    expect(within(form).getByRole('button', { name: 'Save override' })).toBeDisabled();
    await userEvent.click(within(form).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Override Question a1?' })).toBeNull();

    await userEvent.click(screen.getByRole('button', { name: 'Override Question a1?' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Own answer' }), 'Use RFC 2822');
    await userEvent.click(screen.getByRole('button', { name: 'Save override' }));
    expect(s.override).toHaveBeenCalledWith({ questionId: 'a1', text: 'Use RFC 2822' });
  });

  it('a refused override shows the reason', async () => {
    await renderList([item('a1')], {
      'assumptions.override': async () => ({ ok: false as const, reason: 'The agent already chose this.' }),
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Override Question a1?' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Own answer' }), 'Choice a1');
    await userEvent.click(screen.getByRole('button', { name: 'Save override' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('The agent already chose this.');
  });
});

describe('US-162 AC-4: keyboard', () => {
  it('Confirm all is reachable and operable with the keyboard', async () => {
    const s = await renderList([item('a1')]);
    await screen.findByRole('button', { name: 'Confirm all' });
    await userEvent.tab();
    expect(screen.getByRole('button', { name: 'Confirm all' })).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    expect(s.confirm).toHaveBeenCalledWith({ runId: 'run-1' });
  });
});
