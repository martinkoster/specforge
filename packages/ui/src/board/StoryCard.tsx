// SPDX-License-Identifier: Apache-2.0
// Story card (US-038, US-041, US-043): ID, title, size, approval, execution/queue indicator, dependency badges,
// conflict files with Re-check, rework links (US-092), drag handle and the accessible "Move to" control.
import { blockedReasonText } from '@specforge/domain';
import { BlockedReason } from './BlockedReason.js';
import { OverlapWarning, type AddOverlapDependency } from './OverlapWarning.js';
import { GripVertical, Link2, LoaderCircle } from 'lucide-react';
import { StatusBadge, Tag, statusLabel, statusTone } from '../components/index.js';
import { Icon, STATUS_ICONS } from '../components/icons.js';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { COLUMN_LABELS, type BoardCard as Card, type BoardData, type BoardStatus as Status } from './types.js';
import { badgesFor, queueLabel } from './dependencies.js';
import { AwaitingAnswerChip } from '../questions/QuestionChips.js';
import { useQuestions } from '../questions/QuestionsHost.js';

const SUB_STATE_LABELS: Record<Card['subState'], string | null> = {
  none: null,
  queued: null,
  blocked_conflict: null,
  preparing: 'Preparing',
  running: 'Running',
  awaiting_permission: 'Awaiting permission',
  awaiting_answer: 'Awaiting answer',
  checking: 'Checking…',
  stage_done: 'Stage done',
  failed: 'Failed',
  interrupted: 'Interrupted',
};

/** US-091: the latest in-flight decision of the story. */
const IN_FLIGHT_LABEL = {
  continue: 'Continue unchanged',
  cancel: 'Cancel / dequeue',
  apply_in_corrections: 'Apply in corrections',
} as const;

/** US-167: what a card in a work stage can do (FR-142). */
export type StageAction = { kind: 'moveTo'; stageId: string } | { kind: 'continueAnyway' } | { kind: 'backToReady' };

export type Highlight = 'selected' | 'predecessor' | 'successor' | 'related' | 'dimmed' | undefined;

export interface StoryCardProps {
  card: Card;
  board: BoardData;
  highlight: Highlight;
  /** D50 (US-226 AC-2): the card is open in the story drawer (accent ring). */
  open?: boolean;
  register(storyId: string, element: HTMLElement | null): void;
  onMove(to: Status, stageId?: string): void;
  /** US-168 AC-4: the allowed targets of the card (pipeline board); the classic status list otherwise. */
  moveOptions?: { id: string; label: string; status: Status; stageId?: string }[];
  /** Retry / resume / discard of a failed or interrupted run (US-055). */
  onRecover?(): void;
  /** Colour index of the card's epic (US-039); null = no tag colour. */
  epicColour?: number | null;
  /** Epic lanes the card can move to (keyboard alternative to dragging between lanes, US-039 AC-3). */
  epicOptions?: { epicId: string | null; label: string }[];
  onChangeEpic?(epicId: string | null): void;
  /** Starting (→ In Progress) is disabled with this reason (US-013). */
  startDisabledReason?: string | null;
  onOpen(): void;
  onToggleDependencies(): void;
  onRecheck?(): void;
  /** *Add dependency* from the overlap warning (US-107 AC-3). */
  onAddOverlapDependency?: AddOverlapDependency;
  /** Move to <next stage>, Continue anyway, Back to Ready (US-167). */
  onStageAction?(action: StageAction): void;
  /** US-169 AC-1: the grouped view names the card's stage as a chip. */
  stageChip?: boolean;
  /** US-181 AC-3: *Clear blocked* of a card with the Blocked marker. */
  onClearBlocked?(): void;
}

/** US-181: the Blocked marker's text — `''` means no reason was given. */
export const blockedTitle = (reason: string) => (reason ? `Blocked: ${blockedReasonText(reason)}` : 'Blocked');

export function StoryCard({
  card,
  board,
  highlight,
  open = false,
  register,
  onMove,
  onOpen,
  onToggleDependencies,
  onRecheck,
  onAddOverlapDependency,
  startDisabledReason = null,
  onRecover,
  epicColour = null,
  epicOptions,
  onChangeEpic,
  onStageAction,
  moveOptions,
  stageChip = false,
  onClearBlocked,
}: StoryCardProps) {
  const blocked = card.blocked ?? null;
  const stage = card.stage ?? null;
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: card.storyId });
  const badges = badgesFor(board, card.storyId);
  const queued = card.subState === 'queued' || card.subState === 'blocked_conflict';
  const execution = queued ? queueLabel(board, card) : SUB_STATE_LABELS[card.subState];
  const conflict = card.subState === 'blocked_conflict' || card.queueReason === 'conflict';
  // US-158 AC-4: a card waiting for an answer opens the question card.
  const questions = useQuestions();
  const asking = card.subState === 'awaiting_answer' && (questions?.countForStory(card.storyId) ?? 0) > 0;
  const classes = ['card', isDragging && 'card-dragging', highlight && `card-${highlight}`, open && 'card-open'].filter(Boolean).join(' ');

  return (
    <article
      ref={(el) => {
        setNodeRef(el);
        register(card.storyId, el);
      }}
      aria-label={`${card.storyId} ${card.title}`}
      className={classes}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <header>
        <button
          type="button"
          ref={setActivatorNodeRef}
          className="drag-handle"
          {...attributes}
          {...listeners}
          aria-label={`Drag ${card.storyId}`}
        >
          <Icon icon={GripVertical} />
        </button>
        <button type="button" className="card-id link mono" aria-label={`Open ${card.storyId}`} onClick={onOpen}>
          {card.storyId}
        </button>
        <span className="card-status" title={statusLabel(card.subState !== 'none' ? card.subState : card.status)}>
          {card.subState === 'running' || card.subState === 'preparing' ? (
            <Icon icon={LoaderCircle} className="icon-spin" />
          ) : (
            <Icon icon={STATUS_ICONS[statusTone(card.subState !== 'none' ? card.subState : card.status)]} />
          )}
        </span>
      </header>
      <p className="card-title">{card.title}</p>
      {stage && (
        <div className="card-stage">
          <span className="stage-bar" aria-hidden="true">
            {Array.from({ length: stage.total }, (_, i) => (
              <span key={i} className={i < stage.seq ? 'stage-bar-segment stage-bar-segment-done' : 'stage-bar-segment'} />
            ))}
          </span>
          {stageChip ? (
            <>
              <span className="stage-chip">{stage.name}</span>
              <span>
                Stage {stage.seq} of {stage.total}
              </span>
            </>
          ) : (
            <span>
              Stage {stage.seq} of {stage.total} · {stage.name}
            </span>
          )}
        </div>
      )}
      <div className="card-badges">
        {card.epicId && <Tag {...(epicColour !== null ? { colour: epicColour } : {})}>{card.epicId}</Tag>}
        {card.size && <Tag>{card.size}</Tag>}
        {card.approval === 'approved' ? (
          <StatusBadge status="approved" label="Approved" />
        ) : (
          <StatusBadge status="draft" tone="warning" label="Draft" />
        )}
        {blocked !== null && <StatusBadge status="blocked_marker" tone="danger" label="Blocked" title={blockedTitle(blocked)} />}
        {badges.blockedBy > 0 && <StatusBadge status="blocked" tone="warning" label={`Blocked by ${badges.blockedBy}`} />}
        {badges.blocks > 0 && <StatusBadge status="blocks" label={`Blocks ${badges.blocks}`} />}
        {badges.related > 0 && <StatusBadge status="related" label="Related" title={`Related to ${card.related.join(', ')}`} />}
        {(card.dependsOn.length > 0 || badges.blocks > 0 || badges.related > 0) && (
          <button
            type="button"
            className="link"
            aria-label={`Show dependencies of ${card.storyId}`}
            aria-pressed={highlight === 'selected'}
            onClick={onToggleDependencies}
          >
            <Icon icon={Link2} />
          </button>
        )}
      </div>
      {blocked && <BlockedReason reason={blocked} className="card-notice card-blocked" />}
      {blocked !== null && onClearBlocked && (
        <button className="btn btn-secondary" type="button" aria-label={`Clear blocked: ${card.storyId}`} onClick={onClearBlocked}>
          Clear blocked
        </button>
      )}
      {execution && !asking && <p className="card-execution">{execution}</p>}
      {asking && <AwaitingAnswerChip storyId={card.storyId} />}
      {conflict && (
        <>
          <p className="card-notice">Conflicting files: {card.waitingFor.join(', ')}</p>
          {onRecheck && (
            <button className="btn btn-secondary" type="button" aria-label={`Re-check ${card.storyId}`} onClick={onRecheck}>
              Re-check
            </button>
          )}
        </>
      )}
      {card.statusNotice && !conflict && <p className="card-notice">{card.statusNotice}</p>}
      {card.inFlight && (
        <p className="card-notice card-in-flight">
          {card.inFlight.featureId}: {IN_FLIGHT_LABEL[card.inFlight.decision]}
        </p>
      )}
      {(card.reworkedBy?.length ?? 0) > 0 && <p className="card-notice card-rework">Reworked by {card.reworkedBy!.join(', ')}</p>}
      {/* US-161 AC-3: assumptions the agent made that nobody has confirmed yet. */}
      {(card.assumptions ?? 0) > 0 && (
        <p className="card-notice card-assumptions">
          {card.assumptions === 1 ? '1 assumption to confirm' : `${card.assumptions} assumptions to confirm`}
        </p>
      )}
      {(card.reworks?.length ?? 0) > 0 && <p className="card-notice card-rework">Reworks {card.reworks!.join(', ')}</p>}
      <OverlapWarning
        storyId={card.storyId}
        overlaps={card.overlaps ?? []}
        {...(onAddOverlapDependency ? { onAddDependency: onAddOverlapDependency } : {})}
      />
      {card.impact && (
        <p className="card-notice card-impact" title={`Changed: ${card.impact.sourceRef}`}>
          <StatusBadge status="impacted" label="Potentially impacted" /> <span>{card.impact.reason}</span>
        </p>
      )}
      {stage && onStageAction && (stage.moveTo || stage.continueAnyway || stage.backToReady) && (
        <div className="card-stage-actions">
          {stage.moveTo && (
            <button
              className="btn btn-primary"
              type="button"
              aria-label={`Move ${card.storyId} to ${stage.moveTo.name}`}
              onClick={() => onStageAction({ kind: 'moveTo', stageId: stage.moveTo!.id })}
            >
              Move to {stage.moveTo.name}
            </button>
          )}
          {stage.continueAnyway && (
            <button
              className="btn btn-secondary"
              type="button"
              aria-label={`Continue anyway with ${card.storyId}`}
              title="Start the next stage although the gate stopped; recorded in the run log."
              onClick={() => onStageAction({ kind: 'continueAnyway' })}
            >
              Continue anyway
            </button>
          )}
          {stage.backToReady && (
            <button
              className="btn btn-secondary"
              type="button"
              aria-label={`Back to Ready: ${card.storyId}`}
              onClick={() => onStageAction({ kind: 'backToReady' })}
            >
              Back to Ready
            </button>
          )}
        </div>
      )}
      {onRecover && (card.subState === 'failed' || card.subState === 'interrupted') && (
        <button className="btn btn-secondary" type="button" aria-label={`Recover ${card.storyId}`} onClick={onRecover}>
          Retry / resume…
        </button>
      )}
      {epicOptions && onChangeEpic && (
        <select
          className="select"
          aria-label={`Move ${card.storyId} to epic`}
          value=""
          onChange={(e) => e.target.value && onChangeEpic(e.target.value === 'none' ? null : e.target.value)}
        >
          <option value="">Epic…</option>
          {epicOptions
            .filter((o) => o.epicId !== (card.epicId ?? null))
            .map((o) => (
              <option key={o.epicId ?? 'none'} value={o.epicId ?? 'none'}>
                {o.label}
              </option>
            ))}
        </select>
      )}
      <label>
        <span className="visually-hidden">Move {card.storyId} to</span>
        <select
          className="select"
          aria-label={`Move ${card.storyId} to`}
          value=""
          onChange={(e) => {
            const value = e.target.value;
            if (!value) return;
            const option = moveOptions?.find((o) => o.id === value);
            if (option?.stageId) onMove(option.status, option.stageId);
            else onMove(option?.status ?? (value as Status));
          }}
        >
          <option value="">Move to…</option>
          {moveOptions?.map((o) => (
            <option
              key={o.id}
              value={o.id}
              disabled={o.status === 'in_progress' && card.status !== 'in_progress' && startDisabledReason !== null}
              title={o.status === 'in_progress' && startDisabledReason !== null ? startDisabledReason : undefined}
            >
              {o.label}
            </option>
          ))}
          {!moveOptions &&
            (Object.keys(COLUMN_LABELS) as Status[])
              .filter((s) => s !== card.status)
              .map((s) => (
                <option
                  key={s}
                  value={s}
                  disabled={s === 'in_progress' && startDisabledReason !== null}
                  title={s === 'in_progress' && startDisabledReason !== null ? startDisabledReason : undefined}
                >
                  {COLUMN_LABELS[s]}
                </option>
              ))}
        </select>
      </label>
    </article>
  );
}
