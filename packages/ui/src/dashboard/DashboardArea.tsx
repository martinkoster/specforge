// SPDX-License-Identifier: Apache-2.0
// Project dashboard (US-061, UC-034, UF-12): phase stepper, next step with action, story statistics and progress,
// runs, pending decisions, recent activity, artifacts per phase, epics and the Kanban link; ＋ Add feature and the
// feature wizard drafts (US-082, UF-12).
import { UsageWidget } from './UsageWidget.js';
import { IdeaInbox } from '../features/IdeaInbox.js';
import { SpecHistory } from '../features/SpecHistory.js';
import { EmptyState, Menu, PageHeader, Skeleton, StatusBadge } from '../components/index.js';
import { lazy, Suspense, useEffect, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { COLUMN_LABELS } from '../board/types.js';
import { PhaseStepper, type GuidedPhase, type PhaseStatus } from '../shell/PhaseStepper.js';
import { useSpecLayout } from '../specs/spec-layout-context.js';
import type { SetupTarget } from './SetupChecklist.js';
import { FocusZone } from './FocusZone.js';
import { markFirstScreen } from '../splash.js';
import { ChatCard, type ChatTarget } from './ChatCard.js';
import type { DecisionsRequest } from './DecisionsCard.js';
// US-250: a chunk of its own (the start chunk stays within the US-147 budget).
const DecisionsCard = lazy(() => import('./DecisionsCard.js').then((m) => ({ default: m.DecisionsCard })));

type Dashboard = QueryOutput<'dashboard.get'>;
type NextStep = NonNullable<QueryOutput<'shell.state'>['nextStep']>;
type Feature = QueryOutput<'features.list'>[number];

const PHASE_LABEL = { intent: 'Intent', requirements: 'Requirements', design: 'Design', stories: 'User stories' } as const;
const KANBAN_HINT = 'No user stories yet — generate or write stories first';
/** User Timing mark: the project screen shows its data for the first time (NFR-003). */
export const INTERACTIVE_MARK = 'specforge:project-interactive';

export interface DashboardAreaProps {
  session: CoreSession;
  projectId: string;
  nextStep: NextStep | null;
  phases: PhaseStatus | null;
  onNextStep(target: NextStep['target']): void;
  onOpenArtifact(path: string): void;
  onOpenEpic(epicId: string): void;
  onOpenKanban(): void;
  onOpenPending(): void;
  onOpenPhase(phase: GuidedPhase): void;
  /** US-129 AC-1: resumes the open intent workshop. */
  onResumeWorkshop?(): void;
  /** US-132: follows a setup checklist link; without it the checklist card is not shown. */
  onSetupItem?(target: SetupTarget): void;
  /** Re-read when the project state changes (US-060 AC-3). */
  refreshKey?: unknown;
  /** Limited mode disables the chat input (US-062 AC-4). */
  aiDisabledReason?: string | null;
  /** US-082 AC-1: features are added once the main intent is approved. */
  intentApproved?: boolean;
  /** Opens the feature wizard: a new feature (null) or a stored draft. */
  onAddFeature?(resumeId: string | null): void;
  /** *Capture idea* from the Add feature menu (US-095 AC-1). */
  onCaptureIdea?(): void;
  /** US-142: *View plan* in the stories widget opens the implementation plan. */
  onOpenPlan?(): void;
  /** US-140: the chat card opens the Chat area (latest thread or a new question). */
  onOpenChat?(target: ChatTarget): void;
  /** *Create baseline* from the spec history (US-096 AC-1/AC-3). */
  onCreateBaseline?(): void;
  /** *Turn into feature* from the idea inbox (US-095 AC-3). */
  onTurnIdeaIntoFeature?(idea: QueryOutput<'ideas.list'>['ideas'][number]): void;
  /** *Edit specs directly* (Specifications area). */
  onEditSpecs?(): void;
  /** Opens a feature page (US-084). */
  onOpenFeature?(featureId: string): void;
  /** US-250: the decision register (at an ADR) or the decision review; without it the card is not shown. */
  onOpenDecisions?(request: DecisionsRequest): void;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const FEATURE_STATUS: Record<Feature['status'], string> = {
  draft: 'Draft',
  approved: 'Approved',
  in_delivery: 'In delivery',
  done: 'Done',
  withdrawn: 'Withdrawn',
};
const FEATURE_PHASE: Record<Feature['current'], string> = {
  intent: 'Feature intent',
  impact: 'Impact',
  requirements: 'Requirements (delta)',
  design: 'Design (delta)',
  stories: 'Epic & stories',
  kanban: 'Kanban',
  epic_review: 'Epic review',
};

/** Active features widget (US-085, UF-12 1b): mini stepper, story progress and next step per feature. */
function ActiveFeatures({ features, onOpen }: { features: readonly Feature[]; onOpen(featureId: string): void }) {
  const active = features.filter((f) => f.status !== 'done' && f.status !== 'withdrawn');
  const done = features.filter((f) => f.status === 'done');
  return (
    <section aria-label="Active features" className="dashboard-widget active-features">
      <header className="widget-header">
        <h2>Active features</h2>
      </header>
      {active.length === 0 && done.length === 0 && <EmptyState compact title="No active features yet." />}
      {active.length > 0 && (
        <ul className="feature-list">
          {active.map((f) => (
            <li key={f.id} aria-label={`${f.id} ${f.title}`} className="feature-card">
              <button className="link" type="button" aria-label={`Open ${f.id} ${f.title}`} onClick={() => onOpen(f.id)}>
                {f.id} {f.title}
              </button>{' '}
              <StatusBadge status={f.status} label={FEATURE_STATUS[f.status]} />
              <ol aria-label={`${f.id} phases`} className="mini-stepper">
                {f.phases.map((p) => (
                  <li
                    key={p.phase}
                    aria-current={p.phase === f.current ? 'step' : undefined}
                    className={p.state === 'approved' ? 'mini-step mini-step-done' : 'mini-step'}
                    title={`${FEATURE_PHASE[p.phase]} · ${p.state.replace(/_/g, ' ')}`}
                  >
                    {FEATURE_PHASE[p.phase]}
                  </li>
                ))}
              </ol>
              <p className="feature-card-meta">
                {f.progress.total > 0 ? `${f.progress.done} of ${plural(f.progress.total, 'story', 'stories')} done` : 'No stories yet'}
                {f.nextStep ? ` · Next: ${f.nextStep}` : ''}
              </p>
            </li>
          ))}
        </ul>
      )}
      {done.length > 0 && (
        <details>
          <summary>Done features ({done.length})</summary>
          <ul className="feature-list">
            {done.map((f) => (
              <li key={f.id}>
                <button className="link" type="button" onClick={() => onOpen(f.id)}>
                  {f.id} {f.title}
                  {f.baseline ? ` · ${f.baseline}` : ''}
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

export function DashboardArea({
  session,
  projectId,
  nextStep,
  phases,
  onNextStep,
  onOpenArtifact,
  onOpenEpic,
  onOpenKanban,
  onOpenPending,
  onOpenPhase,
  refreshKey,
  aiDisabledReason = null,
  intentApproved = false,
  onAddFeature,
  onEditSpecs,
  onOpenFeature,
  onOpenDecisions,
  onCaptureIdea,
  onTurnIdeaIntoFeature,
  onCreateBaseline,
  onResumeWorkshop,
  onSetupItem,
  onOpenChat,
  onOpenPlan,
}: DashboardAreaProps) {
  const layout = useSpecLayout();
  const [data, setData] = useState<Dashboard | null>(null);
  const [drafts, setDrafts] = useState<QueryOutput<'features.wizard.drafts'>>([]);
  const [features, setFeatures] = useState<QueryOutput<'features.list'>>([]);
  const [featuresLoaded, setFeaturesLoaded] = useState(false);
  const [workshop, setWorkshop] = useState<QueryOutput<'workshop.current'>>(null);

  useEffect(() => {
    if (!onResumeWorkshop) return;
    void session
      .client()
      .query('workshop.current', { projectId })
      .then(setWorkshop, () => setWorkshop(null));
  }, [session, projectId, refreshKey, onResumeWorkshop]);

  useEffect(() => {
    if (!onOpenFeature) return;
    void session
      .client()
      .query('features.list', { projectId })
      .then(setFeatures, () => setFeatures([]))
      .finally(() => setFeaturesLoaded(true));
  }, [session, projectId, refreshKey, onOpenFeature]);

  useEffect(() => {
    if (!onAddFeature) return;
    void session
      .client()
      .query('features.wizard.drafts', { projectId })
      .then(setDrafts, () => setDrafts([]));
  }, [session, projectId, refreshKey, onAddFeature]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void session
      .client()
      .query('dashboard.get', { projectId })
      .then(setData, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [session, projectId, refreshKey]);

  // NFR-003: startup time to the interactive project screen (User Timing, measured by the e2e suite).
  const shown = data !== null;
  useEffect(() => {
    if (shown && performance.getEntriesByName(INTERACTIVE_MARK).length === 0) performance.mark(INTERACTIVE_MARK);
  }, [shown]);
  // US-143 AC-5: the project screen is the first screen; the splash fades into it (also when loading failed).
  useEffect(() => {
    if (shown || error !== null) markFirstScreen();
  }, [shown, error]);

  return (
    <div className="dashboard">
      <PageHeader
        title="Dashboard"
        {...(onAddFeature
          ? {
              actions: intentApproved ? (
                <span className="add-feature">
                  <button className="btn btn-primary" type="button" onClick={() => onAddFeature(null)}>
                    ＋ Add feature
                  </button>
                  <Menu
                    label="More ways to add a feature"
                    trigger="▾"
                    items={[
                      { label: 'Add feature', onSelect: () => onAddFeature(null) },
                      ...(onCaptureIdea ? [{ label: 'Capture idea', onSelect: onCaptureIdea }] : []),
                      ...(onEditSpecs ? [{ label: 'Edit specs directly', onSelect: onEditSpecs }] : []),
                    ]}
                  />
                </span>
              ) : (
                <button className="btn btn-secondary" type="button" onClick={() => onOpenPhase('intent')}>
                  Approve the main intent to add features
                </button>
              ),
            }
          : {})}
      />
      {error && <p role="alert">{error}</p>}
      {phases && <PhaseStepper status={phases} current={null} onOpen={onOpenPhase} />}
      {/* US-141: the next step and everything waiting for the user in one place. */}
      <FocusZone
        session={session}
        projectId={projectId}
        nextStep={nextStep}
        onNextStep={onNextStep}
        pendingDecisions={data ? data.pendingDecisions : null}
        onOpenPending={onOpenPending}
        workshop={workshop}
        {...(onResumeWorkshop ? { onResumeWorkshop } : {})}
        drafts={drafts}
        {...(onAddFeature ? { onResumeDraft: (id: string) => onAddFeature(id) } : {})}
        {...(onSetupItem ? { onSetupItem } : {})}
        refreshKey={data ?? refreshKey}
      />
      {/* US-142: progress (≈ 2/3) and context (≈ 1/3), then artifacts and activity. Widgets that load their own data
          appear at once; the ones fed by the dashboard query wait for it. */}
      <div className="dashboard-columns">
        <div role="group" aria-label="Progress" className="dashboard-column">
          {!data && !error && <Skeleton label="Loading the dashboard" lines={5} />}
          {data && (
            <section aria-label="Stories" className="dashboard-widget">
              <header className="widget-header">
                <h2>Stories</h2>
              </header>
              {data.progress.total === 0 ? (
                <EmptyState compact title="No stories yet" />
              ) : (
                <>
                  <ul className="stat-list">
                    {(Object.keys(COLUMN_LABELS) as (keyof typeof COLUMN_LABELS)[]).map((status) => (
                      <li key={status}>
                        <StatusBadge status={status} label={COLUMN_LABELS[status]} />{' '}
                        <span className="stat-value">{data.storyCounts[status] ?? 0}</span>
                      </li>
                    ))}
                  </ul>
                  <progress value={data.progress.done} max={Math.max(data.progress.total, 1)} aria-label="Story progress" />
                  <p className="hint">
                    {data.progress.done} of {data.progress.total} done
                  </p>
                </>
              )}
              <footer className="widget-footer">
                <button
                  className="btn btn-secondary"
                  type="button"
                  disabled={!data.kanbanEnabled}
                  title={data.kanbanEnabled ? undefined : KANBAN_HINT}
                  onClick={onOpenKanban}
                >
                  Open Kanban
                </button>
                {onOpenPlan && data.kanbanEnabled && (
                  <button className="btn btn-ghost" type="button" onClick={onOpenPlan}>
                    View plan
                  </button>
                )}
                {!data.kanbanEnabled && (
                  <button className="btn btn-secondary" type="button" onClick={() => onOpenPhase('stories')}>
                    Go to User stories
                  </button>
                )}
              </footer>
            </section>
          )}
          {onOpenFeature && featuresLoaded && <ActiveFeatures features={features} onOpen={onOpenFeature} />}
          {data && (
            <>
              <section aria-label="Epics" className="dashboard-widget">
                <header className="widget-header">
                  <h2>Epics</h2>
                </header>
                {data.epics.length === 0 ? (
                  <EmptyState compact title="No epics yet." />
                ) : (
                  <ul>
                    {data.epics.map((e) => (
                      <li key={e.epicId}>
                        <button type="button" className="link" onClick={() => onOpenEpic(e.epicId)}>
                          {e.epicId} {e.title} · {e.status.replaceAll('_', ' ')} · {e.progress.done}/{e.progress.total}
                        </button>
                        <progress
                          value={e.progress.doneWeight}
                          max={Math.max(e.progress.totalWeight, 1)}
                          aria-label={`Progress of ${e.epicId}`}
                        />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section aria-label="Runs" className="dashboard-widget">
                <header className="widget-header">
                  <h2>Runs</h2>
                </header>
                <p className="run-summary">
                  {data.runs.active} running · {data.runs.queued} queued
                  {data.unmerged > 0 ? ` · ${plural(data.unmerged, 'approved branch', 'approved branches')} to merge` : ''}
                </p>
              </section>
            </>
          )}
        </div>
        <div role="group" aria-label="Context" className="dashboard-column">
          {onOpenChat && <ChatCard session={session} projectId={projectId} aiDisabledReason={aiDisabledReason} onOpenChat={onOpenChat} />}
          {onTurnIdeaIntoFeature && intentApproved && (
            <IdeaInbox
              session={session}
              projectId={projectId}
              features={features.filter((f) => f.status !== 'done' && f.status !== 'withdrawn').map((f) => ({ id: f.id, title: f.title }))}
              onTurnIntoFeature={onTurnIdeaIntoFeature}
              refreshKey={refreshKey}
            />
          )}
          {onOpenDecisions && data?.decisions && (
            <Suspense fallback={null}>
              <DecisionsCard summary={data.decisions} onOpen={onOpenDecisions} />
            </Suspense>
          )}
          <UsageWidget session={session} projectId={projectId} refreshKey={data} />
          {onCreateBaseline && intentApproved && (
            <SpecHistory session={session} projectId={projectId} onCreate={onCreateBaseline} refreshKey={refreshKey} />
          )}
        </div>
      </div>
      {data && (
        <div role="group" aria-label="Artifacts and activity" className="dashboard-bottom">
          <section aria-label="Artifacts" className="dashboard-widget">
            <header className="widget-header">
              <h2>Artifacts</h2>
            </header>
            {data.artifacts.map((group) => (
              <div key={group.phase}>
                <h3>{PHASE_LABEL[group.phase]}</h3>
                {group.items.length === 0 ? (
                  <p className="hint">None yet</p>
                ) : (
                  <ul>
                    {group.items.map((a) => (
                      <li key={a.path}>
                        <button type="button" className="link" onClick={() => onOpenArtifact(a.path)}>
                          {layout.display(a.path)} — {a.approval === 'approved' ? 'Approved' : 'Draft'}
                          {a.impacted ? ' · potentially impacted' : ''}
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </section>
          <section aria-label="Recent activity" className="dashboard-widget">
            <header className="widget-header">
              <h2>Recent activity</h2>
            </header>
            {data.activity.length === 0 ? (
              <EmptyState compact title="No runs yet." />
            ) : (
              <ul>
                {data.activity.map((a) => (
                  <li key={`${a.runId ?? a.featureId}:${a.at}:${a.label}`}>
                    <time dateTime={a.at}>{a.at.slice(0, 16).replace('T', ' ')}</time> {a.label}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
