// SPDX-License-Identifier: Apache-2.0
// Pipeline editor (US-173, FR-139, UF-26, ui_design_concept §8.1): Settings → Pipeline shows the flow — fixed states as
// muted pills, work stages as cards, arrows labelled with gate and skill. A selected card or arrow opens the side panel
// (name, description; per transition skill, gate, write scope, max duration; the skill's summary). Stages are added on
// an arrow, reordered by drag or Alt+←/→, removed with Delete; validation runs live against the core. US-174: *Save…*
// and *Templates* preview the file diff before writing; refusals list the stories in flight with links to them.
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core';
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Eye, Lock, Pencil, Plus, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import type { CommandOutput, QueryOutput } from '@specforge/ipc-contract';
import { Callout, Dialog, Icon, Menu, Skeleton, StatusBadge, Tag } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';
import { DiffView } from '../review/DiffView.js';
import { addStage, moveStage, removeStage, renameStage, reorderOnDrop, stageIssues, type DraftStage } from './pipeline-model.js';

type View = QueryOutput<'pipeline.get'>;
type SkillRow = QueryOutput<'skills.list'>['skills'][number];
type SkillDetail = QueryOutput<'skills.get'>;
type Preview = QueryOutput<'pipeline.preview'>;
type SaveResult = CommandOutput<'pipeline.save'>;
type InFlight = Extract<SaveResult, { kind: 'in_flight' }>['stories'][number];
type Template = 'default' | 'classic';
/** A shown result: success, or a refusal with the stories in flight (links) or a conflict (*Reload*). */
type Message = { tone: 'success' | 'danger'; text: string; stories?: InFlight[]; reload?: boolean };

const TEMPLATE_LABELS = { default: 'Design / Build / Test', classic: 'Classic', custom: 'Custom' } as const;
const TEMPLATE_NAMES: Record<Template, string> = { default: 'Design / Build / Test', classic: 'Classic (In Progress)' };
const GATE_LABELS = { human: 'You move it', auto: 'Automatic after success' } as const;
const SCOPE_LABELS = { none: 'Read only', code: 'Code' } as const;
const FIRST_GATE_HINT = 'Only a person starts work on a story: the first stage is always started by you.';

export interface PipelineEditorProps {
  session: CoreSession;
  projectId: string;
  /** *Open skill*: shows the skill in Settings → Skills. */
  onOpenSkill?(skill: { artifact: 'stage' | 'implementation'; name: string }): void;
  /** US-174 AC-3: a story named in a refusal (opens it on the board). */
  onOpenStory?(storyId: string): void;
  /** US-244 AC-3: unsaved edits (Settings asks before another tab opens). */
  onDirtyChange?(dirty: boolean): void;
}

/** US-174 AC-3: what the refused change does to a story in flight. */
function inFlightText(story: InFlight): string {
  const parts = [
    story.removed.length ? `removes ${story.removed.join(', ')}` : '',
    story.reordered.length ? `moves ${story.reordered.join(', ')}` : '',
  ].filter(Boolean);
  return parts.length ? parts.join(', ') : 'between Ready and Review';
}

const toDraft = (view: View): DraftStage[] =>
  (view.pipeline ?? view.lastValid).stages.map((s) => ({
    id: s.id,
    name: s.name,
    ...(s.description !== undefined ? { description: s.description } : {}),
    skill: s.skill,
    gate: s.gate === 'auto' ? 'auto' : 'human',
    writeScope: s.writeScope === 'none' ? 'none' : 'code',
    ...(s.maxDurationS !== undefined ? { maxDurationS: s.maxDurationS } : {}),
  }));

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

function FixedState({ label }: { label: string }) {
  return (
    <li className="pipeline-fixed" title="Fixed state">
      <Icon icon={Lock} size={16} />
      {label}
    </li>
  );
}

function StageCard({
  stage,
  index,
  skill,
  selected,
  problems,
  onSelect,
  onKeyDown,
  buttonRef,
}: {
  stage: DraftStage;
  index: number;
  skill: SkillRow | undefined;
  selected: boolean;
  problems: number;
  onSelect(): void;
  onKeyDown(e: KeyboardEvent<HTMLButtonElement>): void;
  buttonRef(el: HTMLButtonElement | null): void;
}) {
  const { setNodeRef, listeners, transform, transition, isDragging } = useSortable({ id: stage.id });
  return (
    <li
      ref={setNodeRef}
      className={isDragging ? 'pipeline-stage pipeline-stage-dragging' : 'pipeline-stage'}
      style={{ transform: CSS.Transform.toString(transform), transition }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="pipeline-card"
        aria-pressed={selected}
        aria-invalid={problems > 0 ? true : undefined}
        onClick={onSelect}
        onKeyDown={onKeyDown}
        {...listeners}
      >
        <span className="pipeline-card-seq">{index + 1}</span> <span className="pipeline-card-name">{stage.name || stage.id}</span>{' '}
        <span className="tag">
          {stage.skill} · {skill?.source ?? 'unknown'}
        </span>{' '}
        <span className="pipeline-card-scope">
          <Icon icon={stage.writeScope === 'none' ? Eye : Pencil} size={16} />
          {SCOPE_LABELS[stage.writeScope]}
        </span>
        {problems > 0 && (
          <span className="pipeline-card-problems">
            <Icon icon={TriangleAlert} size={16} />
            Invalid
          </span>
        )}
      </button>
    </li>
  );
}

function Arrow({
  label,
  into,
  onSelect,
  onAdd,
  addLabel,
}: {
  label: string;
  /** The stage the transition leads into; absent for fixed transitions. */
  into?: string;
  onSelect?(): void;
  onAdd?(): void;
  addLabel?: string;
}) {
  return (
    <li className="pipeline-arrow">
      {onSelect && into ? (
        <button type="button" className="pipeline-arrow-label" aria-label={`Transition into ${into}: ${label}`} onClick={onSelect}>
          {label}
        </button>
      ) : (
        <span className="pipeline-arrow-label pipeline-arrow-fixed">{label}</span>
      )}
      {onAdd && (
        <button type="button" className="pipeline-add" aria-label={addLabel} title="Add stage here" onClick={onAdd}>
          <Icon icon={Plus} size={16} />
        </button>
      )}
    </li>
  );
}

function Segmented<T extends string>({
  label,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: string; disabled?: boolean }[];
  disabled?: boolean;
  onChange(value: T): void;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="segmented">
      {options.map((o) => (
        <label key={o.value} className="segmented-option">
          <input
            type="radio"
            name={name}
            value={o.value}
            checked={value === o.value}
            disabled={disabled || o.disabled}
            onChange={() => onChange(o.value)}
          />
          <span>{o.label}</span>
        </label>
      ))}
    </div>
  );
}

function FieldErrors({ messages }: { messages: readonly string[] | undefined }) {
  if (!messages?.length) return null;
  return (
    <>
      {messages.map((m) => (
        <p key={m} className="field-error">
          {m}
        </p>
      ))}
    </>
  );
}

export function PipelineEditor({ session, projectId, onOpenSkill, onOpenStory, onDirtyChange }: PipelineEditorProps) {
  const [view, setView] = useState<View | null>(null);
  const [stages, setStages] = useState<DraftStage[]>([]);
  const [skills, setSkills] = useState<SkillRow[]>([]);
  const [issues, setIssues] = useState<{ path: string; message: string }[]>([]);
  const [selected, setSelected] = useState<{ index: number } | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [message, setMessage] = useState<Message | null>(null);
  /** US-174: the diff shown before *Save* or a template reset writes the file. */
  const [preview, setPreview] = useState<{ action: 'save' | Template; diff: Preview } | null>(null);
  const [busy, setBusy] = useState(false);
  const [detail, setDetail] = useState<SkillDetail | null>(null);
  const [creating, setCreating] = useState<string | null>(null);
  const cards = useRef<(HTMLButtonElement | null)[]>([]);
  const focusIndex = useRef<number | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const loadSkills = useCallback(
    () =>
      session
        .client()
        .query('skills.list', { projectId })
        .then((l) => setSkills(l.skills.filter((s) => s.artifact === 'stage' || s.artifact === 'implementation')))
        .catch(() => undefined),
    [session, projectId],
  );
  const load = useCallback(async () => {
    const loaded = await session.client().query('pipeline.get', { projectId });
    setView(loaded);
    setStages(toDraft(loaded));
    setIssues(loaded.issues);
  }, [session, projectId]);

  useEffect(() => {
    void load().catch((e: unknown) => setMessage({ tone: 'danger', text: e instanceof Error ? e.message : String(e) }));
    void loadSkills();
  }, [load, loadSkills]);

  const saved = useMemo(() => (view ? toDraft(view) : []), [view]);
  const savedIds = useMemo(() => new Set(saved.map((s) => s.id)), [saved]);
  const dirty = JSON.stringify(saved) !== JSON.stringify(stages);
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const reportDirty = useRef(onDirtyChange);
  reportDirty.current = onDirtyChange;
  useEffect(() => reportDirty.current?.(dirty), [dirty]);
  useEffect(() => () => reportDirty.current?.(false), []);

  // External edits and skill changes: reload unless the user has unsaved edits
  // (saving those later fails on the changed hash and says so).
  useEffect(() => {
    const client = session.connectedClient();
    if (!client) return;
    const offPipeline = client.subscribe('pipeline.changed', (e) => {
      if (e.projectId === projectId && !dirtyRef.current) void load().catch(() => undefined);
    });
    const offSkills = client.subscribe('skills.changed', (e) => {
      if (e.projectId === projectId) void loadSkills();
    });
    return () => {
      offPipeline();
      offSkills();
    };
  }, [session, projectId, load, loadSkills]);

  // AC-3: live validation of the draft.
  const validation = useRef(0);
  useEffect(() => {
    if (!view || !dirty) {
      if (view) setIssues(view.issues);
      return;
    }
    const request = ++validation.current;
    void session
      .client()
      .query('pipeline.validate', { projectId, pipeline: { version: 1, stages } })
      .then((found) => request === validation.current && setIssues(found))
      .catch(() => undefined);
  }, [session, projectId, stages, view, dirty]);

  // Keyboard reorder keeps the focus on the moved card.
  useEffect(() => {
    if (focusIndex.current === null) return;
    cards.current[focusIndex.current]?.focus();
    focusIndex.current = null;
  }, [stages]);

  const stage = selected ? stages[selected.index] : undefined;
  const skillOf = (name: string) => skills.find((s) => s.name === name);
  useEffect(() => {
    setDetail(null);
    if (!stage) return;
    const row = skillOf(stage.skill);
    if (!row || (row.artifact !== 'stage' && row.artifact !== 'implementation')) return;
    let live = true;
    void session
      .client()
      .query('skills.get', { projectId, artifact: row.artifact, name: row.name })
      .then((d) => live && setDetail(d))
      .catch(() => undefined);
    return () => {
      live = false;
    };
    // The summary follows the chosen skill of the selected stage.
  }, [session, projectId, stage?.skill, skills]);

  if (!view) return <Skeleton label="Loading the pipeline" lines={3} />;
  const byStage = stageIssues(issues);
  const problems = issues.length;

  const update = (index: number, patch: Partial<DraftStage>) =>
    setStages((current) => current.map((s, i) => (i === index ? { ...s, ...patch } : s)));
  const clear = (index: number, key: 'description' | 'maxDurationS') =>
    setStages((current) =>
      current.map((s, i) => {
        if (i !== index) return s;
        const { [key]: _dropped, ...rest } = s;
        return rest;
      }),
    );
  const add = (at: number) => {
    setStages((current) => addStage(current, at));
    setSelected({ index: at });
    setMessage(null);
  };
  const move = (from: number, to: number) => {
    if (to < 0 || to >= stages.length) return;
    const name = stages[from]!.name;
    setStages(moveStage(stages, from, to));
    focusIndex.current = to;
    if (selected?.index === from) setSelected({ index: to });
    setAnnouncement(`${name} moved to position ${to + 1}`);
  };
  const remove = (index: number) => {
    const name = stages[index]!.name;
    setStages(removeStage(stages, index));
    setSelected(null);
    focusIndex.current = Math.min(index, stages.length - 2);
    setAnnouncement(`${name} removed`);
  };
  const cardKeys = (index: number) => (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
      e.preventDefault();
      move(index, index + (e.key === 'ArrowLeft' ? -1 : 1));
    } else if (e.key === 'Delete') {
      e.preventDefault();
      remove(index);
    }
  };
  const dragEnd = (e: DragEndEvent) => {
    const next = reorderOnDrop(stages, String(e.active.id), e.over ? String(e.over.id) : null);
    if (next === stages) return;
    const to = next.findIndex((s) => s.id === e.active.id);
    setAnnouncement(`${next[to]!.name} moved to position ${to + 1}`);
    setStages(next);
  };

  const report = async (result: SaveResult, success: string) => {
    if (result.ok) {
      await load();
      setMessage({ tone: 'success', text: success });
    } else if (result.kind === 'invalid') {
      setIssues(result.issues);
      setMessage({ tone: 'danger', text: `The pipeline has ${plural(result.issues.length, 'problem')}.` });
    } else if (result.kind === 'in_flight') setMessage({ tone: 'danger', text: result.message, stories: result.stories });
    else setMessage({ tone: 'danger', text: result.message, reload: true });
  };
  const failed = (e: unknown): SaveResult => ({ ok: false, kind: 'conflict', message: e instanceof Error ? e.message : String(e) });
  /** US-174 AC-1/AC-2: shows the file diff first. */
  const showPreview = async (action: 'save' | Template) => {
    setMessage(null);
    try {
      const diff = await session
        .client()
        .query('pipeline.preview', action === 'save' ? { projectId, pipeline: { version: 1, stages } } : { projectId, template: action });
      setPreview({ action, diff });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : String(e) });
    }
  };
  const confirm = async () => {
    if (!preview) return;
    setBusy(true);
    const { action } = preview;
    const result =
      action === 'save'
        ? await session
            .client()
            .command('pipeline.save', { projectId, pipeline: { version: 1, stages }, expectedHash: view.hash })
            .catch(failed)
        : await session.client().command('pipeline.applyTemplate', { projectId, template: action, expectedHash: view.hash }).catch(failed);
    setBusy(false);
    setPreview(null);
    await report(result, action === 'save' ? 'Pipeline saved.' : `Pipeline reset to ${TEMPLATE_NAMES[action]}.`);
  };
  const reload = async () => {
    setMessage(null);
    setSelected(null);
    await load().catch((e: unknown) => setMessage({ tone: 'danger', text: e instanceof Error ? e.message : String(e) }));
  };
  const createSkill = async (name: string) => {
    if (!selected) return;
    const result = await session.client().command('skills.createStage', { projectId, name: name.trim() });
    if (!result.ok) return setMessage({ tone: 'danger', text: result.error });
    await loadSkills();
    update(selected.index, { skill: name.trim() });
    setCreating(null);
  };

  const fields = selected ? byStage.stages.get(selected.index) : undefined;
  const skillRow = stage ? skillOf(stage.skill) : undefined;
  const first = selected?.index === 0;
  const options = [...skills].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <section aria-label="Pipeline" className="pipeline-editor">
      <header className="pipeline-header">
        <h2>Pipeline</h2>
        <Tag>{TEMPLATE_LABELS[view.template]}</Tag>
        {problems === 0 ? (
          <StatusBadge status="ok" label="Valid" />
        ) : (
          <StatusBadge status="missing" tone="danger" label={plural(problems, 'problem')} />
        )}
        <span className="pipeline-header-actions">
          <button className="btn btn-secondary" type="button" disabled={!dirty} onClick={() => setStages(saved)}>
            Discard changes
          </button>
          <Menu
            label="Templates"
            trigger="Templates"
            items={(['default', 'classic'] as const).map((t) => ({
              label: TEMPLATE_NAMES[t],
              hint: 'Reset to this template after a preview',
              onSelect: () => void showPreview(t),
            }))}
          />
          <button className="btn btn-primary" type="button" disabled={!dirty || problems > 0} onClick={() => void showPreview('save')}>
            Save…
          </button>
        </span>
      </header>
      {view.source !== 'file' && (
        <Callout tone="info">
          Using the {view.source === 'classic' ? 'Classic' : 'default'} pipeline — no configuration needed. Changes are saved to{' '}
          <code>.specforge/pipeline.yaml</code>.
        </Callout>
      )}
      {message &&
        (message.tone === 'success' ? (
          <p role="status">{message.text}</p>
        ) : (
          <div role="alert" className="pipeline-refusal">
            <p className="field-error">{message.text}</p>
            {message.stories && message.stories.length > 0 && (
              <ul className="pipeline-refusal-stories">
                {message.stories.map((story) => (
                  <li key={story.storyId}>
                    {onOpenStory ? (
                      <button type="button" className="link" onClick={() => onOpenStory(story.storyId)}>
                        {story.storyId}
                      </button>
                    ) : (
                      story.storyId
                    )}
                    {` — ${inFlightText(story)}`}
                  </li>
                ))}
              </ul>
            )}
            {message.reload && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => void reload()}>
                Reload
              </button>
            )}
          </div>
        ))}
      {preview && (
        <Dialog
          title={preview.action === 'save' ? 'Save the pipeline' : `Reset to ${TEMPLATE_NAMES[preview.action]}`}
          description={
            preview.action === 'save'
              ? 'These changes are written to the file below.'
              : 'The file below is replaced by the template; unsaved edits are discarded.'
          }
          busy={busy}
          onClose={() => setPreview(null)}
          className="pipeline-preview"
          footer={
            <>
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => setPreview(null)}>
                Cancel
              </button>
              <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void confirm()}>
                {preview.action === 'save' ? 'Save' : 'Reset to template'}
              </button>
            </>
          }
        >
          <p className="pipeline-preview-path">
            <code>{preview.diff.path}</code>
            {preview.diff.before === null && ' — new file'}
            {preview.diff.before === preview.diff.after && ' — no change'}
          </p>
          <DiffView before={preview.diff.before ?? ''} after={preview.diff.after} mode="unified" label={preview.diff.path} />
        </Dialog>
      )}
      {byStage.general.length > 0 && (
        <ul className="pipeline-general-issues">
          {byStage.general.map((m) => (
            <li key={m} className="field-error">
              {m}
            </li>
          ))}
        </ul>
      )}
      <p className="field-hint">Select a stage or an arrow to edit it. With a stage focused, Alt+←/→ moves it and Delete removes it.</p>
      <div className="pipeline-body">
        <DndContext sensors={sensors} onDragEnd={dragEnd}>
          <SortableContext items={stages.map((s) => s.id)} strategy={horizontalListSortingStrategy}>
            <ol aria-label="Pipeline flow" className="pipeline-flow">
              <FixedState label="Backlog" />
              <FixedState label="Ready" />
              {stages.map((s, i) => (
                <PipelineStep
                  key={s.id}
                  stage={s}
                  index={i}
                  arrowLabel={`${i === 0 ? 'You start it' : GATE_LABELS[s.gate]} · ${s.skill}`}
                  onSelectArrow={() => setSelected({ index: i })}
                  onAdd={() => add(i)}
                >
                  <StageCard
                    stage={s}
                    index={i}
                    skill={skillOf(s.skill)}
                    selected={selected?.index === i}
                    problems={Object.values(byStage.stages.get(i) ?? {}).flat().length}
                    onSelect={() => setSelected({ index: i })}
                    onKeyDown={cardKeys(i)}
                    buttonRef={(el) => void (cards.current[i] = el)}
                  />
                </PipelineStep>
              ))}
              <Arrow
                label="After the last stage"
                onAdd={() => add(stages.length)}
                addLabel={stages.length ? `Add stage after ${stages.at(-1)!.name}` : 'Add stage'}
              />
              <FixedState label="Review" />
              <Arrow label="You approve" />
              <FixedState label="Done" />
            </ol>
          </SortableContext>
        </DndContext>
        {stage && selected && (
          <aside aria-label={`Stage ${stage.name || stage.id}`} className="pipeline-panel">
            <h3>{stage.name || stage.id}</h3>
            <label className="field">
              <span className="field-label">Name</span>
              <input
                className="input"
                value={stage.name}
                onChange={(e) => setStages((current) => renameStage(current, selected.index, e.target.value, savedIds))}
              />
            </label>
            <FieldErrors messages={[...(fields?.name ?? []), ...(fields?.id ?? [])]} />
            <label className="field">
              <span className="field-label">Description</span>
              <textarea
                className="textarea"
                rows={2}
                value={stage.description ?? ''}
                onChange={(e) =>
                  e.target.value === '' ? clear(selected.index, 'description') : update(selected.index, { description: e.target.value })
                }
              />
            </label>
            <h4>Transition into {stage.name || stage.id}</h4>
            <label className="field">
              <span className="field-label">Skill</span>
              <select className="select" value={stage.skill} onChange={(e) => update(selected.index, { skill: e.target.value })}>
                {!skillRow && <option value={stage.skill}>{stage.skill} · unknown</option>}
                {options.map((s) => (
                  <option key={s.name} value={s.name}>
                    {s.name} · {s.source}
                  </option>
                ))}
              </select>
            </label>
            {skillRow?.description && <p className="field-hint">{skillRow.description}</p>}
            <FieldErrors messages={fields?.skill} />
            <span className="pipeline-skill-actions">
              {skillRow && onOpenSkill && (
                <button
                  className="btn btn-secondary"
                  type="button"
                  onClick={() =>
                    onOpenSkill({ artifact: skillRow.artifact === 'implementation' ? 'implementation' : 'stage', name: skillRow.name })
                  }
                >
                  Open skill
                </button>
              )}
              {creating === null ? (
                <button className="btn btn-secondary" type="button" onClick={() => setCreating('')}>
                  Create skill…
                </button>
              ) : (
                <>
                  <input
                    className="input"
                    aria-label="New skill name"
                    placeholder="security-scan"
                    value={creating}
                    onChange={(e) => setCreating(e.target.value)}
                  />
                  <button
                    className="btn btn-secondary"
                    type="button"
                    disabled={creating.trim() === ''}
                    onClick={() => void createSkill(creating)}
                  >
                    Create
                  </button>
                  <button className="btn btn-secondary" type="button" onClick={() => setCreating(null)}>
                    Cancel
                  </button>
                </>
              )}
            </span>
            {detail && (
              <p className="field-hint">
                Rules {detail.rules.length} · DoD {detail.dod.length} · Checks {detail.checks.length}
              </p>
            )}
            <span className="field-label">Gate into this stage</span>
            <Segmented
              label="Gate into this stage"
              value={first ? 'human' : stage.gate}
              options={[
                { value: 'human', label: GATE_LABELS.human },
                { value: 'auto', label: GATE_LABELS.auto, disabled: first },
              ]}
              onChange={(gate) => update(selected.index, { gate })}
            />
            {first && <p className="field-hint">{FIRST_GATE_HINT}</p>}
            <FieldErrors messages={fields?.gate} />
            <span className="field-label">Write scope</span>
            <Segmented
              label="Write scope"
              value={stage.writeScope}
              options={[
                { value: 'none', label: SCOPE_LABELS.none },
                { value: 'code', label: SCOPE_LABELS.code },
              ]}
              onChange={(writeScope) => update(selected.index, { writeScope })}
            />
            {skillRow?.writeScope && skillRow.writeScope !== stage.writeScope && (
              <p className="field-hint">The skill suggests {SCOPE_LABELS[skillRow.writeScope]}</p>
            )}
            <FieldErrors messages={fields?.writeScope} />
            <label className="field">
              <span className="field-label">Max duration (minutes, optional)</span>
              <input
                className="input"
                type="number"
                min={1}
                placeholder="Project default"
                value={stage.maxDurationS !== undefined ? String(Math.round(stage.maxDurationS / 60)) : ''}
                onChange={(e) => {
                  const minutes = Number(e.target.value);
                  if (e.target.value === '' || !Number.isFinite(minutes)) clear(selected.index, 'maxDurationS');
                  else update(selected.index, { maxDurationS: Math.round(minutes * 60) });
                }}
              />
            </label>
            <FieldErrors messages={fields?.maxDurationS} />
            <button className="btn btn-secondary" type="button" onClick={() => remove(selected.index)}>
              Remove stage
            </button>
          </aside>
        )}
      </div>
      <p aria-live="polite" className="visually-hidden">
        {announcement}
      </p>
    </section>
  );
}

/** The arrow into a stage (with *Add stage before …*) followed by its card. */
function PipelineStep({
  stage,
  arrowLabel,
  onSelectArrow,
  onAdd,
  children,
}: {
  stage: DraftStage;
  index: number;
  arrowLabel: string;
  onSelectArrow(): void;
  onAdd(): void;
  children: React.ReactNode;
}) {
  return (
    <>
      <Arrow
        label={arrowLabel}
        into={stage.name || stage.id}
        onSelect={onSelectArrow}
        onAdd={onAdd}
        addLabel={`Add stage before ${stage.name || stage.id}`}
      />
      {children}
    </>
  );
}
