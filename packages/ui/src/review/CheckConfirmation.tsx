// SPDX-License-Identifier: Apache-2.0
// Check command confirmation (US-124, FR-131, UC-052 2a): commands from the repository run only after the user
// confirmed their exact argument lists for this project. In the review: *Confirm and run checks* (attempt + 1 in the
// same execution space; the results appear in the definition-of-done checklist, US-125); in Settings → Skills (implementation): *Confirm*.
import { useCallback, useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Callout } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';

type Pending = QueryOutput<'checks.pending'>;

export interface CheckConfirmationProps {
  session: CoreSession;
  projectId: string;
  /** In the review: the run whose checks are shown and run again after confirming. */
  runId?: string;
  /** The checks ran again (review): the caller reloads the results. */
  onRan?(): void;
}

export function CheckConfirmation({ session, projectId, runId, onRan }: CheckConfirmationProps) {
  const [pending, setPending] = useState<Pending | undefined>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const load = useCallback(async () => {
    try {
      setPending(await session.client().query('checks.pending', { projectId }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [session, projectId]);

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
        else onRan?.();
      }
      await load();
    } finally {
      setBusy(false);
    }
  };

  if (!pending) return <div data-loading="" />;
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
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
