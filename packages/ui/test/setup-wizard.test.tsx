// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
import type { ContractHandlers } from '@specforge/ipc-contract';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { SetupWizard } from '../src/setup/SetupWizard.js';
import { closeFakeCores, fakeCore } from './fake-core.js';

afterEach(() => {
  cleanupChecked();
  closeFakeCores();
});

type Status = 'ok' | 'warning' | 'missing' | 'skipped';
type StepId = 'runtime' | 'provider' | 'git' | 'rules' | 'defaults' | 'summary';

const LABELS: Record<StepId, string> = {
  runtime: 'Agent runtime',
  provider: 'AI provider',
  git: 'Git',
  rules: 'Tools allowed without asking',
  defaults: 'Execution defaults',
  summary: 'Ready',
};

function core(extra: ContractHandlers = {}) {
  const statuses: Record<StepId, Status> = {
    runtime: 'missing',
    provider: 'missing',
    git: 'ok',
    rules: 'warning',
    defaults: 'ok',
    summary: 'warning',
  };
  const calls: string[] = [];
  const handlers: ContractHandlers = {
    'setup.state': async () => ({
      setupState: 'not_started',
      steps: (Object.keys(statuses) as StepId[]).map((id) => ({ id, label: LABELS[id], status: statuses[id], detail: `${id} detail` })),
    }),
    'runtime.detect': async () => {
      calls.push('detect');
      statuses.runtime = 'ok';
      return { found: true, path: '/usr/bin/claude', version: '2.1.299' };
    },
    'runtime.verify': async ({ path }) => {
      calls.push(`verify ${path}`);
      return { ok: false, error: 'not_found', message: `No file at ${path}.` };
    },
    'setup.saveProvider': async ({ provider }) => {
      calls.push(`provider ${provider.kind}`);
      return { ok: true };
    },
    'setup.testConnection': async () => {
      calls.push('test');
      statuses.provider = 'ok';
      return { ok: true };
    },
    'setup.ruleSuggestions': async () => [
      { key: 'read-search', label: 'Read & search files', enabled: false },
      { key: 'command:npm test', label: 'Run npm test', enabled: false },
    ],
    'setup.enableRules': async ({ keys }) => {
      calls.push(`rules ${keys.join(',')}`);
      return { created: keys.length };
    },
    'setup.skipStep': async ({ step }) => {
      calls.push(`skip ${step}`);
      statuses[step] = 'skipped';
      return {};
    },
    'setup.complete': async () => {
      calls.push('complete');
      return {};
    },
    'setup.skip': async () => {
      calls.push('skip setup');
      return {};
    },
    'settings.get': async () => ({
      global: { env: [] },
      project: null,
      effective: { env: [] },
      exec: {
        maxRunDurationS: 3600,
        idleTimeoutS: 600,
        notifications: true,
        logRetentionDays: 30,
        logLevel: 'info',
        mergeCheckIntervalS: 60,
      },
      modelSuggestions: [],
    }),
    'settings.saveExec': async () => {
      calls.push('exec');
      return { ok: true };
    },
    ...extra,
  };
  return { handlers, calls, statuses };
}

async function renderWizard(extra: ContractHandlers = {}, openConsole?: (page: string) => Promise<boolean>) {
  const c = core(extra);
  const onDone = vi.fn();
  render(<SetupWizard session={await fakeCore(c.handlers)} onDone={onDone} {...(openConsole ? { openConsole } : {})} />);
  await screen.findByRole('navigation', { name: 'Setup steps' });
  return { ...c, onDone };
}

const nav = () => screen.getByRole('navigation', { name: 'Setup steps' });
const step = (name: string) => within(nav()).getByRole('button', { name: new RegExp(`^${name}`) });

describe('US-012 AC-1: setup steps with status', () => {
  it('shows runtime, provider, Git, rules, defaults and summary with their status', async () => {
    await renderWizard();

    expect(
      within(nav())
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual([
      'Agent runtime — missing',
      'AI provider — missing',
      'Git — OK',
      'Tools allowed without asking — warning',
      'Execution defaults — OK',
      'Ready — warning',
    ]);
  });

  it('runtime step: re-detects and verifies a manually entered path with a specific error', async () => {
    const { calls } = await renderWizard();

    await userEvent.click(screen.getByRole('button', { name: 'Re-check' }));
    expect(await within(nav()).findByRole('button', { name: 'Agent runtime — OK' })).toBeInTheDocument();

    await userEvent.type(screen.getByRole('textbox', { name: 'Path to Claude Code' }), '/opt/claude');
    await userEvent.click(screen.getByRole('button', { name: 'Verify' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No file at /opt/claude.');
    expect(calls).toEqual(['detect', 'verify /opt/claude']);
  });
});

describe('US-012 AC-2: AI provider', () => {
  it('saves an API key and runs the connection test with a clear result', async () => {
    const { calls } = await renderWizard();
    await userEvent.click(step('AI provider'));

    expect(screen.getByText(/sends your prompts and code to this provider. SpecForge itself sends nothing/)).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText('API key'), 'sk-test');
    // US-133: the Anthropic key is verified right away.
    await userEvent.click(screen.getByRole('button', { name: 'Verify & save' }));

    expect(await screen.findByRole('status')).toHaveTextContent('Verified ✓');
    expect(calls).toEqual(['provider anthropic_api_key', 'test']);
  });

  it('shows the connection error', async () => {
    await renderWizard({ 'setup.testConnection': async () => ({ ok: false, error: 'Invalid API key (401).' }) });
    await userEvent.click(step('AI provider'));
    await userEvent.type(screen.getByLabelText('API key'), 'bad');
    await userEvent.click(screen.getByRole('button', { name: 'Verify & save' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid API key (401).');
  });

  it('configures a cloud provider (Bedrock)', async () => {
    const { calls } = await renderWizard();
    await userEvent.click(step('AI provider'));
    await userEvent.click(screen.getByRole('radio', { name: 'Amazon Bedrock' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'AWS region' }), 'eu-central-1');
    await userEvent.click(screen.getByRole('button', { name: 'Test connection' }));

    await screen.findByRole('status');
    expect(calls[0]).toBe('provider bedrock');
  });
});

describe('US-012: rules and defaults steps', () => {
  it('offers suggested rules unticked and enables the chosen ones', async () => {
    const { calls } = await renderWizard();
    await userEvent.click(step('Tools allowed without asking'));

    const box = await screen.findByRole('checkbox', { name: 'Run npm test' });
    expect(box).not.toBeChecked();
    expect(screen.getByText(/Everything else will ask you first. Actions outside the workspace always ask./)).toBeInTheDocument();
    await userEvent.click(box);
    await userEvent.click(screen.getByRole('button', { name: 'Save rules' }));

    expect(await screen.findByText('1 rule enabled.')).toBeInTheDocument();
    expect(calls).toEqual(['rules command:npm test']);
  });

  it('saves execution defaults', async () => {
    const { calls } = await renderWizard();
    await userEvent.click(step('Execution defaults'));
    await userEvent.click(await screen.findByRole('button', { name: 'Save execution defaults' }));
    expect(calls).toEqual(['exec']);
  });
});

describe('US-012 AC-3/AC-4: finish and skip', () => {
  it('Finish records the setup as complete and continues', async () => {
    const { calls, onDone } = await renderWizard();
    await userEvent.click(step('Ready'));
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }));

    expect(calls).toEqual(['complete']);
    expect(onDone).toHaveBeenCalled();
  });

  it('a step can be skipped', async () => {
    const { calls } = await renderWizard();
    await userEvent.click(screen.getByRole('button', { name: 'Skip this step' }));
    expect(await within(nav()).findByRole('button', { name: 'Agent runtime — skipped' })).toBeInTheDocument();
    expect(calls).toEqual(['skip runtime']);
  });

  it('"Skip setup" asks for confirmation, records it and continues', async () => {
    const { calls, onDone } = await renderWizard();
    await userEvent.click(screen.getByRole('button', { name: 'Skip setup' }));

    const dialog = screen.getByRole('alertdialog');
    expect(dialog).toHaveTextContent('AI features will be disabled until setup is complete');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Skip setup' }));

    expect(calls).toEqual(['skip setup']);
    expect(onDone).toHaveBeenCalled();
  });
});

describe('US-073 AC-2/AC-4: setup wizard design', () => {
  it('step indicator marks done, current and open steps with icons; results as status badges; primary actions are large', async () => {
    await renderWizard();
    const steps = within(nav()).getAllByRole('button');
    expect(steps[0]).toHaveClass('setup-step', 'setup-step-current');
    expect(steps[2]).toHaveClass('setup-step', 'setup-step-done');
    expect(steps[3]).toHaveClass('setup-step', 'setup-step-warning');
    expect(steps[1]).toHaveClass('setup-step', 'setup-step-open');
    // US-246: the marker (number, or an icon for done / warning steps) is decorative.
    for (const s of steps) expect(s.querySelector('.setup-step-marker')).toHaveAttribute('aria-hidden', 'true');
    expect(steps[3]!.querySelector('svg')).not.toBeNull();

    expect(screen.getByRole('button', { name: 'Next' })).toHaveClass('btn-primary', 'btn-lg');
    expect(screen.getByRole('button', { name: 'Skip setup' })).toHaveClass('btn-secondary');

    await userEvent.click(step('Ready'));
    const summary = screen.getByRole('region', { name: 'Ready' });
    expect(
      within(summary)
        .getAllByText(/^(OK|Missing|Warning|Skipped)$/)
        .every((el) => el.closest('.badge') !== null),
    ).toBe(true);
    expect(within(summary).getByRole('button', { name: 'Finish' })).toHaveClass('btn-primary', 'btn-lg');
  });

  it('shows a skeleton while the setup state loads', async () => {
    const session = await fakeCore({ 'setup.state': () => new Promise(() => undefined) });
    render(<SetupWizard session={session} onDone={() => undefined} />);
    expect(await screen.findByRole('status', { name: 'Loading setup' })).toHaveAttribute('aria-busy', 'true');
  });
});

describe('US-133: guided API key setup', () => {
  const environment = {
    runtime: { status: 'ok' as const, path: '/usr/bin/claude', version: '2.1.299', verified: true, detail: '' },
    provider: {
      status: 'missing' as const,
      kind: null,
      label: null,
      connection: null,
      settings: [],
      fields: {},
      suggestedKeyName: 'specforge-build01',
    },
    git: { status: 'ok' as const, version: '2.56.0', detail: '' },
    rules: { count: 0 },
  };

  it('AC-1/AC-2/AC-5: numbered steps — Open Claude Console via main, key name with copy, spend-limit advice, no key creation', async () => {
    const openConsole = vi.fn(async () => true);
    const writeText = vi.fn(async () => undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await renderWizard({ 'setup.environment': async () => environment }, openConsole);
    await userEvent.click(step('AI provider'));

    const steps = screen.getByRole('list', { name: 'Create an API key' });
    const items = within(steps).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    await userEvent.click(within(items[0]!).getByRole('button', { name: 'Open Claude Console' }));
    expect(openConsole).toHaveBeenCalledWith('keys');
    expect(items[1]).toHaveTextContent('specforge-build01');
    await userEvent.click(within(items[1]!).getByRole('button', { name: 'Copy key name' }));
    expect(writeText).toHaveBeenCalledWith('specforge-build01');
    expect(await within(items[1]!).findByText('Copied')).toBeInTheDocument();
    expect(items[2]).toHaveTextContent(/spend limit/i);
    await userEvent.click(within(items[2]!).getByRole('button', { name: 'Open spend limits' }));
    expect(openConsole).toHaveBeenLastCalledWith('limits');
    expect(within(items[3]!).getByLabelText('API key')).toHaveAttribute('type', 'password');
    expect(screen.getByText(/SpecForge cannot create keys for you — Anthropic only allows this in the Console\./)).toBeInTheDocument();
    expect(screen.queryByText(/claude\.ai/i)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /log ?in|sign ?in/i })).not.toBeInTheDocument();
  });

  it('AC-4: a classified error shows explanation, next step and the Console page', async () => {
    const openConsole = vi.fn(async () => true);
    await renderWizard(
      {
        'setup.environment': async () => environment,
        'setup.testConnection': async () => ({
          ok: false,
          error: 'Your credit balance is too low.',
          code: 'no_credit',
          explanation: 'The key is valid, but the account has no credit left.',
          nextStep: 'Add credit in the Claude Console (Plans & Billing), then verify again.',
          link: 'billing',
        }),
      },
      openConsole,
    );
    await userEvent.click(step('AI provider'));
    await userEvent.type(screen.getByLabelText('API key'), 'sk-ant-x');
    await userEvent.click(screen.getByRole('button', { name: 'Verify & save' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('The key is valid, but the account has no credit left.');
    expect(alert).toHaveTextContent('Add credit in the Claude Console');
    await userEvent.click(within(alert).getByRole('button', { name: 'Open billing' }));
    expect(openConsole).toHaveBeenCalledWith('billing');
  });

  it('without the desktop shell the Console buttons are disabled with an explanation', async () => {
    await renderWizard({ 'setup.environment': async () => environment });
    await userEvent.click(step('AI provider'));
    const open = screen.getByRole('button', { name: 'Open Claude Console' });
    expect(open).toBeDisabled();
    expect(open).toHaveAttribute('title', expect.stringMatching(/desktop app/));
  });
});

describe('US-134: guided cloud provider setup', () => {
  const credentials = {
    bedrock: {
      profiles: ['default', 'dev-sso'],
      items: [
        { label: 'AWS profile default', found: true },
        { label: 'AWS profile dev-sso', found: true },
        { label: 'Environment variable AWS_PROFILE', found: false },
      ],
    },
    vertex: { items: [{ label: 'gcloud application-default credentials', found: false }] },
    foundry: { items: [{ label: 'Azure CLI (az)', found: true }] },
  };

  it('AC-1/AC-2: Bedrock lists required settings, the model, a help link and the detected credentials', async () => {
    const openConsole = vi.fn(async () => true);
    const { calls } = await renderWizard({ 'setup.cloudCredentials': async () => credentials }, openConsole);
    await userEvent.click(step('AI provider'));
    await userEvent.click(screen.getByRole('radio', { name: 'Amazon Bedrock' }));

    const detected = await screen.findByRole('region', { name: 'Detected credentials' });
    expect(
      within(detected)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['AWS profile default — found', 'AWS profile dev-sso — found', 'Environment variable AWS_PROFILE — not found']);
    await userEvent.click(within(detected).getByRole('button', { name: 'Use profile dev-sso' }));
    expect(screen.getByRole('textbox', { name: 'AWS profile (optional)' })).toHaveValue('dev-sso');
    await userEvent.click(screen.getByRole('button', { name: 'Bedrock setup guide' }));
    expect(openConsole).toHaveBeenCalledWith('bedrock_help');

    await userEvent.type(screen.getByRole('textbox', { name: 'AWS region' }), 'eu-central-1');
    await userEvent.type(screen.getByRole('textbox', { name: 'Model (optional)' }), 'eu.anthropic.claude-opus-5-5-v1:0');
    await userEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    await screen.findByRole('status');
    expect(calls.slice(0, 2)).toEqual(['provider bedrock', 'test']);
  });

  it('AC-1: Vertex AI and Foundry show their settings and help links', async () => {
    const openConsole = vi.fn(async () => true);
    await renderWizard({ 'setup.cloudCredentials': async () => credentials }, openConsole);
    await userEvent.click(step('AI provider'));
    await userEvent.click(screen.getByRole('radio', { name: 'Google Vertex AI' }));
    expect(screen.getByRole('textbox', { name: 'Google Cloud project ID' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Model (optional)' })).toBeInTheDocument();
    expect(await screen.findByText('gcloud application-default credentials — not found')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Vertex AI setup guide' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Microsoft Foundry' }));
    expect(screen.getByRole('textbox', { name: 'Foundry resource name' })).toBeInTheDocument();
    expect(screen.getByText('Azure CLI (az) — found')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Foundry setup guide' }));
    expect(openConsole.mock.calls.map((c) => c[0])).toEqual(['vertex_help', 'foundry_help']);
  });

  it('AC-3: missing model access is explained', async () => {
    await renderWizard({
      'setup.cloudCredentials': async () => credentials,
      'setup.testConnection': async () => ({
        ok: false,
        error: "AccessDeniedException: You don't have access to the model.",
        code: 'no_model_access',
        explanation: 'The credentials work, but this account cannot use the Claude model.',
        nextStep: 'Enable the Claude model for your account, then test again.',
        link: null,
      }),
    });
    await userEvent.click(step('AI provider'));
    await userEvent.click(screen.getByRole('radio', { name: 'Amazon Bedrock' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'AWS region' }), 'us-east-1');
    await userEvent.click(screen.getByRole('button', { name: 'Test connection' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('this account cannot use the Claude model');
    expect(alert).toHaveTextContent("AccessDeniedException: You don't have access to the model.");
  });
});

describe('US-246 (D53, FR-199): horizontal setup stepper', () => {
  it('AC-1: numbered, labelled steps in a row; done = check, current = filled, later = neutral; aria-current marks the current step', async () => {
    await renderWizard();
    const list = within(nav()).getByRole('list');
    expect(list).toHaveClass('setup-stepper');
    const buttons = within(nav()).getAllByRole('button');
    expect(buttons[0]).toHaveAttribute('aria-current', 'step');
    expect(buttons[0]).toHaveClass('setup-step-current');
    expect(buttons[0]!.querySelector('.setup-step-marker')).toHaveAttribute('data-step', '1');
    expect(buttons[2]).toHaveClass('setup-step-done');
    expect(buttons[2]!.querySelector('.setup-step-marker .icon')).not.toBeNull();
    expect(buttons[1]).toHaveClass('setup-step-open');
    expect(buttons[1]!.querySelector('.setup-step-marker')).toHaveAttribute('data-step', '2');
    expect(buttons[1]!.querySelector('.setup-step-label')).toHaveTextContent('AI provider');
    expect(document.querySelector('.setup-layout')).toBeNull();
  });

  it('AC-2: steps can be revisited by click and keyboard', async () => {
    await renderWizard();
    await userEvent.click(step('Git'));
    expect(step('Git')).toHaveAttribute('aria-current', 'step');
    step('Agent runtime').focus();
    await userEvent.keyboard('{Enter}');
    expect(step('Agent runtime')).toHaveAttribute('aria-current', 'step');
    expect(screen.getByRole('heading', { level: 2, name: 'Agent runtime' })).toBeInTheDocument();
  });

  it('AC-3: the other steps carry tooltips with their label (labels hidden below 1280 px by CSS)', async () => {
    await renderWizard();
    await userEvent.hover(step('Git'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent('Git — OK');
  });
});
