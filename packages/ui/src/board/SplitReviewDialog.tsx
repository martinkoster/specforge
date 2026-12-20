// SPDX-License-Identifier: Apache-2.0
// Review of a split proposal (US-210 AC-2, FR-180, UF-29 step 7): the proposed parts with size, acceptance criteria and
// dependencies among them, the change to the original (*superseded by*) and the dependents that will depend on all
// parts. *Keep* writes everything in one change; *Discard* changes nothing.
import { useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Callout, Dialog, StatusBadge } from '../components/index.js';
import { MarkdownPreview } from '../specs/MarkdownPreview.js';

export type SplitProposalView = NonNullable<QueryOutput<'specs.splitProposal'>>;

export interface SplitReviewDialogProps {
  storyId: string;
  proposal: SplitProposalView;
  onKeep(): Promise<void>;
  onDiscard(): Promise<void>;
  onClose(): void;
}

export function SplitReviewDialog({ storyId, proposal, onKeep, onDiscard, onClose }: SplitReviewDialogProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
  const open = proposal.state === 'open';
  const title = open ? `Split ${storyId} into ${proposal.parts.length} stories` : `Split ${storyId}`;
  return (
    <Dialog
      title={title}
      onClose={onClose}
      busy={busy}
      className="split-review"
      footer={
        <>
          <button className="btn btn-ghost" type="button" onClick={onClose}>
            Decide later
          </button>
          <button className="btn btn-danger" type="button" disabled={busy} onClick={act(onDiscard)}>
            Discard
          </button>
          {open && (
            <button className="btn btn-primary" type="button" disabled={busy} onClick={act(onKeep)}>
              Keep
            </button>
          )}
        </>
      }
    >
      {error && <p role="alert">{error}</p>}
      {!open && (
        <Callout tone="danger" title={proposal.state === 'cancelled' ? 'The split was cancelled' : 'The split failed'}>
          <p>{proposal.reason ?? 'No proposal.'}</p>
        </Callout>
      )}
      {open && (
        <>
          <div className="split-parts">
            {proposal.parts.map((part, i) => (
              <article key={i} className="split-part" aria-labelledby={`split-part-${i}`}>
                <h3 id={`split-part-${i}`} className="split-part-title">
                  Part {i + 1}: {part.title}
                </h3>
                <p className="split-part-meta">
                  <StatusBadge status="size" tone="neutral" label={`Size ${part.size}`} />
                  {part.dependsOn.length > 0 && <span>Depends on {part.dependsOn.map((n) => `part ${n}`).join(', ')}</span>}
                </p>
                <MarkdownPreview markdown={part.body} />
              </article>
            ))}
          </div>
          <Callout tone="info" title="Changes on Keep">
            <ul>
              <li>Each part becomes a Draft story in Backlog with the next free id.</li>
              <li>{storyId} will be marked as superseded by the new stories.</li>
              {proposal.dependents.length > 0 && <li>{proposal.dependents.join(', ')} will depend on all parts.</li>}
            </ul>
          </Callout>
        </>
      )}
    </Dialog>
  );
}
