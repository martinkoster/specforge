// SPDX-License-Identifier: Apache-2.0
// Kanban board (US-038, US-041, US-043, UF-03): five columns, drag & drop (mouse + keyboard, dnd-kit) and an accessible
// "Move to" control; dependency badges, highlighting with connector lines, queue reasons, early-queue warning, story
// drawer. Moves are decided by the core — rejected moves snap back with the explanation. US-168 (FR-143): one column
// per pipeline stage, drag feedback from the cards' allowed targets, narrow columns collapse to strips.
import type { DecisionTarget } from './StoryDetailsTab.js';
import { Callout, Dialog } from '../components/index.js';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  pointerWithin,
  useDroppable,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { SortableContext, sortableKeyboardCoordinates, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Hand, Zap } from 'lucide-react';
import { Icon } from '../components/icons.js';
import type { CommandOutput } from '@specforge/ipc-contract';
import type { DependencyEditorProps } from '../stories/DependencyEditor.js';
import type { CoreSession } from '../core/core-session.js';
import { earlyQueueWarning, relationsOf } from './dependencies.js';
import { StoryCard, type Highlight, type StageAction } from './StoryCard.js';
import { StoryDrawer, type BlockedAction } from './StoryDrawer.js';
import { COLUMN_LABELS, type BoardColumn as Column, type BoardData, type BoardStatus as Status } from './types.js';

export { COLUMN_LABELS, type BoardData } from './types.js';
type MoveOutcome = CommandOutput<'board.move'>;
type Dependency = Parameters<DependencyEditorProps['onAdd']>[0];

type Card = Column['cards'][number];

/** One rendered board column: a fixed state or a work stage of the pipeline (US-168). */
export interface ViewColumn {
  /** `backlog`, `ready`, a stage id, `review`, `done` (Classic: `in_progress`). */
  id: string;
  label: string;
  status: Status;
  /** Set for work-stage columns of a (non-Classic) pipeline. */
  stageId?: string;
  /** Gate hint of a work stage: who moves stories here. */
  gate?: { kind: 'human' | 'auto'; hint: string };
  cards: Card[];
}

const isClassic = (stages: BoardData['stages']) => !stages || (stages.length === 1 && stages[0]!.id === 'in_progress');

/** US-169 AC-1: pipelines with more work stages than this can be shown grouped (ui_design_concept.md §8). */
export const GROUP_THRESHOLD = 5;

/** Whether the board's pipeline is long enough for the grouped view. */
export const canGroup = (board: BoardData): boolean => !isClassic(board.stages) && board.stages!.length > GROUP_THRESHOLD;

/** The stage a card in a work stage belongs to (cards without one — a Classic run still in flight — count as the first). */
const stageIdOf = (board: BoardData, card: Card): string | undefined => card.stage?.id ?? board.stages?.[0]?.id;

/**
 * US-168 AC-1: the board's columns — Backlog, Ready, the pipeline's stages in order, Review, Done. US-169: `grouped`
 * shows the stages of a long pipeline as one In Progress column.
 */
export function viewColumns(board: BoardData, options: { grouped?: boolean } = {}): ViewColumn[] {
  const stages = board.stages;
  const grouped = options.grouped === true && canGroup(board);
  const out: ViewColumn[] = [];
  for (const column of board.columns) {
    if (column.status !== 'in_progress' || isClassic(stages) || grouped) {
      out.push({ id: column.status, label: COLUMN_LABELS[column.status], status: column.status, cards: column.cards });
      continue;
    }
    stages!.forEach((stage, i) => {
      const previous = i === 0 ? null : stages![i - 1]!;
      out.push({
        id: stage.id,
        label: stage.name,
        status: 'in_progress',
        stageId: stage.id,
        gate:
          stage.gate === 'auto' && previous
            ? { kind: 'auto', hint: `Stories move here automatically after ${previous.name}` }
            : { kind: 'human', hint: 'You move stories here' },
        cards: column.cards.filter((c) => stageIdOf(board, c) === stage.id),
      });
    });
  }
  return out;
}

/**
 * Drop target of a drag: the droppable under the pointer (narrow strips next to wide columns made the closest corner
 * pick the strip, US-169); keyboard drags have no pointer and use the closest corners.
 */
const collisions: CollisionDetection = (args) => {
  const under = pointerWithin(args);
  return under.length > 0 ? under : closestCorners(args);
};

/**
 * Minimum width of a full column and the width of a collapsed strip (ui_design_concept.md §8.2). The minimum lets the
 * five columns of a Classic or grouped board fit an ordinary window (US-169); kanban.css uses the same values.
 */
export const COLUMN_MIN_WIDTH = 180;
export const COLUMN_STRIP_WIDTH = 40;

/**
 * US-168 AC-4: the columns to collapse so that the rest fit `width` — the emptiest first (in board order), never one the
 * user expanded.
 */
export function collapsedColumns(
  columns: readonly { id: string; count: number }[],
  width: number,
  expanded: ReadonlySet<string>,
): Set<string> {
  const n = columns.length;
  let full = n;
  while (full > 0 && full * COLUMN_MIN_WIDTH + (n - full) * COLUMN_STRIP_WIDTH > width) full -= 1;
  const candidates = columns
    .map((c, order) => ({ ...c, order }))
    .filter((c) => !expanded.has(c.id))
    .sort((a, b) => a.count - b.count || a.order - b.order);
  return new Set(candidates.slice(0, Math.max(0, n - full)).map((c) => c.id));
}

/**
 * Maps a dnd-kit drop (card id or `column:<column id>`) to the target status, stage and position. US-169 AC-3: a card
 * dropped on the grouped In Progress column from outside it needs a stage (`chooseStage`, the drop menu).
 */
export function resolveDrop(
  board: BoardData,
  activeId: string,
  overId: string | null,
  options: { grouped?: boolean } = {},
): { to: Status; stageId?: string; beforeStoryId: string | null; epicId?: string | null; chooseStage?: true } | undefined {
  if (!overId || overId === activeId) return undefined;
  const columns = viewColumns(board, options);
  const grouped = options.grouped === true && canGroup(board);
  const active = board.columns.flatMap((c) => c.cards).find((c) => c.storyId === activeId);
  const pick = (column: ViewColumn) =>
    grouped && column.status === 'in_progress' && active?.status !== 'in_progress' ? { chooseStage: true as const } : {};
  const toColumn = (id: string) => {
    const column = columns.find((c) => c.id === id);
    if (!column) return { to: id as Status };
    return column.stageId ? { to: column.status, stageId: column.stageId } : { to: column.status, ...pick(column) };
  };
  if (overId.startsWith('column:')) return { ...toColumn(overId.slice('column:'.length)), beforeStoryId: null };
  if (overId.startsWith('lane:')) {
    // "lane:<epicId|none>:<column id>" in the board by epic (US-039).
    const [, lane, id] = overId.split(':') as [string, string, string];
    return { ...toColumn(id), beforeStoryId: null, epicId: lane === 'none' ? null : lane };
  }
  const target = columns.find((c) => c.cards.some((k) => k.storyId === overId));
  if (!target) return undefined;
  const overCard = target.cards.find((k) => k.storyId === overId)!;
  // Cards of the board by epic carry their epic; the drop then targets that lane.
  const lane = overCard.epicId !== undefined ? { epicId: overCard.epicId } : {};
  const at = target.stageId ? { to: target.status, stageId: target.stageId } : { to: target.status, ...pick(target) };
  const overIndex = target.cards.findIndex((k) => k.storyId === overId);
  const activeIndex = target.cards.findIndex((k) => k.storyId === activeId);
  if (activeIndex >= 0 && activeIndex < overIndex) {
    // Moving down within the column: place after the card it was dropped on.
    return { ...at, beforeStoryId: target.cards[overIndex + 1]?.storyId ?? null, ...lane };
  }
  return { ...at, beforeStoryId: overId, ...lane };
}

function BoardColumn({
  column,
  children,
  title,
  droppableId,
  label,
  dragTarget,
  collapsed,
  onExpand,
  header,
}: {
  column: ViewColumn;
  children: React.ReactNode;
  title?: string;
  droppableId?: string;
  label?: string;
  /** While a card is dragged (US-168 AC-3): null = allowed, a string = why not; undefined = no feedback. */
  dragTarget?: string | null;
  collapsed?: boolean;
  onExpand?(): void;
  /** Shown below the column heading (the stage filter of the grouped view, US-169). */
  header?: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: droppableId ?? `column:${column.id}` });
  const name = label ?? `${column.label} (${column.cards.length})`;
  const blockedCount = column.id === 'backlog' ? column.cards.filter((c) => c.blocked != null).length : 0;
  if (collapsed) {
    return (
      <button ref={setNodeRef} type="button" className="column-strip" aria-label={`Expand ${name}`} title={name} onClick={onExpand}>
        <span className="column-strip-label">
          {column.label} · {column.cards.length}
        </span>
      </button>
    );
  }
  const classes = [
    'column',
    isOver && 'column-over',
    dragTarget === null && 'column-allowed',
    typeof dragTarget === 'string' && 'column-disallowed',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <section ref={setNodeRef} title={typeof dragTarget === 'string' ? dragTarget : title} aria-label={name} className={classes}>
      <h2>
        {column.gate && (
          <span className="column-gate" role="img" aria-label={column.gate.hint} title={column.gate.hint}>
            <Icon icon={column.gate.kind === 'auto' ? Zap : Hand} />
          </span>
        )}
        {column.label} <span className={column.cards.length === 0 ? 'count pill pill-neutral' : 'count pill'}>{column.cards.length}</span>
        {/* US-181 AC-1: Backlog shows how many of its stories carry the Blocked marker. */}
        {blockedCount > 0 && <span className="count pill pill-danger">{blockedCount} blocked</span>}
      </h2>
      {typeof dragTarget === 'string' && <p className="column-reason">{dragTarget}</p>}
      {header}
      <SortableContext items={column.cards.map((c) => c.storyId)} strategy={verticalListSortingStrategy}>
        {children}
      </SortableContext>
    </section>
  );
}

/** US-169 AC-2: stage chips with counts on top of the grouped column; a pressed chip shows only that stage. */
function StageFilter({
  stages,
  counts,
  selected,
  onSelect,
}: {
  stages: NonNullable<BoardData['stages']>;
  counts: ReadonlyMap<string, number>;
  selected: string | null;
  onSelect(stageId: string | null): void;
}) {
  return (
    <div role="group" aria-label="Stage filter" className="stage-filter">
      {stages.map((s) => (
        <button
          key={s.id}
          type="button"
          className={`stage-filter-chip${selected === s.id ? ' stage-filter-chip-active' : ''}`}
          aria-pressed={selected === s.id}
          aria-label={`${s.name} (${counts.get(s.id) ?? 0})`}
          onClick={() => onSelect(selected === s.id ? null : s.id)}
        >
          {s.name} <span className="count">{counts.get(s.id) ?? 0}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * US-169 AC-3: the drop menu of the grouped In Progress column — the card's allowed stages; the others are listed
 * disabled with the reason.
 */
export function StageDropMenu({
  card,
  stages,
  onChoose,
  onCancel,
}: {
  card: Card;
  stages: NonNullable<BoardData['stages']>;
  onChoose(stageId: string): void;
  onCancel(): void;
}) {
  return (
    <Dialog title={<>Move {card.storyId} to which stage?</>} onClose={onCancel}>
      <div role="menu" aria-label={`Stage for ${card.storyId}`} className="stage-menu">
        {stages.map((s) => {
          const reason = card.targets ? (card.targets[s.id] ?? null) : null;
          return (
            <button
              key={s.id}
              type="button"
              role="menuitem"
              className="stage-menu-item"
              disabled={reason !== null}
              onClick={() => onChoose(s.id)}
            >
              <span>{s.name}</span>
              {reason !== null && <span className="hint">{reason}</span>}
            </button>
          );
        })}
      </div>
      <div className="dialog-footer">
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </Dialog>
  );
}

interface Line {
  key: string;
  kind: 'predecessor' | 'successor' | 'related';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

/** A lane's heading: *EP-001 Login*, or the epic name of a named lane (US-183). */
const laneLabel = (l: { epicId: string | null; title: string; named?: boolean }) =>
  l.epicId && !l.named ? `${l.epicId} ${l.title}` : l.title;

export interface KanbanBoardProps {
  board: BoardData;
  /** `stageId` (US-168): the drop or keyboard move targets that pipeline stage. */
  onMove(storyId: string, to: Status, beforeStoryId: string | null, stageId?: string): Promise<MoveOutcome>;
  /** Available board width in px (tests); measured from the board otherwise (US-168 AC-4). */
  width?: number;
  /** Why stories cannot be started (capability gating, US-013), or null. */
  aiDisabledReason?: string | null;
  /** Opens the recovery dialog of a failed or interrupted story (US-055). */
  onRecover?(storyId: string): void;
  /** Review content of a story in Review, shown in its drawer (US-057). */
  renderReview?(storyId: string): ReactNode;
  /** Details of a story in its drawer: trace (US-034), rejected branches (US-058). */
  renderDetails?(storyId: string): ReactNode;
  /** US-171: the compact stage timeline of a story in a pipeline stage, shown in its drawer. */
  renderTimeline?(card: Card): ReactNode;
  /** Board by epic (swimlanes, US-039) or flat. */
  layout?: 'flat' | 'epic';
  /** US-169: the stages of a long pipeline (more than five) as one In Progress column. */
  grouped?: boolean;
  /** Moves a story to another epic lane (after confirmation). */
  onSetEpic?(storyId: string, epicId: string | null): Promise<unknown>;
  /** New lane order (epic IDs). */
  onReorderLanes?(epicIds: string[]): Promise<unknown>;
  /** Initial epic filter (an epic clicked on the dashboard, US-061 AC-3). */
  initialEpicFilter?: string | null;
  /** US-174 AC-3: a story linked from elsewhere (pipeline refusal) opens in its drawer. */
  initialOpenStory?: string | null;
  onStoryShown?(): void;
  onRecheck?(storyId: string): Promise<MoveOutcome>;
  /** Stage actions of a card in a work stage (US-167). */
  onStageAction?(storyId: string, action: StageAction): Promise<MoveOutcome>;
  /** US-181: Clear blocked / Mark as blocked… */
  onBlockedAction?(storyId: string, action: BlockedAction): Promise<MoveOutcome>;
  /** *Start epic* in the lane header (US-102). */
  onStartEpic?(epicId: string): void;
  /** *Review epic* in the header of a lane whose stories are all Done (US-104). */
  onReviewEpic?(epicId: string): void;
  onAddDependency?(storyId: string, dependency: Dependency & { rationale?: string }): ReturnType<DependencyEditorProps['onAdd']>;
  onRemoveDependency?(storyId: string, dependency: Dependency): ReturnType<DependencyEditorProps['onRemove']>;
  /** US-204: the core the story drawer reads details from and saves sections through. */
  session?: CoreSession;
  projectId?: string;
  /** Opens a file in the Specifications area (unreadable story file). */
  onOpenArtifact?(path: string): void;
  /** US-252: opens a decision (ADR / intent decision) at its heading. */
  onOpenElement?(target: DecisionTarget): void;
  /** Opens the feature wizard pre-filled (rework story, new scope). */
  onCreateFeature?(text: string): void;
  /** US-211: *Ask in chat* from the drawer's AI menu. */
  onAskInChat?(story: { storyId: string; title: string; path: string }): void;
  /** Opens the pending decisions from the story drawer. */
  onOpenPending?(): void;
}

export function KanbanBoard({
  board,
  onMove,
  onRecheck,
  onStageAction,
  onBlockedAction,
  onAddDependency,
  onRemoveDependency,
  aiDisabledReason = null,
  onRecover,
  renderReview,
  renderDetails,
  renderTimeline,
  layout = 'flat',
  onSetEpic,
  onReorderLanes,
  initialEpicFilter = null,
  initialOpenStory = null,
  onStoryShown,
  onStartEpic,
  onReviewEpic,
  width: fixedWidth,
  grouped: groupedView = false,
  session,
  projectId,
  onOpenArtifact,
  onOpenElement,
  onCreateFeature,
  onAskInChat,
  onOpenPending,
}: KanbanBoardProps) {
  /** US-169: the stage chip filter of the grouped column and a drop waiting for its stage (drop menu). */
  const [stageFilter, setStageFilter] = useState<string | null>(null);
  const [stageChoice, setStageChoice] = useState<{ storyId: string; beforeStoryId: string | null } | null>(null);
  /** US-168: the card being dragged (its targets drive the column feedback), measured width, expanded strips. */
  const [dragging, setDragging] = useState<string | null>(null);
  const [measured, setMeasured] = useState(0);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const [rejection, setRejection] = useState<string | undefined>();
  /** US-039: collapsed lanes, epic filter, lane being dragged, pending lane change of a card. */
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [epicFilter, setEpicFilter] = useState<string>(initialEpicFilter ?? 'all');
  const [draggedLane, setDraggedLane] = useState<string | null>(null);
  const [laneChange, setLaneChange] = useState<{ storyId: string; epicId: string | null; to: Status; beforeStoryId: string | null } | null>(
    null,
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [open, setOpenStory] = useState<string | null>(initialOpenStory);
  /** US-206 AC-4: unsaved section edits in the drawer; switching to another card asks first. */
  const drawerDirty = useRef(false);
  const [switchTo, setSwitchTo] = useState<{ storyId: string | null } | null>(null);
  const setOpen = useCallback((storyId: string | null) => {
    if (drawerDirty.current) setSwitchTo({ storyId });
    else setOpenStory(storyId);
  }, []);
  const onDrawerDirty = useCallback((dirty: boolean) => {
    drawerDirty.current = dirty;
  }, []);
  useEffect(() => {
    if (!initialOpenStory) return;
    setOpen(initialOpenStory);
    onStoryShown?.();
  }, [initialOpenStory, onStoryShown]);
  const [confirm, setConfirm] = useState<{ storyId: string; warning: string; beforeStoryId: string | null; stageId?: string } | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const container = useRef<HTMLDivElement>(null);
  const elements = useRef(new Map<string, HTMLElement>());
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const register = useCallback((storyId: string, element: HTMLElement | null) => {
    if (element) elements.current.set(storyId, element);
    else elements.current.delete(storyId);
  }, []);

  const relations = selected ? relationsOf(board, selected) : undefined;
  const highlightOf = (storyId: string): Highlight => {
    if (!selected || !relations) return undefined;
    if (storyId === selected) return 'selected';
    if (relations.predecessors.includes(storyId)) return 'predecessor';
    if (relations.successors.includes(storyId)) return 'successor';
    if (relations.related.includes(storyId)) return 'related';
    return 'dimmed';
  };

  // US-041 AC-2: connector lines from the selected card to its related cards.
  useLayoutEffect(() => {
    if (!selected || !relations || !container.current) return setLines([]);
    const origin = container.current.getBoundingClientRect();
    const centre = (id: string) => {
      const r = elements.current.get(id)?.getBoundingClientRect();
      return r ? { x: r.left - origin.left + r.width / 2, y: r.top - origin.top + r.height / 2 } : undefined;
    };
    const from = centre(selected);
    const next: Line[] = [];
    const add = (ids: string[], kind: Line['kind']) => {
      for (const id of ids) {
        const to = centre(id);
        if (from && to) next.push({ key: `${kind}-${id}`, kind, x1: from.x, y1: from.y, x2: to.x, y2: to.y });
      }
    };
    add(relations.predecessors, 'predecessor');
    add(relations.successors, 'successor');
    add(relations.related, 'related');
    setLines(next);
    // Recomputed when the selection or the board changes (relations derive from both).
  }, [selected, board]);

  // US-168 AC-4: the board's width decides which columns collapse to strips.
  useEffect(() => {
    if (fixedWidth !== undefined || !container.current || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => setMeasured(entries[0]?.contentRect.width ?? 0));
    observer.observe(container.current);
    return () => observer.disconnect();
  }, [fixedWidth]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const move = async (storyId: string, to: Status, beforeStoryId: string | null, stageId?: string): Promise<void> => {
    const outcome = await (stageId ? onMove(storyId, to, beforeStoryId, stageId) : onMove(storyId, to, beforeStoryId));
    // The board is re-read from the core after a move; a rejected move leaves the card where it was.
    setRejection(outcome.ok ? undefined : `${storyId}: ${outcome.reason}`);
  };

  /** US-043 AC-2: starting a story behind unstarted predecessors needs a confirmation. */
  const requestMove = (storyId: string, to: Status, beforeStoryId: string | null, target?: string): void => {
    const card = board.columns.flatMap((c) => c.cards).find((c) => c.storyId === storyId);
    // Reordering within the card's own stage is a plain move inside In Progress.
    const stageId = target && !(card?.status === 'in_progress' && (card.stage?.id ?? null) === target) ? target : undefined;
    if (to === 'in_progress' && card?.status !== 'in_progress' && aiDisabledReason) {
      setRejection(`${storyId}: ${aiDisabledReason}`);
      return;
    }
    const warning = to === 'in_progress' && card?.status === 'ready' ? earlyQueueWarning(board, storyId) : null;
    if (warning) setConfirm({ storyId, warning, beforeStoryId, ...(stageId ? { stageId } : {}) });
    else void move(storyId, to, beforeStoryId, stageId);
  };

  const lanes = board.lanes ?? [];
  const byEpic = layout === 'epic' && lanes.length > 0;
  const colourOf = new Map(lanes.map((l) => [l.epicId, l.colour]));

  const grouped = groupedView && canGroup(board);
  const columns = viewColumns(board, { grouped });
  /** One column per stage: the targets of keyboard moves and the drop menu, also in the grouped view. */
  const stageColumns = grouped ? viewColumns(board) : columns;
  const width = fixedWidth ?? measured;
  // Without a measured width (first render, tests) nothing collapses.
  const strips =
    width > 0
      ? collapsedColumns(
          columns.map((c) => ({ id: c.id, count: c.cards.length })),
          width,
          expanded,
        )
      : new Set<string>();
  const draggedCard = dragging ? board.columns.flatMap((c) => c.cards).find((c) => c.storyId === dragging) : undefined;
  const dragTargetOf = (columnId: string): string | null | undefined => {
    const targets = draggedCard?.targets;
    if (!targets || !(grouped && columnId === 'in_progress')) return targets?.[columnId];
    // US-169 AC-3: the grouped column accepts the card when any of its stages does.
    const reasons = board.stages!.map((s) => targets[s.id]);
    return reasons.some((r) => r === null) ? null : reasons.find((r) => typeof r === 'string');
  };
  const expand = (id: string) => setExpanded((e) => new Set([...e, id]));
  /** Keyboard moves (US-168 AC-4): the card's allowed targets, without its own column. */
  const moveOptionsOf = (card: Card) => {
    if (!card.targets) return undefined;
    const own = card.status === 'in_progress' ? (stageColumns.find((c) => c.stageId === card.stage?.id)?.id ?? 'in_progress') : card.status;
    return stageColumns
      .filter((c) => c.id !== own && card.targets![c.id] === null)
      .map((c) => ({ id: c.id, label: c.label, status: c.status, ...(c.stageId ? { stageId: c.stageId } : {}) }));
  };

  /** US-169 AC-2: the grouped column's chip filter and the cards it lets through. */
  const isGroupedColumn = (column: ViewColumn) => grouped && column.status === 'in_progress';
  const filterOf = (column: ViewColumn) => {
    if (!isGroupedColumn(column)) return undefined;
    const counts = new Map<string, number>();
    for (const c of column.cards) {
      const id = stageIdOf(board, c);
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return <StageFilter stages={board.stages!} counts={counts} selected={stageFilter} onSelect={setStageFilter} />;
  };
  const shownCards = (column: ViewColumn) =>
    isGroupedColumn(column) && stageFilter ? column.cards.filter((c) => stageIdOf(board, c) === stageFilter) : column.cards;

  const dragStart = (event: DragStartEvent): void => setDragging(String(event.active.id));

  const dragEnd = (event: DragEndEvent): void => {
    setDragging(null);
    const storyId = String(event.active.id);
    const target = resolveDrop(board, storyId, event.over ? String(event.over.id) : null, { grouped });
    if (!target) return;
    if (target.chooseStage) {
      setStageChoice({ storyId, beforeStoryId: target.beforeStoryId });
      return;
    }
    const card = board.columns.flatMap((c) => c.cards).find((c) => c.storyId === storyId);
    // US-039 AC-3: dropping a card into another lane changes its epic after confirmation.
    if (byEpic && target.epicId !== undefined && (card?.epicId ?? null) !== target.epicId && onSetEpic) {
      setLaneChange({ storyId, epicId: target.epicId, to: target.to, beforeStoryId: target.beforeStoryId });
      return;
    }
    requestMove(storyId, target.to, target.beforeStoryId, target.stageId);
  };

  const renderCard = (card: Column['cards'][number]) => (
    <StoryCard
      key={card.storyId}
      card={card}
      board={board}
      highlight={highlightOf(card.storyId)}
      open={open === card.storyId}
      register={register}
      onMove={(to, stageId) => requestMove(card.storyId, to, null, stageId)}
      {...(moveOptionsOf(card) ? { moveOptions: moveOptionsOf(card)! } : {})}
      startDisabledReason={aiDisabledReason}
      stageChip={grouped}
      epicColour={colourOf.get(card.epicId ?? null) ?? null}
      {...(byEpic && onSetEpic
        ? {
            epicOptions: lanes.map((l) => ({ epicId: l.epicId, label: laneLabel(l) })),
            onChangeEpic: (epicId: string | null) => setLaneChange({ storyId: card.storyId, epicId, to: card.status, beforeStoryId: null }),
          }
        : {})}
      {...(onRecover ? { onRecover: () => onRecover(card.storyId) } : {})}
      onOpen={() => setOpen(card.storyId)}
      onToggleDependencies={() => setSelected((s) => (s === card.storyId ? null : card.storyId))}
      {...(onAddDependency
        ? {
            onAddOverlapDependency: (to: string, type: 'related' | 'blocking', rationale: string) =>
              onAddDependency(card.storyId, { to, type, rationale }),
          }
        : {})}
      {...(onRecheck
        ? {
            onRecheck: () => void onRecheck(card.storyId).then((o) => setRejection(o.ok ? undefined : `${card.storyId}: ${o.reason}`)),
          }
        : {})}
      {...(onStageAction
        ? {
            onStageAction: (action: StageAction) =>
              void onStageAction(card.storyId, action).then((o) => setRejection(o.ok ? undefined : `${card.storyId}: ${o.reason}`)),
          }
        : {})}
      {...(onBlockedAction
        ? {
            onClearBlocked: () =>
              void onBlockedAction(card.storyId, { kind: 'clear' }).then((o) =>
                setRejection(o.ok ? undefined : `${card.storyId}: ${o.reason}`),
              ),
          }
        : {})}
    />
  );

  const moveLane = (from: string, to: string) => {
    const ids = lanes.filter((l) => l.epicId !== null && !l.named).map((l) => l.epicId!);
    // The moved lane takes the target's place (before it when moving up, after it when moving down).
    const target = ids.indexOf(to);
    ids.splice(ids.indexOf(from), 1);
    ids.splice(target, 0, from);
    void onReorderLanes?.(ids);
  };

  // A story that leaves the board while its drawer is open (split → superseded, US-210 AC-3) keeps its last card, so the
  // drawer stays open with the links to the new stories until it is closed.
  const lastOpenCard = useRef<Card | undefined>(undefined);
  const boardCard = open ? board.columns.flatMap((c) => c.cards).find((c) => c.storyId === open) : undefined;
  if (boardCard || !open) lastOpenCard.current = boardCard;
  const openCard = boardCard ?? (lastOpenCard.current?.storyId === open ? lastOpenCard.current : undefined);
  // The card may have left the board (reload) while the drop menu was open.
  const choiceCard = stageChoice ? board.columns.flatMap((c) => c.cards).find((c) => c.storyId === stageChoice.storyId) : undefined;

  return (
    <div className="kanban" ref={container}>
      {rejection && (
        <Callout tone="warning" role="alert">
          {rejection}
        </Callout>
      )}
      {byEpic && (
        <label>
          Epic filter{' '}
          <select className="select" aria-label="Epic filter" value={epicFilter} onChange={(e) => setEpicFilter(e.target.value)}>
            <option value="all">All epics</option>
            {lanes.map((l) => (
              <option key={l.epicId ?? 'none'} value={l.epicId ?? 'none'}>
                {laneLabel(l)}
              </option>
            ))}
          </select>
        </label>
      )}
      <DndContext
        sensors={sensors}
        collisionDetection={collisions}
        onDragStart={dragStart}
        onDragEnd={dragEnd}
        onDragCancel={() => setDragging(null)}
      >
        {!byEpic ? (
          <div className="kanban-columns">
            {columns.map((column) => (
              <BoardColumn
                key={column.id}
                column={column}
                dragTarget={dragTargetOf(column.id)}
                collapsed={strips.has(column.id)}
                onExpand={() => expand(column.id)}
                header={filterOf(column)}
                {...(column.status === 'in_progress' && aiDisabledReason ? { title: aiDisabledReason } : {})}
              >
                {shownCards(column).map(renderCard)}
              </BoardColumn>
            ))}
          </div>
        ) : (
          lanes
            .filter((l) => epicFilter === 'all' || (l.epicId ?? 'none') === epicFilter)
            .map((lane, index, shown) => {
              const key = lane.epicId ?? 'none';
              const isCollapsed = collapsed.has(key);
              const name = laneLabel(lane);
              const { done, total, doneWeight, totalWeight } = lane.progress;
              return (
                <section
                  key={key}
                  aria-label={`Lane ${name}`}
                  className={`lane${lane.colour !== null ? ` epic-colour-${lane.colour}` : ''}`}
                >
                  <header
                    className={`lane-header${lane.status === 'ready_for_review' ? ' lane-header-review' : ''}`}
                    draggable={lane.epicId !== null}
                    onDragStart={() => setDraggedLane(lane.epicId)}
                    onDragOver={(e) => draggedLane && lane.epicId && e.preventDefault()}
                    onDrop={() => {
                      if (draggedLane && lane.epicId && draggedLane !== lane.epicId) moveLane(draggedLane, lane.epicId);
                      setDraggedLane(null);
                    }}
                  >
                    <button
                      className="btn btn-secondary"
                      type="button"
                      aria-expanded={!isCollapsed}
                      aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} ${name}`}
                      onClick={() =>
                        setCollapsed((c) => {
                          const next = new Set(c);
                          if (next.has(key)) next.delete(key);
                          else next.add(key);
                          return next;
                        })
                      }
                    >
                      {isCollapsed ? '▸' : '▾'}
                    </button>{' '}
                    <strong>{name}</strong> <span className="badge">{lane.status.replaceAll('_', ' ')}</span>{' '}
                    <span>
                      {done}/{total} done · {doneWeight}/{totalWeight} points
                    </span>
                    <progress value={doneWeight} max={Math.max(totalWeight, 1)} aria-label={`Progress of ${name}`} />
                    {(lane.dependsOn?.length ?? 0) > 0 && (
                      <span className="hint lane-depends">depends on {lane.dependsOn!.join(', ')}</span>
                    )}
                    {lane.epicId &&
                      !lane.named &&
                      onReviewEpic &&
                      (lane.status === 'ready_for_review' || lane.status === 'done' || lane.status === 'merged') && (
                        <button
                          className={`btn btn-sm ${lane.status === 'ready_for_review' ? 'btn-primary' : 'btn-secondary'}`}
                          type="button"
                          aria-label={`Review epic ${lane.epicId}`}
                          onClick={() => onReviewEpic(lane.epicId!)}
                        >
                          {lane.status === 'ready_for_review' ? 'Review epic' : 'Epic review'}
                        </button>
                      )}
                    {lane.epicId && !lane.named && onStartEpic && (
                      <button
                        className="btn btn-secondary btn-sm"
                        type="button"
                        aria-label={`Start epic ${lane.epicId}`}
                        disabled={aiDisabledReason !== null}
                        title={aiDisabledReason ?? undefined}
                        onClick={() => onStartEpic(lane.epicId!)}
                      >
                        Start epic
                      </button>
                    )}
                    {lane.epicId && !lane.named && (
                      <>
                        <button
                          className="btn btn-secondary"
                          type="button"
                          aria-label={`Move lane ${lane.epicId} up`}
                          disabled={index === 0}
                          onClick={() => moveLane(lane.epicId!, shown[index - 1]!.epicId!)}
                        >
                          ↑
                        </button>
                        <button
                          className="btn btn-secondary"
                          type="button"
                          aria-label={`Move lane ${lane.epicId} down`}
                          disabled={!shown[index + 1]?.epicId || shown[index + 1]?.named === true}
                          onClick={() => {
                            const next = shown[index + 1]!.epicId!;
                            moveLane(next, lane.epicId!);
                          }}
                        >
                          ↓
                        </button>
                      </>
                    )}
                  </header>
                  {!isCollapsed && (
                    <div className="kanban-columns">
                      {columns.map((column) => {
                        const cards = column.cards.filter((c) => (c.epicId ?? null) === lane.epicId);
                        const laneColumn = { ...column, cards };
                        return (
                          <BoardColumn
                            key={column.id}
                            column={laneColumn}
                            droppableId={`lane:${key}:${column.id}`}
                            label={`${name} · ${column.label} (${cards.length})`}
                            dragTarget={dragTargetOf(column.id)}
                            header={filterOf(laneColumn)}
                            {...(column.status === 'in_progress' && aiDisabledReason ? { title: aiDisabledReason } : {})}
                          >
                            {shownCards(laneColumn).map(renderCard)}
                          </BoardColumn>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })
        )}
      </DndContext>
      {laneChange && (
        <Dialog role="alertdialog" title={<>Move {laneChange.storyId} to another epic?</>} onClose={() => setLaneChange(null)}>
          <p>
            {laneChange.epicId ? `${laneChange.storyId} will belong to ${laneChange.epicId}.` : `${laneChange.storyId} will have no epic.`}
          </p>
          <div className="dialog-footer">
            <button className="btn btn-secondary" type="button" onClick={() => setLaneChange(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                const change = laneChange;
                setLaneChange(null);
                const card = board.columns.flatMap((c) => c.cards).find((c) => c.storyId === change.storyId);
                void onSetEpic!(change.storyId, change.epicId).then(() => {
                  if (card && card.status !== change.to) requestMove(change.storyId, change.to, change.beforeStoryId);
                });
              }}
            >
              Move
            </button>
          </div>
        </Dialog>
      )}
      {lines.length > 0 && (
        <svg className="connectors" aria-hidden="true">
          {lines.map((l) => (
            <line key={l.key} data-connector={l.kind} className={`connector connector-${l.kind}`} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} />
          ))}
        </svg>
      )}
      {confirm && (
        <Dialog role="alertdialog" title={<>Queue behind unstarted stories?</>} onClose={() => setConfirm(null)}>
          <p>{confirm.warning}</p>
          <div className="dialog-footer">
            <button className="btn btn-secondary" type="button" onClick={() => setConfirm(null)}>
              Cancel
            </button>
            <button
              className="btn btn-primary"
              type="button"
              onClick={() => {
                const { storyId, beforeStoryId, stageId } = confirm;
                setConfirm(null);
                void move(storyId, 'in_progress', beforeStoryId, stageId);
              }}
            >
              Queue anyway
            </button>
          </div>
        </Dialog>
      )}
      {choiceCard && board.stages && stageChoice && (
        <StageDropMenu
          card={choiceCard}
          stages={board.stages}
          onCancel={() => setStageChoice(null)}
          onChoose={(stageId) => {
            const { storyId, beforeStoryId } = stageChoice;
            setStageChoice(null);
            requestMove(storyId, 'in_progress', beforeStoryId, stageId);
          }}
        />
      )}
      {switchTo && (
        <Dialog
          role="alertdialog"
          title="Discard changes?"
          description="The open section has unsaved changes."
          onClose={() => setSwitchTo(null)}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setSwitchTo(null)}>
                Keep editing
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => {
                  drawerDirty.current = false;
                  setOpenStory(switchTo.storyId);
                  setSwitchTo(null);
                }}
              >
                Discard
              </button>
            </>
          }
        />
      )}
      {openCard && (
        <StoryDrawer
          key={openCard.storyId}
          card={openCard}
          board={board}
          onRemoveFromQueue={() => void move(openCard.storyId, 'ready', null)}
          {...(onAddDependency ? { onAddDependency: (d) => onAddDependency(openCard.storyId, d) } : {})}
          {...(onRemoveDependency ? { onRemoveDependency: (d) => onRemoveDependency(openCard.storyId, d) } : {})}
          onClose={() => setOpenStory(null)}
          onDirtyChange={onDrawerDirty}
          onOpenStory={(storyId) => setOpen(storyId)}
          {...(session && projectId ? { session, projectId } : {})}
          {...(onOpenArtifact ? { onOpenArtifact } : {})}
          {...(onOpenElement ? { onOpenElement } : {})}
          {...(onCreateFeature ? { onCreateFeature } : {})}
          {...(onAskInChat ? { onAskInChat } : {})}
          {...(onOpenPending ? { onOpenPending } : {})}
          {...(renderReview ? { review: renderReview(openCard.storyId) } : {})}
          {...(renderDetails ? { details: renderDetails(openCard.storyId) } : {})}
          {...(renderTimeline && openCard.stage ? { timeline: renderTimeline(openCard) } : {})}
          {...(onBlockedAction
            ? {
                onBlockedAction: (action: BlockedAction) =>
                  void onBlockedAction(openCard.storyId, action).then((o) =>
                    setRejection(o.ok ? undefined : `${openCard.storyId}: ${o.reason}`),
                  ),
              }
            : {})}
          {...(onStageAction
            ? {
                onStageAction: (action: StageAction) =>
                  void onStageAction(openCard.storyId, action).then((o) =>
                    setRejection(o.ok ? undefined : `${openCard.storyId}: ${o.reason}`),
                  ),
              }
            : {})}
        />
      )}
    </div>
  );
}
