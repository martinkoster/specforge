// SPDX-License-Identifier: Apache-2.0
// Check command confirmation (US-124, FR-131, UC-052 2a): commands from the repository run only after the user
// confirmed their exact argument lists for this project. In the review: *Confirm and run checks* (attempt + 1 in the
// same execution space) and the latest check results; in Settings → Skills (implementation): *Confirm*.
import { useCallback, useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Callout } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

type Pending = QueryOutput<'checks.pending'>;
type Results = QueryOutput<'runs.checks'>;

const STATUS_LABEL: Readonly<Record<Results[number]['status'], string>> = {
  passed: 'passed',
  failed: 'failed',
  timed_out: 'timed out',
  awaiting_confirmation: 'awaiting confirmation',
  error: 'could not start',
};

export interface CheckConfirmationProps {
  session: CoreSession;
  projectId: string;
  /** In the review: the run whose checks are shown and run again after confirming. */
  runId?: string;
}

export function CheckConfirmation({ session, projectId, runId }: CheckConfirmationProps) {
  const [pending, setPending] = useState<Pending | undefined>();
  const [results, setResults] = useState<Results>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const load = useCallback(async () => {
    try {
      setPending(await session.client().query('checks.pending', { projectId }));
      if (runId) setResults(await session.client().query('runs.checks', { runId }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [session, projectId, runId]);

  useEffect(() => {
    void load();
    return session.client().subscribe('skills.changed', (e) => {
      if (e.projectId === projectId) void load();
    });
  }, [session, projectId, load]);

  const confirm = async () => {
    if (!pending) return;
    setBusy(true);
    setError(undefined);
    try {
      const confirmed = await session.client().command('checks.confirm', { projectId, fingerprint: pending.fingerprint });
      if (!confirmed.ok) return setError(confirmed.error);
      if (runId) {
        const ran = await session.client().command('checks.runNow', { runId });
        if (!ran.ok) setError(ran.error);
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!pending) return <div data-loading="" />;
  const latest = Math.max(0, ...results.map((r) => r.attempt));
  const shown = results.filter((r) => r.attempt === latest);
  const open = pending.state === 'unconfirmed' || pending.state === 'changed';
  return (
    <div data-loaded="" className="check-confirmation">
      {open && (
        <Callout
          tone="warning"
          role="region"
          label="Check commands"
          title={pending.state === 'changed' ? 'Check commands changed since they were confirmed' : 'Check commands await confirmation'}
        >
          <p>SpecForge runs these commands itself after implementation runs — without a shell, in the run&apos;s workspace:</p>
          <ul className="check-commands">
            {pending.checks.map((c) => (
              <li key={c.id}>
                <strong>{c.id}</strong> <code>{JSON.stringify(c.argv)}</code>
                {c.timeoutSec !== undefined && <span className="field-hint"> · timeout {c.timeoutSec} s</span>}
                {c.passCondition && <span className="field-hint"> · passes when /{c.passCondition.pattern}/ is within the limits</span>}
              </li>
            ))}
          </ul>
          <button className="btn btn-primary btn-sm" type="button" disabled={busy} onClick={() => void confirm()}>
            {busy && runId ? 'Running checks…' : runId ? 'Confirm and run checks' : 'Confirm'}
          </button>
        </Callout>
      )}
      {!runId && pending.state === 'confirmed' && (
        <p className="field-hint">
          Check commands confirmed on {pending.confirmedAt?.slice(0, 10)} for this machine ({pending.checks.length} command
          {pending.checks.length === 1 ? '' : 's'}).
        </p>
      )}
      {runId && shown.length > 0 && (
        <section aria-label="Check results" className="check-results">
          <h3>Checks{latest > 1 ? ` (attempt ${latest})` : ''}</h3>
          <ul>
            {shown.map((r) => (
              <li key={r.checkId}>
                {r.checkId} — {STATUS_LABEL[r.status]}
              </li>
            ))}
          </ul>
        </section>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
