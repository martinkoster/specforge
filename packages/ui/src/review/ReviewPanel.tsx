// SPDX-License-Identifier: Apache-2.0
// Review of a completed story (US-057, UC-022, UF-06): outcome, summary, tests, coverage, open issues, overlap
// warnings; the story's own changed files with diffs; Log, Permissions and Context tabs; Open in editor.
// Release 3: definition-of-done checklist (US-125) — failed items are listed when approving and pre-filled into
// Request corrections. Release 4: the stage timeline of a pipeline story (US-171) above an overall diff of its branch.
import { OverlapWarning } from '../board/OverlapWarning.js';
import { Callout, Dialog, RunDecisionLog, Skeleton } from '../components/index.js';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import type { CommandOutput as QueryOutputCommand, QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { RunContext } from '../executions/ExecutionsArea.js';
import { RunLog } from '../executions/RunLog.js';
import { CheckConfirmation } from './CheckConfirmation.js';
import { ChangedFiles, type ChangedFile } from './ChangedFiles.js';
import { StageTimeline } from './StageTimeline.js';
import { AssumptionList, type AssumptionSummary } from './AssumptionList.js';
import { correctionFeedback, DodChecklist, dodIssues, latestAttempt, type CheckResults, type DodIssue } from './DodChecklist.js';

type Review = QueryOutput<'review.get'>;
type Result = QueryOutput<'runs.result'>;
type Permissions = QueryOutput<'runs.permissions'>;
type Tab = 'review' | 'log' | 'permissions' | 'context';

const TABS: readonly { id: Tab; label: string }[] = [
  { id: 'review', label: 'Review' },
  { id: 'log', label: 'Log' },
  { id: 'permissions', label: 'Permissions' },
  { id: 'context', label: 'Context' },
];

export interface ReviewPanelProps {
  session: CoreSession;
  projectId: string;
  storyId: string;
  /** The story was approved or rejected (US-058); the board reloads. */
  onDecided?(): void;
}

type Merge = Extract<QueryOutputCommand<'review.approve'>, { ok: true }>['merge'];

/**
 * Request corrections (US-059, FR-045): the feedback goes to the agent, which continues its session on the same branch;
 * if the session cannot be resumed, a fresh run on the same branch gets the feedback and the previous summary.
 */
function Corrections({
  session,
  projectId,
  storyId,
  prefill,
  onDecided,
  onFail,
}: {
  session: CoreSession;
  projectId: string;
  storyId: string;
  /** US-125 AC-3: the failed definition-of-done items. */
  prefill: string;
  onDecided?(): void;
  onFail(e: unknown): void;
}) {
  const [open, setOpen] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [options, setOptions] = useState<QueryOutput<'review.correctionOptions'> | null>(null);
  /** US-170: the chosen stage (null: the default stage of the pass). */
  const [stageId, setStageId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    void session.client().query('review.correctionOptions', { projectId, storyId }).then(setOptions, onFail);
    setFeedback((current) => (current.trim() === '' ? prefill : current));
    // US-091 AC-4: feedback stored by *Apply in corrections* is pre-filled (in front of the failed DoD items); the user
    // still sends it.
    void session
      .client()
      .query('inflight.feedback', { projectId, storyId })
      .then(
        (r) =>
          r.feedback &&
          setFeedback((current) =>
            current.trim() === '' ? r.feedback! : prefill !== '' && current === prefill ? `${r.feedback!}\n\n${prefill}` : current,
          ),
      )
      .catch(() => undefined);
  }, [open, session, projectId, storyId, prefill]);

  if (!open) {
    return (
      <button className="btn btn-secondary" type="button" onClick={() => setOpen(true)}>
        Request corrections…
      </button>
    );
  }
  // US-170 AC-1: a story that came through a pipeline pass returns to a stage of it (default: last stage with code).
  const stages = options?.stages ?? [];
  const stage = stages.find((s) => s.id === (stageId ?? options?.defaultStageId)) ?? null;
  const later = stage ? stages.slice(stages.indexOf(stage) + 1).map((s) => s.name) : [];
  const fresh = stage ? !stage.resumable : options !== null && !options.resumable;
  const send = () =>
    stage
      ? session
          .client()
          .command('stories.returnToStage', { projectId, storyId, stageId: stage.id, feedback, ...(fresh ? { fresh: true } : {}) })
      : session.client().command('review.requestCorrections', { projectId, storyId, feedback, ...(fresh ? { fresh: true } : {}) });
  return (
    <div>
      {stage && (
        <label>
          Return to stage
          <select className="select" aria-label="Return to stage" value={stage.id} onChange={(e) => setStageId(e.target.value)}>
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.writeScope === 'none' ? `${s.name} (read-only)` : s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {later.length > 0 && (
        <p role="note" aria-label="Stages after the correction" className="hint">
          {later.length === 1 ? later[0] : `${later.slice(0, -1).join(', ')} and ${later.at(-1)!}`} will run again afterwards.
        </p>
      )}
      <label>
        Feedback for the agent
        <textarea
          className="textarea"
          aria-label="Feedback for the agent"
          rows={3}
          value={feedback}
          onChange={(e) => setFeedback(e.target.value)}
        />
      </label>
      {fresh &&
        (stage ? (
          <p role="note" className="hint">
            The agent session of {stage.name} cannot be resumed ({stage.reason}). A fresh run of the stage gets your feedback and its
            previous summary.
          </p>
        ) : (
          <p role="note" className="hint">
            The agent session cannot be resumed ({options?.reason}). A fresh run on the same branch gets your feedback and the previous
            summary.
          </p>
        ))}
      <button
        className="btn btn-secondary"
        type="button"
        disabled={options === null || feedback.trim() === ''}
        onClick={() =>
          void send()
            .then((r) => (r.ok ? onDecided?.() : onFail(new Error(r.reason))))
            .catch(onFail)
        }
      >
        {fresh ? (stage ? `Start a fresh run of ${stage.name}` : 'Start a fresh run on the same branch') : 'Send to the agent'}
      </button>
      <button className="btn btn-secondary" type="button" onClick={() => setOpen(false)}>
        Cancel
      </button>
    </div>
  );
}

/** Approve / Reject (US-058, UC-022): SpecForge never merges; approval shows the merge order. */
function Decision({
  session,
  projectId,
  storyId,
  gitMode,
  issues,
  assumptions,
  onDecided,
}: {
  session: CoreSession;
  projectId: string;
  storyId: string;
  gitMode: boolean;
  /** Definition-of-done items needing attention: they do not block, the confirmation lists them (US-125 AC-2). */
  issues: readonly DodIssue[];
  /** US-162: approving confirms the open assumptions; overrides go into the corrections text. */
  assumptions: AssumptionSummary;
  onDecided?(): void;
}) {
  const [confirming, setConfirming] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [restore, setRestore] = useState(false);
  const [merge, setMerge] = useState<Merge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const approve = () =>
    void session
      .client()
      .command('review.approve', { projectId, storyId })
      .then((r) => {
        setConfirming(false);
        if (!r.ok) return setError(r.reason);
        setMerge(r.merge);
        onDecided?.();
      })
      .catch(fail);

  if (merge) {
    return (
      <Callout tone="success" role="region" label="Merge instructions">
        <h3>Approved</h3>
        {merge.order.length === 0 ? (
          <p>No branch to merge (the run worked in the workspace).</p>
        ) : (
          <ol>
            {merge.order.map((m) => (
              <li key={m.branch}>
                Merge {m.branch} ({m.storyId}) into {merge.baseBranch ?? 'the base branch'}
              </li>
            ))}
          </ol>
        )}
        <p className="hint">SpecForge does not merge; merge the branches yourself in this order (predecessors first).</p>
      </Callout>
    );
  }
  return (
    <section aria-label="Decision" className="review-decision">
      {error && <p role="alert">{error}</p>}
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() => (issues.length > 0 || assumptions.unconfirmed > 0 ? setConfirming(true) : approve())}
      >
        Approve
      </button>
      {confirming && (
        <Dialog
          role="alertdialog"
          title={issues.length > 0 ? 'Approve with open definition-of-done items?' : 'Approve and confirm the assumptions?'}
          description={[
            issues.length > 0 ? 'These items are not met. Approving accepts the work anyway.' : '',
            assumptions.unconfirmed > 0
              ? `Approving confirms the ${assumptions.unconfirmed === 1 ? 'remaining assumption' : `${assumptions.unconfirmed} remaining assumptions`} of this run.`
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
          onClose={() => setConfirming(false)}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setConfirming(false)}>
                Cancel
              </button>
              <button className="btn btn-primary" type="button" onClick={approve}>
                {issues.length > 0 ? 'Approve anyway' : 'Approve'}
              </button>
            </>
          }
        >
          {issues.length > 0 && (
            <ul>
              {issues.map((i) => (
                <li key={`${i.source}-${i.label}`}>
                  {i.label} ({i.source}) — {i.status}
                </li>
              ))}
            </ul>
          )}
        </Dialog>
      )}
      <Corrections
        session={session}
        projectId={projectId}
        storyId={storyId}
        prefill={[correctionFeedback(issues), assumptions.feedback].filter((t) => t !== '').join('\n\n')}
        onFail={fail}
        {...(onDecided ? { onDecided } : {})}
      />
      {!rejecting ? (
        <button className="btn btn-secondary" type="button" onClick={() => setRejecting(true)}>
          Reject…
        </button>
      ) : (
        <div>
          <label>
            Reason (optional)
            <textarea
              className="textarea"
              aria-label="Reason (optional)"
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </label>
          {!gitMode && (
            <label>
              <input className="checkbox" type="checkbox" checked={restore} onChange={(e) => setRestore(e.target.checked)} />
              Restore the files the run changed
            </label>
          )}
          <button
            className="btn btn-secondary"
            type="button"
            onClick={() =>
              void session
                .client()
                .command('review.reject', {
                  projectId,
                  storyId,
                  ...(reason.trim() ? { reason } : {}),
                  ...(restore ? { restoreSnapshot: true } : {}),
                })
                .then((r) => (r.ok ? onDecided?.() : setError(r.reason)))
                .catch(fail)
            }
          >
            Reject
          </button>
          <button className="btn btn-secondary" type="button" onClick={() => setRejecting(false)}>
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}

export function ReviewPanel({ session, projectId, storyId, onDecided }: ReviewPanelProps) {
  const [review, setReview] = useState<Review | null>(null);
  const [result, setResult] = useState<Result | undefined>(undefined);
  const [checks, setChecks] = useState<CheckResults>([]);
  const [tab, setTab] = useState<Tab>('review');
  const [error, setError] = useState<string | null>(null);
  const [assumptions, setAssumptions] = useState<AssumptionSummary>({ unconfirmed: 0, feedback: '' });
  /** US-171: the overall diff of a pipeline story (its stages are committed one by one). */
  const [overall, setOverall] = useState<{ runId: string; files: readonly ChangedFile[] } | undefined>(undefined);

  const loadChecks = useCallback(
    async (runId: string) =>
      setChecks(
        latestAttempt(
          await session
            .client()
            .query('runs.checks', { runId })
            .catch(() => []),
        ),
      ),
    [session],
  );

  useEffect(() => {
    void (async () => {
      const loaded = await session.client().query('review.get', { projectId, storyId });
      if (loaded.runId) await loadChecks(loaded.runId);
      setReview(loaded);
      setResult(loaded.runId ? await session.client().query('runs.result', { runId: loaded.runId }) : null);
    })().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [session, projectId, storyId, loadChecks]);

  if (error) return <p role="alert">{error}</p>;
  if (!review || result === undefined) return <Skeleton label="Loading the review" lines={5} />;
  if (!review.runId) return <p>This story has no run to review yet.</p>;
  const runId = review.runId;
  const dodItems = result?.dodItems ?? [];

  return (
    <section className="review-panel" aria-label={`Review of ${storyId}`}>
      <div role="tablist" aria-label="Review sections">
        {TABS.map((t) => (
          <button
            className="btn btn-secondary"
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {tab === 'review' && (
        <>
          <StageTimeline
            session={session}
            projectId={projectId}
            storyId={storyId}
            onLoaded={(t) =>
              setOverall(t.entries.length > 0 && t.overall.runId ? { runId: t.overall.runId, files: t.overall.files } : undefined)
            }
          />
          <Summary
            diff={overall}
            session={session}
            projectId={projectId}
            storyId={storyId}
            runId={runId}
            review={review}
            result={result}
            dod={
              <>
                <CheckConfirmation session={session} projectId={projectId} runId={runId} onRan={() => void loadChecks(runId)} />
                <AssumptionList session={session} runId={runId} onChanged={setAssumptions} />
                <DodChecklist session={session} runId={runId} items={dodItems} checks={checks} />
                <RunDecisionLog session={session} runId={runId} />
              </>
            }
          />
          <Decision
            session={session}
            projectId={projectId}
            storyId={storyId}
            gitMode={review.gitMode}
            issues={dodIssues(dodItems, checks)}
            assumptions={assumptions}
            {...(onDecided ? { onDecided } : {})}
          />
        </>
      )}
      {tab === 'log' && <RunLog session={session} runId={runId} live={false} />}
      {tab === 'permissions' && <PermissionLog session={session} runId={runId} />}
      {tab === 'context' && <RunContext session={session} runId={runId} />}
    </section>
  );
}

function Summary({
  session,
  projectId,
  storyId,
  runId,
  review,
  result,
  dod,
  diff,
}: {
  session: CoreSession;
  projectId: string;
  storyId: string;
  runId: string;
  review: Review;
  result: Result;
  /** Check confirmation and definition-of-done checklist, above the changed files (UF-22). */
  dod?: ReactNode;
  /** US-171 AC-3: a pipeline story's overall diff (base … story branch) instead of the last run's changes. */
  diff?: { runId: string; files: readonly ChangedFile[] } | undefined;
}) {
  const outcome = result?.result;
  return (
    <div className="review-summary">
      {outcome ? (
        <dl>
          <dt>Outcome</dt>
          <dd>{outcome.outcome}</dd>
          <dt>Summary</dt>
          <dd>{outcome.summary}</dd>
          <dt>Tests</dt>
          <dd>
            {outcome.tests ? `${outcome.tests.passed} passed, ${outcome.tests.failed} failed (${outcome.tests.run} run)` : 'Not reported'}
          </dd>
          <dt>Coverage</dt>
          <dd>{outcome.coverage !== undefined ? `${outcome.coverage} %` : 'Not reported'}</dd>
        </dl>
      ) : (
        <p role="status">Result unavailable{result?.unavailableReason ? `: ${result.unavailableReason}` : ''}</p>
      )}
      {outcome && outcome.openIssues.length > 0 && (
        <section aria-label="Open issues">
          <h3>Open issues</h3>
          <ul>
            {outcome.openIssues.map((issue) => (
              <li key={issue}>{issue}</li>
            ))}
          </ul>
        </section>
      )}
      {review.overlaps.length > 0 && (
        <Callout tone="warning" role="region" label="Warnings" title="Warnings">
          <OverlapWarning
            storyId={storyId}
            overlaps={review.overlaps}
            onAddDependency={(to, type, rationale) =>
              session.client().command('stories.addDependency', { projectId, from: storyId, to, type, rationale })
            }
          />
        </Callout>
      )}
      {dod}
      <ChangedFiles
        session={session}
        projectId={projectId}
        runId={diff?.runId ?? runId}
        files={diff?.files ?? result?.computedFiles ?? []}
      />
    </div>
  );
}

function PermissionLog({ session, runId }: { session: CoreSession; runId: string }) {
  const [log, setLog] = useState<Permissions | null>(null);
  useEffect(() => {
    void session
      .client()
      .query('runs.permissions', { runId })
      .then(setLog, () => setLog([]));
  }, [session, runId]);
  if (!log) return <Skeleton label="Loading the log" />;
  if (log.length === 0) return <p>No permission requests in this run.</p>;
  return (
    <table aria-label="Permission requests">
      <thead>
        <tr>
          <th scope="col">Time</th>
          <th scope="col">Tool</th>
          <th scope="col">Arguments</th>
          <th scope="col">Decision</th>
          <th scope="col">By</th>
        </tr>
      </thead>
      <tbody>
        {log.map((p) => (
          <tr key={p.id}>
            <td>{p.requestedAt}</td>
            <td>{p.toolName}</td>
            <td>
              <code>{JSON.stringify(p.input)}</code>
              {p.outsideWorkspace && ' (outside the workspace)'}
            </td>
            <td>{p.decision ?? 'pending'}</td>
            <td>
              {p.decidedBy ?? '—'}
              {p.message ? `: ${p.message}` : ''}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
