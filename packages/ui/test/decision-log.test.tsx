// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-152: the decision log grouped by skill rule in the review and the run panel (FR-150, NFR-040, UF-28).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { DecisionLog, RunDecisionLog, groupDecisions } from '../src/components/index.js';
import { ExecutionsArea, type RunRow } from '../src/executions/ExecutionsArea.js';
import { ReviewPanel } from '../src/review/ReviewPanel.js';
import { cleanupChecked } from './styled-controls.js';
import { closeFakeCores, fakeCore, fakeCoreWithEvents } from './fake-core.js';

const RUN: RunRow = {
  runId: 'r1',
  storyId: 'US-001',
  title: 'Login',
  kind: 'implement',
  status: 'completed',
  queuedAt: null,
  startedAt: '2026-12-09T10:00:00.000Z',
  endedAt: '2026-12-09T10:01:00.000Z',
  touchedFiles: 0,
  pendingPrompts: 0,
};

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Log = QueryOutput<'runs.decisions'>;
type Decision = Log['decisions'][number];
const decision = (over: Partial<Decision>): Decision => ({
  seq: 1,
  text: 'A decision',
  ruleIds: [],
  unknownRuleIds: [],
  rationale: '',
  deviation: false,
  deviationReason: null,
  ...over,
});

const RULES: Log['rules'] = [
  { artifact: 'implementation', id: 'IMP-1', text: 'Write the failing tests first' },
  { artifact: 'implementation', id: 'IMP-4', text: 'No new runtime dependencies' },
];

/** FR-150 acceptance: two decisions citing IMP-1, one deviation from IMP-4, one citing IMP-77, one without a rule. */
const LOG: Log = {
  rules: RULES,
  decisions: [
    decision({ seq: 1, text: 'Table-driven tests', ruleIds: ['IMP-1'], rationale: 'Covers all cases' }),
    decision({ seq: 2, text: 'Tests before the parser', ruleIds: ['IMP-1'], rationale: 'Red first' }),
    decision({
      seq: 3,
      text: 'Added zod',
      ruleIds: ['IMP-4'],
      rationale: 'Validation',
      deviation: true,
      deviationReason: 'Already used by core',
    }),
    decision({ seq: 4, text: 'Split the module', ruleIds: ['IMP-77'], unknownRuleIds: ['IMP-77'], rationale: 'Size' }),
    decision({ seq: 5, text: 'Named the file login.ts', rationale: 'Convention' }),
  ],
};

const groups = () => screen.getAllByRole('group');
const heading = (group: HTMLElement) => within(group).getByRole('heading').textContent;

describe('US-152 AC-1: groups per cited rule, then no rule cited', () => {
  it('orders the groups by the skill rules, unknown rules after them and *No rule cited* last, each with its count', () => {
    render(<DecisionLog log={LOG} />);
    const all = groups();
    expect(all.map(heading)).toEqual([
      'IMP-1 Write the failing tests first',
      'IMP-4 No new runtime dependencies',
      'IMP-77 Unknown rule',
      'No rule cited',
    ]);
    expect(within(all[0]!).getByLabelText('2 decisions')).toBeTruthy();
    expect(within(all[1]!).getByLabelText('1 decision')).toBeTruthy();
    expect(within(all[0]!).getAllByRole('listitem')).toHaveLength(2);
  });

  it('a decision citing two rules appears in both groups; groupDecisions is pure', () => {
    const log: Log = { rules: RULES, decisions: [decision({ ruleIds: ['IMP-1', 'IMP-4'] })] };
    expect(groupDecisions(log).map((g) => [g.ruleId, g.decisions.length])).toEqual([
      ['IMP-1', 1],
      ['IMP-4', 1],
    ]);
  });
});

describe('US-152 AC-2: deviations, unknown rules and decisions without a rule are highlighted and sorted first', () => {
  it('labels them with text (and icon), not colour alone, and puts them first within their group', () => {
    const log: Log = {
      rules: RULES,
      decisions: [
        decision({ seq: 1, text: 'Plain', ruleIds: ['IMP-4'] }),
        decision({ seq: 2, text: 'Deviated', ruleIds: ['IMP-4'], deviation: true, deviationReason: 'Needed' }),
      ],
    };
    render(<DecisionLog log={log} />);
    const items = within(groups()[0]!).getAllByRole('listitem');
    expect(items[0]!.textContent).toContain('Deviated');
    expect(within(items[0]!).getByText('Deviation')).toBeTruthy();
    expect(items[0]!.querySelector('svg')).not.toBeNull();
    expect(items[0]!.className).toContain('decision-attention');
    expect(items[1]!.className).not.toContain('decision-attention');
  });

  it('marks unknown rules and missing citations', () => {
    render(<DecisionLog log={LOG} />);
    const [, , unknown, none] = groups();
    expect(within(unknown!).getByText('Unknown rule IMP-77')).toBeTruthy();
    expect(within(none!).getAllByText('No rule cited').length).toBeGreaterThan(1);
  });
});

describe('US-152 AC-3: text, rationale, deviation reason; empty log', () => {
  it('shows each decision with its rationale and a deviation with its reason', () => {
    render(<DecisionLog log={LOG} />);
    expect(screen.getByText('Added zod')).toBeTruthy();
    expect(screen.getByText('Validation')).toBeTruthy();
    expect(screen.getByText('Deviation: Already used by core')).toBeTruthy();
  });

  it('shows *No decisions reported* for a result without decisions', () => {
    render(<DecisionLog log={{ rules: RULES, decisions: [] }} />);
    expect(screen.getByText('No decisions reported')).toBeTruthy();
    expect(screen.queryAllByRole('group')).toEqual([]);
  });
});

describe('US-152 AC-4/AC-5: collapsed when nothing needs attention; keyboard-operable', () => {
  it('starts collapsed when all decisions cite known rules without deviation and expands with the keyboard', async () => {
    const user = userEvent.setup();
    render(<DecisionLog log={{ rules: RULES, decisions: LOG.decisions.slice(0, 2) }} />);
    const toggle = screen.getByRole('button', { name: /Decision log/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.queryAllByRole('group')).toEqual([]);
    expect(toggle.textContent).toContain('2 decisions');
    toggle.focus();
    await user.keyboard('{Enter}');
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(groups()).toHaveLength(1);
    await user.keyboard(' ');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
  });

  it('starts expanded when a decision needs attention and names how many', () => {
    render(<DecisionLog log={LOG} />);
    const toggle = screen.getByRole('button', { name: /Decision log/ });
    expect(toggle.getAttribute('aria-expanded')).toBe('true');
    expect(toggle.textContent).toContain('3 need attention');
  });
});

describe('US-152 AC-1: the run panel and the review load the log of a run', () => {
  it('RunDecisionLog queries runs.decisions', async () => {
    const session = await fakeCore({ 'runs.decisions': async ({ runId }) => (runId === 'r1' ? LOG : { rules: [], decisions: [] }) });
    render(<RunDecisionLog session={session} runId="r1" />);
    await waitFor(() => expect(screen.getByText('Added zod')).toBeTruthy());
  });

  const RESULT = {
    result: { outcome: 'success' as const, summary: 'Done.', changedFiles: [], openIssues: [], recommendations: [] },
    unavailableReason: null,
    computedFiles: [],
    dodItems: [],
  };

  it('the review shows the decision log of the reviewed run', async () => {
    const session = await fakeCore({
      'review.get': async () => ({ runId: 'r1', overlaps: [], gitMode: true }),
      'runs.result': async () => RESULT,
      'runs.checks': async () => [],
      'runs.decisions': async () => LOG,
      'checks.pending': async () => ({ checks: [], fingerprint: 'x', state: 'none' as const, confirmedAt: null }),
      'review.correctionOptions': async () => ({ resumable: true, reason: null }),
      'inflight.feedback': async () => ({ feedback: null }),
    });
    render(<ReviewPanel session={session} projectId="p1" storyId="US-001" />);
    const log = await screen.findByRole('region', { name: 'Decision log' });
    expect(await within(log).findByText('Deviation: Already used by core')).toBeTruthy();
  });

  it('the run panel shows it on the Result tab', async () => {
    const core = await fakeCoreWithEvents({
      'runs.overview': async () => [RUN],
      'runs.events': async () => [],
      'runs.result': async () => RESULT,
      'runs.decisions': async () => ({ rules: RULES, decisions: [] }),
    });
    render(<ExecutionsArea session={core.session} projectId="p1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'US-001 — Login' }));
    await userEvent.click(screen.getByRole('tab', { name: 'Result' }));
    expect(await screen.findByText('No decisions reported')).toBeTruthy();
  });
});
