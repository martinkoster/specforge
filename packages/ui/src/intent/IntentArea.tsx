// SPDX-License-Identifier: Apache-2.0
// Intent area (US-028, UC-004/UC-005): template for new projects, Markdown editor with approval, AI quality check and
// refinement, the clarification dialogue and the codebase analysis of adopted projects (US-080).
// Release 3: *Write intent myself* or *Develop with AI* — the intent workshop (US-128, UF-20), resumable while open.
import { useBaselines } from '../specs/use-baselines.js';
import { FilePen, ListChecks, MessagesSquare, Sparkles } from 'lucide-react';
import { PageHeader, Skeleton, StartCard } from '../components/index.js';
// Imported directly (not through the barrel): keeps them out of the start chunk (US-147).
import { AssistColumn, AssistToggle, useAssistPanel } from '../components/AssistRail.js';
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
  /** US-137: *Create feature* for a direct edit of the approved intent that adds new scope (pre-filled wizard). */
  onCreateFeature?(addedText: string): void;
  /** US-128 AC-4: *Back to dashboard* from the workshop summary. */
  onDashboard?(): void;
  /** US-129: open the current workshop session right away (Resume from the dashboard). */
  resumeWorkshop?: boolean;
  onResumed?(): void;
  /** US-251: scrolls the intent to this element (*Go to element*). */
  focusElement?: { id: string; line: number | null } | null;
  onFocusShown?(): void;
}

export function IntentArea({
  session,
  projectId,
  aiDisabledReason = null,
  onAddFeature,
  onCreateFeature,
  onDashboard,
  resumeWorkshop = false,
  onResumed,
  focusElement = null,
  onFocusShown,
}: IntentAreaProps) {
  /** US-243: the assistance panel (collapsed to a rail by default, per user). */
  const assist = useAssistPanel();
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

  // US-251: once the intent is loaded, scroll to the requested element.
  const focusShown = useRef(onFocusShown);
  focusShown.current = onFocusShown;
  useEffect(() => {
    if (!focusElement || !doc) return;
    const line = focusElement.line ?? headingLine(doc.content, focusElement.id);
    if (line !== null) setFocus((f) => ({ line, seq: (f?.seq ?? 0) + 1 }));
    focusShown.current?.();
  }, [focusElement, doc]);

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
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));
  const workshopLabel = workshop ? `Resume workshop (${workshop.covered}/${workshop.total} key points)` : 'Develop with AI';
  // US-131 AC-2: in limited mode the workshop is shown disabled with the capability explanation.
  const workshopButton = (
    <button
      className="btn btn-secondary"
      type="button"
      disabled={aiDisabledReason !== null}
      title={aiDisabledReason ?? undefined}
      onClick={() => void developWithAi().catch(fail)}
    >
      {workshopLabel}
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
          <div className="start-cards intent-start-options">
            <StartCard
              id="intent-write"
              icon={FilePen}
              title="Write intent myself"
              text="Start from the template in the editor."
              onClick={() => void session.client().command('intent.create', { projectId }).then(load).catch(fail)}
            />
            <StartCard
              id="intent-workshop"
              icon={Sparkles}
              title={workshopLabel}
              text="Brainstorm the key points with the AI; you keep the final say."
              onClick={() => void developWithAi().catch(fail)}
              disabledReason={aiDisabledReason}
            />
          </div>
          {aiDisabledReason && (
            <p role="note" className="field-hint">
              {aiDisabledReason}
            </p>
          )}
        </section>
      ) : (
        <div className={assist.open ? 'intent-layout assist-open' : 'intent-layout'}>
          <ArtifactEditor
            headerExtra={<AssistToggle state={assist} />}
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
            {...(onCreateFeature ? { onCreateFeature } : {})}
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
          <AssistColumn
            state={assist}
            items={[
              { id: 'clarify', label: 'Clarify with AI', icon: MessagesSquare },
              { id: 'quality', label: 'Quality check', icon: ListChecks, count: openFindings },
              { id: 'refine', label: 'Refine with AI', icon: Sparkles },
            ]}
          >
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
              onActivity={(section) => assist.openAt(section)}
            />
          </AssistColumn>
        </div>
      )}
    </div>
  );
}
