// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-158: the batched, keyboard-first question card and where it opens (FR-147, NFR-038, UF-27).
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { QuestionCard, type CardQuestion } from '../src/components/index.js';
import { QuestionsProvider, useQuestions } from '../src/questions/QuestionsHost.js';
import { AwaitingAnswerChip, QuestionsWaitingChip } from '../src/questions/QuestionChips.js';
import { PendingDecisionsPanel } from '../src/pending/PendingDecisionsPanel.js';
import { RunQuestions } from '../src/executions/RunQuestions.js';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
  vi.useRealTimers();
});

const q = (n: number, over: Partial<CardQuestion> = {}): CardQuestion => ({
  id: `q${n}`,
  text: `Question text ${n}?`,
  why: n === 1 ? 'The criterion names no storage.' : null,
  ruleIds: n === 1 ? ['IMP-3'] : [],
  options: [
    { id: 'a', label: 'SQLite', tradeoffs: 'One local file.' },
    { id: 'b', label: 'Files' },
  ],
  recommendedOptionId: 'a',
  allowOwn: true,
  ...over,
});

function renderCard(questions = [q(1), q(2), q(3)], submit = vi.fn(async () => ({ ok: true as const }))) {
  const onLater = vi.fn();
  const onDone = vi.fn();
  const onOpenRule = vi.fn();
  render(
    <QuestionCard
      title="US-001 Log in"
      questions={questions}
      onSubmit={submit}
      onLater={onLater}
      onDone={onDone}
      onOpenRule={onOpenRule}
    />,
  );
  return { submit, onLater, onDone, onOpenRule };
}

describe('US-158 AC-2: the question card', () => {
  it('shows progress, blocking badge, why with the rule chip, options with trade-offs, the recommendation pre-selected and the actions', async () => {
    const { onOpenRule } = renderCard();
    const card = screen.getByRole('region', { name: /Question 1 of 3/ });
    expect(within(card).getByText('US-001 Log in')).toBeTruthy();
    expect(within(card).getByText('Blocking')).toBeTruthy();
    expect(within(card).getByText('Question text 1?')).toBeTruthy();
    expect(within(card).getByText(/The criterion names no storage/)).toBeTruthy();
    const sqlite = within(card).getByRole('radio', { name: /SQLite/ }) as HTMLInputElement;
    expect(sqlite.checked).toBe(true);
    expect(within(card).getByText('One local file.')).toBeTruthy();
    expect(within(card).getByText('Recommended')).toBeTruthy();
    expect(within(card).getByRole('textbox', { name: 'Own answer' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Answer' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Answer all recommended (3)' })).toBeTruthy();
    expect(within(card).getByRole('button', { name: 'Later' })).toBeTruthy();
    // Focus starts on the recommended option.
    expect(document.activeElement).toBe(sqlite);
    await userEvent.click(within(card).getByRole('button', { name: 'Rule IMP-3' }));
    expect(onOpenRule).toHaveBeenCalledWith('IMP-3');
  });

  it('hides the own answer when not allowed and shows "No reason given" without a why', () => {
    renderCard([q(2, { allowOwn: false })]);
    expect(screen.queryByRole('textbox', { name: 'Own answer' })).toBeNull();
    expect(screen.getByText('No reason given')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Answer all recommended/ })).toBeTruthy();
  });
});

describe('US-158 AC-3: keyboard', () => {
  it('1–4 select, Enter moves to the next question, earlier answers stay editable, Enter on the last sends all', async () => {
    const { submit, onDone } = renderCard();
    await userEvent.keyboard('2');
    expect((screen.getByRole('radio', { name: /Files/ }) as HTMLInputElement).checked).toBe(true);
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('region', { name: /Question 2 of 3/ })).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
    // Back to question 1: its answer is kept and can be changed.
    await userEvent.click(screen.getByRole('button', { name: 'Go to question 1' }));
    expect((screen.getByRole('radio', { name: /Files/ }) as HTMLInputElement).checked).toBe(true);
    await userEvent.keyboard('1');
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Enter}');
    await userEvent.type(screen.getByRole('textbox', { name: 'Own answer' }), 'Use Redis');
    await userEvent.click(screen.getByRole('button', { name: 'Answer' }));
    expect(submit).toHaveBeenCalledWith([
      { questionId: 'q1', answer: { optionId: 'a' } },
      { questionId: 'q2', answer: { optionId: 'a' } },
      { questionId: 'q3', answer: { text: 'Use Redis' } },
    ]);
    expect(await screen.findByText('Answers sent — the run continues')).toBeTruthy();
    await waitFor(() => expect(onDone).toHaveBeenCalled(), { timeout: 3000 });
  });

  it('Ctrl+Enter answers all remaining with the recommended options; L defers', async () => {
    const { submit } = renderCard();
    await userEvent.keyboard('2');
    await userEvent.keyboard('{Enter}');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(submit).toHaveBeenCalledWith([
      { questionId: 'q1', answer: { optionId: 'b' } },
      { questionId: 'q2', answer: { optionId: 'a' } },
      { questionId: 'q3', answer: { optionId: 'a' } },
    ]);

    cleanupChecked();
    const later = renderCard();
    await userEvent.keyboard('l');
    expect(later.onLater).toHaveBeenCalled();
    expect(later.submit).not.toHaveBeenCalled();
  });

  it('typing in the own answer does not trigger the shortcuts; a refused answer is shown', async () => {
    const submit = vi.fn(async () => ({ ok: false as const, reason: 'No open question q1.' }));
    renderCard([q(1)], submit);
    await userEvent.type(screen.getByRole('textbox', { name: 'Own answer' }), 'l2 later');
    expect((screen.getByRole('textbox', { name: 'Own answer' }) as HTMLTextAreaElement).value).toBe('l2 later');
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    expect(submit).toHaveBeenCalledWith([{ questionId: 'q1', answer: { text: 'l2 later' } }]);
    expect((await screen.findByRole('alert')).textContent).toContain('No open question q1.');
  });

  it('a question without options needs an own answer before it can be sent', async () => {
    const { submit } = renderCard([q(1, { options: [], recommendedOptionId: null })]);
    await userEvent.click(screen.getByRole('button', { name: /Answer all recommended/ }));
    expect(submit).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toContain('needs your own answer');
  });
});

type Pending = QueryOutput<'questions.pending'>['questions'];
const PENDING: Pending = [1, 2].map((n) => ({
  id: `q${n}`,
  runId: 'run-1',
  storyId: 'US-001',
  batchId: 'q1',
  seq: n,
  text: `Question text ${n}?`,
  why: null,
  ruleIds: [],
  options: [
    { id: 'a', label: 'SQLite' },
    { id: 'b', label: 'Files' },
  ],
  recommendedOptionId: 'a',
  allowOwn: true,
  askedAt: '2026-12-09T12:00:00.000Z',
}));

function Opener() {
  const api = useQuestions()!;
  return (
    <div>
      <span>{api.countForStory('US-001')} waiting</span>
      <button className="btn btn-secondary" type="button" onClick={() => api.openStory('US-001')}>
        Open questions
      </button>
    </div>
  );
}

async function host(pending: Pending = PENDING, children: React.ReactNode = <Opener />) {
  let open = [...pending];
  const answered: unknown[] = [];
  const opened: string[] = [];
  const { session, server } = await fakeCoreWithEvents({
    'questions.pending': async () => ({ questions: open }),
    'questions.openBatch': async ({ batchId }) => {
      opened.push(batchId);
      return { ok: true as const };
    },
    'questions.answer': async (input) => {
      answered.push(input);
      open = open.filter((x) => x.id !== input.questionId);
      return { ok: true as const };
    },
  });
  render(
    <QuestionsProvider session={session} projectId="p1">
      {children}
    </QuestionsProvider>,
  );
  return { server, answered, opened, setOpen: (p: Pending) => (open = p) };
}

describe('US-158 AC-1/AC-4: the questions host', () => {
  it('counts the waiting questions, opens the batch card (marking it opened) and sends the answers', async () => {
    const h = await host();
    expect(await screen.findByText('2 waiting')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Open questions' }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('region', { name: /Question 1 of 2/ })).toBeTruthy();
    await waitFor(() => expect(h.opened).toEqual(['q1']));
    await userEvent.keyboard('{Control>}{Enter}{/Control}');
    await waitFor(() =>
      expect(h.answered).toEqual([
        { questionId: 'q1', optionId: 'a' },
        { questionId: 'q2', optionId: 'a' },
      ]),
    );
    act(() => h.server.emit('questions.updated', { projectId: 'p1', runId: 'run-1' }));
    expect(await screen.findByText('0 waiting')).toBeTruthy();
    expect(within(screen.getByRole('dialog')).getByText('Answers sent — the run continues')).toBeTruthy();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull(), { timeout: 3000 });
  });

  it('Later closes the card and keeps the questions waiting', async () => {
    await host();
    await screen.findByText('2 waiting');
    await userEvent.click(screen.getByRole('button', { name: 'Open questions' }));
    await screen.findByRole('dialog');
    await userEvent.click(screen.getByRole('button', { name: 'Later' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.getByText('2 waiting')).toBeTruthy();
  });
});

describe('US-158 AC-1: pending drawer item per batch', () => {
  it('shows the batch with its count and opens it', async () => {
    const onAnswerQuestions = vi.fn();
    render(
      <PendingDecisionsPanel
        groups={[
          {
            storyId: 'US-001',
            title: 'Log in',
            items: [{ kind: 'questions', batchId: 'q1', runId: 'run-1', count: 3, detail: 'Which store?' }],
          },
        ]}
        onDecide={vi.fn()}
        onOpenBoard={vi.fn()}
        onAnswerQuestions={onAnswerQuestions}
        onClose={vi.fn()}
      />,
    );
    const group = screen.getByRole('region', { name: 'US-001 Log in' });
    expect(within(group).getByText('3 questions')).toBeTruthy();
    expect(within(group).getByText('Which store?')).toBeTruthy();
    await userEvent.click(within(group).getByRole('button', { name: 'Answer questions' }));
    expect(onAnswerQuestions).toHaveBeenCalledWith('q1');
  });
});

describe('US-158 AC-5: answered questions in the run panel', () => {
  it('lists question, answer (own answer marked) and time; open questions can be answered from there', async () => {
    const { session } = await fakeCoreWithEvents({
      'questions.history': async () => ({
        questions: [
          {
            id: 'q1',
            batchId: 'q1',
            seq: 1,
            text: 'Which store?',
            status: 'answered' as const,
            answer: 'Use Redis',
            ownAnswer: true,
            askedAt: '2026-12-09T12:00:00.000Z',
            answeredAt: '2026-12-09T12:01:00.000Z',
          },
          {
            id: 'q2',
            batchId: 'q2',
            seq: 2,
            text: 'Table name?',
            status: 'open' as const,
            answer: null,
            ownAnswer: false,
            askedAt: '2026-12-09T12:02:00.000Z',
            answeredAt: null,
          },
        ],
      }),
    });
    const onAnswer = vi.fn();
    render(<RunQuestions session={session} runId="run-1" onAnswer={onAnswer} />);
    const list = await screen.findByRole('list', { name: 'Questions of this run' });
    expect(within(list).getByText('Which store?')).toBeTruthy();
    expect(within(list).getByText('Use Redis')).toBeTruthy();
    expect(within(list).getByText('own answer')).toBeTruthy();
    expect(within(list).getByText('Waiting for your answer')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Answer questions' }));
    expect(onAnswer).toHaveBeenCalledWith('q2');
  });

  it('shows an empty state for a run without questions', async () => {
    const { session } = await fakeCoreWithEvents({ 'questions.history': async () => ({ questions: [] }) });
    render(<RunQuestions session={session} runId="run-1" />);
    expect(await screen.findByText('No questions in this run')).toBeTruthy();
  });
});

describe('US-161 AC-3: assumptions in the run panel', () => {
  it('lists an assumption with the chosen option and the rationale, marked as decided by the agent; updates live', async () => {
    let questions: QueryOutput<'questions.history'>['questions'] = [];
    const core = await fakeCoreWithEvents({ 'questions.history': async () => ({ questions }) });
    render(<RunQuestions session={core.session} runId="run-1" />);
    expect(await screen.findByText('No questions in this run')).toBeTruthy();

    questions = [
      {
        id: 'a1',
        batchId: 'a1',
        seq: 1,
        text: 'Which date format?',
        status: 'assumed',
        answer: 'ISO 8601',
        ownAnswer: false,
        assumption: true,
        rationale: 'Matches the existing API.',
        askedAt: '2026-12-09T12:00:00.000Z',
        answeredAt: '2026-12-09T12:00:00.000Z',
      },
    ];
    await vi.waitFor(() => {
      core.server.emit('questions.updated', { projectId: 'p1', runId: 'run-1' });
      expect(screen.getByRole('list', { name: 'Questions of this run' })).toBeTruthy();
    });
    const list = screen.getByRole('list', { name: 'Questions of this run' });
    expect(within(list).getByText('Which date format?')).toBeTruthy();
    expect(within(list).getByText('Assumed')).toBeTruthy();
    expect(within(list).getByText('ISO 8601')).toBeTruthy();
    expect(within(list).getByText('Matches the existing API.')).toBeTruthy();
    expect(within(list).getByText('Decided by the agent')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Answer questions' })).toBeNull();
  });
});

describe('US-158 AC-4: the board card and dashboard chips open the card', () => {
  it('board card: "Awaiting answer · 2" opens the story\'s batch; nothing without questions or a provider', async () => {
    await host(PENDING, <AwaitingAnswerChip storyId="US-001" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Awaiting answer · 2' }));
    expect(within(await screen.findByRole('dialog')).getByRole('region', { name: /Question 1 of 2/ })).toBeTruthy();
    cleanupChecked();
    render(<AwaitingAnswerChip storyId="US-001" />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('dashboard: "2 questions waiting" opens the oldest batch; hidden when none wait', async () => {
    await host(PENDING, <QuestionsWaitingChip className="btn btn-secondary btn-sm focus-chip" />);
    await userEvent.click(await screen.findByRole('button', { name: '2 questions waiting' }));
    expect(await screen.findByRole('dialog')).toBeTruthy();
    cleanupChecked();
    closeFakeCores();
    await host([], <QuestionsWaitingChip className="btn btn-secondary btn-sm focus-chip" />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /questions? waiting/ })).toBeNull();
  });
});
