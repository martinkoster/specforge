// SPDX-License-Identifier: Apache-2.0
// First-start setup wizard (US-012, UC-028, UF-01): step list with status, one panel per step, "Skip setup" always visible.
import { Check, Circle, CircleCheck, TriangleAlert } from 'lucide-react';
import { Icon } from '../components/icons.js';
import { Callout, Dialog, Skeleton, StatusBadge, Tooltip } from '../components/index.js';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { CommandInput, CommandOutput, QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { ExecDefaultsForm, type ExecDefaults } from '../settings/ExecDefaultsForm.js';

type SetupData = QueryOutput<'setup.state'>;
type Environment = QueryOutput<'setup.environment'>;
type Step = SetupData['steps'][number];
type StepId = Step['id'];
type Provider = CommandInput<'setup.saveProvider'>['provider'];
type Suggestion = QueryOutput<'setup.ruleSuggestions'>[number];

const STATUS_TEXT: Record<Step['status'], string> = { ok: 'OK', warning: 'warning', missing: 'missing', skipped: 'skipped' };
const STATUS_BADGE: Record<Step['status'], string> = { ok: 'OK', warning: 'Warning', missing: 'Missing', skipped: 'Skipped' };

/** Step indicator state (US-073 AC-2): current, done (OK), warning, or still open. */
function stepKind(step: Step, current: string): 'current' | 'done' | 'warning' | 'open' {
  if (step.id === current) return 'current';
  if (step.status === 'ok') return 'done';
  return step.status === 'warning' ? 'warning' : 'open';
}

const STEP_ICON = { done: Check, warning: TriangleAlert } as const;

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/** US-133: Claude Console pages main opens from its allow-list. */
export type ConsolePage = 'keys' | 'billing' | 'limits' | 'bedrock_help' | 'vertex_help' | 'foundry_help';
export type OpenConsole = (page: ConsolePage) => Promise<boolean>;
type Connection = CommandOutput<'setup.testConnection'>;
const CONSOLE_LABEL: Readonly<Record<ConsolePage, string>> = {
  keys: 'Open API keys',
  billing: 'Open billing',
  limits: 'Open spend limits',
  bedrock_help: 'Bedrock setup guide',
  vertex_help: 'Vertex AI setup guide',
  foundry_help: 'Foundry setup guide',
};
type CloudCredentials = QueryOutput<'setup.cloudCredentials'>;
type CloudKind = 'bedrock' | 'vertex' | 'foundry';
/** US-134 AC-1: what each cloud guide asks for. */
const CLOUD_GUIDE: Readonly<Record<CloudKind, { intro: string; help: ConsolePage }>> = {
  bedrock: {
    intro: 'Claude Code uses your AWS credentials (profile, SSO or environment). Enable access to the Claude models in Bedrock first.',
    help: 'bedrock_help',
  },
  vertex: {
    intro: 'Claude Code uses your gcloud application-default login. Enable the Claude models in the Vertex AI Model Garden first.',
    help: 'vertex_help',
  },
  foundry: {
    intro: 'Claude Code uses your Foundry resource with its API key. Deploy a Claude model in the resource first.',
    help: 'foundry_help',
  },
};
const NO_SHELL = 'Opens the Claude Console in your browser from the SpecForge desktop app.';

export interface SetupWizardProps {
  session: CoreSession;
  /** Setup finished or skipped: continue to the start wizard. */
  onDone(): void;
  /** Opened from the "AI functions disabled" banner: start at the first incomplete step (US-013 AC-3). */
  startAtFirstIncomplete?: boolean;
  /** Re-opened from Settings (US-110): start at this step. */
  initialStep?: StepId;
  /** Re-opened from Settings: *Back to Settings* leaves the wizard without finishing or skipping it. */
  onClose?(): void;
  /** US-133: opens a Claude Console page through main (absent outside the desktop app). */
  openConsole?: OpenConsole;
}

function RuntimePanel({
  session,
  step,
  reload,
  initialPath,
}: {
  session: CoreSession;
  step: Step;
  reload(): Promise<void>;
  initialPath: string;
}) {
  const [path, setPath] = useState(initialPath);
  const [result, setResult] = useState<{ ok: boolean; text: string } | undefined>();

  const recheck = async (): Promise<void> => {
    const found = await session.client().command('runtime.detect', {});
    setResult(
      found.found
        ? { ok: true, text: `Claude Code ${found.version} found at ${found.path}.` }
        : { ok: false, text: 'Claude Code was not found.' },
    );
    await reload();
  };

  const verify = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    const verified = await session.client().command('runtime.verify', { path });
    setResult(verified.ok ? { ok: true, text: `Claude Code ${verified.version} verified.` } : { ok: false, text: verified.message });
    await reload();
  };

  return (
    <>
      <p>{step.detail}</p>
      <button className="btn btn-secondary" type="button" onClick={() => void recheck()}>
        Re-check
      </button>
      <form onSubmit={(e) => void verify(e)}>
        <label>
          Path to Claude Code
          <input className="input" value={path} onChange={(e) => setPath(e.target.value)} />
        </label>
        <button className="btn btn-secondary" type="submit" disabled={path.trim() === ''}>
          Verify
        </button>
      </form>
      {result && <p role={result.ok ? 'status' : 'alert'}>{result.text}</p>}
    </>
  );
}

const PROVIDERS: { kind: Provider['kind']; label: string }[] = [
  { kind: 'anthropic_api_key', label: 'Anthropic API key' },
  { kind: 'bedrock', label: 'Amazon Bedrock' },
  { kind: 'vertex', label: 'Google Vertex AI' },
  { kind: 'foundry', label: 'Microsoft Foundry' },
];

function ProviderPanel({
  session,
  reload,
  current,
  openConsole,
}: {
  session: CoreSession;
  reload(): Promise<void>;
  current: Environment['provider'] | null;
  openConsole?: OpenConsole | undefined;
}) {
  const configured = PROVIDERS.find((p) => p.kind === current?.kind)?.kind;
  const [kind, setKind] = useState<Provider['kind']>(configured ?? 'anthropic_api_key');
  const [fields, setFields] = useState<Record<string, string>>(current?.fields ?? {});
  /** US-110 AC-3: the configured provider keeps its stored key when the key field stays empty. */
  const storedKey = configured === kind && (current?.settings.some((s) => s.value === null) ?? false);
  const [result, setResult] = useState<Connection | { ok: false; error: string } | undefined>();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [credentials, setCredentials] = useState<CloudCredentials | null>(null);
  // US-134 AC-2: detected cloud credentials (presence only).
  useEffect(() => {
    void session
      .client()
      .query('setup.cloudCredentials', {})
      .then(setCredentials, () => setCredentials(null));
  }, [session]);
  const keyName = current?.suggestedKeyName ?? 'specforge-<this computer>';
  const consoleButton = (page: ConsolePage, label: string) => (
    <button
      className="btn btn-secondary btn-sm"
      type="button"
      disabled={!openConsole}
      title={openConsole ? undefined : NO_SHELL}
      onClick={() => void openConsole?.(page)}
    >
      {label}
    </button>
  );
  const field = (name: string, label: string, secret = false) => (
    <label>
      {label}
      <input
        className="input"
        type={secret ? 'password' : 'text'}
        autoComplete="off"
        value={fields[name] ?? ''}
        onChange={(e) => setFields({ ...fields, [name]: e.target.value })}
      />
    </label>
  );

  const provider = (): Provider => {
    const f = (name: string) => fields[name] ?? '';
    const model = f('model').trim() ? { model: f('model').trim() } : {};
    if (kind === 'anthropic_api_key') return { kind, apiKey: f('apiKey') };
    if (kind === 'bedrock')
      return f('profile') ? { kind, region: f('region'), profile: f('profile'), ...model } : { kind, region: f('region'), ...model };
    if (kind === 'vertex') return { kind, region: f('region'), projectId: f('projectId'), ...model };
    return { kind, resource: f('resource'), apiKey: f('apiKey'), ...model };
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    setBusy(true);
    try {
      const saved = await session.client().command('setup.saveProvider', { provider: provider() });
      if (!saved.ok) {
        setResult({ ok: false, error: saved.errors.join(' ') });
        return;
      }
      // US-133 AC-3: the key is in the OS credential store now; the connection test verifies it.
      setResult(await session.client().command('setup.testConnection', {}));
      await reload();
    } catch (e) {
      setResult({ ok: false, error: message(e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => void submit(e)}>
      <p className="hint">Claude Code sends your prompts and code to this provider. SpecForge itself sends nothing.</p>
      <fieldset>
        <legend>Provider</legend>
        {PROVIDERS.map((p) => (
          <label key={p.kind}>
            <input className="radio" type="radio" name="provider" checked={kind === p.kind} onChange={() => setKind(p.kind)} />
            {p.label}
          </label>
        ))}
      </fieldset>
      {storedKey && <p className="hint">A key is stored — leave the key field empty to keep it.</p>}
      {kind === 'anthropic_api_key' && (
        <>
          <ol className="key-steps" aria-label="Create an API key">
            <li>
              <span>Create a key in the Claude Console.</span> {consoleButton('keys', 'Open Claude Console')}
            </li>
            <li>
              <span>
                Choose a workspace and name the key, e.g. <code>{keyName}</code>
              </span>{' '}
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                aria-label="Copy key name"
                onClick={() =>
                  void navigator.clipboard?.writeText(keyName).then(
                    () => setCopied(true),
                    () => setCopied(false),
                  )
                }
              >
                Copy
              </button>
              {copied && <span className="field-hint"> Copied</span>}
            </li>
            <li>
              <span>Set a spend limit (recommended) so a runaway agent cannot exceed your budget.</span>{' '}
              {consoleButton('limits', 'Open spend limits')}
            </li>
            <li>{field('apiKey', 'API key', true)}</li>
          </ol>
          <p className="hint">SpecForge cannot create keys for you — Anthropic only allows this in the Console.</p>
        </>
      )}
      {kind !== 'anthropic_api_key' && (
        <div className="cloud-guide">
          <p className="hint">
            {CLOUD_GUIDE[kind].intro} {consoleButton(CLOUD_GUIDE[kind].help, CONSOLE_LABEL[CLOUD_GUIDE[kind].help])}
          </p>
          {credentials && (
            <section aria-label="Detected credentials" className="detected-credentials">
              <h4>Detected credentials</h4>
              <ul>
                {credentials[kind].items.map((c) => (
                  <li key={c.label} className={c.found ? 'credential-found' : 'credential-missing'}>
                    <Icon icon={c.found ? CircleCheck : Circle} />
                    {`${c.label} — ${c.found ? 'found' : 'not found'}`}
                  </li>
                ))}
              </ul>
              {kind === 'bedrock' && credentials.bedrock.profiles.length > 0 && (
                <div className="detected-actions">
                  {credentials.bedrock.profiles.map((p) => (
                    <button
                      key={p}
                      className="btn btn-ghost btn-sm"
                      type="button"
                      aria-label={`Use profile ${p}`}
                      onClick={() => setFields({ ...fields, profile: p })}
                    >
                      Use {p}
                    </button>
                  ))}
                </div>
              )}
              <p className="field-hint">SpecForge only checks whether credentials exist; it never reads or stores their values.</p>
            </section>
          )}
        </div>
      )}
      {kind === 'bedrock' && (
        <>
          {field('region', 'AWS region')}
          {field('profile', 'AWS profile (optional)')}
          {field('model', 'Model (optional)')}
        </>
      )}
      {kind === 'vertex' && (
        <>
          {field('region', 'Region')}
          {field('projectId', 'Google Cloud project ID')}
          {field('model', 'Model (optional)')}
        </>
      )}
      {kind === 'foundry' && (
        <>
          {field('resource', 'Foundry resource name')}
          {field('apiKey', 'Foundry API key', true)}
          {field('model', 'Model (optional)')}
        </>
      )}
      <p className="hint">Keys are stored in the operating system's credential store and passed only to the agent process.</p>
      <button className="btn btn-secondary" type="submit" disabled={busy}>
        {kind === 'anthropic_api_key' ? 'Verify & save' : 'Test connection'}
      </button>
      {result?.ok && <p role="status">{kind === 'anthropic_api_key' ? 'Verified ✓' : 'Connection test succeeded.'}</p>}
      {result && !result.ok && (
        <Callout
          tone="danger"
          role="alert"
          title={'explanation' in result && result.explanation ? result.explanation : 'The connection test failed'}
          {...('link' in result && result.link && openConsole
            ? { action: { label: CONSOLE_LABEL[result.link], onClick: () => void openConsole(result.link!) } }
            : {})}
        >
          {'nextStep' in result && result.nextStep && <p>{result.nextStep}</p>}
          <p className="field-hint">{result.error}</p>
        </Callout>
      )}
    </form>
  );
}

function RulesPanel({ session, reload }: { session: CoreSession; reload(): Promise<void> }) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [done, setDone] = useState<string | undefined>();

  useEffect(() => {
    void session.client().query('setup.ruleSuggestions', {}).then(setSuggestions);
  }, [session]);

  const save = async (): Promise<void> => {
    const keys = [...chosen].filter((k) => !suggestions.find((s) => s.key === k)?.enabled);
    await session.client().command('setup.enableRules', { keys });
    setDone(`${keys.length} ${keys.length === 1 ? 'rule' : 'rules'} enabled.`);
    setSuggestions(await session.client().query('setup.ruleSuggestions', {}));
    await reload();
  };

  return (
    <>
      <ul className="checklist">
        {suggestions.map((s) => (
          <li key={s.key}>
            <label>
              <input
                className="checkbox"
                type="checkbox"
                checked={s.enabled || chosen.has(s.key)}
                disabled={s.enabled}
                onChange={(e) => {
                  const next = new Set(chosen);
                  if (e.target.checked) next.add(s.key);
                  else next.delete(s.key);
                  setChosen(next);
                }}
              />
              {s.label}
            </label>
          </li>
        ))}
      </ul>
      <p className="hint">Everything else will ask you first. Actions outside the workspace always ask.</p>
      <button className="btn btn-secondary" type="button" onClick={() => void save()}>
        Save rules
      </button>
      {done && <p aria-live="polite">{done}</p>}
    </>
  );
}

function DefaultsPanel({ session, reload }: { session: CoreSession; reload(): Promise<void> }) {
  const [defaults, setDefaults] = useState<ExecDefaults | undefined>();
  useEffect(() => {
    void session
      .client()
      .query('settings.get', { projectId: null })
      .then((s) => setDefaults(s.exec));
  }, [session]);
  if (!defaults) return null;
  return (
    <ExecDefaultsForm
      defaults={defaults}
      onSave={async (next) => {
        const result = await session.client().command('settings.saveExec', { defaults: next });
        if (result.ok) await reload();
        return result;
      }}
    />
  );
}

export function SetupWizard({ session, onDone, startAtFirstIncomplete = false, initialStep, onClose, openConsole }: SetupWizardProps) {
  const [data, setData] = useState<SetupData | undefined>();
  const [current, setCurrent] = useState<StepId>(initialStep ?? 'runtime');
  /** Current values (US-110 AC-3): the panels start from the configured runtime path and provider. */
  const [environment, setEnvironment] = useState<Environment | null>(null);
  const [confirmSkip, setConfirmSkip] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const reload = useCallback(async () => {
    setData(await session.client().query('setup.state', {}));
  }, [session]);

  useEffect(() => {
    session
      .client()
      .query('setup.state', {})
      .then((loaded) => {
        setData(loaded);
        // US-013 AC-3: opened from the "AI functions disabled" banner, the wizard starts at the first incomplete step.
        const incomplete = startAtFirstIncomplete ? loaded.steps.find((s) => s.id !== 'summary' && s.status !== 'ok') : undefined;
        if (incomplete) setCurrent(incomplete.id);
      })
      .catch((e: unknown) => setError(message(e)));
    session
      .client()
      .query('setup.environment', {})
      .then(setEnvironment, () => setEnvironment(null));
  }, [session, startAtFirstIncomplete]);

  const run = (fn: () => Promise<void>) => () => void fn().catch((e: unknown) => setError(message(e)));

  if (!data) return error ? <p role="alert">{error}</p> : <Skeleton label="Loading setup" lines={6} />;
  const step = data.steps.find((s) => s.id === current)!;
  const index = data.steps.findIndex((s) => s.id === current);
  const next = data.steps[index + 1];

  return (
    <div className="setup-wizard">
      <header className="setup-header">
        <h1>Set up SpecForge</h1>
        {onClose ? (
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Back to Settings
          </button>
        ) : (
          <button className="btn btn-secondary" type="button" onClick={() => setConfirmSkip(true)}>
            Skip setup
          </button>
        )}
      </header>
      {/* US-246 (D53, FR-199): a horizontal stepper above the content; below 1280 px only the current step keeps its
          label, the others show their number with a tooltip. */}
      <nav aria-label="Setup steps" className="setup-steps">
        <ol className="setup-stepper">
          {data.steps.map((s, i) => {
            const kind = stepKind(s, current);
            const label = `${s.label} — ${STATUS_TEXT[s.status]}`;
            return (
              <li key={s.id}>
                <Tooltip content={label}>
                  <button
                    type="button"
                    aria-label={label}
                    aria-current={s.id === current ? 'step' : undefined}
                    className={`setup-step setup-step-${kind}`}
                    onClick={() => setCurrent(s.id)}
                  >
                    {/* The number is drawn by CSS (attr()): as text it would not match the button's name (axe). */}
                    <span
                      className="setup-step-marker"
                      aria-hidden="true"
                      data-step={kind === 'done' || kind === 'warning' ? undefined : i + 1}
                    >
                      {kind === 'done' || kind === 'warning' ? <Icon icon={STEP_ICON[kind]} size={16} /> : null}
                    </span>
                    <span className="setup-step-label">{s.label}</span>
                  </button>
                </Tooltip>
              </li>
            );
          })}
        </ol>
      </nav>
      <div className="setup-body">
        <section aria-label={step.label} className="setup-panel">
          <h2>{step.label}</h2>
          {error && <p role="alert">{error}</p>}
          {current === 'runtime' && (
            <RuntimePanel
              key={environment?.runtime.path ?? ''}
              session={session}
              step={step}
              reload={reload}
              initialPath={environment?.runtime.path ?? ''}
            />
          )}
          {current === 'provider' && (
            <ProviderPanel
              key={environment?.provider.kind ?? 'none'}
              session={session}
              reload={reload}
              current={environment?.provider ?? null}
              openConsole={openConsole}
            />
          )}
          {current === 'git' && <p>{step.detail}</p>}
          {current === 'rules' && <RulesPanel session={session} reload={reload} />}
          {current === 'defaults' && <DefaultsPanel session={session} reload={reload} />}
          {current === 'summary' && (
            <>
              <ul className="setup-summary">
                {data.steps
                  .filter((s) => s.id !== 'summary')
                  .map((s) => (
                    <li key={s.id}>
                      <span className="setup-summary-label">{s.label}</span>
                      <StatusBadge status={s.status} label={STATUS_BADGE[s.status]} />
                      <span className="hint">{s.detail}</span>
                    </li>
                  ))}
              </ul>
              <p>{step.detail}</p>
              <button
                className="btn btn-primary btn-lg"
                type="button"
                onClick={run(async () => {
                  await session.client().command('setup.complete', {});
                  onDone();
                })}
              >
                Finish
              </button>
            </>
          )}
          {current !== 'summary' && (
            <div className="setup-footer">
              <button
                className="btn btn-ghost btn-lg"
                type="button"
                onClick={run(async () => {
                  await session.client().command('setup.skipStep', { step: current });
                  await reload();
                })}
              >
                Skip this step
              </button>
              {next && (
                <button className="btn btn-primary btn-lg" type="button" onClick={() => setCurrent(next.id)}>
                  Next
                </button>
              )}
            </div>
          )}
        </section>
      </div>
      {confirmSkip && (
        <Dialog role="alertdialog" title={<>Skip setup?</>} onClose={() => setConfirmSkip(false)}>
          <p>AI features will be disabled until setup is complete. You can run the setup again from Settings.</p>
          <div className="dialog-footer">
            <button className="btn btn-secondary" type="button" onClick={() => setConfirmSkip(false)}>
              Cancel
            </button>
            <button
              className="btn btn-danger"
              type="button"
              onClick={run(async () => {
                await session.client().command('setup.skip', {});
                onDone();
              })}
            >
              Skip setup
            </button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
