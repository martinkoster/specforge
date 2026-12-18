// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-128: intent workshop view — question card with suggestions, free text and Skip; live draft with highlighted
// sections, Edit and Undo; coverage chips that focus the AI; Finish and the summary screen (FR-118, FR-119, UF-20).
import { EditorView } from '@codemirror/view';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { IpcError, type QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { IntentWorkshop } from '../src/intent/IntentWorkshop.js';
import { IntentArea } from '../src/intent/IntentArea.js';
import { PermissionPrompt } from '../src/pending/PermissionPrompt.js';
import { closeFakeCores, fakeCoreWithEvents } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

const INTENT = 'spec/01_intent/intent.md';
type View = NonNullable<QueryOutput<'workshop.get'>>;
type Turn = View['turns'][number];
const KEY_POINTS = [
  { id: 'problem', label: 'Problem' },
  { id: 'target_users', label: 'Target users' },
  { id: 'goals', label: 'Goals' },
];

const turn = (seq: number, over: Partial<Turn> = {}): Turn => ({
  sessionId: 'w1',
  seq,
  status: 'completed',
  question: null,
  answer: null,
  skipped: false,
  runId: `run-${seq}`,
  baselineRef: null,
  afterRef: null,
  changedSections: [],
  proposeFinish: false,
  coverageBefore: {},
  rawAnswer: null,
  error: null,
  revertedAt: null,
  createdAt: 'now',
  ...over,
});

function view(coverage: string[], turns: Turn[], over: Partial<View> = {}): View {
  return {
    session: {
      id: 'w1',
      projectId: 'p1',
      intentPath: INTENT,
      state: 'open',
      agentSessionId: 's1',
      skillHash: 'h',
      keyPoints: KEY_POINTS.map((k, i) => ({ ...k, coverage: coverage[i] as 'open' | 'partial' | 'covered' })),
      summary: '',
      createdAt: 'now',
      updatedAt: 'now',
    },
    turns,
    running: false,
    ...over,
  };
}

const DRAFT =
  '---\nkind: intent\napproval: draft\n---\n# Intent\n\n## Problem\nTeams lose track of decisions.\n\n## Target users\nProduct owners.\n';
const QUESTION = {
  text: 'What are the goals?',
  keyPointId: 'goals',
  why: 'Goals decide the scope.',
  suggestions: ['Fewer meetings', 'Faster decisions'],
};

function backend(initial: View) {
  let current = initial;
  const answer = vi.fn(async () => ({ ok: true as const }));
  const undo = vi.fn(async () => ({ ok: true as const, seq: 2 }));
  const finish = vi.fn(async () => {
    current = { ...current, session: { ...current.session, state: 'finished' } };
    return { ok: true as const };
  });
  const save = vi.fn(async () => ({ ok: true as const, hash: 'h2' }));
  const check = vi.fn(async () => ({ ok: true as const, runId: 'qc-1' }));
  const approve = vi.fn(async () => ({ ok: true as const, hash: 'h3' }));
  return {
    answer,
    undo,
    finish,
    save,
    check,
    approve,
    set: (v: View) => (current = v),
    handlers: {
      'workshop.get': async () => current,
      'artifact.read': async () => ({ content: DRAFT, hash: 'h1' }),
      'workshop.answer': answer,
      'workshop.undo': undo,
      'workshop.finish': finish,
      'artifact.save': save,
      'quality.check': check,
      'artifact.approve': approve,
    },
  };
}

async function renderWorkshop(initial: View, props: { onClose?(): void; onDashboard?(): void } = {}) {
  const b = backend(initial);
  const { session, server } = await fakeCoreWithEvents(b.handlers as never);
  render(
    <IntentWorkshop
      session={session}
      projectId="p1"
      sessionId="w1"
      onClose={props.onClose ?? vi.fn()}
      onDashboard={props.onDashboard ?? vi.fn()}
    />,
  );
  await screen.findByRole('region', { name: 'Dialogue' });
  return { ...b, server };
}

const TWO_TURNS = [
  turn(1, {
    question: { text: 'Who are the users?', keyPointId: 'target_users', why: null, suggestions: [] },
    answer: 'Product owners.',
    changedSections: ['Problem'],
  }),
  turn(2, { question: QUESTION, changedSections: ['Target users'], baselineRef: 'b1', afterRef: 'b2' }),
];

describe('US-128 AC-1: two panes — question card and live draft', () => {
  it('shows the current question with why, suggestion chips, free text and Skip; earlier turns are collapsed', async () => {
    const b = await renderWorkshop(view(['covered', 'covered', 'open'], TWO_TURNS));
    const dialogue = screen.getByRole('region', { name: 'Dialogue' });
    expect(within(dialogue).getByRole('heading', { name: 'What are the goals?' })).toBeInTheDocument();
    expect(within(dialogue).getByText('Goals decide the scope.')).toBeInTheDocument();
    const earlier = within(dialogue).getByText('Earlier questions (1)').closest('details')!;
    expect(earlier).not.toHaveAttribute('open');
    expect(earlier).toHaveTextContent('Who are the users?');
    expect(earlier).toHaveTextContent('Product owners.');

    // A suggestion fills the answer; the user can still edit it.
    await userEvent.click(within(dialogue).getByRole('button', { name: 'Faster decisions' }));
    const box = within(dialogue).getByRole('textbox', { name: 'Your answer' });
    expect(box).toHaveValue('Faster decisions');
    await userEvent.type(box, ' for small teams');
    await userEvent.click(within(dialogue).getByRole('button', { name: 'Send' }));
    expect(b.answer).toHaveBeenCalledWith({ sessionId: 'w1', answer: { answer: 'Faster decisions for small teams' } });

    await userEvent.click(within(dialogue).getByRole('button', { name: 'Skip' }));
    expect(b.answer).toHaveBeenLastCalledWith({ sessionId: 'w1', answer: { skip: true } });
  });

  it('renders the draft; Edit opens the Markdown editor (US-219) that saves the file', async () => {
    const b = await renderWorkshop(view(['covered', 'covered', 'open'], TWO_TURNS));
    const draft = screen.getByRole('region', { name: 'Draft' });
    expect(await within(draft).findByRole('heading', { name: 'Target users' })).toBeInTheDocument();
    await userEvent.click(within(draft).getByRole('button', { name: 'Edit' }));
    const rendered = await within(draft).findByRole('textbox', { name: 'Intent draft' }, { timeout: 15_000 });
    expect(rendered).toHaveAttribute('contenteditable', 'true');
    await userEvent.click(within(draft).getByRole('tab', { name: 'Source' }));
    const cm = EditorView.findFromDOM(draft.querySelector('.cm-content') as HTMLElement)!;
    expect(cm.state.doc.toString()).toBe(DRAFT);
    act(() => cm.dispatch({ changes: { from: cm.state.doc.length, insert: 'More.' } }));
    await userEvent.click(within(draft).getByRole('button', { name: 'Save draft' }));
    expect(b.save).toHaveBeenCalledWith({ projectId: 'p1', path: INTENT, content: `${DRAFT}More.`, expectedHash: 'h1' });
  });

  it('shows "Updating the draft…" while the AI works and the raw answer when its block was invalid', async () => {
    await renderWorkshop(view(['open', 'open', 'open'], [turn(1, { status: 'running' })], { running: true }));
    expect(screen.getByRole('status')).toHaveTextContent('Updating the draft…');
    expect(screen.getByRole('button', { name: 'Send' })).toBeDisabled();
    cleanupChecked();
    await renderWorkshop(view(['open', 'open', 'open'], [turn(1, { rawAnswer: 'I forgot the block.' })]));
    expect(screen.getByText('I forgot the block.')).toBeInTheDocument();
  });
});

describe('US-128 AC-2: highlighted sections and Undo last update', () => {
  it('highlights the sections changed in the last turn and undoes the last update', async () => {
    const b = await renderWorkshop(view(['covered', 'covered', 'open'], TWO_TURNS));
    const draft = screen.getByRole('region', { name: 'Draft' });
    const changed = await within(draft).findByRole('region', { name: 'Target users (changed in the last update)' });
    expect(changed).toHaveClass('workshop-section-changed');
    expect(within(draft).queryByRole('region', { name: 'Problem (changed in the last update)' })).not.toBeInTheDocument();
    await userEvent.click(within(draft).getByRole('button', { name: 'Undo last update' }));
    expect(b.undo).toHaveBeenCalledWith({ sessionId: 'w1' });
  });

  it('explains a conflicting undo', async () => {
    const b = await renderWorkshop(view(['covered', 'covered', 'open'], TWO_TURNS));
    b.undo.mockResolvedValueOnce({ ok: false, reason: 'The intent was edited since this update.', conflict: true } as never);
    await userEvent.click(screen.getByRole('button', { name: 'Undo last update' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('edited since');
  });
});

describe('US-128 AC-3: coverage chips', () => {
  it('shows one chip per key point with its state; clicking one asks the AI to focus on it', async () => {
    const b = await renderWorkshop(view(['covered', 'partial', 'open'], TWO_TURNS));
    const bar = screen.getByRole('navigation', { name: 'Key point coverage' });
    expect(
      within(bar)
        .getAllByRole('button')
        .map((c) => c.getAttribute('aria-label')),
    ).toEqual(['Problem: covered', 'Target users: partly covered', 'Goals: open']);
    await userEvent.click(within(bar).getByRole('button', { name: 'Goals: open' }));
    expect(b.answer).toHaveBeenCalledWith({ sessionId: 'w1', answer: { focusKeyPointId: 'goals' } });
  });
});

describe('US-128 AC-4: Finish and the summary screen', () => {
  it('offers Finish once every key point is covered; the summary offers quality check, approval and the dashboard', async () => {
    const onClose = vi.fn();
    const onDashboard = vi.fn();
    const b = await renderWorkshop(view(['covered', 'covered', 'covered'], [turn(1, { proposeFinish: true })]), { onClose, onDashboard });
    const callout = screen.getByRole('region', { name: 'All key points are covered' });
    await userEvent.click(within(callout).getByRole('button', { name: 'Finish' }));
    expect(b.finish).toHaveBeenCalledWith({ sessionId: 'w1' });

    const summary = await screen.findByRole('region', { name: 'Workshop finished' });
    await userEvent.click(within(summary).getByRole('button', { name: 'Approve intent' }));
    expect(b.approve).toHaveBeenCalledWith({ projectId: 'p1', path: INTENT });
    await userEvent.click(within(summary).getByRole('button', { name: 'Run quality check' }));
    expect(b.check).toHaveBeenCalledWith({ projectId: 'p1', path: INTENT });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    await userEvent.click(within(summary).getByRole('button', { name: 'Back to dashboard' }));
    expect(onDashboard).toHaveBeenCalled();
  });

  it('without full coverage there is no callout, but the workshop can be finished from the header; open points are listed', async () => {
    const b = await renderWorkshop(view(['covered', 'partial', 'open'], TWO_TURNS));
    expect(screen.queryByRole('region', { name: 'All key points are covered' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Finish workshop' }));
    expect(b.finish).toHaveBeenCalled();
    const summary = await screen.findByRole('region', { name: 'Workshop finished' });
    expect(summary).toHaveTextContent('Added to Open questions: Target users, Goals');
  });
});

describe('US-128: entry from the intent area and the permission prompt', () => {
  it('offers Write intent myself and Develop with AI; an open session is resumed with its coverage', async () => {
    const start = vi.fn(async () => ({ ok: true as const, session: view(['open', 'open', 'open'], []).session }));
    let current: View | null = null;
    const { session } = await fakeCoreWithEvents({
      'artifact.read': async () => {
        throw new IpcError('NOT_FOUND', 'not indexed');
      },
      'artifacts.list': async () => [],
      'workshop.current': async () => current,
      'workshop.start': start,
      'workshop.get': async () => view(['open', 'open', 'open'], [turn(1, { question: QUESTION })]),
      'clarify.current': async () => null,
      'quality.findings': async () => [],
    } as never);
    const { unmount } = render(<IntentArea session={session} projectId="p1" />);
    expect(await screen.findByRole('button', { name: 'Write intent myself' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Develop with AI' }));
    expect(start).toHaveBeenCalledWith({ projectId: 'p1' });
    expect(await screen.findByRole('region', { name: 'Dialogue' })).toBeInTheDocument();
    unmount();

    current = view(['covered', 'partial', 'open'], [turn(1, { question: QUESTION })]);
    render(<IntentArea session={session} projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Resume workshop (1/3 key points)' }));
    expect(await screen.findByRole('region', { name: 'Dialogue' })).toBeInTheDocument();
  });

  it('US-131 AC-1/AC-2: two cards; in limited mode Develop with AI is disabled with the capability explanation', async () => {
    const reason = 'AI functions are disabled: no AI provider is configured. Complete the setup to enable them.';
    const { session } = await fakeCoreWithEvents({
      'artifact.read': async () => {
        throw new IpcError('NOT_FOUND', 'not indexed');
      },
      'artifacts.list': async () => [],
      'workshop.current': async () => null,
    } as never);
    render(<IntentArea session={session} projectId="p1" aiDisabledReason={reason} />);
    const write = await screen.findByRole('button', { name: 'Write intent myself' });
    expect(write).toHaveClass('start-card');
    expect(write).toBeEnabled();
    const ai = screen.getByRole('button', { name: 'Develop with AI' });
    expect(ai).toHaveClass('start-card');
    expect(ai).toBeDisabled();
    expect(ai).toHaveAttribute('title', reason);
    expect(screen.getByRole('note')).toHaveTextContent(reason);
  });

  it('US-131 AC-2: a Draft intent shows Develop with AI disabled in the header in limited mode', async () => {
    const { session } = await fakeCoreWithEvents({
      'artifact.read': async () => ({ content: DRAFT, hash: 'h1' }),
      'artifacts.list': async () => [],
      'workshop.current': async () => null,
      'clarify.current': async () => null,
      'quality.findings': async () => [],
    } as never);
    render(<IntentArea session={session} projectId="p1" aiDisabledReason="AI functions are disabled." />);
    const ai = await screen.findByRole('button', { name: 'Develop with AI' });
    expect(ai).toBeDisabled();
    expect(ai).toHaveAttribute('title', 'AI functions are disabled.');
  });

  it('labels the rule of a workshop run "Always allow for this workshop"', () => {
    render(
      <PermissionPrompt
        storyId={null}
        permission={{
          id: 'q1',
          runId: 'run-1',
          projectId: 'p1',
          runKind: 'workshop',
          toolName: 'Write',
          input: { file_path: INTENT },
          cwd: '/ws',
          outsideWorkspace: false,
          requestedAt: 'now',
        }}
        onDecide={vi.fn()}
      />,
    );
    expect(screen.getByRole('group', { name: 'The intent workshop asks to use Write' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Always allow for this workshop' })).toBeInTheDocument();
  });
});

describe('US-129: pause and resume in the view', () => {
  it('Pause keeps the session and closes the view; leaving the view pauses it as well', async () => {
    const pause = vi.fn(async () => ({ ok: true as const }));
    const onClose = vi.fn();
    const b = backend(view(['covered', 'covered', 'open'], TWO_TURNS));
    const { session } = await fakeCoreWithEvents({ ...b.handlers, 'workshop.pause': pause } as never);
    const { unmount } = render(<IntentWorkshop session={session} projectId="p1" sessionId="w1" onClose={onClose} />);
    await userEvent.click(await screen.findByRole('button', { name: 'Pause' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(pause).toHaveBeenCalledWith({ sessionId: 'w1' });
    pause.mockClear();
    unmount();
    await waitFor(() => expect(pause).toHaveBeenCalledWith({ sessionId: 'w1' }));
  });

  it('after an interrupted turn the last question is shown with the reason; answering continues', async () => {
    const b = await renderWorkshop(
      view(['covered', 'covered', 'open'], [...TWO_TURNS, turn(3, { status: 'failed', error: 'SpecForge was closed during this turn.' })]),
    );
    expect(screen.getByRole('alert')).toHaveTextContent('SpecForge was closed during this turn.');
    expect(screen.getByRole('heading', { name: 'What are the goals?' })).toBeInTheDocument();
    await userEvent.type(screen.getByRole('textbox', { name: 'Your answer' }), 'Faster decisions');
    await userEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(b.answer).toHaveBeenCalledWith({ sessionId: 'w1', answer: { answer: 'Faster decisions' } });
  });
});

describe('US-129 AC-2: Resume from the dashboard opens the workshop directly', () => {
  it('opens the current session when the intent area is asked to resume it', async () => {
    const onResumed = vi.fn();
    const { session } = await fakeCoreWithEvents({
      'artifact.read': async () => ({ content: DRAFT, hash: 'h1' }),
      'artifacts.list': async () => [],
      'workshop.current': async () =>
        view(['covered', 'partial', 'open'], TWO_TURNS, {
          session: { ...view([], []).session, state: 'paused', keyPoints: view(['covered', 'partial', 'open'], []).session.keyPoints },
        }),
      'workshop.get': async () => view(['covered', 'partial', 'open'], TWO_TURNS),
      'clarify.current': async () => null,
      'quality.findings': async () => [],
    } as never);
    render(<IntentArea session={session} projectId="p1" resumeWorkshop onResumed={onResumed} />);
    expect(await screen.findByRole('region', { name: 'Dialogue' })).toBeInTheDocument();
    expect(screen.getByText('Earlier questions (1)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Target users: partly covered' })).toBeInTheDocument();
    expect(onResumed).toHaveBeenCalled();
  });
});

describe('US-130 AC-1: the as-is part of an adopted intent is labelled', () => {
  it('labels the sections before Desired change "from codebase analysis"', async () => {
    const adopted = '---\nkind: intent\n---\n# Intent\n## As-is\nA small web shop.\n## Desired change\nPay online.\n';
    const v = view([], [turn(1, { question: { ...QUESTION, keyPointId: 'desired_change' } })]);
    v.session.keyPoints = [
      { id: 'desired_change', label: 'Desired change', coverage: 'open' },
      { id: 'problem', label: 'Problem', coverage: 'open' },
    ];
    const b = backend(v);
    const { session } = await fakeCoreWithEvents({
      ...b.handlers,
      'artifact.read': async () => ({ content: adopted, hash: 'h1' }),
    } as never);
    render(<IntentWorkshop session={session} projectId="p1" sessionId="w1" onClose={vi.fn()} />);
    const draft = await screen.findByRole('region', { name: 'Draft' });
    const asIs = await within(draft).findByRole('region', { name: 'As-is (from codebase analysis)' });
    expect(asIs).toHaveTextContent('from codebase analysis');
    expect(asIs).toHaveTextContent('A small web shop.');
    expect(within(draft).queryByRole('region', { name: /Desired change \(from/ })).not.toBeInTheDocument();
  });
});
