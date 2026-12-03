// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-125: definition-of-done checklist in the review — agent item reports and check results with their source;
// failed items are highlighted, listed when approving and pre-filled into Request corrections (FR-132, UF-22).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { ReviewPanel } from '../src/review/ReviewPanel.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Check = QueryOutput<'runs.checks'>[number];
const check = (over: Partial<Check>): Check => ({
  runId: 'r1',
  attempt: 1,
  checkId: 'unit',
  argv: ['node', 'test.js'],
  status: 'passed',
  exitCode: 0,
  measuredValue: null,
  durationMs: 10,
  outputRef: null,
  createdAt: 'now',
  ...over,
});

const DOD = [
  { itemId: 'tests', text: 'All tests pass', status: 'met' as const, note: null },
  { itemId: 'docs', text: 'Docs updated', status: 'not_met' as const, note: 'README not touched' },
  { itemId: 'review', text: 'Self-review done', status: 'not_reported' as const, note: null },
];
const CHECKS = [
  check({ checkId: 'unit' }),
  check({ checkId: 'coverage', argv: ['node', 'cov.js'], status: 'failed', exitCode: 0, measuredValue: 61.5, outputRef: 'run_event:9' }),
  check({ checkId: 'lint', argv: ['node', 'lint.js'], status: 'timed_out', exitCode: null }),
];

async function renderReview(handlers: ContractHandlers = {}, data: { dod?: typeof DOD; checks?: Check[] } = {}) {
  const approve = vi.fn(async () => ({ ok: true as const, merge: { baseBranch: 'main', order: [] } }));
  const requested = vi.fn(async () => ({ ok: true as const }));
  const events = vi.fn(async () => [
    { seq: 9, ts: 't', type: 'output', payload: { type: 'output', text: '[check coverage] node cov.js — failed\nCoverage 61.5 %' } },
  ]);
  const session = await fakeCore({
    'review.get': async () => ({ runId: 'r1', overlaps: [], gitMode: true }),
    'runs.result': async () => ({
      result: { outcome: 'success', summary: 'Done.', changedFiles: [], openIssues: [], recommendations: [] },
      unavailableReason: null,
      computedFiles: [],
      dodItems: data.dod ?? DOD,
    }),
    'runs.checks': async () => data.checks ?? CHECKS,
    'runs.events': events,
    'checks.pending': async () => ({ checks: [], fingerprint: 'x', state: 'none' as const, confirmedAt: null }),
    'review.approve': approve,
    'review.correctionOptions': async () => ({ resumable: true, reason: null }),
    'review.requestCorrections': requested,
    'inflight.feedback': async () => ({ feedback: null }),
    ...handlers,
  });
  render(<ReviewPanel session={session} projectId="p1" storyId="US-001" />);
  return { approve, requested, events };
}

describe('US-125 AC-1: Definition of done panel', () => {
  it('lists agent items and check results with source chip, status, note, exit code / measured value', async () => {
    const { events } = await renderReview();
    const panel = await screen.findByRole('region', { name: 'Definition of done' });
    const rows = within(panel).getAllByRole('listitem');
    expect(rows.map((r) => r.textContent)).toEqual([
      expect.stringMatching(/Agent.*All tests pass.*Met/),
      expect.stringMatching(/Agent.*Docs updated.*Not met.*README not touched/),
      expect.stringMatching(/Agent.*Self-review done.*Not reported/),
      expect.stringMatching(/SpecForge.*unit.*Passed.*exit code 0/),
      expect.stringMatching(/SpecForge.*coverage.*Failed.*value 61\.5/),
      expect.stringMatching(/SpecForge.*lint.*Timed out/),
    ]);

    await userEvent.click(within(rows[4]!).getByRole('button', { name: 'Show output' }));
    expect(await within(panel).findByText(/Coverage 61\.5 %/)).toBeInTheDocument();
    expect(events).toHaveBeenCalledWith({ runId: 'r1', afterSeq: 8, limit: 1 });
  });
});

describe('US-125 AC-2: failed items are highlighted; Approve stays enabled and lists them', () => {
  it('marks failed, timed-out and unreported items and confirms the approval with the list', async () => {
    const { approve } = await renderReview();
    const panel = await screen.findByRole('region', { name: 'Definition of done' });
    const flagged = within(panel)
      .getAllByRole('listitem')
      .filter((r) => r.classList.contains('dod-row-attention'))
      .map((r) => r.textContent);
    expect(flagged).toEqual([
      expect.stringContaining('Docs updated'),
      expect.stringContaining('Self-review done'),
      expect.stringContaining('coverage'),
      expect.stringContaining('lint'),
    ]);
    expect(within(panel).getByText('4 items need attention')).toBeInTheDocument();

    const button = screen.getByRole('button', { name: 'Approve' });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual([
      'Docs updated (Agent) — not met',
      'Self-review done (Agent) — not reported',
      'coverage (SpecForge) — failed',
      'lint (SpecForge) — timed out',
    ]);
    expect(approve).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Approve anyway' }));
    await waitFor(() => expect(approve).toHaveBeenCalled());
  });

  it('approves directly when every item is met', async () => {
    const { approve } = await renderReview({}, { dod: [DOD[0]!], checks: [CHECKS[0]!] });
    await screen.findByRole('region', { name: 'Definition of done' });
    await userEvent.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => expect(approve).toHaveBeenCalled());
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });
});

describe('US-125 AC-3: Request corrections pre-fills the failed items', () => {
  it('fills the feedback with the failed items; the user still sends it', async () => {
    const { requested } = await renderReview();
    await screen.findByRole('region', { name: 'Definition of done' });
    await userEvent.click(screen.getByRole('button', { name: 'Request corrections…' }));
    const box = await screen.findByRole('textbox', { name: 'Feedback for the agent' });
    const expected = [
      'These definition-of-done items are not met:',
      '- Docs updated (Agent): not met — README not touched',
      '- Self-review done (Agent): not reported',
      '- coverage (SpecForge): failed — ["node","cov.js"], exit code 0, measured value 61.5',
      '- lint (SpecForge): timed out — ["node","lint.js"]',
    ].join('\n');
    await waitFor(() => expect(box).toHaveValue(expected));
    expect(requested).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Send to the agent' }));
    expect(requested).toHaveBeenCalledWith(expect.objectContaining({ feedback: expected }));
  });

  it('keeps pending in-flight feedback in front of the failed items', async () => {
    await renderReview({ 'inflight.feedback': async () => ({ feedback: 'FI-001 changed FR-020.' }) }, { dod: [DOD[1]!], checks: [] });
    await screen.findByRole('region', { name: 'Definition of done' });
    await userEvent.click(screen.getByRole('button', { name: 'Request corrections…' }));
    const box = await screen.findByRole('textbox', { name: 'Feedback for the agent' });
    await waitFor(() =>
      expect(box).toHaveValue(
        'FI-001 changed FR-020.\n\nThese definition-of-done items are not met:\n- Docs updated (Agent): not met — README not touched',
      ),
    );
  });
});

describe('US-125 AC-4: without DoD items and checks the panel is hidden', () => {
  it('renders no Definition of done panel', async () => {
    await renderReview({}, { dod: [], checks: [] });
    expect(await screen.findByText('Done.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Loading the definition of done')).not.toBeInTheDocument());
    expect(screen.queryByRole('region', { name: 'Definition of done' })).not.toBeInTheDocument();
  });
});
