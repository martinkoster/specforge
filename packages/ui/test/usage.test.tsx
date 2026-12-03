// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-108 (execution boundary, model per run) and US-109 (usage per run, phase and project).
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { ExecutionsArea } from '../src/executions/ExecutionsArea.js';
import { UsageWidget, rangeStart } from '../src/dashboard/UsageWidget.js';
import { EnvironmentStatus } from '../src/settings/EnvironmentStatus.js';
import { formatEvent } from '../src/executions/RunLog.js';
import { formatModel, formatUsage } from '../src/executions/usage-format.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Row = QueryOutput<'runs.overview'>[number];
const row = (patch: Partial<Row>): Row => ({
  runId: 'r1',
  storyId: 'US-001',
  title: 'Login',
  kind: 'implement',
  status: 'completed',
  queuedAt: null,
  startedAt: '2026-11-20T10:00:00Z',
  endedAt: '2026-11-20T10:05:00Z',
  touchedFiles: 1,
  pendingPrompts: 0,
  provider: 'Amazon Bedrock',
  model: 'claude-opus-5-5',
  usage: { costUsd: 0.42, inputTokens: 1000, outputTokens: 100 },
  ...patch,
});
const summary = (patch: Partial<QueryOutput<'usage.summary'>> = {}): QueryOutput<'usage.summary'> => ({
  runtime: 'Claude Code',
  total: { costUsd: 0.78, inputTokens: 2000, outputTokens: 200, runs: 3, unreported: 1 },
  phases: [
    { phase: 'implementation', costUsd: 0.73, inputTokens: 2000, outputTokens: 200, runs: 2, unreported: 0 },
    { phase: 'chat', costUsd: 0.05, inputTokens: 0, outputTokens: 0, runs: 1, unreported: 1 },
  ],
  ...patch,
});

describe('US-108/US-109: formatting', () => {
  it('shows reported values or n/a', () => {
    expect(formatUsage({ costUsd: 0.42, inputTokens: 1000, outputTokens: 100 })).toBe('$0.42 · 1,000 in / 100 out tokens');
    expect(formatUsage({ inputTokens: 5 })).toBe('5 in / 0 out tokens');
    expect(formatUsage({})).toBe('n/a');
    expect(formatUsage(null)).toBe('n/a');
    expect(formatModel('m', 'P')).toBe('m via P');
    expect(formatModel('m', null)).toBe('m');
    expect(formatModel(null, 'P')).toBe('via P');
    expect(formatModel(null, null)).toBe('n/a');
    expect(formatEvent('model', { type: 'model', model: 'm', provider: 'P' })).toBe('Model m via P');
    expect(formatEvent('model', { type: 'model', model: null, provider: null })).toBe('Model n/a');
  });
});

describe('US-108 AC-1: the execution boundary in Settings', () => {
  it('names what leaves the machine and the configured provider', async () => {
    const session = await fakeCore({
      'setup.environment': async () => ({
        runtime: { status: 'ok', path: '/opt/claude', version: '2.2.0', verified: true, detail: 'ok' },
        provider: {
          status: 'ok',
          kind: 'bedrock',
          label: 'Amazon Bedrock',
          connection: 'ok',
          settings: [],
          fields: {},
          suggestedKeyName: 'specforge-test',
        },
        git: { status: 'ok', version: '2.56.0', detail: 'x' },
        rules: { count: 0 },
      }),
    });
    render(<EnvironmentStatus session={session} />);
    expect(await screen.findByRole('note')).toHaveTextContent(
      'Execution boundary: Claude Code sends prompts and code to its configured AI provider (Amazon Bedrock). SpecForge itself sends nothing',
    );
  });
});

describe('US-108 AC-2 / US-109 AC-1/AC-3: runs in the execution view', () => {
  it('every run shows model and usage (or n/a); the total follows the filter', async () => {
    const session = await fakeCore({
      'runs.overview': async () => [
        row({}),
        row({ runId: 'r2', storyId: 'US-002', title: 'Signup', usage: { costUsd: 0.31, inputTokens: 1000, outputTokens: 100 } }),
        row({ runId: 'r3', storyId: null, title: 'chat', kind: 'chat', provider: null, model: null, usage: null }),
      ],
      'usage.summary': async () => summary(),
    });
    render(<ExecutionsArea session={session} projectId="p1" />);
    const table = await screen.findByRole('table', { name: 'Runs' });
    const rows = within(table).getAllByRole('row').slice(1);
    expect(within(rows[0]!).getAllByRole('cell')[5]).toHaveTextContent('claude-opus-5-5 via Amazon Bedrock');
    expect(within(rows[0]!).getAllByRole('cell')[6]).toHaveTextContent('$0.42 · 1,000 in / 100 out tokens');
    expect(within(rows[2]!).getAllByRole('cell')[5]).toHaveTextContent('n/a');
    expect(within(rows[2]!).getAllByRole('cell')[6]).toHaveTextContent('n/a');
    const total = screen.getByLabelText('Usage total');
    expect(total).toHaveTextContent('Total: $0.73 · 2,000 in / 200 out tokens');
    await waitFor(() => expect(total).toHaveTextContent('as reported by Claude Code'));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'chat');
    expect(within(table).getAllByRole('row')).toHaveLength(2);
    expect(total).toHaveTextContent('Total: n/a');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'implementation');
    expect(total).toHaveTextContent('Total: $0.73');
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Show' }), 'specification');
    expect(within(table).getAllByRole('row')).toHaveLength(1);
  });
});

describe('US-109 AC-2/AC-4: the dashboard usage widget', () => {
  it('FR-090: project total and per-phase totals (Implementation $0.73) with a time filter', async () => {
    const query = vi.fn(async ({ since }: { projectId: string; since: string | null }) =>
      since ? summary({ total: { costUsd: 0, inputTokens: 0, outputTokens: 0, runs: 0, unreported: 0 }, phases: [] }) : summary(),
    );
    const session = await fakeCore({ 'usage.summary': query });
    render(<UsageWidget session={session} projectId="p1" now={() => new Date('2026-11-22T12:00:00Z')} />);
    const widget = await screen.findByRole('region', { name: 'Usage' });
    await waitFor(() => expect(widget).toHaveTextContent('$0.78 · 3 runs (1 without usage)'));
    const phases = within(widget).getByRole('table', { name: 'Usage per phase' });
    expect(within(phases).getByRole('row', { name: /Implementation/ })).toHaveTextContent('Implementation$0.732 runs');
    expect(within(phases).getByRole('row', { name: /Chat/ })).toHaveTextContent('1 runs (1 without usage)');
    expect(widget).toHaveTextContent('As reported by Claude Code.');
    await userEvent.selectOptions(within(widget).getByRole('combobox', { name: 'Usage period' }), '7d');
    expect(query).toHaveBeenLastCalledWith({ projectId: 'p1', since: '2026-11-15T12:00:00.000Z' });
    expect(await within(widget).findByText('No runs in this period.')).toBeInTheDocument();
  });

  it('range starts and errors', async () => {
    const now = new Date('2026-11-22T12:00:00Z');
    expect(rangeStart('all', now)).toBeNull();
    expect(rangeStart('30d', now)).toBe('2026-10-23T12:00:00.000Z');
    expect(rangeStart('today', now)).toBe(new Date(2026, 10, 22).toISOString());
    const session = await fakeCore({
      'usage.summary': async () => {
        throw new Error('core unavailable');
      },
    });
    render(<UsageWidget session={session} projectId="p1" />);
    expect(await screen.findByRole('alert')).toHaveTextContent('core unavailable');
  });
});
