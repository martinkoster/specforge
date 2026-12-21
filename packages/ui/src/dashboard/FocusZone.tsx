// SPDX-License-Identifier: Apache-2.0
// Focus zone of the dashboard (US-141, FR-135, UF-12): the next step and chips for what is waiting for the user —
// pending decisions, decisions to review, an open workshop, draft features and open setup items.
import { ArrowRightCircle } from 'lucide-react';
import { useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { Icon } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';
import { ReviewDecisionsButton } from '../decisions/ReviewDecisionsButton.js';
import { SetupChecklist, type SetupTarget } from './SetupChecklist.js';
import { QuestionsWaitingChip } from '../questions/QuestionChips.js';
import { useQuestions } from '../questions/QuestionsHost.js';

type NextStep = NonNullable<QueryOutput<'shell.state'>['nextStep']>;
type Workshop = QueryOutput<'workshop.current'>;
type Draft = QueryOutput<'features.wizard.drafts'>[number];

const DRAFT_CHIPS = 3;

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export interface FocusZoneProps {
  session: CoreSession;
  projectId: string;
  nextStep: NextStep | null;
  onNextStep(target: NextStep['target']): void;
  /** Pending permission decisions (FR-033); `null` while the dashboard is loading. */
  pendingDecisions: number | null;
  onOpenPending(): void;
  workshop: Workshop;
  onResumeWorkshop?(): void;
  drafts: readonly Draft[];
  onResumeDraft?(id: string): void;
  onSetupItem?(target: SetupTarget): void;
  refreshKey?: unknown;
}

export function FocusZone({
  session,
  projectId,
  nextStep,
  onNextStep,
  pendingDecisions,
  onOpenPending,
  workshop,
  onResumeWorkshop,
  drafts,
  onResumeDraft,
  onSetupItem,
  refreshKey,
}: FocusZoneProps) {
  const [decisions, setDecisions] = useState(0);
  const [setup, setSetup] = useState<{ open: number; dismissed: boolean }>({ open: 0, dismissed: true });
  const [setupOpen, setSetupOpen] = useState(false);
  const [allDrafts, setAllDrafts] = useState(false);
  const waitingQuestions = useQuestions()?.pending.length ?? 0;

  const shownDrafts = onResumeDraft ? (allDrafts ? drafts : drafts.slice(0, DRAFT_CHIPS)) : [];
  const moreDrafts = onResumeDraft ? drafts.length - shownDrafts.length : 0;
  const setupChip = onSetupItem !== undefined && !setup.dismissed && setup.open > 0;
  const covered = workshop ? workshop.session.keyPoints.filter((k) => k.coverage === 'covered').length : 0;
  const nothing =
    !nextStep &&
    !pendingDecisions &&
    waitingQuestions === 0 &&
    decisions === 0 &&
    !(workshop && onResumeWorkshop) &&
    shownDrafts.length === 0 &&
    !setupChip;

  return (
    <section aria-label="Waiting for you" className="focus-zone">
      <h2 className="focus-zone-title">Waiting for you</h2>
      {nextStep && (
        <section aria-label="Next step" className="callout callout-info next-step">
          <Icon icon={ArrowRightCircle} className="callout-icon" />
          <div className="callout-body">
            <strong className="callout-title">Next step</strong>
            <p className="callout-text">{nextStep.reason}</p>
          </div>
          <button className="btn btn-primary" type="button" onClick={() => onNextStep(nextStep.target)}>
            {nextStep.label}
          </button>
        </section>
      )}
      <ul aria-label="Items waiting for you" className="focus-chips">
        {/* US-158 AC-4: *n questions waiting* opens the oldest question batch. */}
        {waitingQuestions > 0 && (
          <li>
            <QuestionsWaitingChip className="btn btn-secondary btn-sm focus-chip" />
          </li>
        )}
        {pendingDecisions ? (
          <li>
            <button className="btn btn-secondary btn-sm focus-chip" type="button" onClick={onOpenPending}>
              {plural(pendingDecisions, 'pending decision')}
            </button>
          </li>
        ) : null}
        <li className={decisions === 0 ? 'focus-chip-slot' : undefined}>
          <ReviewDecisionsButton
            session={session}
            projectId={projectId}
            refreshKey={refreshKey}
            className="btn btn-secondary btn-sm focus-chip"
            onCount={setDecisions}
          />
        </li>
        {workshop && onResumeWorkshop && (
          <li>
            <button
              className="btn btn-secondary btn-sm focus-chip"
              type="button"
              aria-label={`Resume the ${workshop.session.state === 'paused' ? 'paused' : 'open'} workshop (${covered} of ${workshop.session.keyPoints.length} key points)`}
              onClick={onResumeWorkshop}
            >
              {workshop.session.state === 'paused' ? 'Workshop paused' : 'Workshop in progress'} · {covered}/
              {workshop.session.keyPoints.length}
            </button>
          </li>
        )}
        {shownDrafts.map((d) => (
          <li key={d.id}>
            <button
              className="btn btn-secondary btn-sm focus-chip"
              type="button"
              aria-label={`Resume ${d.title}`}
              onClick={() => onResumeDraft?.(d.id)}
            >
              Draft: {d.title}
            </button>
          </li>
        ))}
        {moreDrafts > 0 && (
          <li>
            <button
              className="btn btn-ghost btn-sm focus-chip"
              type="button"
              aria-label={`Show ${moreDrafts} more draft features`}
              onClick={() => setAllDrafts(true)}
            >
              +{moreDrafts} more
            </button>
          </li>
        )}
        {setupChip && (
          <li>
            <button
              className="btn btn-secondary btn-sm focus-chip"
              type="button"
              aria-expanded={setupOpen}
              onClick={() => setSetupOpen((v) => !v)}
            >
              Setup: {setup.open} open
            </button>
          </li>
        )}
      </ul>
      {onSetupItem && (
        <SetupChecklist
          session={session}
          projectId={projectId}
          onNavigate={onSetupItem}
          refreshKey={refreshKey}
          hidden={!setupOpen}
          onSummary={setSetup}
        />
      )}
      {nothing && <p className="field-hint focus-nothing">Nothing is waiting for you</p>}
    </section>
  );
}
