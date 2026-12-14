// SPDX-License-Identifier: Apache-2.0
// Review changes of a specification run (US-027 AC-3/AC-4, ADR-014): diffs, validation issues, Keep / Discard / fix.
// US-160 AC-4: open questions of the run hold *Keep* until they are answered or the user keeps without answers.
import { Callout, Dialog } from '../components/index.js';
import { RunQuestionsChip } from '../questions/QuestionChips.js';
import { useQuestions } from '../questions/QuestionsHost.js';
import { useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';

export type SpecReview = NonNullable<QueryOutput<'specs.review'>>;

const CHANGE_LABEL = { A: 'Added', M: 'Modified', D: 'Deleted' } as const;

export interface ReviewChangesDialogProps {
  review: SpecReview;
  /** `withoutAnswers`: keep although questions of the run are open (they are cancelled). */
  onKeep(options: { withoutAnswers?: boolean }): Promise<void>;
  onDiscard(): Promise<void>;
  onFix(): Promise<void>;
  onClose(): void;
}

function Patch({ patch }: { patch: string }) {
  // Skip the "Index/===/---/+++" header of the unified diff.
  const lines = patch.split('\n').filter((l, i) => !(i < 4 && /^(Index:|=+$|---|\+\+\+)/.test(l)));
  return (
    <pre className="diff">
      {lines.map((line, i) => (
        <span key={i} className={line.startsWith('+') ? 'diff-add' : line.startsWith('-') ? 'diff-del' : undefined}>
          {line}
          {'\n'}
        </span>
      ))}
    </pre>
  );
}

export function ReviewChangesDialog({ review, onKeep, onDiscard, onFix, onClose }: ReviewChangesDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const questions = useQuestions();
  // The pending list follows answers live; the review's count covers questions not loaded (yet).
  const openQuestions = review.openQuestions > 0 && (questions ? questions.countForRun(review.runId) > 0 : true) ? review.openQuestions : 0;
  const act = (action: () => Promise<void>) => async () => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={`Review changes in ${review.target}`} onClose={onClose} busy={busy} className="review-changes">
      {review.state !== 'open' && review.reason && (
        <p role="status">
          The run {review.state === 'failed' ? 'failed' : 'was cancelled'}: {review.reason}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {review.issues.length > 0 && (
        <Callout tone="warning" role="region" label="Validation issues" title="Validation issues">
          <ul>
            {review.issues.map((issue, i) => (
              <li key={i}>
                <code>{issue.path}</code>: {issue.message}
              </li>
            ))}
          </ul>
          <button className="btn btn-secondary btn-sm" type="button" disabled={busy} onClick={act(onFix)}>
            Ask agent to fix
          </button>
        </Callout>
      )}
      {openQuestions > 0 && (
        <Callout tone="warning" role="region" label="Open questions" title="Open questions">
          <p>{openQuestions === 1 ? '1 question of this run is still open.' : `${openQuestions} questions of this run are still open.`}</p>
          <p className="hint">Answer them before keeping the changes, or keep the changes without answers.</p>
          <RunQuestionsChip runId={review.runId} />
        </Callout>
      )}
      <section aria-label="Changed files">
        <h3>
          {review.files.length === 0 ? 'No files changed' : `${review.files.length} file${review.files.length === 1 ? '' : 's'} changed`}
        </h3>
        {review.files.map((file) => (
          <details key={file.path} open={review.files.length <= 3}>
            <summary>
              {CHANGE_LABEL[file.change]} <code>{file.path}</code>
            </summary>
            {file.patch ? <Patch patch={file.patch} /> : <p>No text diff available.</p>}
          </details>
        ))}
      </section>
      <div className="dialog-footer">
        <button className="btn btn-ghost" type="button" onClick={onClose}>
          Decide later
        </button>
        <button className="btn btn-danger" type="button" disabled={busy} onClick={act(onDiscard)}>
          Discard
        </button>
        {openQuestions > 0 && (
          <button className="btn btn-secondary" type="button" disabled={busy} onClick={act(() => onKeep({ withoutAnswers: true }))}>
            Keep without answers
          </button>
        )}
        <button className="btn btn-primary" type="button" disabled={busy || openQuestions > 0} onClick={act(() => onKeep({}))}>
          Keep
        </button>
      </div>
    </Dialog>
  );
}
