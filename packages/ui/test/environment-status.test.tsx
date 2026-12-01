// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-110: environment status in Settings, re-run health check, setup wizard re-opened with the current values.
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ContractHandlers, QueryOutput } from '@specforge/ipc-contract';
import { cleanupChecked } from './styled-controls.js';
import { EnvironmentStatus } from '../src/settings/EnvironmentStatus.js';
import { SetupWizard } from '../src/setup/SetupWizard.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Environment = QueryOutput<'setup.environment'>;
const environment = (patch: Partial<Environment> = {}): Environment => ({
  runtime: { status: 'ok', path: '/opt/claude', version: '2.2.0', verified: true, detail: 'Claude Code 2.2.0 at /opt/claude (verified)' },
  provider: {
    status: 'ok',
    kind: 'bedrock',
    label: 'Amazon Bedrock',
    connection: 'ok',
    settings: [
      { name: 'CLAUDE_CODE_USE_BEDROCK', value: '1' },
      { name: 'AWS_REGION', value: 'eu-central-1' },
    ],
    fields: { region: 'eu-central-1' },
    suggestedKeyName: 'specforge-test',
  },
  git: { status: 'ok', version: '2.56.0', detail: 'Worktrees and in-memory integration merges (merge-tree).' },
  rules: { count: 2 },
  ...patch,
});

describe('US-110 AC-1/AC-2: Settings → Environment', () => {
  it('shows runtime, provider (secrets never shown), Git and rules; Change… opens the wizard at that step', async () => {
    const onOpenSetup = vi.fn();
    const session = await fakeCore({
      'setup.environment': async () =>
        environment({
          provider: {
            status: 'warning',
            kind: 'anthropic_api_key',
            label: 'Anthropic API key',
            connection: 'untested',
            settings: [{ name: 'ANTHROPIC_API_KEY', value: null }],
            fields: {},
            suggestedKeyName: 'specforge-test',
          },
          rules: { count: 0 },
        }),
    });
    render(<EnvironmentStatus session={session} onOpenSetup={onOpenSetup} />);
    const runtime = await screen.findByRole('listitem', { name: 'Agent runtime' });
    expect(runtime).toHaveTextContent('Claude Code 2.2.0 at /opt/claude (verified)');
    const provider = screen.getByRole('listitem', { name: 'AI provider' });
    expect(provider).toHaveTextContent('Anthropic API key — connection not tested yet');
    expect(provider).toHaveTextContent('ANTHROPIC_API_KEY: stored in the OS credential store');
    expect(screen.getByRole('listitem', { name: 'Git' })).toHaveTextContent('Git 2.56.0 — Worktrees and in-memory integration merges');
    expect(screen.getByRole('listitem', { name: 'Default approval rules' })).toHaveTextContent('No rules');
    await userEvent.click(within(provider).getByRole('button', { name: 'Change AI provider' }));
    expect(onOpenSetup).toHaveBeenCalledWith('provider');
    await userEvent.click(screen.getByRole('button', { name: 'Open setup wizard' }));
    expect(onOpenSetup).toHaveBeenLastCalledWith();
  });

  it('Re-run health check refreshes capabilities and status: a removed runtime shows missing and limited mode', async () => {
    let current = environment();
    const refresh = vi.fn(async () => {
      current = environment({
        runtime: {
          status: 'missing',
          path: '/opt/claude',
          version: '2.2.0',
          verified: true,
          detail: 'Claude Code is no longer at /opt/claude.',
        },
      });
      return {
        agentAvailable: false,
        providerConfigured: true,
        gitAvailable: true,
        aiAvailable: false,
        missing: 'No agent runtime is available.',
      };
    });
    const session = await fakeCore({ 'setup.environment': async () => current, 'capabilities.refresh': refresh });
    render(<EnvironmentStatus session={session} />);
    expect(await screen.findByRole('listitem', { name: 'Agent runtime' })).toHaveTextContent('verified');
    expect(screen.queryByRole('button', { name: 'Open setup wizard' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Re-run health check' }));
    expect(await screen.findByText('Limited mode: No agent runtime is available.')).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: 'Agent runtime' })).toHaveTextContent('Claude Code is no longer at /opt/claude.');
    expect(refresh).toHaveBeenCalled();
  });

  it('reports a passed health check and errors', async () => {
    const session = await fakeCore({
      'setup.environment': async () =>
        environment({
          provider: { ...environment().provider, kind: null, label: null, connection: null, settings: [], fields: {}, status: 'missing' },
        }),
      'capabilities.refresh': async () => ({
        agentAvailable: true,
        providerConfigured: true,
        gitAvailable: true,
        aiAvailable: true,
        missing: null,
      }),
    });
    render(<EnvironmentStatus session={session} />);
    expect(await screen.findByRole('listitem', { name: 'AI provider' })).toHaveTextContent('Not configured');
    await userEvent.click(screen.getByRole('button', { name: 'Re-run health check' }));
    expect(await screen.findByText('Health check passed: AI functions are available.')).toBeInTheDocument();
    cleanupChecked();
    const failing = await fakeCore({
      'setup.environment': async () => {
        throw new Error('core unavailable');
      },
    });
    render(<EnvironmentStatus session={failing} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('core unavailable');
  });
});

describe('US-110 AC-3: the wizard re-opened with the current values', () => {
  const handlers = (calls: string[]): ContractHandlers => ({
    'setup.state': async () => ({
      setupState: 'complete',
      steps: (['runtime', 'provider', 'git', 'rules', 'defaults', 'summary'] as const).map((id) => ({
        id,
        label: id,
        status: 'ok' as const,
        detail: `${id} detail`,
      })),
    }),
    'setup.environment': async () => environment(),
    'setup.saveProvider': async ({ provider }) => {
      calls.push(JSON.stringify(provider));
      return { ok: true };
    },
    'setup.testConnection': async () => ({ ok: true }),
  });

  it('starts at the provider step with the configured provider and its values; Back to Settings leaves it', async () => {
    const calls: string[] = [];
    const onClose = vi.fn();
    render(<SetupWizard session={await fakeCore(handlers(calls))} onDone={vi.fn()} initialStep="provider" onClose={onClose} />);
    const panel = await screen.findByRole('region', { name: 'provider' });
    await waitFor(() => expect(within(panel).getByRole('radio', { name: 'Amazon Bedrock' })).toBeChecked());
    expect(within(panel).getByRole('textbox', { name: 'AWS region' })).toHaveValue('eu-central-1');
    await userEvent.click(within(panel).getByRole('button', { name: 'Save and test connection' }));
    await waitFor(() => expect(calls).toEqual([JSON.stringify({ kind: 'bedrock', region: 'eu-central-1' })]));
    expect(screen.queryByRole('button', { name: 'Skip setup' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Back to Settings' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('pre-fills the runtime path; a stored key may stay empty', async () => {
    const calls: string[] = [];
    const base = handlers(calls);
    render(
      <SetupWizard
        session={await fakeCore({
          ...base,
          'setup.environment': async () =>
            environment({
              provider: {
                status: 'ok',
                kind: 'anthropic_api_key',
                label: 'Anthropic API key',
                connection: 'ok',
                settings: [{ name: 'ANTHROPIC_API_KEY', value: null }],
                fields: {},
                suggestedKeyName: 'specforge-test',
              },
            }),
        })}
        onDone={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    const runtime = await screen.findByRole('region', { name: 'runtime' });
    await waitFor(() => expect(within(runtime).getByRole('textbox', { name: 'Path to Claude Code' })).toHaveValue('/opt/claude'));
    await userEvent.click(within(screen.getByRole('navigation', { name: 'Setup steps' })).getByRole('button', { name: /^provider/ }));
    expect(await screen.findByText('A key is stored — leave the key field empty to keep it.')).toBeInTheDocument();
  });
});
