// SPDX-License-Identifier: Apache-2.0
// Intent area (US-028, UC-004/UC-005): template for new projects, Markdown editor with approval, AI quality check and
// refinement, the clarification dialogue and the codebase analysis of adopted projects (US-080).
// Release 3: *Write intent myself* or *Develop with AI* — the intent workshop (US-128, UF-20), resumable while open.
import { useBaselines } from '../specs/use-baselines.js';
import { PageHeader, Skeleton } from '../components/index.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CoreSession } from '../core/core-session.js';
import { ArtifactAiPanel, headingLine } from '../specs/ArtifactAiPanel.js';
import { ArtifactEditor } from '../specs/ArtifactEditor.js';
import { useSpecLayout } from '../specs/spec-layout-context.js';
import { AnalyzePanel } from './AnalyzePanel.js';
import { ClarificationPanel } from './ClarificationPanel.js';
import { IntentWorkshop } from './IntentWorkshop.js';

export interface IntentAreaProps {
  session: CoreSession;
  projectId: string;
  aiDisabledReason?: string | null;
  /** US-082 AC-1: opens the feature wizard once the main intent is approved. */
  onAddFeature?(): void;
  /** US-128 AC-4: *Back to dashboard* from the workshop summary. */
  onDashboard?(): void;
  /** US-129: open the current workshop session right away (Resume from the dashboard). */
  resumeWorkshop?: boolean;
  onResumed?(): void;
}

export function IntentArea({
  session,
  projectId,
  aiDisabledReason = null,
  onAddFeature,
  onDashboard,
  resumeWorkshop = false,
  onResumed,
}: IntentAreaProps) {
  // US-078: the intent lives below the project's specification root.
  const INTENT_PATH = useSpecLayout().intentPath;
  const [doc, setDoc] = useState<{ content: string; hash: string } | null | undefined>(undefined);
  const [approval, setApproval] = useState<'draft' | 'approved'>('draft');
  const [content, setContent] = useState('');
  const [focus, setFocus] = useState<{ line: number; seq: number } | null>(null);
  const [openFindings, setOpenFindings] = useState(0);
  const baselines = useBaselines(session, projectId);
  const [error, setError] = useState<string | null>(null);
  const [workshop, setWorkshop] = useState<{ id: string; covered: number; total: number } | null>(null);
  const [workshopOpen, setWorkshopOpen] = useState<string | null>(null);
  const resumed = useRef(onResumed);
  resumed.current = onResumed;

  const load = useCallback(async () => {
    const client = session.client();
    const current = await client.query('workshop.current', { projectId }).catch(() => null);
    if (current && resumeWorkshop) {
      setWorkshopOpen(current.session.id);
      resumed.current?.();
    }
    setWorkshop(
      current
        ? {
            id: current.session.id,
            covered: current.session.keyPoints.filter((k) => k.coverage === 'covered').length,
            total: current.session.keyPoints.length,
          }
        : null,
    );
    const file = await client.query('artifact.read', { projectId, path: INTENT_PATH }).catch(() => null);
    setDoc(file);
    setContent(file?.content ?? '');
    const groups = await client.query('artifacts.list', { projectId }).catch(() => []);
    setApproval(groups.flatMap((g) => g.artifacts).find((a) => a.path === INTENT_PATH)?.approval ?? 'draft');
  }, [session, projectId, INTENT_PATH, resumeWorkshop]);

  useEffect(() => {
    void load();
  }, [load]);

  const developWithAi = async () => {
    if (workshop) return setWorkshopOpen(workshop.id);
    const started = await session.client().command('workshop.start', { projectId });
    if (started.ok) setWorkshopOpen(started.session.id);
    else setError(started.reason);
  };

  if (doc === undefined) return <Skeleton label="Loading the intent" lines={6} />;
  if (workshopOpen) {
    return (
      <IntentWorkshop
        session={session}
        projectId={projectId}
        sessionId={workshopOpen}
        onClose={() => {
          setWorkshopOpen(null);
          void load();
        }}
        {...(onDashboard ? { onDashboard } : {})}
      />
    );
  }
  const workshopButton = aiDisabledReason ? null : (
    <button
      className="btn btn-secondary"
      type="button"
      onClick={() => void developWithAi().catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))}
    >
      {workshop ? `Resume workshop (${workshop.covered}/${workshop.total} key points)` : 'Develop with AI'}
    </button>
  );
  const actions = (
    <>
      {approval !== 'approved' && doc !== null && workshopButton}
      {approval === 'approved' && onAddFeature && (
        <button className="btn btn-primary" type="button" onClick={onAddFeature}>
          ＋ Add feature
        </button>
      )}
    </>
  );
  return (
    <div className="intent-area">
      <PageHeader title="Intent" description="What to build and why — the source of every specification." actions={actions} />
      {error && <p role="alert">{error}</p>}
      {approval !== 'approved' && (
        <AnalyzePanel session={session} projectId={projectId} aiDisabledReason={aiDisabledReason} onChanged={() => void load()} />
      )}
      {doc === null ? (
        <section aria-label="No intent yet" className="intent-start">
          <p>This project has no intent yet. Describe what should be built and why.</p>
          <div className="intent-start-options">
            <div className="intent-start-option">
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() =>
                  void session
                    .client()
                    .command('intent.create', { projectId })
                    .then(load)
                    .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
                }
              >
                Write intent myself
              </button>
              <p className="field-hint">Start from the template in the editor.</p>
            </div>
            {workshopButton && (
              <div className="intent-start-option">
                {workshopButton}
                <p className="field-hint">Brainstorm the key points with the AI; you keep the final say.</p>
              </div>
            )}
          </div>
        </section>
      ) : (
        <div className="intent-layout">
          <ArtifactEditor
            key={doc.hash}
            path={INTENT_PATH}
            initial={doc}
            baselines={baselines.tags}
            onCompare={baselines.compare(INTENT_PATH)}
            history={{
              list: () => session.client().query('artifact.history', { projectId, path: INTENT_PATH }),
              compare: (before, after) => session.client().query('artifact.compare', { projectId, path: INTENT_PATH, before, after }),
            }}
            approval={approval}
            focusLine={focus}
            openFindings={openFindings}
            onContentChange={setContent}
            onApprove={async () => {
              await session.client().command('artifact.approve', { projectId, path: INTENT_PATH });
              await load();
            }}
            onSave={async (next, expectedHash) => {
              const result = await session.client().command('artifact.save', { projectId, path: INTENT_PATH, content: next, expectedHash });
              if (result.ok) setApproval('draft');
              return result;
            }}
          />
          <div className="intent-side">
            <ClarificationPanel
              session={session}
              projectId={projectId}
              path={INTENT_PATH}
              aiDisabledReason={aiDisabledReason}
              onChanged={() => void load()}
            />
            <ArtifactAiPanel
              session={session}
              projectId={projectId}
              path={INTENT_PATH}
              content={content}
              aiDisabledReason={aiDisabledReason}
              onOpenCount={setOpenFindings}
              onJump={(elementId) => {
                const line = headingLine(content, elementId);
                if (line !== null) setFocus((f) => ({ line, seq: (f?.seq ?? 0) + 1 }));
              }}
              onChanged={() => void load()}
            />
          </div>
        </div>
      )}
    </div>
  );
}
