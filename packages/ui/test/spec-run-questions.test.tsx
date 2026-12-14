// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-160: questions of specification, analysis, quality, impact and feature-review runs use the same question card.
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';
import { QuestionsProvider } from '../src/questions/QuestionsHost.js';
import { RunQuestionsChip } from '../src/questions/QuestionChips.js';
import { ReviewChangesDialog, type SpecReview } from '../src/specs/ReviewChangesDialog.js';
import { GeneratePanel } from '../src/specs/GeneratePanel.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Pending = QueryOutput<'questions.pending'>['questions'];
const pending = (runId: string): Pending => [
  {
    id: 'q1',
    runId,
    storyId: null,
    batchId: 'q1',
    seq: 1,
    text: 'Which login?',
    why: null,
    ruleIds: [],
    options: [
      { id: 'a', label: 'SSO' },
      { id: 'b', label: 'Password' },
    ],
    recommendedOptionId: 'a',
    allowOwn: true,
    askedAt: '2026-12-10T10:00:00.000Z',
  },
];

const review = (over: Partial<SpecReview> = {}): SpecReview => ({
  runId: 'run-1',
  projectId: 'p1',
  target: 'spec/02_requirements',
  kind: 'generate',
  instruction: 'Generate',
  snapshotId: 'snap',
  parentRunId: null,
  state: 'failed',
  files: [],
  issues: [],
  reason: 'SpecForge was closed.',
  createdAt: '2026-12-10T10:00:00.000Z',
  openQuestions: 0,
  ...over,
});

async function withQuestions(ui: React.ReactNode, handlers: ContractHandlers = {}) {
  const core = await fakeCoreWithEvents({ 'questions.openBatch': async () => ({ ok: true as const }), ...handlers });
  render(
    <QuestionsProvider session={core.session} projectId="p1">
      {ui}
    </QuestionsProvider>,
  );
  return core;
}

describe('US-160 AC-1/AC-2: the run chip opens the same question card', () => {
  it('shows *Awaiting answer · n* for a run with pending questions and opens its batch', async () => {
    await withQuestions(<RunQuestionsChip runId="run-1" />, { 'questions.pending': async () => ({ questions: pending('run-1') }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Awaiting answer · 1' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByText('Which login?')).toBeInTheDocument();
  });

  it('renders nothing for a run without pending questions', async () => {
    await withQuestions(
      <>
        <RunQuestionsChip runId="run-2" />
        <span>ready</span>
      </>,
      { 'questions.pending': async () => ({ questions: pending('run-1') }) },
    );
    await screen.findByText('ready');
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /Awaiting answer/ })).not.toBeInTheDocument();
  });

  it('the generate panel shows the chip while its run waits for an answer', async () => {
    const core = await fakeCoreWithEvents({
      'questions.pending': async () => ({ questions: pending('run-1') }),
      'specs.openReview': async ({ target }) => (target === 'requirements' ? review({ state: 'running', reason: null }) : null),
    });
    render(
      <QuestionsProvider session={core.session} projectId="p1">
        <GeneratePanel session={core.session} projectId="p1" onChanged={() => undefined} />
      </QuestionsProvider>,
    );
    expect(await screen.findByRole('button', { name: 'Awaiting answer · 1' })).toBeInTheDocument();
  });
});

describe('US-160 AC-4: Keep waits for answers of an ended run', () => {
  it('open questions disable Keep; *Keep without answers* keeps with the option', async () => {
    const onKeep = vi.fn(async () => undefined);
    await withQuestions(
      <ReviewChangesDialog
        review={review({ openQuestions: 1 })}
        onKeep={onKeep}
        onDiscard={async () => undefined}
        onFix={async () => undefined}
        onClose={() => undefined}
      />,
      { 'questions.pending': async () => ({ questions: pending('run-1') }) },
    );
    const region = await screen.findByRole('region', { name: 'Open questions' });
    expect(within(region).getByText('1 question of this run is still open.')).toBeInTheDocument();
    expect(await within(region).findByRole('button', { name: 'Awaiting answer · 1' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Keep' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Keep without answers' }));
    expect(onKeep).toHaveBeenCalledWith({ withoutAnswers: true });
  });

  it('once the questions are answered, Keep is available again', async () => {
    const onKeep = vi.fn(async () => undefined);
    await withQuestions(
      <ReviewChangesDialog
        review={review({ openQuestions: 1 })}
        onKeep={onKeep}
        onDiscard={async () => undefined}
        onFix={async () => undefined}
        onClose={() => undefined}
      />,
      { 'questions.pending': async () => ({ questions: [] }) },
    );
    await vi.waitFor(() => expect(screen.getByRole('button', { name: 'Keep' })).toBeEnabled());
    expect(screen.queryByRole('button', { name: 'Keep without answers' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep' }));
    expect(onKeep).toHaveBeenCalledWith({});
  });

  it('the generate panel keeps without answers through specs.keep', async () => {
    const keep = vi.fn(async () => ({ ok: true as const }));
    const core = await fakeCoreWithEvents({
      'questions.pending': async () => ({ questions: pending('run-1') }),
      'questions.openBatch': async () => ({ ok: true as const }),
      'specs.openReview': async ({ target }) => (target === 'requirements' ? review({ openQuestions: 1 }) : null),
      'specs.review': async () => review({ openQuestions: 1 }),
      'specs.keep': keep,
    });
    render(
      <QuestionsProvider session={core.session} projectId="p1">
        <GeneratePanel session={core.session} projectId="p1" onChanged={() => undefined} />
      </QuestionsProvider>,
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Review changes' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Keep without answers' }));
    await vi.waitFor(() => expect(keep).toHaveBeenCalledWith({ runId: 'run-1', withoutAnswers: true }));
  });
});
