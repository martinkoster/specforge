// SPDX-License-Identifier: Apache-2.0
// Artifact editor: the rendered Markdown editable with the source one tab away (US-219, FR-183); atomic save with conflict handling (US-025, US-021);
// *Compare with baseline…* (US-096 AC-3); *History* with revision compare (US-106); a save of an approved artifact that
// adds new scope suggests a feature intent first (US-137, FR-114).
import { addedScope } from '@specforge/domain';
import { Dialog, StatusBadge } from '../components/index.js';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { CommandOutput } from '@specforge/ipc-contract';
import { ConflictDialog } from '../documents/ConflictDialog.js';
import { DiffView } from '../review/DiffView.js';
import { ArtifactHistory, type ArtifactHistoryProps } from './ArtifactHistory.js';
import { MarkdownDocumentEditor, type MarkdownDocumentController } from '../markdown/MarkdownDocumentEditor.js';
import type { RenderedEditor } from '../markdown/milkdown.js';
import { useSpecLayout } from './spec-layout-context.js';

type SaveResult = CommandOutput<'artifact.save'>;
type Conflict = Extract<SaveResult, { ok: false }>['conflict'];

export interface ArtifactEditorProps {
  path: string;
  initial: { content: string; hash: string };
  onSave(content: string, expectedHash: string | null): Promise<SaveResult>;
  /** Approval state of the artifact (US-026); the badge and *Approve* are shown when given. */
  approval?: 'draft' | 'approved';
  onApprove?(): Promise<void>;
  /** Jump target in the editor (US-029 AC-2). */
  focusLine?: { line: number; seq: number } | null;
  /** US-249 AC-3: opens with this text unsaved (a new ADR inserted into `initial.content`). */
  initialText?: string;
  /** US-242: reports unsaved changes (the area asks *Discard changes?* before opening another file). */
  onDirtyChange?(dirty: boolean): void;
  /** US-243: extra controls at the end of the editor header (the assistance toggle). */
  headerExtra?: ReactNode;
  /** Open quality findings (US-029 AC-4), shown as a header badge. */
  openFindings?: number;
  /** Notified on every edit (the AI panel works on the current content). */
  onContentChange?(content: string): void;
  /** Spec baselines to compare with (US-096), newest first; none = no comparison. */
  baselines?: readonly string[];
  /** The file at a baseline (null = it did not exist there). */
  onCompare?(tag: string): Promise<{ before: string | null; after: string | null }>;
  /** Revisions of the artifact and their content (US-106); *History* is shown when given. */
  history?: Pick<ArtifactHistoryProps, 'list' | 'compare'>;
  /** US-137: *Create feature* for a direct edit that adds new scope; the suggestion is shown only when given. */
  onCreateFeature?(addedText: string): void;
  /** Opens an element named in the front matter's properties bar (US-218). */
  onOpenElement?(id: string): void;
  /** The rendered editor once mounted (tests). */
  onRenderedReady?(editor: RenderedEditor): void;
}

export function ArtifactEditor({
  path,
  initial,
  onSave,
  approval,
  onApprove,
  focusLine = null,
  openFindings = 0,
  onContentChange,
  baselines = [],
  onCompare,
  history,
  onCreateFeature,
  onOpenElement,
  onRenderedReady,
  onDirtyChange,
  headerExtra,
  initialText,
}: ArtifactEditorProps) {
  const [showHistory, setShowHistory] = useState(false);
  const [compared, setCompared] = useState<{ tag: string; before: string } | null>(null);
  const layout = useSpecLayout();
  const [content, setContentState] = useState(initialText ?? initial.content);
  const setContent = (next: string) => {
    setContentState(next);
    onContentChange?.(next);
  };
  const [base, setBase] = useState(initial);
  const documentEditor = useRef<MarkdownDocumentController>(null);
  const [conflict, setConflict] = useState<Conflict | undefined>();
  const [status, setStatus] = useState<'clean' | 'dirty' | 'saving' | 'saved'>('clean');
  const [error, setError] = useState<string | undefined>();
  /** US-137: the text a save would add as new scope, while the suggestion is open. */
  const [newScope, setNewScope] = useState<string | null>(null);
  const dirty = content !== base.content;
  const reportDirty = useRef(onDirtyChange);
  reportDirty.current = onDirtyChange;
  useEffect(() => reportDirty.current?.(dirty), [dirty]);
  useEffect(() => () => reportDirty.current?.(false), []);

  /** Save as the user asked: an approved artifact that gains new scope asks first (AC-1); corrections save at once (AC-3). */
  const requestSave = (text = content): void => {
    const scope =
      approval === 'approved' && onCreateFeature ? addedScope(base.content, text, { mainIntent: path === layout.intentPath }) : null;
    if (scope) setNewScope(scope.added);
    else void save(base.hash, text);
  };

  const save = async (expectedHash: string | null, text = content): Promise<void> => {
    setStatus('saving');
    try {
      const result = await onSave(text, expectedHash);
      if (result.ok) {
        setBase({ content: text, hash: result.hash });
        setConflict(undefined);
        setStatus('saved');
      } else {
        setConflict(result.conflict);
        setStatus('dirty');
      }
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStatus('dirty');
    }
  };

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        // The rendered editor reports edits debounced: an edit just before Ctrl+S is applied first.
        const text = documentEditor.current?.flush() ?? content;
        if (text !== base.content && status !== 'saving' && newScope === null) requestSave(text);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className="artifact-editor">
      <div className="artifact-toolbar">
        <span className="path" title={path}>
          {layout.display(path)}
        </span>
        {approval && <StatusBadge status={approval} label={approval === 'approved' ? 'Approved' : 'Draft'} />}
        {approval === 'draft' && onApprove && (
          <button
            className="btn btn-primary"
            type="button"
            disabled={dirty}
            title={dirty ? 'Save your changes before approving.' : undefined}
            onClick={() => void onApprove().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))}
          >
            Approve
          </button>
        )}
        {openFindings > 0 && (
          <StatusBadge status="warning" label={openFindings === 1 ? '1 open finding' : `${openFindings} open findings`} />
        )}
        <button className="btn btn-secondary" type="button" disabled={!dirty || status === 'saving'} onClick={() => requestSave()}>
          Save
        </button>
        <span aria-live="polite">{dirty ? 'Unsaved changes' : status === 'saved' ? 'Saved' : ''}</span>
        {history && (
          <button className="btn btn-secondary" type="button" aria-pressed={showHistory} onClick={() => setShowHistory(!showHistory)}>
            History
          </button>
        )}
        {onCompare && baselines.length > 0 && (
          <select
            className="select"
            aria-label="Compare with baseline…"
            value=""
            onChange={(e) => {
              const tag = e.target.value;
              if (!tag) return;
              void onCompare(tag).then(
                (r) => setCompared({ tag, before: r.before ?? '' }),
                (err: unknown) => setError(err instanceof Error ? err.message : String(err)),
              );
            }}
          >
            <option value="">Compare with baseline…</option>
            {baselines.map((tag) => (
              <option key={tag} value={tag}>
                {tag}
              </option>
            ))}
          </select>
        )}
        {headerExtra}
      </div>
      {compared && (
        <section aria-label={`Compared with ${compared.tag}`} className="baseline-compare">
          <div className="artifact-toolbar">
            <span>
              Changes since {compared.tag} (left: {compared.tag}, right: current content)
            </span>
            <button className="btn btn-ghost btn-sm" type="button" onClick={() => setCompared(null)}>
              Close comparison
            </button>
          </div>
          <DiffView before={compared.before} after={content} mode="unified" label={`${path} since ${compared.tag}`} />
        </section>
      )}
      {history && showHistory && (
        <ArtifactHistory
          path={path}
          refreshKey={base.hash}
          list={history.list}
          compare={history.compare}
          onClose={() => setShowHistory(false)}
        />
      )}
      {error && <p role="alert">{error}</p>}
      <div className="artifact-document">
        <MarkdownDocumentEditor
          value={content}
          onChange={setContent}
          controller={documentEditor}
          label={`Edit ${path}`}
          path={path}
          focusLine={focusLine}
          {...(onOpenElement ? { onOpenElement } : {})}
          {...(onRenderedReady ? { onRenderedReady } : {})}
        />
      </div>
      {newScope !== null && (
        <Dialog
          role="alertdialog"
          title="This adds new scope — create a feature intent?"
          description="New requirements or sections usually belong in a feature intent, so their impact is analysed first. You can still save the edit directly."
          onClose={() => setNewScope(null)}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setNewScope(null)}>
                Cancel
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setNewScope(null);
                  void save(base.hash);
                }}
              >
                Save anyway
              </button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  const added = newScope;
                  setNewScope(null);
                  onCreateFeature?.(added);
                }}
              >
                Create feature
              </button>
            </>
          }
        >
          <pre className="new-scope-text">{newScope}</pre>
        </Dialog>
      )}
      {conflict && (
        <ConflictDialog
          path={path}
          diff={conflict.diff}
          onResolve={(resolution) => {
            if (resolution === 'keep-mine') {
              void save(conflict.theirsHash);
              return;
            }
            setBase({ content: conflict.theirs, hash: conflict.theirsHash });
            setContent(conflict.theirs);
            setConflict(undefined);
            setStatus('clean');
          }}
        />
      )}
    </div>
  );
}
