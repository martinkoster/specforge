// SPDX-License-Identifier: Apache-2.0
// Kanban area: the open project's board (or dependency graph) from the core; moves, Re-check and dependency edits
// (US-038, US-041, US-043, US-040).
import type { DecisionTarget } from './StoryDetailsTab.js';
import { Skeleton } from '../components/index.js';
import { useCallback, useEffect, useState } from 'react';
import type { CoreSession } from '../core/core-session.js';
import { DependencyGraph } from './DependencyGraph.js';
import { KanbanBoard, canGroup, type BoardData } from './KanbanBoard.js';
import { PlanView } from './PlanView.js';
import { StartStoriesDialog, type StartPreview } from './StartStoriesDialog.js';
import { EpicReviewDialog } from './EpicReviewDialog.js';
import { ReviewPanel } from '../review/ReviewPanel.js';
import { StageTimeline } from '../review/StageTimeline.js';
import { RejectedBranches } from '../review/RejectedBranches.js';
import { RunRecoveryDialog } from './RunRecoveryDialog.js';
import { ClearBlockedDialog } from './ClearBlockedDialog.js';
import { RunBaseNotice } from './RunBaseNotice.js';
import { StaleBlockersDialog } from './StaleBlockersDialog.js';
import type { CommandInput, CommandOutput } from '@specforge/ipc-contract';
import { TracePanel, type TraceNode } from '../specs/TracePanel.js';

export interface KanbanAreaProps {
  session: CoreSession;
  projectId: string;
  /** Called after a successful change (shell run indicator, story counts). */
  onChanged(): void;
  /** Why stories cannot be started (US-013), or null. */
  aiDisabledReason?: string | null;
  /** Board filtered to this epic (from the dashboard, US-061). */
  initialEpicFilter?: string | null;
  /** US-174 AC-3: open this story's drawer (a link from a pipeline refusal). */
  initialStory?: string | null;
  onStoryShown?(): void;
  /** US-142: *View plan* on the dashboard opens the board on the implementation plan. */
  initialView?: 'board' | 'graph' | 'plan';
  /** Epic review opened from the pending decisions (US-104). */
  initialReviewEpic?: string | null;
  onReviewEpicClosed?(): void;
  /** Opens an artifact from the trace of a story (US-034). */
  onOpenArtifact?(path: string): void;
  /** US-252: opens a decision (ADR / intent decision) at its heading. */
  onOpenElement?(target: DecisionTarget): void;
  /** Opens the feature wizard pre-filled (rework story, new scope from a section edit). */
  onCreateFeature?(text: string): void;
  /** US-211: *Ask in chat* — a new chat thread with the story attached. */
  onAskInChat?(story: { storyId: string; title: string; path: string }): void;
  /** Opens the pending decisions from the story drawer. */
  onOpenPending?(): void;
  /** Changes when the shell state is re-read (runs, decisions, transitions): the board is re-read too. */
  refreshKey?: unknown;
}

const groupedKey = (projectId: string) => `specforge.board.stageView.${projectId}`;
function readGrouped(projectId: string): boolean {
  try {
    return localStorage.getItem(groupedKey(projectId)) === 'grouped';
  } catch {
    return false;
  }
}

export function KanbanArea({
  session,
  projectId,
  onChanged,
  aiDisabledReason = null,
  initialEpicFilter = null,
  initialStory = null,
  onStoryShown,
  initialView = 'board',
  initialReviewEpic = null,
  onReviewEpicClosed,
  onOpenArtifact,
  onOpenElement,
  onCreateFeature,
  onAskInChat,
  onOpenPending,
  refreshKey,
}: KanbanAreaProps) {
  const [board, setBoard] = useState<BoardData | undefined>();
  const [view, setView] = useState<'board' | 'graph' | 'plan'>(initialView);
  /** US-102: the *Start epic* confirmation. */
  const [starting, setStarting] = useState<{ epicId: string; preview: StartPreview } | null>(null);
  const [startNotice, setStartNotice] = useState<string | null>(null);
  /** US-104: the epic under review. */
  const [reviewing, setReviewing] = useState<string | null>(initialReviewEpic);
  useEffect(() => {
    if (initialReviewEpic) setReviewing(initialReviewEpic);
  }, [initialReviewEpic]);
  /** US-039: board by epic (default when epics exist) or flat. */
  const [layout, setLayout] = useState<'epic' | 'flat' | null>(null);
  /** US-169 AC-2: Stages / Grouped for long pipelines, remembered per project. */
  const [grouped, setGrouped] = useState(() => readGrouped(projectId));
  useEffect(() => setGrouped(readGrouped(projectId)), [projectId]);
  const chooseGrouped = (value: boolean) => {
    setGrouped(value);
    try {
      localStorage.setItem(groupedKey(projectId), value ? 'grouped' : 'stages');
    } catch {
      // Storage unavailable: the choice holds for this visit only.
    }
  };
  const [error, setError] = useState<string | undefined>();
  const [recovering, setRecovering] = useState<string | null>(null);
  // US-187 / US-192: the open *Clear blocked* question (blocker section and/or *Then*).
  const [clearing, setClearing] = useState<{
    storyId: string;
    section: { heading: string; text: string } | null;
    askThen: { backlog: string; ready: string } | null;
    resolve(outcome: CommandOutput<'stories.clearBlocked'>): void;
  } | null>(null);
  // US-201 (FR-174): the open *Move to Ready* question about a settled blocker section.
  const [readying, setReadying] = useState<{
    storyId: string;
    beforeStoryId: string | null;
    section: { heading: string; text: string; waitsFor: string[] };
    resolve(outcome: CommandOutput<'board.move'>): void;
  } | null>(null);

  const load = useCallback(async () => {
    try {
      setBoard(await session.client().query('board.get', { projectId }));
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [session, projectId]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  // US-168 AC-1: the columns follow the project pipeline.
  useEffect(
    () =>
      session.connectedClient()?.subscribe('pipeline.changed', (e) => {
        if (e.projectId === projectId) void load();
      }),
    [session, projectId, load],
  );

  /** Runs a change and reloads the board; notifies the shell when it succeeded. */
  const change = async <T extends { ok: boolean }>(run: () => Promise<T>): Promise<T> => {
    const outcome = await run();
    await load();
    if (outcome.ok) onChanged();
    return outcome;
  };

  /**
   * US-187 (FR-162): with a blocker section in the file, ask whether to remove it too; US-192 (FR-165): without an own
   * Backlog value, ask what follows; otherwise clear at once.
   */
  const clearBlocked = async (storyId: string): Promise<CommandOutput<'stories.clearBlocked'>> => {
    const { section, askThen = null } = await session.client().query('stories.blockerSection', { projectId, storyId });
    if (!section && !askThen) return change(() => session.client().command('stories.clearBlocked', { projectId, storyId }));
    return new Promise((resolve) => setClearing({ storyId, section, askThen, resolve }));
  };

  /** Moves a card; US-201 (FR-174): Backlog → Ready first asks about a blocker section whose story waits are over. */
  const move = async (
    storyId: string,
    to: CommandInput<'board.move'>['to'],
    beforeStoryId: string | null,
    stageId?: string,
  ): Promise<CommandOutput<'board.move'>> => {
    const from = board?.columns.find((c) => c.cards.some((card) => card.storyId === storyId))?.status;
    if (to === 'ready' && from === 'backlog') {
      const { staleBlockers } = await session
        .client()
        .query('stories.moveOptions', { projectId, storyId })
        .catch(() => ({ staleBlockers: null }));
      if (staleBlockers) return new Promise((resolve) => setReadying({ storyId, beforeStoryId, section: staleBlockers, resolve }));
    }
    return change(() => session.client().command('board.move', { projectId, storyId, to, beforeStoryId, ...(stageId ? { stageId } : {}) }));
  };

  if (error) return <p role="alert">{error}</p>;
  if (!board) return <Skeleton label="Loading the board" lines={6} />;
  return (
    <>
      <h1 className="visually-hidden">Kanban</h1>
      <button
        className="btn btn-secondary"
        type="button"
        onClick={() =>
          // US-024 AC-1: Refresh re-checks merged branches, then re-reads the board.
          void session
            .client()
            .command('merge.check', { projectId })
            .catch(() => undefined)
            .then(() => load())
        }
      >
        Refresh
      </button>
      {(board.lanes?.length ?? 0) > 0 && view === 'board' && (
        <div role="radiogroup" aria-label="Layout" className="segmented">
          <label className="segmented-option">
            <input type="radio" name="kanban-layout" checked={(layout ?? 'epic') === 'epic'} onChange={() => setLayout('epic')} />
            By epic
          </label>
          <label className="segmented-option">
            <input type="radio" name="kanban-layout" checked={layout === 'flat'} onChange={() => setLayout('flat')} />
            Flat
          </label>
        </div>
      )}
      {canGroup(board) && view === 'board' && (
        <div role="radiogroup" aria-label="Stage view" className="segmented">
          <label className="segmented-option">
            <input type="radio" name="kanban-stage-view" checked={!grouped} onChange={() => chooseGrouped(false)} />
            Stages
          </label>
          <label className="segmented-option">
            <input type="radio" name="kanban-stage-view" checked={grouped} onChange={() => chooseGrouped(true)} />
            Grouped
          </label>
        </div>
      )}
      <div role="radiogroup" aria-label="View" className="segmented">
        <label className="segmented-option">
          <input type="radio" name="kanban-view" checked={view === 'board'} onChange={() => setView('board')} />
          Board
        </label>
        <label className="segmented-option">
          <input type="radio" name="kanban-view" checked={view === 'graph'} onChange={() => setView('graph')} />
          Dependency graph
        </label>
        <label className="segmented-option">
          <input type="radio" name="kanban-view" checked={view === 'plan'} onChange={() => setView('plan')} />
          Plan
        </label>
      </div>
      <RunBaseNotice session={session} projectId={projectId} onCommitted={onChanged} />
      {startNotice && <p role="status">{startNotice}</p>}
      {view === 'plan' ? (
        <PlanView session={session} projectId={projectId} refreshKey={refreshKey} onChanged={() => void load().then(onChanged)} />
      ) : view === 'graph' ? (
        <DependencyGraph board={board} />
      ) : (
        <KanbanBoard
          board={board}
          session={session}
          projectId={projectId}
          {...(onOpenArtifact ? { onOpenArtifact } : {})}
          {...(onOpenElement ? { onOpenElement } : {})}
          {...(onCreateFeature ? { onCreateFeature } : {})}
          {...(onAskInChat ? { onAskInChat } : {})}
          {...(onOpenPending ? { onOpenPending } : {})}
          layout={layout ?? ((board.lanes?.length ?? 0) > 0 ? 'epic' : 'flat')}
          initialEpicFilter={initialEpicFilter}
          initialOpenStory={initialStory}
          {...(onStoryShown ? { onStoryShown } : {})}
          grouped={grouped}
          onSetEpic={(storyId, epicId) =>
            change(async () => (await session.client().command('stories.setEpic', { projectId, storyId, epicId }), { ok: true }))
          }
          onReorderLanes={(epicIds) =>
            change(async () => (await session.client().command('epics.reorder', { projectId, epicIds }), { ok: true }))
          }
          aiDisabledReason={aiDisabledReason}
          onRecover={setRecovering}
          onReviewEpic={setReviewing}
          onStartEpic={(epicId) =>
            void session
              .client()
              .query('board.startEpicPreview', { projectId, epicId })
              .then((preview) => setStarting({ epicId, preview }))
              .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
          }
          renderReview={(storyId) => (
            <ReviewPanel
              key={storyId}
              session={session}
              projectId={projectId}
              storyId={storyId}
              onDecided={() => void load().then(onChanged)}
            />
          )}
          renderTimeline={(card) => (
            <StageTimeline
              key={`timeline:${card.storyId}`}
              session={session}
              projectId={projectId}
              storyId={card.storyId}
              variant="compact"
              refreshKey={`${card.subState}:${card.stage?.id ?? ''}`}
            />
          )}
          renderDetails={(storyId) => (
            <>
              <RejectedBranches key={`rejected:${storyId}`} session={session} projectId={projectId} storyId={storyId} />
              <TracePanel
                key={`trace:${storyId}`}
                session={session}
                projectId={projectId}
                elements={[]}
                root={{ kind: 'element', id: storyId }}
                onNavigate={(node: TraceNode) => node.path && onOpenArtifact?.(node.path)}
              />
            </>
          )}
          onMove={(storyId, to, beforeStoryId, stageId) => move(storyId, to, beforeStoryId, stageId)}
          onRecheck={(storyId) => change(() => session.client().command('board.recheck', { projectId, storyId }))}
          onStageAction={(storyId, action) =>
            change(() =>
              action.kind === 'moveTo'
                ? session
                    .client()
                    .command('board.move', { projectId, storyId, to: 'in_progress', beforeStoryId: null, stageId: action.stageId })
                : session.client().command(action.kind === 'continueAnyway' ? 'stories.continueAnyway' : 'stories.backToReady', {
                    projectId,
                    storyId,
                  }),
            )
          }
          onBlockedAction={(storyId, action) =>
            action.kind === 'clear'
              ? clearBlocked(storyId)
              : change(() => session.client().command('stories.markBlocked', { projectId, storyId, reason: action.reason }))
          }
          onAddDependency={(from, d) =>
            change(() =>
              session.client().command('stories.addDependency', {
                projectId,
                from,
                to: d.to,
                type: d.type,
                ...(d.rationale ? { rationale: d.rationale } : {}),
              }),
            )
          }
          onRemoveDependency={(from, d) =>
            change(() => session.client().command('stories.removeDependency', { projectId, from, to: d.to, type: d.type }))
          }
        />
      )}
      {reviewing && (
        <EpicReviewDialog
          session={session}
          projectId={projectId}
          epicId={reviewing}
          onClose={() => {
            setReviewing(null);
            onReviewEpicClosed?.();
          }}
          onChanged={() => void load().then(onChanged)}
        />
      )}
      {starting && (
        <StartStoriesDialog
          title={`Start epic ${starting.epicId}`}
          preview={starting.preview}
          onCancel={() => setStarting(null)}
          onConfirm={() => {
            const { epicId } = starting;
            setStarting(null);
            void session
              .client()
              .command('board.startEpic', { projectId, epicId })
              .then(async (r) => {
                setStartNotice(
                  [r.started.length ? `Started ${r.started.join(', ')}` : '', ...r.failed.map((f) => `${f.storyId}: ${f.reason}`)]
                    .filter(Boolean)
                    .join(' · ') || 'Nothing was started.',
                );
                await load();
                onChanged();
              })
              .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
          }}
        />
      )}
      {clearing && (
        <ClearBlockedDialog
          storyId={clearing.storyId}
          section={clearing.section}
          askThen={clearing.askThen}
          onCancel={() => {
            setClearing(null);
            clearing.resolve({ ok: true });
          }}
          onConfirm={({ removeSection, then }) => {
            setClearing(null);
            void change(() =>
              session.client().command('stories.clearBlocked', {
                projectId,
                storyId: clearing.storyId,
                ...(clearing.section ? { removeSection } : {}),
                ...(then === 'ready' ? { then } : {}),
              }),
            ).then(clearing.resolve, () => clearing.resolve({ ok: false, reason: 'The Blocked marker could not be cleared.' }));
          }}
        />
      )}
      {readying && (
        <StaleBlockersDialog
          storyId={readying.storyId}
          section={readying.section}
          onCancel={() => {
            setReadying(null);
            readying.resolve({ ok: true });
          }}
          onConfirm={(removeBlockerSection) => {
            setReadying(null);
            void change(() =>
              session.client().command('board.move', {
                projectId,
                storyId: readying.storyId,
                to: 'ready',
                beforeStoryId: readying.beforeStoryId,
                ...(removeBlockerSection ? { removeBlockerSection } : {}),
              }),
            ).then(readying.resolve, () => readying.resolve({ ok: false, reason: `${readying.storyId} could not be moved.` }));
          }}
        />
      )}
      {recovering && (
        <RunRecoveryDialog
          session={session}
          projectId={projectId}
          storyId={recovering}
          onDone={() => {
            setRecovering(null);
            void load().then(onChanged);
          }}
          onCancel={() => setRecovering(null)}
        />
      )}
    </>
  );
}
