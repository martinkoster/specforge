// SPDX-License-Identifier: Apache-2.0
// AI actions of the story drawer (US-207, US-208; FR-178, FR-179, ADR-038 (3), ui_design_concept.md §8.8): the *AI ▾*
// menu, the *Refine with AI* popover (whole story or one section), the compact run row with *Cancel* and the questions
// chip, the proposal in *Review changes* (with the Ready guard of `specs.keep`) and the AI review's findings above the
// sections. Not offered actions are disabled with their reason (limited mode, read-only story).
import { ShieldQuestion, Sparkles } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Callout, Icon, Menu, type MenuItem } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';
import { RunQuestionsChip } from '../questions/QuestionChips.js';
import { FindingItem, sortFindings, type Finding } from '../specs/ArtifactAiPanel.js';
import { ReviewChangesDialog, keepError, type KeepOptions, type SpecReview } from '../specs/ReviewChangesDialog.js';
import type { StoryDetails } from './StoryDetailsTab.js';
import { SplitReviewDialog, type SplitProposalView } from './SplitReviewDialog.js';

/** How long a finding's section stays outlined (US-208 AC-2). */
export const OUTLINE_MS = 2000;
/** The story file's hash when the last AI review finished (US-208 AC-4), per machine. */
const reviewedKey = (projectId: string, path: string) => `specforge.storyReview.${projectId}.${path}`;

type Run = { runId: string; kind: 'refine' | 'review' | 'fix' | 'split' };
const RUN_LABEL: Record<Run['kind'], string> = {
  refine: 'Refining with AI…',
  review: 'AI review running…',
  fix: 'Applying the fix…',
  split: 'Splitting the story…',
};

export interface StoryAiOptions {
  session: CoreSession | undefined;
  projectId: string | undefined;
  storyId: string;
  details: StoryDetails | null;
  /** A kept proposal changed the story: reload its details. */
  onChanged(): void;
  /** *Ask in chat* (US-211): opens a chat thread with the story attached. */
  onAskInChat?(): void;
  /** Opens the pending decisions (a permission request of the drawer's run; the drawer covers the header counter). */
  onOpenPending?(): void;
}

export interface StoryAi {
  /** The *AI ▾* menu for the drawer header. */
  menu: ReactNode;
  /** Refine form, run row and dialogs, shown above the tabs. */
  panel: ReactNode;
  /** The findings callout for the *Details* tab. */
  findings: ReactNode;
  openFindings: number;
  /** The section outlined for a moment (finding location). */
  outlined: string | null;
  /** A section's `⋯` menu (null when refining is not offered). */
  sectionActions(section: { id: string; heading: string }): ReactNode;
}

/** The section a finding points at: its heading or a line starting with the element id (`AC-1:`). */
function sectionOf(details: StoryDetails, elementId: string): string | null {
  const id = elementId.toLowerCase();
  const match = details.sections.find(
    (s) =>
      s.heading.toLowerCase().includes(id) || s.body.split('\n').some((line) => new RegExp(`\\b${escape(elementId)}\\b`, 'i').test(line)),
  );
  return match?.id ?? null;
}
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export function useStoryAi({ session, projectId, storyId, details, onChanged, onAskInChat, onOpenPending }: StoryAiOptions): StoryAi {
  const [form, setForm] = useState<{ mode: 'refine' | 'split'; scope: string; instruction: string } | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const [review, setReview] = useState<SpecReview | null>(null);
  const [split, setSplit] = useState<SplitProposalView | null>(null);
  const [awaitingPermission, setAwaitingPermission] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [findings, setFindings] = useState<Finding[]>([]);
  const [reviewedHash, setReviewedHash] = useState<string | null>(null);
  const [outlined, setOutlined] = useState<string | null>(null);
  const outlineTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const path = details?.path ?? null;
  const fail = (e: unknown) => setError(e instanceof Error ? e.message : String(e));

  const loadFindings = useCallback(async () => {
    if (!session || !projectId || !path) return;
    setFindings(sortFindings(await session.client().query('quality.findings', { projectId, path })));
  }, [session, projectId, path]);

  useEffect(() => {
    if (!projectId || !path) return;
    setReviewedHash(globalThis.localStorage?.getItem(reviewedKey(projectId, path)) ?? null);
    void loadFindings().catch(() => setFindings([]));
  }, [projectId, path, loadFindings]);

  // The latest details hash for the event handlers (a check finishing records the reviewed file version).
  const hash = useRef(details?.hash ?? null);
  hash.current = details?.hash ?? null;
  const active = useRef<Run | null>(null);
  active.current = run;

  useEffect(() => {
    if (!session || !projectId || !path) return;
    const client = session.client();
    const offs = [
      client.subscribe('quality.checked', (e) => {
        if (e.projectId !== projectId || e.path !== path) return;
        if (hash.current) {
          globalThis.localStorage?.setItem(reviewedKey(projectId, path), hash.current);
          setReviewedHash(hash.current);
        }
        setRun((r) => (r?.kind === 'review' ? null : r));
        void loadFindings().catch(() => undefined);
      }),
      client.subscribe('spec.reviewReady', (e) => {
        const current = active.current;
        if (e.projectId !== projectId || current?.runId !== e.runId || current.kind === 'review') return;
        if (current.kind === 'split') void client.query('specs.splitProposal', { runId: e.runId }).then(setSplit).catch(fail);
        else void client.query('specs.review', { runId: e.runId }).then(setReview).catch(fail);
      }),
    ];
    return () => offs.forEach((off) => off());
  }, [session, projectId, path, loadFindings]);

  useEffect(() => () => clearTimeout(outlineTimer.current), []);

  // A permission request of the running action (refine/fix write the story file): the run row offers the pending list.
  const runId = run?.runId ?? null;
  useEffect(() => {
    setAwaitingPermission(false);
    if (!session || !projectId || !runId) return;
    const client = session.client();
    let active = true;
    const check = () =>
      void client
        .query('pending.list', { projectId })
        .then((groups) => {
          if (!active) return;
          setAwaitingPermission(groups.some((g) => g.items.some((i) => i.kind === 'permission' && i.permission.runId === runId)));
        })
        .catch(() => undefined);
    const offs = [
      client.subscribe('pending.changed', (e) => e.projectId === projectId && check()),
      client.subscribe('permission.requested', (e) => e.projectId === projectId && check()),
    ];
    // The run may have asked before its id was known here (the start command answers after the run began).
    check();
    return () => {
      active = false;
      offs.forEach((off) => off());
    };
  }, [session, projectId, runId]);

  const started = (kind: Run['kind']) => (result: { ok: true; runId: string } | { ok: false; reason: string }) => {
    if (!result.ok) return setError(result.reason);
    setError(null);
    setForm(null);
    setRun({ runId: result.runId, kind });
  };

  const closeReview = () => {
    setReview(null);
    setSplit(null);
    setRun(null);
    onChanged();
    void loadFindings().catch(() => undefined);
  };

  if (!session || !projectId || !details) {
    return { menu: null, panel: null, findings: null, openFindings: 0, outlined: null, sectionActions: () => null };
  }
  const client = session.client();
  const { aiActions } = details;
  const busy = run !== null;

  const startForm = () => {
    if (!form) return;
    const instruction = form.instruction.trim();
    if (form.mode === 'split') {
      void client
        .command('specs.split', { projectId, storyId, ...(instruction ? { instruction } : {}) })
        .then(started('split'))
        .catch(fail);
      return;
    }
    void client
      .command('specs.refine', {
        projectId,
        path: details.path,
        instruction: form.instruction,
        ...(form.scope ? { section: form.scope } : {}),
      })
      .then(started('refine'))
      .catch(fail);
  };
  const startReview = () => void client.command('quality.check', { projectId, path: details.path }).then(started('review')).catch(fail);

  const hint = (reason: string | null) => (busy ? 'An AI action is running for this story.' : reason);
  const item = (label: string, reason: string | null, onSelect: () => void): MenuItem => {
    const why = hint(reason);
    return { label, onSelect, disabled: why !== null, ...(why ? { hint: why } : {}) };
  };
  const items: MenuItem[] = [
    item('Refine with AI…', aiActions.refine, () => setForm({ mode: 'refine', scope: '', instruction: '' })),
    item('AI review', aiActions.review, startReview),
    item('Split story…', aiActions.split, () => setForm({ mode: 'split', scope: '', instruction: '' })),
    ...(onAskInChat
      ? [
          {
            label: 'Ask in chat',
            onSelect: onAskInChat,
            disabled: aiActions.chat !== null,
            ...(aiActions.chat ? { hint: aiActions.chat } : {}),
          },
        ]
      : []),
  ];

  const menu = (
    <Menu
      label="AI actions"
      items={items}
      trigger={
        <>
          <Icon icon={Sparkles} /> AI ▾
        </>
      }
    />
  );

  const keep = async (options: KeepOptions) => {
    const result = await client.command('specs.keep', { runId: review!.runId, ...options });
    if (!result.ok) throw keepError(result);
    closeReview();
  };
  const discard = async () => {
    const result = await client.command('specs.discard', { runId: review!.runId });
    if (!result.ok) throw new Error(result.reason);
    closeReview();
  };

  const panel = (
    <>
      {error && (
        <p role="alert" className="field-error">
          {error}
        </p>
      )}
      {form && (
        <form
          className="story-ai-form"
          aria-label={form.mode === 'split' ? 'Split story' : 'Refine with AI'}
          onSubmit={(e) => {
            e.preventDefault();
            startForm();
          }}
        >
          {form.mode === 'refine' && (
            <label className="field">
              <span>Scope</span>
              <select
                className="select"
                aria-label="Scope"
                value={form.scope}
                onChange={(e) => setForm({ ...form, scope: e.target.value })}
              >
                <option value="">Whole story</option>
                {details.sections
                  .filter((s) => s.heading)
                  .map((s) => (
                    <option key={s.id} value={s.heading}>
                      {s.heading}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label className="field">
            <span>{form.mode === 'split' ? 'Instruction (optional)' : 'Instruction'}</span>
            <textarea
              className="textarea"
              aria-label={form.mode === 'split' ? 'Instruction (optional)' : 'Instruction'}
              rows={3}
              autoFocus
              value={form.instruction}
              onChange={(e) => setForm({ ...form, instruction: e.target.value })}
            />
          </label>
          <div className="story-ai-form-actions">
            <button className="btn btn-primary btn-sm" type="submit" disabled={form.mode === 'refine' && form.instruction.trim() === ''}>
              Start
            </button>
            <button className="btn btn-secondary btn-sm" type="button" onClick={() => setForm(null)}>
              Cancel
            </button>
          </div>
        </form>
      )}
      {run && !review && !split && (
        <div className="story-run-row" role="status" aria-label="AI run">
          <span className="story-run-label">{RUN_LABEL[run.kind]}</span>
          {awaitingPermission &&
            (onOpenPending ? (
              <button className="btn btn-attention btn-sm" type="button" onClick={onOpenPending}>
                <Icon icon={ShieldQuestion} />
                Awaiting permission — review
              </button>
            ) : (
              <span>Awaiting permission</span>
            ))}
          <RunQuestionsChip runId={run.runId} />
          <button
            className="btn btn-ghost btn-sm"
            type="button"
            onClick={() =>
              void client
                .command('runs.cancel', { runId: run.runId })
                .then((r) => (r.ok ? undefined : setError(r.reason)))
                .catch(fail)
            }
          >
            Cancel
          </button>
        </div>
      )}
      {split && (
        <SplitReviewDialog
          storyId={storyId}
          proposal={split}
          onKeep={async () => {
            const result = await client.command('specs.keepSplit', { runId: split.runId });
            if (!result.ok) throw new Error(result.reason);
            closeReview();
          }}
          onDiscard={async () => {
            const result = await client.command('specs.discardSplit', { runId: split.runId });
            if (!result.ok) throw new Error(result.reason);
            closeReview();
          }}
          onClose={() => setSplit(null)}
        />
      )}
      {review && (
        <ReviewChangesDialog
          review={review}
          onKeep={keep}
          onDiscard={discard}
          onFix={async () => {
            const result = await client.command('specs.fix', { runId: review.runId });
            if (!result.ok) throw new Error(result.reason);
            setReview(null);
            setRun({ runId: result.runId, kind: run?.kind ?? 'refine' });
          }}
          onClose={() => setReview(null)}
        />
      )}
    </>
  );

  const outdated = reviewedHash !== null && reviewedHash !== details.hash;
  const jump = (elementId: string) => {
    const section = sectionOf(details, elementId);
    if (!section) return;
    clearTimeout(outlineTimer.current);
    setOutlined(section);
    outlineTimer.current = setTimeout(() => setOutlined(null), OUTLINE_MS);
  };
  const openFindings = findings.filter((f) => f.state === 'open').length;
  const findingsNode =
    findings.length > 0 ? (
      <Callout tone="warning" role="region" label="AI review findings" title={`AI review — ${openFindings} open`}>
        <ul className="story-findings">
          {findings.map((f) => (
            <FindingItem
              key={f.id}
              finding={f}
              outdated={outdated}
              fixDisabled={hint(aiActions.refine)}
              onJump={jump}
              onFix={() => void client.command('quality.applyFix', { findingId: f.id }).then(started('fix')).catch(fail)}
              onDismiss={(reason) =>
                void client
                  .command('quality.dismiss', { findingId: f.id, reason })
                  .then((r) => (r.ok ? loadFindings() : setError(r.reason)))
                  .catch(fail)
              }
            />
          ))}
        </ul>
      </Callout>
    ) : null;

  const sectionActions = (section: { id: string; heading: string }) =>
    aiActions.refine === null && section.heading ? (
      <Menu
        label={`More actions for ${section.heading}`}
        items={[item('Refine with AI…', null, () => setForm({ mode: 'refine', scope: section.heading, instruction: '' }))]}
      />
    ) : null;

  return { menu, panel, findings: findingsNode, openFindings, outlined, sectionActions };
}
