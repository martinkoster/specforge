// SPDX-License-Identifier: Apache-2.0
// Stage timeline (US-171, FR-151, UF-28, ui_design_concept §8.4): the stages of a story's pipeline pass with status,
// duration, counters (decisions · deviations · questions · assumptions · DoD), skill and version and commit. The
// review shows the horizontal variant — *Overall diff* first and selected by default, a selected stage opens its
// sections (Diff of its commit, Plan, Decisions, Questions, Assumptions, Definition of done; empty ones hidden). The
// story drawer shows the compact vertical variant with the current stage marked; a step expands the same sections.
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import { RunDecisionLog, Skeleton, StatusBadge, type Tone } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';
import { RunQuestions } from '../executions/RunQuestions.js';
import { AssumptionList } from './AssumptionList.js';
import { ChangedFiles } from './ChangedFiles.js';
import { DodChecklist, latestAttempt, type CheckResults } from './DodChecklist.js';

export type Timeline = QueryOutput<'stories.timeline'>;
type Entry = Timeline['entries'][number];
type Result = QueryOutput<'runs.result'>;

const STATUS: Record<Entry['status'], { status: string; label: string; tone: Tone }> = {
  done: { status: 'completed', label: 'Done', tone: 'success' },
  failed: { status: 'failed', label: 'Failed', tone: 'danger' },
  running: { status: 'running', label: 'Running', tone: 'info' },
  waiting: { status: 'awaiting_answer', label: 'Waiting', tone: 'warning' },
  not_started: { status: 'not_started', label: 'Not started', tone: 'neutral' },
};

/** 400 ms → "< 1 s", 90 s → "1 min 30 s", 65 min → "1 h 5 min". */
export function formatDuration(ms: number): string {
  const s = Math.floor(ms / 1000);
  if (s < 1) return '< 1 s';
  if (s < 60) return `${s} s`;
  const min = Math.floor(s / 60);
  if (min < 60) return s % 60 === 0 ? `${min} min` : `${min} min ${s % 60} s`;
  return min % 60 === 0 ? `${Math.floor(min / 60)} h` : `${Math.floor(min / 60)} h ${min % 60} min`;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Counter pills; warnings (deviations, open questions, unconfirmed assumptions, DoD gaps) in the warning style. */
function Counters({ entry }: { entry: Entry }) {
  const c = entry.counts;
  const pills: { key: string; text: string; warn: boolean }[] = [];
  if (c.decisions > 0) pills.push({ key: 'd', text: plural(c.decisions, 'decision'), warn: false });
  if (c.deviations > 0) pills.push({ key: 'v', text: plural(c.deviations, 'deviation'), warn: true });
  if (c.questions > 0) pills.push({ key: 'q', text: plural(c.questions, 'question'), warn: c.openQuestions > 0 });
  if (c.assumptions > 0) pills.push({ key: 'a', text: plural(c.assumptions, 'assumption'), warn: c.unconfirmedAssumptions > 0 });
  if (c.dodTotal > 0) pills.push({ key: 'o', text: `DoD ${c.dodMet}/${c.dodTotal}`, warn: c.dodMet < c.dodTotal });
  if (entry.needsCorrection) pills.push({ key: 'n', text: 'Needs correction', warn: true });
  if (pills.length === 0) return null;
  return (
    <span className="stage-counters">
      {pills.map((p) => (
        <span key={p.key} className={p.warn ? 'stage-pill stage-pill-warning' : 'stage-pill'}>
          {p.text}
        </span>
      ))}
    </span>
  );
}

function StepContent({ entry }: { entry: Entry }) {
  const status = STATUS[entry.status];
  return (
    <>
      <span className="stage-step-head">
        <span className="stage-step-seq">{entry.seq}</span>
        <span className="stage-step-name">{entry.name}</span>
        <StatusBadge status={status.status} label={status.label} tone={status.tone} />
        {entry.durationMs !== null && <span className="stage-step-meta">{formatDuration(entry.durationMs)}</span>}
      </span>
      {entry.status !== 'not_started' && <Counters entry={entry} />}
      {entry.reason && entry.status === 'failed' && <span className="stage-step-meta">{entry.reason}</span>}
      {(entry.skill || entry.commit) && (
        <span className="stage-step-meta">
          {entry.skill && (
            <span className="stage-skill">
              {entry.skill.name} · {entry.skill.source} · {entry.skill.version}
            </span>
          )}
          {entry.skill?.changed && <span className="badge badge-info">skill changed since this run</span>}
          {entry.commit && <code className="stage-commit">{entry.commit.slice(0, 7)}</code>}
        </span>
      )}
    </>
  );
}

/** Roving focus with automatic activation (Left/Right or Up/Down, Home, End) for a list of tabs. */
function useRovingKeys<T>(items: readonly T[], current: T, choose: (item: T) => void, vertical = false) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: KeyboardEvent) => {
    const index = items.indexOf(current);
    const next = {
      [vertical ? 'ArrowDown' : 'ArrowRight']: index + 1,
      [vertical ? 'ArrowUp' : 'ArrowLeft']: index - 1,
      Home: 0,
      End: items.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = (next + items.length) % items.length;
    choose(items[target]!);
    refs.current[target]?.focus();
  };
  const ref = (i: number) => (el: HTMLButtonElement | null) => void (refs.current[i] = el);
  return { onKeyDown, ref };
}

type Section = 'diff' | 'plan' | 'decisions' | 'questions' | 'assumptions' | 'dod';
const SECTION_LABELS: Record<Section, string> = {
  diff: 'Diff',
  plan: 'Plan',
  decisions: 'Decisions',
  questions: 'Questions',
  assumptions: 'Assumptions',
  dod: 'Definition of done',
};

/** The sections of one stage run; sections without content are hidden, not disabled. */
function StageDetails({ session, projectId, entry }: { session: CoreSession; projectId: string; entry: Entry }) {
  const runId = entry.runId;
  const sections = (
    [
      ['diff', entry.files > 0],
      ['plan', entry.hasPlan],
      ['decisions', entry.counts.decisions > 0],
      ['questions', entry.counts.questions > 0],
      ['assumptions', entry.counts.assumptions > 0],
      ['dod', entry.counts.dodTotal > 0],
    ] as const
  )
    .filter(([, shown]) => shown)
    .map(([s]) => s as Section);
  const [section, setSection] = useState<Section | undefined>(sections[0]);
  const [result, setResult] = useState<Result | undefined>(undefined);
  const [checks, setChecks] = useState<CheckResults>([]);
  const keys = useRovingKeys(sections, section, setSection);

  useEffect(() => {
    if (!runId) return;
    let live = true;
    void session
      .client()
      .query('runs.result', { runId })
      .then(
        (r) => live && setResult(r),
        () => live && setResult(null),
      );
    void session
      .client()
      .query('runs.checks', { runId })
      .then(
        (c) => live && setChecks(latestAttempt(c)),
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [session, runId]);

  let body: ReactNode = null;
  if (!runId) body = <p>This stage has not run yet.</p>;
  else if (sections.length === 0) body = <p>Nothing was reported for this stage.</p>;
  else if (result === undefined && (section === 'diff' || section === 'plan' || section === 'dod'))
    body = <Skeleton label="Loading the stage" lines={2} />;
  else if (section === 'diff')
    body = (
      <ChangedFiles
        session={session}
        projectId={projectId}
        runId={runId}
        files={result?.computedFiles ?? []}
        scope="stage"
        label={`Changes of ${entry.name}`}
      />
    );
  else if (section === 'plan') body = <div className="stage-plan">{result?.result?.plan ?? ''}</div>;
  else if (section === 'decisions') body = <RunDecisionLog session={session} runId={runId} />;
  else if (section === 'questions') body = <RunQuestions session={session} runId={runId} />;
  else if (section === 'assumptions') body = <AssumptionList session={session} runId={runId} />;
  else if (section === 'dod') body = <DodChecklist session={session} runId={runId} items={result?.dodItems ?? []} checks={checks} />;

  return (
    <section aria-label={`Stage ${entry.name}`} className="stage-details">
      {runId && sections.length > 0 && (
        <div role="tablist" aria-label="Stage sections" className="stage-sections" onKeyDown={keys.onKeyDown}>
          {sections.map((s, i) => (
            <button
              key={s}
              ref={keys.ref(i)}
              type="button"
              role="tab"
              className="stage-section-tab"
              aria-selected={s === section}
              tabIndex={s === section ? 0 : -1}
              onClick={() => setSection(s)}
            >
              {SECTION_LABELS[s]}
            </button>
          ))}
        </div>
      )}
      <div role={runId && sections.length > 0 ? 'tabpanel' : undefined} className="stage-section-body">
        {body}
      </div>
    </section>
  );
}

export interface StageTimelineProps {
  session: CoreSession;
  projectId: string;
  storyId: string;
  /** `full` in the review, `compact` in the story drawer. */
  variant?: 'full' | 'compact';
  /** Reloads the timeline when it changes (the story moved, a stage finished). */
  refreshKey?: unknown;
  /** The selected stage; null is the overall diff (full variant). */
  onSelect?(stageId: string | null): void;
  /** Called after every load, also without a pass (no entries). */
  onLoaded?(timeline: Timeline): void;
}

export function StageTimeline({ session, projectId, storyId, variant = 'full', refreshKey, onSelect, onLoaded }: StageTimelineProps) {
  const [timeline, setTimeline] = useState<Timeline | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const loaded = useRef(onLoaded);
  loaded.current = onLoaded;

  useEffect(() => {
    let live = true;
    void session
      .client()
      .query('stories.timeline', { projectId, storyId })
      .then(
        (t) => {
          if (!live) return;
          setTimeline(t);
          loaded.current?.(t);
        },
        // The timeline is supplementary: the review stays usable without it.
        () => undefined,
      );
    return () => {
      live = false;
    };
  }, [session, projectId, storyId, refreshKey]);

  const choose = useCallback(
    (stageId: string | null) => {
      setSelected(stageId);
      onSelect?.(stageId);
    },
    [onSelect],
  );
  const ids: (string | null)[] = [null, ...(timeline?.entries.map((e) => e.stageId) ?? [])];
  const keys = useRovingKeys(ids, selected, choose);

  if (!timeline || timeline.entries.length === 0) return null;
  const entry = timeline.entries.find((e) => e.stageId === selected);

  if (variant === 'compact') {
    return (
      <ol aria-label="Stage timeline" className="stage-list">
        {timeline.entries.map((e) => (
          <li
            key={e.stageId}
            className={e.current ? 'stage-list-item stage-list-current' : 'stage-list-item'}
            aria-current={e.current ? 'step' : undefined}
          >
            <button
              type="button"
              className="stage-list-toggle"
              aria-expanded={selected === e.stageId}
              onClick={() => choose(selected === e.stageId ? null : e.stageId)}
            >
              <span className="stage-dot" aria-hidden="true" />
              <span className="stage-step-body">
                <StepContent entry={e} />
              </span>
            </button>
            {selected === e.stageId && <StageDetails key={e.runId ?? e.stageId} session={session} projectId={projectId} entry={e} />}
          </li>
        ))}
      </ol>
    );
  }

  return (
    <section className="stage-timeline" aria-label="Stages">
      <div role="tablist" aria-label="Stage timeline" className="stage-steps" onKeyDown={keys.onKeyDown}>
        <button
          ref={keys.ref(0)}
          type="button"
          role="tab"
          className="stage-step stage-step-overall"
          aria-selected={selected === null}
          tabIndex={selected === null ? 0 : -1}
          onClick={() => choose(null)}
        >
          <span className="stage-step-name">Overall diff</span>
          <span className="stage-step-meta">{plural(timeline.overall.files.length, 'file')}</span>
        </button>
        {timeline.entries.map((e, i) => (
          <button
            key={e.stageId}
            ref={keys.ref(i + 1)}
            type="button"
            role="tab"
            className={e.current ? 'stage-step stage-step-current' : 'stage-step'}
            aria-selected={selected === e.stageId}
            tabIndex={selected === e.stageId ? 0 : -1}
            onClick={() => choose(e.stageId)}
          >
            <StepContent entry={e} />
          </button>
        ))}
      </div>
      {entry && <StageDetails key={entry.runId ?? entry.stageId} session={session} projectId={projectId} entry={entry} />}
    </section>
  );
}
