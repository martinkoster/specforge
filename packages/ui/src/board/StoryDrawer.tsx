// SPDX-License-Identifier: Apache-2.0
// Story drawer (US-203 – US-206, US-212; FR-176, FR-177, FR-182, ui_design_concept.md §8.8): a JIRA-style drawer that
// slides in at 640 px, can be resized (stored per machine) and maximised, with the tabs *Details* (properties, sections
// edited inline for Backlog/Ready stories, Blocked marker, dependencies), *Activity* (status, queue, stage timeline,
// review — US-043, US-057, US-171) and *Trace* (US-034, US-058). Unsaved section edits are guarded.
import type { DecisionTarget } from './StoryDetailsTab.js';
import { addedScope } from '@specforge/domain';
import { Pencil } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from 'react';
import type { CommandOutput } from '@specforge/ipc-contract';
import { Dialog, Drawer, Icon, StatusBadge } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';
import { ConflictDialog } from '../documents/ConflictDialog.js';
import { DependencyEditor, type DependencyEditorProps } from '../stories/DependencyEditor.js';
import { COLUMN_LABELS, type BoardCard as Card, type BoardData } from './types.js';
import { blockedTitle, type StageAction } from './StoryCard.js';
import { BlockedReason } from './BlockedReason.js';
import { queueLabel } from './dependencies.js';
import { StoryDetailsTab, type SectionEdit, type StoryDetails } from './StoryDetailsTab.js';
import { useStoryAi } from './StoryAi.js';

export interface StoryDrawerProps {
  card: Card;
  board: BoardData;
  onRemoveFromQueue(): void;
  onAddDependency?: DependencyEditorProps['onAdd'];
  onRemoveDependency?: DependencyEditorProps['onRemove'];
  onClose(): void;
  /** Review content for stories in Review (US-057). */
  review?: ReactNode;
  /** Trace (US-034) and rejected branches (US-058) of the story. */
  details?: ReactNode;
  /** US-171: the compact stage timeline of a story in a pipeline stage. */
  timeline?: ReactNode;
  /** US-171: the human-gate action (Move to the next stage) inline with the timeline. */
  onStageAction?(action: StageAction): void;
  /** US-181: Clear blocked / Mark as blocked… (Backlog). */
  onBlockedAction?(action: BlockedAction): void;
  /** US-204: the core the drawer reads the story's details from (none: no *Details* content). */
  session?: CoreSession;
  projectId?: string;
  /** US-206 AC-4: whether a section has unsaved edits (the board asks before switching cards). */
  onDirtyChange?(dirty: boolean): void;
  /** Opens a file in the Specifications area. */
  onOpenArtifact?(path: string): void;
  /** US-252: opens a decision (ADR / intent decision) at its heading. */
  onOpenElement?(target: DecisionTarget): void;
  /** Opens the feature wizard pre-filled (rework flow, US-206 AC-3; new scope, FR-114). */
  onCreateFeature?(text: string): void;
  /** US-211: *Ask in chat* — a new chat thread with the story attached. */
  onAskInChat?(story: { storyId: string; title: string; path: string }): void;
  /** Opens the pending decisions (permission requests of a drawer run). */
  onOpenPending?(): void;
  /** Opens another story's drawer (split links). */
  onOpenStory?(storyId: string): void;
}

/** US-181 (FR-155): the human commands of the Blocked marker. */
export type BlockedAction = { kind: 'clear' } | { kind: 'mark'; reason: string };

/** Drawer width per machine (US-203 AC-2). */
export const DRAWER_WIDTH_KEY = 'specforge.storyDrawer.width';
export const DRAWER_DEFAULT_WIDTH = 640;
export const DRAWER_MIN_WIDTH = 480;
const STEP = 16;
/** Renderer measure from opening the drawer to the rendered *Details* (US-213 AC-3, NFR-042). */
export const DETAILS_READY_MEASURE = 'specforge:story-drawer:details';

const maxWidth = () => Math.max(DRAWER_MIN_WIDTH, Math.round(window.innerWidth * 0.75));
const clampWidth = (w: number) => Math.min(maxWidth(), Math.max(DRAWER_MIN_WIDTH, Math.round(w)));

function storedWidth(): number {
  const stored = Number(globalThis.localStorage?.getItem(DRAWER_WIDTH_KEY));
  return clampWidth(Number.isFinite(stored) && stored > 0 ? stored : DRAWER_DEFAULT_WIDTH);
}

/** The Blocked marker of a Backlog story: its reason with *Clear blocked*, or *Mark as blocked…* with a reason field. */
function BlockedMarker({ card, onAction }: { card: Card; onAction(action: BlockedAction): void }) {
  const [marking, setMarking] = useState(false);
  const [reason, setReason] = useState('');
  const blocked = card.blocked ?? null;
  if (blocked !== null) {
    return (
      <div className="drawer-blocked">
        <p>
          <StatusBadge status="blocked_marker" tone="danger" label="Blocked" title={blockedTitle(blocked)} />
          {blocked ? '' : ' Blocked — no reason given'}
        </p>
        {blocked && <BlockedReason reason={blocked} />}
        <button className="btn btn-secondary" type="button" onClick={() => onAction({ kind: 'clear' })}>
          Clear blocked
        </button>
      </div>
    );
  }
  if (card.status !== 'backlog') return null;
  if (!marking) {
    return (
      <button className="btn btn-secondary" type="button" onClick={() => setMarking(true)}>
        Mark as blocked…
      </button>
    );
  }
  return (
    <form
      className="drawer-blocked"
      onSubmit={(e) => {
        e.preventDefault();
        onAction({ kind: 'mark', reason: reason.trim() });
        setMarking(false);
      }}
    >
      <label className="field">
        <span>Reason</span>
        <input className="input" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} autoFocus />
      </label>
      <button className="btn btn-primary" type="submit" disabled={!reason.trim()}>
        Mark as blocked
      </button>
      <button className="btn btn-secondary" type="button" onClick={() => setMarking(false)}>
        Cancel
      </button>
    </form>
  );
}

const noChange = async (): Promise<CommandOutput<'stories.addDependency'>> => ({
  ok: false,
  reason: 'Dependencies cannot be edited here.',
});

type Tab = 'details' | 'activity' | 'trace';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'details', label: 'Details' },
  { id: 'activity', label: 'Activity' },
  { id: 'trace', label: 'Trace' },
];

/** The status badge text: column, stage and sub-state (US-203 AC-3). */
function statusLabel(card: Card): string {
  const parts = [COLUMN_LABELS[card.status]];
  if (card.stage) parts.push(card.stage.name);
  if (card.subState !== 'none') parts.push(card.subState.replace(/_/g, ' '));
  return parts.join(' · ');
}

export function StoryDrawer({
  card,
  board,
  onRemoveFromQueue,
  onAddDependency,
  onRemoveDependency,
  onClose,
  review,
  details: trace,
  timeline,
  onStageAction,
  onBlockedAction,
  session,
  projectId,
  onDirtyChange,
  onOpenArtifact,
  onOpenElement,
  onCreateFeature,
  onOpenStory,
  onAskInChat,
  onOpenPending,
}: StoryDrawerProps) {
  const position = board.queue.indexOf(card.storyId);
  const queued = card.subState === 'queued' || card.subState === 'blocked_conflict';
  // The review stays after the decision (merge instructions, US-058) until the drawer is closed.
  const [reviewed, setReviewed] = useState(card.status === 'review');
  useEffect(() => {
    if (card.status === 'review') setReviewed(true);
  }, [card.status]);

  const [tab, setTab] = useState<Tab>(card.status === 'review' ? 'activity' : 'details');
  const [width, setWidth] = useState(storedWidth);
  const [full, setFull] = useState(false);
  // A callback ref: Radix mounts the content after the first layout effect (portal).
  const [content, setContent] = useState<HTMLDivElement | null>(null);
  const [opened] = useState(() => performance.now());
  const measured = useRef(false);

  const [details, setDetails] = useState<StoryDetails | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [edit, setEdit] = useState<SectionEdit | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<{ theirsHash: string; diff: string } | null>(null);
  const [scopeHint, setScopeHint] = useState<string | null>(null);
  /** US-206 AC-4: the action waiting for *Discard changes?*. */
  const [guard, setGuard] = useState<{ then(): void } | null>(null);
  const dirty = edit !== null && edit.text !== edit.original;

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  const load = useCallback(async () => {
    if (!session || !projectId) return;
    try {
      setDetails(await session.client().query('stories.details', { projectId, storyId: card.storyId }));
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [session, projectId, card.storyId]);

  // Reloads with every board reload (file changes reach the board through the watcher, US-204 AC-4).
  useEffect(() => {
    void load();
  }, [load, board]);

  useEffect(() => {
    if (!details || measured.current) return;
    measured.current = true;
    performance.measure(DETAILS_READY_MEASURE, { start: opened, detail: { storyId: card.storyId } });
  }, [details, opened, card.storyId]);

  useLayoutEffect(() => {
    if (content) content.style.width = full ? '' : `${width}px`;
  }, [content, width, full]);

  const resize = (next: number) => {
    const w = clampWidth(next);
    setWidth(w);
    globalThis.localStorage?.setItem(DRAWER_WIDTH_KEY, String(w));
  };
  const onResizeKey = (e: KeyboardEvent) => {
    const keys: Record<string, number> = { ArrowLeft: width + STEP, ArrowRight: width - STEP, Home: DRAWER_MIN_WIDTH, End: maxWidth() };
    const next = keys[e.key];
    if (next === undefined) return;
    e.preventDefault();
    resize(next);
  };
  const dragging = useRef(false);
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = true;
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (dragging.current) resize(window.innerWidth - e.clientX);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
  };

  /** Runs `then` now, or after *Discard changes?* when a section has unsaved edits. */
  const guarded = (then: () => void) => (dirty ? setGuard({ then }) : then());

  const saveWith = async (expectedHash: string, current: SectionEdit | null = edit) => {
    if (!session || !projectId || !current) return;
    setSaving(true);
    try {
      const result = await session
        .client()
        .command('stories.saveSection', { projectId, storyId: card.storyId, sectionId: current.id, body: current.text, expectedHash });
      if (result.ok) {
        setEdit(null);
        setConflict(null);
        setSaveError(null);
        await load();
      } else if ('conflict' in result) setConflict(result.conflict);
      else setSaveError(result.reason);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  /** Save; an approved story whose edit adds new scope asks first (FR-114, US-205 AC-4). */
  const save = (text?: string) => {
    if (!edit || !details || saving) return;
    const current = text === undefined || text === edit.text ? edit : { ...edit, text };
    if (current !== edit) setEdit(current);
    const scope =
      details.approval === 'approved' && current.id !== 'title' && onCreateFeature
        ? addedScope(current.original, current.text, { mainIntent: false })
        : null;
    if (scope) setScopeHint(scope.added);
    else void saveWith(details.hash, current);
  };

  const onEscapeKeyDown = (e: KeyboardEvent | globalThis.KeyboardEvent) => {
    if (edit) {
      e.preventDefault();
      guarded(() => setEdit(null));
    } else if (full) {
      // US-212 AC-2: the full view restores first.
      e.preventDefault();
      setFull(false);
    }
  };

  const ai = useStoryAi({
    session,
    projectId,
    storyId: card.storyId,
    details,
    onChanged: () => void load(),
    ...(onOpenPending ? { onOpenPending } : {}),
    ...(onAskInChat && details
      ? { onAskInChat: () => guarded(() => onAskInChat({ storyId: card.storyId, title: details.title, path: details.path })) }
      : {}),
  });

  const editable = details?.editable === null;
  const headerActions = (
    <>
      {ai.menu}
      <button className="btn btn-ghost btn-sm" type="button" aria-pressed={full} onClick={() => setFull(!full)}>
        {full ? 'Restore' : 'Maximize'}
      </button>
    </>
  );

  const activity = (
    <div className="story-activity">
      <p>
        {COLUMN_LABELS[card.status]}
        {queued && ` · ${queueLabel(board, card)}`}
      </p>
      {(card.reworkedBy?.length ?? 0) > 0 && <p>Reworked by {card.reworkedBy!.join(', ')}</p>}
      {(card.reworks?.length ?? 0) > 0 && <p>Reworks {card.reworks!.join(', ')} (stays Done)</p>}
      {queued && position >= 0 && (
        <p>
          Position {position + 1} of {board.queue.length} in the queue
        </p>
      )}
      {queued && (
        <button className="btn btn-secondary" type="button" onClick={onRemoveFromQueue}>
          Remove from queue
        </button>
      )}
      {card.status === 'in_progress' && timeline}
      {card.status === 'in_progress' && card.stage?.moveTo && onStageAction && (
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => onStageAction({ kind: 'moveTo', stageId: card.stage!.moveTo!.id })}
        >
          Move to {card.stage.moveTo.name}
        </button>
      )}
      {(card.status === 'review' || (reviewed && card.status === 'done')) && review}
    </div>
  );

  const blocked = onBlockedAction ? (
    <BlockedMarker card={card} onAction={onBlockedAction} />
  ) : (
    card.blocked != null && (card.blocked ? <BlockedReason reason={card.blocked} /> : <p>Blocked — no reason given</p>)
  );
  const dependencies = (
    <DependencyEditor
      storyId={card.storyId}
      dependencies={[
        ...card.dependsOn.map((to) => ({ to, type: 'blocking' as const })),
        ...card.related.map((to) => ({ to, type: 'related' as const })),
      ]}
      storyIds={board.columns.flatMap((c) => c.cards.map((k) => k.storyId)).sort()}
      onAdd={onAddDependency ?? noChange}
      onRemove={onRemoveDependency ?? noChange}
    />
  );

  const onTabKey = (e: KeyboardEvent) => {
    const index = TABS.findIndex((t) => t.id === tab);
    const next = e.key === 'ArrowRight' ? index + 1 : e.key === 'ArrowLeft' ? index - 1 : null;
    if (next === null) return;
    e.preventDefault();
    const target = TABS[(next + TABS.length) % TABS.length]!;
    setTab(target.id);
    document.getElementById(`story-tab-${target.id}`)?.focus();
  };

  return (
    <Drawer
      title={`${card.storyId} ${card.title}`}
      onClose={onClose}
      onCloseClick={() => guarded(onClose)}
      onEscapeKeyDown={onEscapeKeyDown}
      className={full ? 'story-drawer story-full' : 'story-drawer'}
      contentRef={setContent}
      headerActions={headerActions}
      edge={
        full ? null : (
          <div
            className="drawer-resize"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize story drawer"
            aria-valuenow={width}
            aria-valuemin={DRAWER_MIN_WIDTH}
            aria-valuemax={maxWidth()}
            tabIndex={0}
            onKeyDown={onResizeKey}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
          />
        )
      }
    >
      <div className="story-view">
        <div className="story-header">
          <StatusBadge status={card.status} label={statusLabel(card)} />
          <StatusBadge status={card.approval} label={card.approval === 'approved' ? 'Approved' : 'Draft'} />
          {edit?.id === 'title' ? (
            <form
              className="story-title-edit"
              onSubmit={(e) => {
                e.preventDefault();
                save();
              }}
            >
              <input
                className="input"
                aria-label="Story title"
                value={edit.text}
                autoFocus
                onChange={(e) => setEdit({ ...edit, text: e.target.value })}
              />
              <button className="btn btn-primary btn-sm" type="submit" disabled={saving || edit.text.trim() === ''}>
                Save
              </button>
              <button className="btn btn-secondary btn-sm" type="button" onClick={() => setEdit(null)}>
                Cancel
              </button>
            </form>
          ) : (
            editable && (
              <button
                className="btn btn-ghost btn-sm btn-icon"
                type="button"
                aria-label="Edit title"
                title="Edit title"
                disabled={edit !== null}
                onClick={() => setEdit({ id: 'title', text: details!.title, original: details!.title })}
              >
                <Icon icon={Pencil} />
              </button>
            )
          )}
        </div>
        {saveError && (
          <p role="alert" className="field-error">
            {saveError}
          </p>
        )}
        {ai.panel}
        <div role="tablist" aria-label="Story" className="tabs story-tabs" onKeyDown={onTabKey}>
          {TABS.map((t) => (
            <button
              key={t.id}
              id={`story-tab-${t.id}`}
              type="button"
              role="tab"
              className="tab"
              aria-selected={tab === t.id}
              aria-controls={`story-panel-${t.id}`}
              tabIndex={tab === t.id ? 0 : -1}
              onClick={() => setTab(t.id)}
            >
              {t.label}
              {t.id === 'details' && ai.openFindings > 0 && (
                <span className="tab-count" title={`${ai.openFindings} open AI review findings`}>
                  {ai.openFindings}
                </span>
              )}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={`story-panel-${tab}`} aria-labelledby={`story-tab-${tab}`} className="story-panel">
          {tab === 'details' &&
            (session && projectId ? (
              <StoryDetailsTab
                details={details}
                error={loadError}
                edit={edit?.id === 'title' ? null : edit}
                onEdit={(next) => (next === null ? guarded(() => setEdit(null)) : setEdit(next))}
                onSave={save}
                saving={saving}
                blocked={blocked}
                dependencies={dependencies}
                findings={ai.findings}
                outlined={ai.outlined}
                sectionActions={ai.sectionActions}
                {...(onOpenArtifact && details ? { onOpenArtifact: () => onOpenArtifact(details.path) } : {})}
                {...(onOpenElement ? { onOpenElement } : {})}
                {...(onOpenStory ? { onOpenStory } : {})}
                onRequestCorrections={() => setTab('activity')}
                {...(onCreateFeature
                  ? { onCreateRework: () => onCreateFeature(`Rework ${card.storyId}: ${card.title}\n\nWhat should change: `) }
                  : {})}
              />
            ) : (
              <div className="story-details">
                {blocked}
                {dependencies}
              </div>
            ))}
          {tab === 'activity' && activity}
          {tab === 'trace' && (trace ?? <p className="field-hint">No trace for this story yet.</p>)}
        </div>
      </div>
      {guard && (
        <Dialog
          role="alertdialog"
          title="Discard changes?"
          description="The section has unsaved changes."
          onClose={() => setGuard(null)}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setGuard(null)}>
                Keep editing
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => {
                  const { then } = guard;
                  setGuard(null);
                  setEdit(null);
                  then();
                }}
              >
                Discard
              </button>
            </>
          }
        />
      )}
      {scopeHint !== null && details && (
        <Dialog
          role="alertdialog"
          title="This adds new scope — create a feature intent?"
          description="New requirements or sections usually belong in a feature intent, so their impact is analysed first. You can still save the edit directly."
          onClose={() => setScopeHint(null)}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setScopeHint(null)}>
                Cancel
              </button>
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => {
                  setScopeHint(null);
                  void saveWith(details.hash);
                }}
              >
                Save anyway
              </button>
              <button
                className="btn btn-primary"
                type="button"
                onClick={() => {
                  const added = scopeHint;
                  setScopeHint(null);
                  onCreateFeature?.(added);
                }}
              >
                Create feature
              </button>
            </>
          }
        >
          <pre className="new-scope-text">{scopeHint}</pre>
        </Dialog>
      )}
      {conflict && details && (
        <ConflictDialog
          path={details.path}
          diff={conflict.diff}
          onResolve={(resolution) => {
            if (resolution === 'keep-mine') {
              void saveWith(conflict.theirsHash);
              return;
            }
            setConflict(null);
            setEdit(null);
            void load();
          }}
        />
      )}
    </Drawer>
  );
}
