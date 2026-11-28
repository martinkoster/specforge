// SPDX-License-Identifier: Apache-2.0
// Epic review (US-104, UF-16, FR-100): stories with review outcome and run summary, the union of changed files (expand
// a file → per-story diffs), the epic acceptance criteria as a checklist; *Confirm epic Done*, *Add follow-up story*,
// *Skip review*. US-105: *AI completeness check* lists each criterion covered ✓ / gap ⚠ with *Create follow-up story*.
import { useCallback, useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { Dialog } from '../components/index.js';
import { DiffView } from '../review/DiffView.js';

type Review = QueryOutput<'epicReview.get'>;
type Versions = QueryOutput<'review.fileVersions'>;

export interface EpicReviewDialogProps {
  session: CoreSession;
  projectId: string;
  epicId: string;
  onClose(): void;
  /** The epic's state changed (decision, follow-up story): board and shell re-read. */
  onChanged(): void;
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function EpicReviewDialog({ session, projectId, epicId, onClose, onChanged }: EpicReviewDialogProps) {
  const [review, setReview] = useState<Review | null>(null);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<string | null>(null);
  const [diff, setDiff] = useState<{ key: string; versions: Versions } | null>(null);
  const [followUp, setFollowUp] = useState<{ title: string; description: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const next = await session.client().query('epicReview.get', { projectId, epicId });
    setReview(next);
    return next;
  }, [session, projectId, epicId]);

  useEffect(() => {
    void load().then(
      (r) => setChecked(new Set(r.criteria.filter((c) => c.checked).map((c) => c.id))),
      (e: unknown) => setError(message(e)),
    );
    return session.client().subscribe('epicReview.changed', (e) => {
      if (e.projectId === projectId && e.epicId === epicId) void load().catch(() => undefined);
    });
  }, [load, session, projectId, epicId]);

  const act = async (fn: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      const done = await fn();
      if (done) setNotice(done);
      onChanged();
      await load();
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  const showDiff = (path: string, storyId: string, runId: string) => {
    const key = `${path}|${storyId}`;
    if (diff?.key === key) return setDiff(null);
    void session
      .client()
      .query('review.fileVersions', { projectId, runId, path })
      .then(
        (versions) => setDiff({ key, versions }),
        (e: unknown) => setError(message(e)),
      );
  };

  const decide = (outcome: 'confirm' | 'skip') =>
    void act(async () => {
      if (outcome === 'confirm') await session.client().command('epicReview.confirm', { projectId, epicId, checklist: [...checked] });
      else await session.client().command('epicReview.skip', { projectId, epicId });
      onClose();
      return null;
    });

  const createFollowUp = (draft: { title: string; description?: string }) =>
    void act(async () => {
      const created = await session.client().command('epicReview.addFollowUp', { projectId, epicId, ...draft });
      setFollowUp(null);
      return `Created ${created.storyId} in ${epicId} (Backlog) — the epic is In progress again.`;
    });

  const runCheck = () =>
    void act(async () => {
      const started = await session.client().command('epicReview.aiCheck', { projectId, epicId });
      if (!started.ok) throw new Error(started.reason);
      return null;
    });

  if (!review) {
    return (
      <Dialog title={`Review epic ${epicId}`} onClose={onClose}>
        {error ? <p role="alert">{error}</p> : <p role="status">Loading the epic review…</p>}
      </Dialog>
    );
  }
  const ready = review.epic.status === 'ready_for_review';
  const { done, total } = review.epic.progress;
  const check = review.aiCheck;

  return (
    <Dialog title={`Review epic ${review.epic.id} ${review.epic.title}`} onClose={onClose} busy={busy} className="epic-review">
      <p className="hint">
        {review.epic.goal && <>{review.epic.goal} · </>}
        {done}/{total} Done
        {review.outcome && <> · review {review.outcome}</>}
      </p>
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      <section aria-label="Stories" className="epic-review-section">
        <h3>Stories</h3>
        <ul>
          {review.stories.map((s) => (
            <li key={s.storyId}>
              <span className="mono">{s.storyId}</span> {s.title}{' '}
              <span className="badge badge-neutral">
                {s.status === 'done' ? 'Approved' : s.status}
                {s.corrections > 0 && ` after ${s.corrections} correction${s.corrections === 1 ? '' : 's'}`}
              </span>
              {s.summary && <div className="hint">{s.summary}</div>}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Changes" className="epic-review-section">
        <h3>Changes ({review.files.length} files)</h3>
        {review.files.length === 0 && <p className="hint">No run recorded changed files.</p>}
        <ul>
          {review.files.map((f) => (
            <li key={f.path}>
              <button
                className="btn btn-ghost btn-sm"
                type="button"
                aria-expanded={expanded === f.path}
                onClick={() => setExpanded(expanded === f.path ? null : f.path)}
              >
                <span className="mono">{f.path}</span> ({f.changes.map((c) => c.storyId).join(', ')})
              </button>
              {expanded === f.path && (
                <ul>
                  {f.changes.map((c) => (
                    <li key={c.storyId}>
                      <button
                        className="btn btn-ghost btn-sm"
                        type="button"
                        aria-label={`Diff of ${f.path} in ${c.storyId}`}
                        onClick={() => showDiff(f.path, c.storyId, c.runId)}
                      >
                        {c.storyId} {c.change} +{c.additions} −{c.deletions}
                      </button>
                      {diff?.key === `${f.path}|${c.storyId}` && (
                        <DiffView
                          before={diff.versions.before ?? ''}
                          after={diff.versions.after ?? ''}
                          mode="unified"
                          label={`${f.path} (${c.storyId})`}
                        />
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section aria-label="Epic acceptance criteria" className="epic-review-section">
        <h3>Epic acceptance criteria</h3>
        {review.criteria.length === 0 && <p className="hint">The epic lists no acceptance criteria.</p>}
        {review.criteria.map((c) => (
          <label key={c.id} className="checkbox-label">
            <input
              className="checkbox"
              type="checkbox"
              checked={checked.has(c.id)}
              onChange={(e) => {
                const next = new Set(checked);
                if (e.target.checked) next.add(c.id);
                else next.delete(c.id);
                setChecked(next);
              }}
            />
            {c.id} {c.text}
          </label>
        ))}
      </section>

      <section aria-label="AI completeness check" className="epic-review-section">
        <h3>AI completeness check</h3>
        <button className="btn btn-secondary btn-sm" type="button" disabled={busy || check?.status === 'running'} onClick={runCheck}>
          {check ? 'Run the check again' : 'AI completeness check'}
        </button>
        {check?.status === 'running' && <p role="status">The agent compares the changes with the criteria…</p>}
        {check?.status === 'failed' && <p role="alert">The check failed: {check.reason}</p>}
        {check?.status === 'completed' && (
          <ul aria-label="Check results">
            {check.items.map((i) => (
              <li key={i.id} className={i.covered ? 'epic-check-covered' : 'epic-check-gap'}>
                {i.covered ? '✓' : '⚠'} {i.id} {i.text} — {i.explanation}
                {!i.covered && (
                  <button
                    className="btn btn-secondary btn-sm"
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      setFollowUp({
                        title: i.followUp?.title ?? `Cover ${i.id}: ${i.text}`,
                        description: i.followUp?.description ?? i.explanation,
                      })
                    }
                  >
                    Create follow-up story
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {followUp && (
        <section aria-label="Follow-up story" className="epic-review-section">
          <input
            className="input"
            aria-label="Follow-up story title"
            value={followUp.title}
            onChange={(e) => setFollowUp({ ...followUp, title: e.target.value })}
          />
          <textarea
            className="textarea"
            aria-label="Follow-up story description"
            value={followUp.description}
            onChange={(e) => setFollowUp({ ...followUp, description: e.target.value })}
          />
          <div className="dialog-footer">
            <button className="btn btn-secondary" type="button" onClick={() => setFollowUp(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="button"
              disabled={busy || !followUp.title.trim()}
              onClick={() =>
                createFollowUp({ title: followUp.title, ...(followUp.description.trim() ? { description: followUp.description } : {}) })
              }
            >
              Create story
            </button>
          </div>
        </section>
      )}

      <div className="dialog-footer">
        <button className="btn btn-secondary" type="button" disabled={busy} onClick={() => setFollowUp({ title: '', description: '' })}>
          Add follow-up story
        </button>
        <button className="btn btn-secondary" type="button" disabled={busy || !ready} onClick={() => decide('skip')}>
          Skip review
        </button>
        <button className="btn btn-primary" type="button" disabled={busy || !ready} onClick={() => decide('confirm')}>
          Confirm epic Done
        </button>
      </div>
    </Dialog>
  );
}
