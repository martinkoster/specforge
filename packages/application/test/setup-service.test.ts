// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  CapabilityMissingError,
  SetupService,
  classifyConnectionError,
  suggestedKeyName,
  type SecretStore,
  type SetupDeps,
  type SetupStore,
} from '../src/index.js';

function setup(overrides: Partial<SetupDeps> = {}) {
  const record = {
    setupState: 'not_started' as 'not_started' | 'incomplete' | 'complete',
    steps: {} as Record<string, 'done' | 'skipped'>,
    providerKind: null as string | null,
    providerConfig: {} as Record<string, unknown>,
    providerOk: null as boolean | null,
  };
  const store: SetupStore = {
    setup: () => ({ ...record, steps: { ...record.steps } }),
    recordStep: (step, outcome) => void (record.steps[step] = outcome),
    setProvider: (kind, config) => {
      record.providerKind = kind;
      record.providerConfig = config;
      record.providerOk = null;
    },
    setProviderOk: (ok) => void (record.providerOk = ok),
    setSetupState: (state) => void (record.setupState = state),
  };
  const secrets = new Map<string, string>();
  const vault: SecretStore = {
    set: async (k, v) => void secrets.set(k, v),
    get: async (k) => secrets.get(k),
    delete: async (k) => void secrets.delete(k),
  };
  const tested: Record<string, string>[] = [];
  const deps: SetupDeps = {
    store,
    secrets: vault,
    runtime: async () => ({ found: true, path: 'C:\\npm\\claude.cmd', version: '2.1.299' }),
    gitVersion: async () => '2.56.0',
    globalRuleCount: () => 0,
    execDefaultsSaved: () => false,
    connectionTest: async (env) => {
      tested.push(env);
      return env.ANTHROPIC_API_KEY === 'good' ? { ok: true } : { ok: false, error: 'Invalid API key (401).' };
    },
    ...overrides,
  };
  return { service: new SetupService(deps), record, secrets, tested };
}

describe('US-012 AC-1: steps with status', () => {
  it('lists runtime, provider, Git, approval rules, execution defaults and summary with OK/warning/missing', async () => {
    const { service } = setup({ runtime: async () => ({ found: false }), gitVersion: async () => null });

    const state = await service.state();

    expect(state.setupState).toBe('not_started');
    expect(state.steps.map((s) => [s.id, s.status])).toEqual([
      ['runtime', 'missing'],
      ['provider', 'missing'],
      ['git', 'warning'],
      ['rules', 'warning'],
      ['defaults', 'ok'],
      ['summary', 'warning'],
    ]);
    expect(state.steps.find((s) => s.id === 'git')!.detail).toMatch(/optional/);
    expect(state.steps.find((s) => s.id === 'rules')!.detail).toMatch(/ask you first/);
  });

  it('reports a detected runtime and Git with versions', async () => {
    const { service } = setup({ globalRuleCount: () => 2 });
    const steps = (await service.state()).steps;
    expect(steps.find((s) => s.id === 'runtime')).toMatchObject({ status: 'ok', detail: 'Claude Code 2.1.299 at C:\\npm\\claude.cmd' });
    expect(steps.find((s) => s.id === 'git')).toMatchObject({ status: 'ok', detail: expect.stringContaining('2.56.0') });
    expect(steps.find((s) => s.id === 'rules')).toMatchObject({ status: 'ok', detail: '2 rules allow actions without asking' });
  });
});

describe('US-012 AC-2: AI provider', () => {
  it('stores an API key in the secret vault (only a reference in the configuration) and tests the connection', async () => {
    const { service, record, secrets, tested } = setup();

    await service.saveProvider({ kind: 'anthropic_api_key', apiKey: 'good' });
    expect(secrets.get('provider/ANTHROPIC_API_KEY')).toBe('good');
    expect(JSON.stringify(record.providerConfig)).not.toContain('good');
    expect((await service.state()).steps.find((s) => s.id === 'provider')).toMatchObject({
      status: 'warning',
      detail: expect.stringMatching(/not tested/),
    });

    await expect(service.testConnection()).resolves.toEqual({ ok: true });
    expect(tested).toEqual([{ ANTHROPIC_API_KEY: 'good' }]);
    expect((await service.state()).steps.find((s) => s.id === 'provider')).toMatchObject({ status: 'ok' });
  });

  it('shows the connection error clearly', async () => {
    const { service } = setup();
    await service.saveProvider({ kind: 'anthropic_api_key', apiKey: 'bad' });

    await expect(service.testConnection()).resolves.toEqual({
      ok: false,
      error: 'Invalid API key (401).',
      code: 'invalid_key',
      explanation: expect.any(String),
      nextStep: expect.any(String),
      link: 'keys',
    });
    expect((await service.state()).steps.find((s) => s.id === 'provider')).toMatchObject({
      status: 'warning',
      detail: expect.stringMatching(/failed/),
    });
  });

  it('maps cloud providers to the agent environment (Bedrock, Vertex AI, Foundry)', async () => {
    const { service, tested, secrets } = setup();
    await service.saveProvider({ kind: 'bedrock', region: 'eu-central-1', profile: 'dev' });
    await service.testConnection();
    await service.saveProvider({ kind: 'vertex', region: 'europe-west1', projectId: 'my-proj' });
    await service.testConnection();
    await service.saveProvider({ kind: 'foundry', resource: 'my-res', apiKey: 'fk' });
    await service.testConnection();

    expect(tested).toEqual([
      { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'eu-central-1', AWS_PROFILE: 'dev' },
      { CLAUDE_CODE_USE_VERTEX: '1', CLOUD_ML_REGION: 'europe-west1', ANTHROPIC_VERTEX_PROJECT_ID: 'my-proj' },
      { CLAUDE_CODE_USE_FOUNDRY: '1', ANTHROPIC_FOUNDRY_RESOURCE: 'my-res', ANTHROPIC_FOUNDRY_API_KEY: 'fk' },
    ]);
    expect(secrets.get('provider/ANTHROPIC_FOUNDRY_API_KEY')).toBe('fk');
  });

  it('rejects incomplete provider input and testing without a provider', async () => {
    const { service } = setup();
    await expect(service.saveProvider({ kind: 'anthropic_api_key', apiKey: ' ' })).resolves.toEqual({
      ok: false,
      errors: ['Enter the API key.'],
    });
    await expect(service.testConnection()).resolves.toEqual({ ok: false, error: 'Configure an AI provider first.' });
  });
});

describe('US-012 AC-3/AC-4: finish and skip', () => {
  it('finishing records "complete"', async () => {
    const { service, record } = setup();
    await service.complete();
    expect(record.setupState).toBe('complete');
  });

  it('every step can be skipped (recorded) and skipping the whole setup records "incomplete"', async () => {
    const { service, record } = setup({ runtime: async () => ({ found: false }) });

    await service.skipStep('runtime');
    expect((await service.state()).steps.find((s) => s.id === 'runtime')).toMatchObject({ status: 'skipped' });
    await service.skipSetup();

    expect(record).toMatchObject({ setupState: 'incomplete', steps: { runtime: 'skipped' } });
  });
});

describe('US-048: provider environment for runs', () => {
  it('resolves the configured provider environment with its secrets', async () => {
    const { service } = setup();
    expect(await service.providerEnv()).toEqual({ env: {}, secrets: [] });
    await service.saveProvider({ kind: 'anthropic_api_key', apiKey: 'sk-provider-key' });

    await expect(service.providerEnv()).resolves.toEqual({ env: { ANTHROPIC_API_KEY: 'sk-provider-key' }, secrets: ['sk-provider-key'] });
  });
});

describe('US-013 AC-1: capabilities after each health check (ADR-018)', () => {
  const agent = (found: boolean, requiresProvider = true) => ({ detect: async () => ({ found }), requiresProvider });

  it('reports agent, provider and Git availability and why AI is disabled', async () => {
    const { service } = setup({ agent: async () => agent(true) });
    expect(await service.checkCapabilities()).toEqual({
      agentAvailable: true,
      providerConfigured: false,
      gitAvailable: true,
      aiAvailable: false,
      missing: 'No AI provider is configured.',
      verified: true,
    });
    await service.saveProvider({ kind: 'anthropic_api_key', apiKey: 'good' });
    expect(await service.checkCapabilities()).toMatchObject({ providerConfigured: true, aiAvailable: true, missing: null });
  });

  it('without an agent adapter or runtime AI is unavailable; adapters that need no provider are enough on their own', async () => {
    expect(await setup({ agent: async () => undefined }).service.checkCapabilities()).toMatchObject({
      agentAvailable: false,
      aiAvailable: false,
      missing: 'No agent runtime is available.',
    });
    expect(await setup({ agent: async () => agent(false) }).service.checkCapabilities()).toMatchObject({ agentAvailable: false });
    expect(await setup({ agent: async () => agent(true, false), gitVersion: async () => null }).service.checkCapabilities()).toMatchObject({
      aiAvailable: true,
      gitAvailable: false,
    });
  });

  it('keeps the last result and notifies listeners only on change', async () => {
    let found = true;
    const { service } = setup({ agent: async () => agent(found, false) });
    const seen: boolean[] = [];
    service.onCapabilities((c) => seen.push(c.aiAvailable));
    expect(service.capabilities()).toBeNull();
    await service.checkCapabilities();
    await service.checkCapabilities();
    found = false;
    await service.checkCapabilities();
    expect(seen).toEqual([true, false]);
    expect(service.capabilities()).toMatchObject({ aiAvailable: false });
  });

  it('a check that started earlier but finishes later does not overwrite a newer result', async () => {
    let releaseOld!: () => void;
    const oldDetect = new Promise<{ found: boolean }>((resolve) => (releaseOld = () => resolve({ found: true })));
    const detects = [() => oldDetect, async () => ({ found: false })];
    const { service } = setup({ agent: async () => ({ detect: detects.shift()!, requiresProvider: false }) });
    const seen: boolean[] = [];
    service.onCapabilities((c) => seen.push(c.aiAvailable));

    const older = service.checkCapabilities();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await service.checkCapabilities()).toMatchObject({ aiAvailable: false });
    releaseOld();
    await older;

    expect(service.capabilities()).toMatchObject({ aiAvailable: false });
    expect(seen).toEqual([false]);
  });
});

describe('US-013 AC-2: services reject AI actions with CapabilityMissing', () => {
  it('requireAi throws CapabilityMissingError with the reason until AI is available', async () => {
    const { service } = setup({ agent: async () => undefined });
    expect(() => service.requireAi()).toThrow(CapabilityMissingError);
    await service.checkCapabilities();
    expect(() => service.requireAi()).toThrow(
      'AI functions are disabled: No agent runtime is available. Complete the setup to enable them.',
    );
    expect(service.aiDisabledReason()).toMatch(/No agent runtime/);
  });
});

describe('US-110 AC-1: environment status', () => {
  it('shows runtime (path, version, verified), provider without secret values, Git with capability and rules', async () => {
    const { service } = setup({
      runtimeRecord: () => ({ path: '/opt/claude', version: '2.2.0', verified: true, exists: true }),
      globalRuleCount: () => 3,
    });
    await service.saveProvider({ kind: 'bedrock', region: 'eu-central-1', profile: 'dev' });
    const env = await service.environment();
    expect(env.runtime).toEqual({
      status: 'ok',
      path: '/opt/claude',
      version: '2.2.0',
      verified: true,
      detail: 'Claude Code 2.2.0 at /opt/claude (verified)',
    });
    expect(env.provider).toEqual({
      status: 'warning',
      kind: 'bedrock',
      label: 'Amazon Bedrock',
      connection: 'untested',
      settings: [
        { name: 'CLAUDE_CODE_USE_BEDROCK', value: '1' },
        { name: 'AWS_REGION', value: 'eu-central-1' },
        { name: 'AWS_PROFILE', value: 'dev' },
      ],
      fields: { region: 'eu-central-1', profile: 'dev' },
      suggestedKeyName: 'specforge-machine',
    });
    expect(env.git).toEqual({ status: 'ok', version: '2.56.0', detail: 'Worktrees and in-memory integration merges (merge-tree).' });
    expect(env.rules).toEqual({ count: 3 });
  });

  it('never returns secrets: an API key appears only as stored in the credential store', async () => {
    const { service, record } = setup();
    await service.saveProvider({ kind: 'anthropic_api_key', apiKey: 'sk-secret' });
    record.providerOk = true;
    const env = await service.environment();
    expect(env.provider).toMatchObject({
      status: 'ok',
      connection: 'ok',
      settings: [{ name: 'ANTHROPIC_API_KEY', value: null }],
      fields: {},
    });
    expect(JSON.stringify(env)).not.toContain('sk-secret');
  });

  it('reports a missing, unverified or removed runtime, missing provider and old or missing Git', async () => {
    const none = await setup({ runtime: async () => ({ found: false }), gitVersion: async () => null }).service.environment();
    expect(none.runtime).toMatchObject({ status: 'missing', path: null, verified: false });
    expect(none.provider).toMatchObject({ status: 'missing', kind: null, connection: null, settings: [] });
    expect(none.git).toMatchObject({ status: 'missing', version: null });
    const unverified = await setup({
      runtimeRecord: () => ({ path: '/usr/bin/claude', version: '2.1.0', verified: false, exists: true }),
    }).service.environment();
    expect(unverified.runtime).toMatchObject({
      status: 'warning',
      verified: false,
      detail: 'Claude Code 2.1.0 at /usr/bin/claude (not verified)',
    });
    const removed = await setup({
      runtimeRecord: () => ({ path: '/opt/claude', version: '2.2.0', verified: true, exists: false }),
    }).service.environment();
    expect(removed.runtime).toMatchObject({
      status: 'missing',
      detail: 'Claude Code is no longer at /opt/claude. Install it again or verify another path.',
    });
    expect((await setup({ gitVersion: async () => '2.34.1' }).service.environment()).git).toMatchObject({
      status: 'ok',
      detail: expect.stringContaining('2.38'),
    });
    expect((await setup({ gitVersion: async () => '2.20.0' }).service.environment()).git).toMatchObject({ status: 'warning' });
  });
});

describe('US-110 AC-3: changing the provider keeps the stored key', () => {
  it('an empty key for the configured provider keeps the stored secret; another provider needs its key', async () => {
    const { service, secrets } = setup();
    await service.saveProvider({ kind: 'anthropic_api_key', apiKey: 'sk-1' });
    expect(await service.saveProvider({ kind: 'anthropic_api_key', apiKey: '' })).toEqual({ ok: true });
    expect(secrets.get('provider/ANTHROPIC_API_KEY')).toBe('sk-1');
    expect(await service.saveProvider({ kind: 'foundry', resource: 'r', apiKey: '' })).toEqual({
      ok: false,
      errors: ['Enter the API key.'],
    });
  });
});

describe('US-133 AC-4: connection errors are classified with explanation and next step', () => {
  it.each([
    ['Invalid API key · Fix external API key', 'invalid_key', 'keys'],
    ['API Error: 401 {"type":"error","error":{"type":"authentication_error","message":"invalid x-api-key"}}', 'invalid_key', 'keys'],
    ['Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing', 'no_credit', 'billing'],
    ['API Error: 429 rate_limit_error: Number of request tokens has exceeded your rate limit', 'rate_limited', 'limits'],
    ['request to https://api.anthropic.com failed, reason: getaddrinfo ENOTFOUND api.anthropic.com', 'network', null],
    ['The connection test did not finish within 60 s.', 'network', null],
    ['Claude Code process exited with code 1', 'runtime_error', null],
  ])('%s → %s', (error, code, link) => {
    const c = classifyConnectionError(error);
    expect(c).toMatchObject({ code, link });
    expect(c!.explanation.length).toBeGreaterThan(10);
    expect(c!.nextStep.length).toBeGreaterThan(10);
  });

  it('leaves unknown errors unclassified', () => {
    expect(classifyConnectionError('Something odd happened.')).toBeNull();
  });

  it('redacts the key from the error and classifies it; unknown errors keep only the redacted message', async () => {
    const key = 'sk-ant-api03-abcdefghijklmnop';
    const { service } = setup({
      connectionTest: async () => ({ ok: false, error: `Unexpected reply for key ${key} and secret-value-9876` }),
    });
    await service.saveProvider({ kind: 'anthropic_api_key', apiKey: key });
    const result = await service.testConnection();
    expect(result).toEqual({ ok: false, error: 'Unexpected reply for key *** and secret-value-9876' });

    const own = setup({ connectionTest: async () => ({ ok: false, error: 'Bad value mysecretvalue42: credit balance is too low' }) });
    await own.service.saveProvider({ kind: 'foundry', resource: 'r', apiKey: 'mysecretvalue42' });
    expect(await own.service.testConnection()).toMatchObject({ error: 'Bad value ***: credit balance is too low', code: 'no_credit' });
  });
});

describe('US-133 AC-2: suggested key name', () => {
  it('is specforge-<machine> in lower case with safe characters', () => {
    expect(suggestedKeyName('DESKTOP-4F2K_Ö.local')).toBe('specforge-desktop-4f2k-local');
    expect(suggestedKeyName('')).toBe('specforge-machine');
  });

  it('is part of the environment status', async () => {
    const { service } = setup({ machineName: () => 'Build01' });
    expect((await service.environment()).provider.suggestedKeyName).toBe('specforge-build01');
  });
});

describe('US-134 AC-1: the model is a setting of every cloud provider', () => {
  it('passes the model as ANTHROPIC_MODEL and pre-fills it when the wizard is re-opened', async () => {
    const { service, tested } = setup();
    await service.saveProvider({ kind: 'bedrock', region: 'eu-central-1', model: 'eu.anthropic.claude-opus-5-5-v1:0' });
    await service.testConnection();
    await service.saveProvider({ kind: 'vertex', region: 'europe-west1', projectId: 'p', model: ' ' });
    await service.testConnection();
    expect(tested).toEqual([
      { CLAUDE_CODE_USE_BEDROCK: '1', AWS_REGION: 'eu-central-1', ANTHROPIC_MODEL: 'eu.anthropic.claude-opus-5-5-v1:0' },
      { CLAUDE_CODE_USE_VERTEX: '1', CLOUD_ML_REGION: 'europe-west1', ANTHROPIC_VERTEX_PROJECT_ID: 'p' },
    ]);
    await service.saveProvider({ kind: 'foundry', resource: 'res', apiKey: 'k', model: 'claude-opus-5-5' });
    expect((await service.environment()).provider.fields).toEqual({ resource: 'res', model: 'claude-opus-5-5' });
  });
});

describe('US-134 AC-3: cloud errors are classified, including missing model access', () => {
  it.each([
    ["AccessDeniedException: You don't have access to the model with the specified model ID.", 'no_model_access'],
    ['Error: Publisher Model `claude-opus-5-5` was not found or your project does not have access to it.', 'no_model_access'],
    ['PERMISSION_DENIED: Permission denied on resource project my-proj (or it may not exist).', 'no_model_access'],
    ['DeploymentNotFound: The API deployment for this resource does not exist.', 'no_model_access'],
    ['Unable to locate credentials. You can configure credentials by running "aws configure".', 'cloud_credentials'],
    ['ExpiredTokenException: The security token included in the request is expired', 'cloud_credentials'],
    ['Could not load the default credentials. Browse to https://cloud.google.com/docs/authentication', 'cloud_credentials'],
    ['DefaultAzureCredential failed to retrieve a token from the included credentials. Please run az login', 'cloud_credentials'],
  ])('%s → %s', (error, code) => {
    expect(classifyConnectionError(error)?.code).toBe(code);
  });
});

describe('US-145 AC-3: the capabilities of the last start come first, unverified', () => {
  const last = { agentAvailable: true, providerConfigured: true, gitAvailable: true, aiAvailable: true, missing: null };

  it('publishes the stored capabilities as unverified; the health check replaces and stores them', async () => {
    let stored: typeof last | null = last;
    const { service } = setup({ gitVersion: async () => null });
    const store = (service as unknown as { deps: SetupDeps }).deps.store;
    store.lastCapabilities = () => stored;
    store.saveCapabilities = (c) => void (stored = c);
    const published: unknown[] = [];
    service.onCapabilities((c) => published.push(c));

    expect(service.restoreCapabilities()).toEqual({ ...last, verified: false });
    expect(service.capabilities()).toEqual({ ...last, verified: false });
    expect(published).toEqual([{ ...last, verified: false }]);

    const checked = await service.checkCapabilities();
    expect(checked).toMatchObject({ verified: true, gitAvailable: false });
    expect(published.at(-1)).toEqual(checked);
    expect(stored).toEqual({
      agentAvailable: false,
      providerConfigured: false,
      gitAvailable: false,
      aiAvailable: false,
      missing: 'No agent runtime is available.',
    });
  });

  it('without stored capabilities nothing is published before the check', () => {
    const { service } = setup();
    expect(service.restoreCapabilities()).toBeNull();
    expect(service.capabilities()).toBeNull();
  });
});
