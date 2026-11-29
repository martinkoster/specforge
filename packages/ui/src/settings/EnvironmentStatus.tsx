// SPDX-License-Identifier: Apache-2.0
// Environment status in Settings (US-110, FR-075, UF-08 §1–2): agent runtime (path, version, verified), AI provider
// (configured / connection — never a secret value), Git (version, capability) and default approval rules; *Re-run health
// check* refreshes status and capabilities, *Change…* / *Open setup wizard* re-open the wizard with the current values.
import { useCallback, useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { StatusBadge, statusLabel } from '../components/index.js';

type Environment = QueryOutput<'setup.environment'>;
export type SetupStepTarget = 'runtime' | 'provider' | 'git' | 'rules';

export interface EnvironmentStatusProps {
  session: CoreSession;
  /** Opens the setup wizard, optionally at a step. */
  onOpenSetup?(step?: SetupStepTarget): void;
}

const CONNECTION: Record<NonNullable<Environment['provider']['connection']>, string> = {
  ok: 'connection test succeeded',
  failed: 'last connection test failed',
  untested: 'connection not tested yet',
};

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function EnvironmentStatus({ session, onOpenSetup }: EnvironmentStatusProps) {
  const [env, setEnv] = useState<Environment | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => setEnv(await session.client().query('setup.environment', {})), [session]);
  useEffect(() => {
    void load().catch((e: unknown) => setError(message(e)));
  }, [load]);

  const recheck = async () => {
    setBusy(true);
    setError(null);
    try {
      const capabilities = await session.client().command('capabilities.refresh', {});
      await load();
      setNotice(
        capabilities.aiAvailable
          ? 'Health check passed: AI functions are available.'
          : `Limited mode: ${capabilities.missing ?? 'AI functions are disabled.'}`,
      );
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const row = (label: string, status: string, detail: React.ReactNode, step: SetupStepTarget) => (
    <li className="environment-row" aria-label={label}>
      <span className="environment-label">{label}</span>
      <StatusBadge status={status} label={statusLabel(status)} />
      <span className="environment-detail">{detail}</span>
      {onOpenSetup && (
        <button className="btn btn-secondary btn-sm" type="button" aria-label={`Change ${label}`} onClick={() => onOpenSetup(step)}>
          Change…
        </button>
      )}
    </li>
  );

  return (
    <section aria-labelledby="environment-title">
      <h2 id="environment-title">Environment</h2>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      {!env && !error && <p role="status">Checking the environment…</p>}
      {env && (
        <ul className="environment-list">
          {row('Agent runtime', env.runtime.status, env.runtime.detail, 'runtime')}
          {row(
            'AI provider',
            env.provider.status,
            env.provider.kind ? (
              <>
                {env.provider.label} — {CONNECTION[env.provider.connection ?? 'untested']}
                {env.provider.settings.length > 0 && (
                  <span className="hint">
                    {' '}
                    (
                    {env.provider.settings
                      .map((s) => (s.value === null ? `${s.name}: stored in the OS credential store` : `${s.name}=${s.value}`))
                      .join(', ')}
                    )
                  </span>
                )}
              </>
            ) : (
              'Not configured'
            ),
            'provider',
          )}
          {row('Git', env.git.status, env.git.version ? `Git ${env.git.version} — ${env.git.detail}` : env.git.detail, 'git')}
          {row(
            'Default approval rules',
            env.rules.count > 0 ? 'ok' : 'warning',
            env.rules.count > 0
              ? `${env.rules.count} ${env.rules.count === 1 ? 'rule allows' : 'rules allow'} actions without asking`
              : 'No rules — every agent action asks first.',
            'rules',
          )}
        </ul>
      )}
      {env && (
        <p className="hint" role="note">
          Execution boundary: Claude Code sends prompts and code to its configured AI provider
          {env.provider.label ? ` (${env.provider.label})` : ''}. SpecForge itself sends nothing to any model API.
        </p>
      )}
      <div className="settings-actions">
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => void recheck()}>
          Re-run health check
        </button>
        {onOpenSetup && (
          <button className="btn btn-secondary" type="button" onClick={() => onOpenSetup()}>
            Open setup wizard
          </button>
        )}
      </div>
    </section>
  );
}
