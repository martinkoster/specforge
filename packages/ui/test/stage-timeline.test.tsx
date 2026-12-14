// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-171: the stage timeline in the review and the story drawer (FR-151, UF-28, ui_design_concept §8.4).
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCore } from './fake-core.js';
import { StageTimeline, formatDuration } from '../src/review/StageTimeline.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Timeline = QueryOutput<'stories.timeline'>;
type Entry = Timeline['entries'][number];

const counts = (over: Partial<Entry['counts']> = {}): Entry['counts'] => ({
  decisions: 0,
  deviations: 0,
  questions: 0,
  openQuestions: 0,
  assumptions: 0,
  unconfirmedAssumptions: 0,
  dodMet: 0,
  dodTotal: 0,
  ...over,
});

const entry = (stageId: string, name: string, seq: number, over: Partial<Entry> = {}): Entry => ({
  stageId,
  name,
  seq,
  writeScope: 'code',
  skill: { name: stageId, source: 'base', version: 'a1b2c3d', baseVersion: '4', changed: false },
  status: 'done',
  current: false,
  runId: `run-${stageId}`,
  attempts: 1,
  outcome: 'success',
  reason: null,
  startedAt: '2026-12-14T10:00:00.000Z',
  endedAt: '2026-12-14T10:01:30.000Z',
  durationMs: 90_000,
  commit: null,
  counts: counts(),
  needsCorrection: false,
  hasPlan: false,
  files: 0,
  ...over,
});

const TIMELINE: Timeline = {
  passId: 'pass-1',
  entries: [
    entry('design', 'Design', 1, { writeScope: 'none', hasPlan: true, counts: counts({ decisions: 1, questions: 1 }) }),
    entry('build', 'Build', 2, {
      skill: { name: 'implementation', source: 'project', version: 'ffeeddc', baseVersion: '4', changed: true },
      commit: 'c0ffee1234567890',
      files: 1,
      durationMs: 300_000,
      counts: counts({ decisions: 3, deviations: 1, assumptions: 2, unconfirmedAssumptions: 1, dodMet: 5, dodTotal: 6 }),
    }),
    entry('test', 'Test', 3, { status: 'not_started', runId: null, skill: null, durationMs: null, attempts: 0 }),
  ],
  overall: { runId: 'run-build', files: [{ path: 'src/login.ts', change: 'A', additions: 1, deletions: 0 }] },
};

const result = (runId: string): QueryOutput<'runs.result'> =>
  ({
    result: {
      outcome: 'success',
      summary: `Summary of ${runId}.`,
      changedFiles: [],
      openIssues: [],
      recommendations: [],
      ...(runId === 'run-design' ? { plan: '1. Add the login form' } : {}),
    },
    unavailableReason: null,
    computedFiles: runId === 'run-build' ? [{ path: 'src/login.ts', change: 'A', additions: 1, deletions: 0 }] : [],
    dodItems: runId === 'run-build' ? [{ itemId: 'tests', text: 'Tests pass', status: 'met', note: null }] : [],
  }) as QueryOutput<'runs.result'>;

async function renderTimeline(props: Partial<Parameters<typeof StageTimeline>[0]> = {}, handlers: ContractHandlers = {}) {
  const fileVersions = vi.fn(async () => ({ before: null, after: 'export const login = true;\n', binary: false }));
  const session = await fakeCore({
    'stories.timeline': async () => TIMELINE,
    'runs.result': async ({ runId }) => result(runId),
    'runs.checks': async () => [],
    'runs.decisions': async ({ runId }) => ({
      decisions: [
        {
          seq: 1,
          text: `Decision of ${runId}`,
          ruleIds: [],
          unknownRuleIds: [],
          rationale: 'Because.',
          deviation: false,
          deviationReason: null,
        },
      ],
      rules: [],
    }),
    'questions.history': async () => ({
      questions: [
        {
          id: 'q1',
          batchId: 'b1',
          seq: 1,
          text: 'Which login form?',
          status: 'answered',
          answer: 'The short one',
          ownAnswer: false,
          assumption: false,
          rationale: null,
          askedAt: '2026-12-14T10:00:10.000Z',
          answeredAt: '2026-12-14T10:00:20.000Z',
        },
      ],
    }),
    'assumptions.list': async () => ({ assumptions: [], needsCorrection: false, feedback: '' }),
    'review.fileVersions': fileVersions as never,
    ...handlers,
  });
  const onSelect = vi.fn();
  render(<StageTimeline session={session} projectId="p1" storyId="US-001" onSelect={onSelect} {...props} />);
  return { onSelect, fileVersions };
}

describe('US-171 AC-1: timeline entries', () => {
  it('one step per stage with status, duration, counters, skill and version, commit and *skill changed since this run*', async () => {
    await renderTimeline();
    const steps = await screen.findByRole('tablist', { name: 'Stage timeline' });
    const tabs = within(steps).getAllByRole('tab');
    expect(tabs.map((t) => t.getAttribute('aria-selected'))).toEqual(['true', 'false', 'false', 'false']);
    expect(tabs[0]).toHaveTextContent('Overall diff');
    expect(tabs[1]).toHaveTextContent('Design');
    expect(tabs[1]).toHaveTextContent('Done');
    expect(tabs[1]).toHaveTextContent('1 min 30 s');
    expect(tabs[1]).toHaveTextContent('1 decision');
    expect(tabs[1]).toHaveTextContent('1 question');
    expect(tabs[2]).toHaveTextContent('3 decisions');
    expect(tabs[2]).toHaveTextContent('1 deviation');
    expect(tabs[2]).toHaveTextContent('2 assumptions');
    expect(tabs[2]).toHaveTextContent('DoD 5/6');
    expect(tabs[2]).toHaveTextContent('implementation · project · ffeeddc');
    expect(tabs[2]).toHaveTextContent('skill changed since this run');
    expect(tabs[2]).toHaveTextContent('c0ffee1');
    expect(tabs[3]).toHaveTextContent('Not started');
    expect(tabs[3]).not.toHaveTextContent('decision');
  });

  it('renders nothing for a story without a pipeline pass', async () => {
    const onLoaded = vi.fn();
    await renderTimeline(
      { onLoaded },
      { 'stories.timeline': async () => ({ passId: null, entries: [], overall: { runId: null, files: [] } }) },
    );
    await vi.waitFor(() => expect(onLoaded).toHaveBeenCalled());
    expect(screen.queryByRole('tablist', { name: 'Stage timeline' })).toBeNull();
  });

  it('formats durations', () => {
    expect(formatDuration(45_000)).toBe('45 s');
    expect(formatDuration(90_000)).toBe('1 min 30 s');
    expect(formatDuration(3_900_000)).toBe('1 h 5 min');
    expect(formatDuration(400)).toBe('< 1 s');
  });
});

describe('US-171 AC-2: the details of a stage', () => {
  it('Design shows its plan, decisions and answered questions; empty sections are hidden', async () => {
    const user = userEvent.setup();
    const { onSelect } = await renderTimeline();
    await user.click(await screen.findByRole('tab', { name: /Design/ }));
    expect(onSelect).toHaveBeenLastCalledWith('design');
    const details = await screen.findByRole('region', { name: 'Stage Design' });
    const sections = within(details).getByRole('tablist', { name: 'Stage sections' });
    expect(
      within(sections)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Plan', 'Decisions', 'Questions']);
    expect(await within(details).findByText('1. Add the login form')).toBeInTheDocument();
    await user.click(within(sections).getByRole('tab', { name: 'Decisions' }));
    expect(await within(details).findByText('Decision of run-design')).toBeInTheDocument();
    await user.click(within(sections).getByRole('tab', { name: 'Questions' }));
    expect(await within(details).findByText('Which login form?')).toBeInTheDocument();
    expect(within(details).getByText('The short one')).toBeInTheDocument();
  });

  it('Build shows assumptions and the definition of done; a stage that has not run says so', async () => {
    const user = userEvent.setup();
    await renderTimeline();
    await user.click(await screen.findByRole('tab', { name: /Build/ }));
    const details = await screen.findByRole('region', { name: 'Stage Build' });
    const sections = within(details).getByRole('tablist', { name: 'Stage sections' });
    expect(
      within(sections)
        .getAllByRole('tab')
        .map((t) => t.textContent),
    ).toEqual(['Diff', 'Decisions', 'Assumptions', 'Definition of done']);
    await user.click(within(sections).getByRole('tab', { name: 'Definition of done' }));
    expect(await within(details).findByText('Tests pass')).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: /Test/ }));
    expect(await screen.findByText('This stage has not run yet.')).toBeInTheDocument();
  });
});

describe('US-171 AC-3: the diff of a stage commit', () => {
  it('selecting a stage shows its files with the diff of its commit; Overall diff selects the default again', async () => {
    const user = userEvent.setup();
    const { onSelect, fileVersions } = await renderTimeline();
    expect(screen.queryByRole('region', { name: /^Stage / })).toBeNull();
    await user.click(await screen.findByRole('tab', { name: /Build/ }));
    const details = await screen.findByRole('region', { name: 'Stage Build' });
    await user.click(await within(details).findByRole('button', { name: /^Added src\/login\.ts/ }));
    expect(fileVersions).toHaveBeenCalledWith({ projectId: 'p1', runId: 'run-build', path: 'src/login.ts', scope: 'stage' });
    await user.click(screen.getByRole('tab', { name: /Overall diff/ }));
    expect(onSelect).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole('region', { name: /^Stage / })).toBeNull();
  });
});

describe('US-171 AC-4: keyboard', () => {
  it('arrow keys, Home and End move along the steps; Enter is not needed', async () => {
    const user = userEvent.setup();
    const { onSelect } = await renderTimeline();
    const overall = await screen.findByRole('tab', { name: /Overall diff/ });
    expect(overall).toHaveAttribute('tabindex', '0');
    expect(screen.getByRole('tab', { name: /Design/ })).toHaveAttribute('tabindex', '-1');
    overall.focus();
    await user.keyboard('{ArrowRight}');
    expect(screen.getByRole('tab', { name: /Design/ })).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith('design');
    await user.keyboard('{End}');
    expect(screen.getByRole('tab', { name: /Test/ })).toHaveFocus();
    await user.keyboard('{ArrowRight}');
    expect(overall).toHaveFocus();
    await user.keyboard('{ArrowLeft}');
    expect(screen.getByRole('tab', { name: /Test/ })).toHaveFocus();
    await user.keyboard('{Home}');
    expect(overall).toHaveFocus();
    expect(onSelect).toHaveBeenLastCalledWith(null);
  });
});

describe('US-171 AC-1/AC-2: compact variant in the story drawer', () => {
  it('a vertical list with the current stage marked; a step expands its details', async () => {
    const user = userEvent.setup();
    await renderTimeline(
      { variant: 'compact' },
      {
        'stories.timeline': async () => ({
          ...TIMELINE,
          entries: [
            TIMELINE.entries[0]!,
            { ...TIMELINE.entries[1]!, status: 'running', current: true, durationMs: null, endedAt: null },
            TIMELINE.entries[2]!,
          ],
        }),
      },
    );
    const list = await screen.findByRole('list', { name: 'Stage timeline' });
    const items = within(list).getAllByRole('listitem');
    expect(items).toHaveLength(3);
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[1]).toHaveTextContent('Running');
    const toggle = within(items[0]!).getByRole('button', { name: /Design/ });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(await screen.findByRole('region', { name: 'Stage Design' })).toBeInTheDocument();
  });
});
