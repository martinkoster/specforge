// SPDX-License-Identifier: Apache-2.0
// Settings → Project → Skills (US-119, FR-126, UF-21): every artifact type with its effective skill, status and last
// change; detail with Effective / Project skill / Diff to base; Customize and Reset to base; import of Claude skills
// (US-120, FR-127); rules with add/edit/remove/reorder and their source in the Effective view (US-150, FR-149);
// stage skills by name in their own table with *Create stage skill* from a template (US-155, FR-140). Skills are
// workspace files.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommandInput, QueryOutput } from '@specforge/ipc-contract';
import { Callout, Dialog, Skeleton } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';
import { CheckConfirmation } from '../review/CheckConfirmation.js';
import { DiffView } from '../review/DiffView.js';
import { MarkdownDocumentEditor } from '../markdown/MarkdownDocumentEditor.js';

type SkillList = QueryOutput<'skills.list'>;
type SkillRow = SkillList['skills'][number];
type SkillDetail = QueryOutput<'skills.get'>;
type Artifact = SkillRow['artifact'];
/** An artifact type with a Claude-skill import target (stage skills are created by name instead). */
type ImportArtifact = Exclude<Artifact, 'stage'>;
/** The skill a settings view shows: an artifact skill, or a stage skill by name. */
type Selection = { artifact: Artifact; name: string };
type SkillForm = CommandInput<'skills.save'>['form'];
type Check = SkillForm['checks'][number];
type Rule = SkillForm['rules'][number];

export const SKILL_LABELS: Readonly<Record<Artifact, string>> = {
  intent: 'Intent',
  requirements: 'Requirements',
  design: 'Design',
  epics: 'Epics',
  stories: 'User stories',
  test_concepts: 'Test concepts',
  implementation: 'Implementation',
  quality_check: 'Quality check',
  analyze: 'Codebase analysis',
  stage: 'Stage',
};

const IMPORT_ARTIFACTS = (Object.keys(SKILL_LABELS) as Artifact[]).filter((a): a is ImportArtifact => a !== 'stage');

/** "Design" or "test stage". */
const labelOf = (s: Selection) => (s.artifact === 'stage' ? `${s.name} stage` : SKILL_LABELS[s.artifact]);
const same = (a: Selection | undefined, b: Selection) => !!a && a.artifact === b.artifact && a.name === b.name;
/** The name is part of the address of a stage skill only. */
const address = (s: Selection) => (s.artifact === 'stage' ? { artifact: s.artifact, name: s.name } : { artifact: s.artifact });

const sourceLabel = (row: { source: 'base' | 'project'; mode: 'extend' | 'replace' | null }) =>
  row.source === 'base' ? 'Base' : row.mode === 'replace' ? 'Replaced' : 'Extended';

type Tab = 'effective' | 'project' | 'diff';

export interface SkillsSettingsProps {
  session: CoreSession;
  projectId: string;
  /** US-173: *Open skill* in the pipeline editor; a new `key` opens the skill again. */
  openRequest?: { artifact: Artifact; name: string; key: number } | null;
}

export function SkillsSettings({ session, projectId, openRequest = null }: SkillsSettingsProps) {
  const [list, setList] = useState<SkillList | undefined>();
  const [selected, setSelected] = useState<Selection | undefined>();
  const [creating, setCreating] = useState(false);
  const [detail, setDetail] = useState<SkillDetail | undefined>();
  const [tab, setTab] = useState<Tab>('effective');
  const [confirmReset, setConfirmReset] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const load = useCallback(async (): Promise<SkillDetail | undefined> => {
    try {
      setList(await session.client().query('skills.list', { projectId }));
      const current = selectedRef.current;
      if (!current) return undefined;
      const next = await session.client().query('skills.get', { projectId, ...address(current) });
      setDetail(next);
      return next;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    }
  }, [session, projectId]);

  useEffect(() => {
    void load();
    // US-119 AC-5: skill files changed in the settings or outside SpecForge.
    return session.client().subscribe('skills.changed', (e) => {
      if (e.projectId === projectId) void load();
    });
  }, [session, projectId, load]);

  const open = async (selection: Selection) => {
    setSelected(selection);
    selectedRef.current = selection;
    setTab('effective');
    setDetail(undefined);
    setError(undefined);
    // US-138 AC-2: a project skill opens in its editor.
    const next = await load();
    if (next && same(selection, next) && next.project) setTab('project');
  };
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    if (openRequest) void openRef.current({ artifact: openRequest.artifact, name: openRequest.name });
  }, [openRequest?.key]);
  const artifactRows = list?.skills.filter((s) => s.artifact !== 'stage') ?? [];
  const stageRows = list?.skills.filter((s) => s.artifact === 'stage') ?? [];
  const shown = selected && detail && same(selected, detail) ? detail : undefined;
  const hasBase = shown ? shown.base !== '' : true;

  const run = async (action: () => Promise<{ ok: true } | { ok: false; error: string }>) => {
    const result = await action();
    if (result.ok) {
      setError(undefined);
      await load();
    } else setError(result.error);
    return result.ok;
  };

  return (
    <section aria-label="Skills" className="skills-settings">
      <header className="skill-detail-header">
        <h2>Skills</h2>
        <button className="btn btn-secondary" type="button" onClick={() => setImporting(true)}>
          Import Claude skills
        </button>
      </header>
      <p className="field-hint">
        Standards per artifact type. Project skills live in <code>.specforge/skills/</code> and extend or replace the base skills shipped
        with SpecForge.
      </p>
      {list === undefined ? (
        <Skeleton label="Loading the skills" />
      ) : (
        <>
          {list.issues.length > 0 && (
            <Callout tone="warning" title="Some skill files are invalid; runs use the base skill for them">
              <ul className="skills-issues">
                {list.issues.map((i) => (
                  <li key={`${i.path}:${i.message}`}>{i.message}</li>
                ))}
              </ul>
            </Callout>
          )}
          <SkillTable label="Skills" first="Artifact" rows={artifactRows} selected={selected} onOpen={(s) => void open(s)} />
          <header className="skill-detail-header">
            <h3>Stage skills</h3>
            <button className="btn btn-secondary" type="button" onClick={() => setCreating(true)}>
              Create stage skill
            </button>
          </header>
          <p className="field-hint">Pipeline stages run these skills by name; Implementation is also a stage skill.</p>
          <SkillTable label="Stage skills" first="Stage" rows={stageRows} selected={selected} onOpen={(s) => void open(s)} />
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {selected && !detail && <Skeleton label="Loading the skill" />}
      {selected && shown && (
        <div className="skill-detail">
          <header className="skill-detail-header">
            <h3>
              {labelOf(selected)} skill <span className="field-hint">{sourceLabel(shown)}</span>
            </h3>
            {shown.project ? (
              <button className="btn btn-danger" type="button" onClick={() => setConfirmReset(true)}>
                {hasBase ? 'Reset to base' : 'Delete stage skill'}
              </button>
            ) : (
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() =>
                  void run(() => session.client().command('skills.customize', { projectId, ...address(selected) })).then((ok) => {
                    // US-138 AC-1: Customize continues in the editor of the new project skill.
                    if (ok) setTab('project');
                  })
                }
              >
                Customize
              </button>
            )}
          </header>
          {selected.artifact === 'implementation' && <CheckConfirmation session={session} projectId={projectId} />}
          <div role="tablist" aria-label="Skill views" className="tabs">
            {(
              [
                ['effective', 'Effective'],
                ...(shown.project ? [['project', 'Project skill'] as const] : []),
                ...(hasBase ? [['diff', 'Diff to base'] as const] : []),
              ] as const
            ).map(([id, label]) => (
              <button key={id} className="tab" type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'effective' && !shown.project && (
            <p className="field-hint">Base skills are read-only. Choose Customize to edit this skill for the project.</p>
          )}
          {tab === 'effective' && shown.rules.length > 0 && <EffectiveRulesTable rules={shown.rules} />}
          {tab === 'effective' && <pre className="skill-text">{shown.effectiveText}</pre>}
          {tab === 'diff' && <DiffView before={shown.base} after={shown.effective} mode="side-by-side" label="Diff to base" />}
          {tab === 'project' && shown.project && (
            <>
              {shown.error && <Callout tone="danger">{shown.error}</Callout>}
              {shown.project.form ? (
                <SkillFormEditor
                  key={`${shown.project.path}:${shown.project.hash}`}
                  artifact={selected.artifact}
                  path={shown.project.path}
                  form={shown.project.form}
                  onSave={async (form) => {
                    const result = await session.client().command('skills.save', {
                      projectId,
                      ...address(selected),
                      form,
                      expectedHash: shown.project!.hash,
                    });
                    if (result.ok) await load();
                    return result;
                  }}
                />
              ) : (
                <>
                  <p className="field-hint">
                    Fix <code>{shown.project.path}</code> in the editor of your choice or reset it to the base skill.
                  </p>
                  <pre className="skill-text">{shown.project.content}</pre>
                </>
              )}
            </>
          )}
        </div>
      )}
      {importing && (
        <ImportClaudeSkillsDialog
          session={session}
          projectId={projectId}
          onClose={() => setImporting(false)}
          onImported={() => {
            setImporting(false);
            void load();
          }}
        />
      )}
      {creating && (
        <CreateStageSkillDialog
          session={session}
          projectId={projectId}
          onClose={() => setCreating(false)}
          onCreated={(name) => {
            setCreating(false);
            void open({ artifact: 'stage', name });
          }}
        />
      )}
      {confirmReset && selected && (
        <Dialog
          role="alertdialog"
          tone="danger"
          title={
            <>
              {hasBase ? 'Reset' : 'Delete'} the {labelOf(selected).toLowerCase()} skill?
            </>
          }
          description={
            <>
              The project skill {detail?.project?.path} is deleted;{' '}
              {hasBase ? 'runs use the base skill again.' : 'pipelines naming it become invalid until you change them.'}
            </>
          }
          onClose={() => setConfirmReset(false)}
          footer={
            <>
              <button className="btn btn-secondary" type="button" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                className="btn btn-danger"
                type="button"
                onClick={() => {
                  setConfirmReset(false);
                  setTab('effective');
                  void run(() => session.client().command('skills.reset', { projectId, ...address(selected) }));
                }}
              >
                {hasBase ? 'Reset to base' : 'Delete stage skill'}
              </button>
            </>
          }
        />
      )}
    </section>
  );
}

interface SkillTableProps {
  label: string;
  first: string;
  rows: readonly SkillRow[];
  selected: Selection | undefined;
  onOpen(selection: Selection): void;
}

/** Skills with their effective source, validation status and last change (US-119 AC-1, US-155 AC-4). */
function SkillTable({ label, first, rows, selected, onOpen }: SkillTableProps) {
  return (
    <table aria-label={label}>
      <thead>
        <tr>
          <th scope="col">{first}</th>
          <th scope="col">Effective skill</th>
          <th scope="col">Status</th>
          <th scope="col">Last changed</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => (
          <tr key={`${s.artifact}:${s.name}`} aria-selected={same(selected, s)}>
            <td>
              <button className="skills-open" type="button" onClick={() => onOpen({ artifact: s.artifact, name: s.name })}>
                {s.artifact === 'stage' ? s.name : SKILL_LABELS[s.artifact]}
              </button>
            </td>
            <td>
              <span className={`badge ${s.source === 'base' ? 'badge-neutral' : 'badge-info'}`}>{sourceLabel(s)}</span>
            </td>
            <td>
              {s.status === 'ok' ? (
                <span className="badge badge-success">OK</span>
              ) : (
                <>
                  <span className="badge badge-danger">Invalid</span> <span className="field-error">{s.error}</span>
                </>
              )}
            </td>
            <td>{s.modifiedAt ? s.modifiedAt.slice(0, 10) : '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

interface CreateStageSkillDialogProps {
  session: CoreSession;
  projectId: string;
  onClose(): void;
  onCreated(name: string): void;
}

/** US-155 AC-4: name a new stage skill; SpecForge writes it from a template. */
function CreateStageSkillDialog({ session, projectId, onClose, onCreated }: CreateStageSkillDialogProps) {
  const [name, setName] = useState('');
  const [error, setError] = useState<string | undefined>();
  const create = async () => {
    const result = await session.client().command('skills.createStage', { projectId, name: name.trim() });
    if (result.ok) onCreated(name.trim());
    else setError(result.error);
  };
  return (
    <Dialog
      title="Create stage skill"
      description={<>A new skill in .specforge/skills/&lt;name&gt;/SKILL.md that a pipeline stage can run.</>}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form="create-stage-skill">
            Create
          </button>
        </>
      }
    >
      <form
        id="create-stage-skill"
        className="field"
        onSubmit={(e) => {
          e.preventDefault();
          void create();
        }}
      >
        <label className="field-label" htmlFor="stage-skill-name">
          Name
        </label>
        <input
          id="stage-skill-name"
          className="input"
          value={name}
          placeholder="security-scan"
          aria-describedby="stage-skill-name-hint"
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
        />
        <p id="stage-skill-name-hint" className="field-hint">
          Lower-case letters, digits and hyphens.
        </p>
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}

const lines = (text: string) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

/** Splits a command line into argv; double quotes group words (no shell is involved). */
export function splitCommand(command: string): string[] {
  return [...command.matchAll(/"([^"]*)"|(\S+)/g)].map((m) => m[1] ?? m[2]!);
}

const joinCommand = (argv: readonly string[]) => argv.map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ');

interface CheckRow {
  id: string;
  command: string;
  timeout: string;
  pattern: string;
  min: string;
  max: string;
  label?: string;
}

const toRow = (c: Check): CheckRow => ({
  id: c.id,
  command: joinCommand(c.argv),
  timeout: c.timeoutSec?.toString() ?? '',
  pattern: c.passCondition?.pattern ?? '',
  min: c.passCondition?.min?.toString() ?? '',
  max: c.passCondition?.max?.toString() ?? '',
  ...(c.label ? { label: c.label } : {}),
});

const number = (text: string) => (text.trim() === '' ? undefined : Number(text));

function toCheck(row: CheckRow): Check {
  const min = number(row.min);
  const max = number(row.max);
  const timeout = number(row.timeout);
  return {
    id: row.id.trim(),
    ...(row.label ? { label: row.label } : {}),
    argv: splitCommand(row.command),
    ...(timeout !== undefined ? { timeoutSec: timeout } : {}),
    ...(row.pattern.trim()
      ? { passCondition: { pattern: row.pattern.trim(), ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) } }
      : {}),
  };
}

/** US-150 AC-2: the effective rules with their source; project rules replacing a base rule say so. */
function EffectiveRulesTable({ rules }: { rules: SkillDetail['rules'] }) {
  return (
    <table aria-label="Effective rules" className="skill-rules-table">
      <thead>
        <tr>
          <th scope="col">Id</th>
          <th scope="col">Rule</th>
          <th scope="col">Source</th>
        </tr>
      </thead>
      <tbody>
        {rules.map((r) => (
          <tr key={r.id}>
            <td>
              <code>{r.id}</code>
            </td>
            <td>{r.text}</td>
            <td>
              <span className={`badge ${r.source === 'base' ? 'badge-neutral' : 'badge-info'}`}>
                {r.source === 'base' ? 'Base' : 'Project'}
              </span>
              {r.overridesBase && (
                <>
                  {' '}
                  <span className="badge badge-warning">overrides base</span>
                </>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** Rule ids: capital letters, a hyphen and a number (e.g. `IMP-1`, FR-149). */
const RULE_ID = /^[A-Z]+-\d+$/;

interface RuleRow {
  key: number;
  id: string;
  text: string;
}

/** Live validation of the rule rows (US-150 AC-1): blank rows are ignored, ids follow the pattern and are unique. */
export function ruleErrors(rows: readonly Pick<RuleRow, 'id' | 'text'>[]): (string | undefined)[] {
  const ids = rows.map((r) => r.id.trim());
  return rows.map((r, i) => {
    const id = ids[i]!;
    if (!id && !r.text.trim()) return undefined;
    if (!RULE_ID.test(id)) return 'Use capital letters, a hyphen and a number (e.g. PRJ-1).';
    if (ids.indexOf(id) !== i || ids.lastIndexOf(id) !== i) return `${id} is used twice.`;
    if (!r.text.trim()) return 'Add the rule text.';
    return undefined;
  });
}

interface RulesEditorProps {
  rows: RuleRow[];
  onChange(rows: RuleRow[]): void;
  onAdd(): void;
  idRef(key: number, element: HTMLInputElement | null): void;
}

/** US-150 AC-1: the rules of the project skill with add, edit, remove and reorder. */
function RulesEditor({ rows, onChange, onAdd, idRef }: RulesEditorProps) {
  const errors = ruleErrors(rows);
  const set = (index: number, patch: Partial<RuleRow>) => onChange(rows.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const move = (index: number, by: -1 | 1) => {
    const next = [...rows];
    [next[index], next[index + by]] = [next[index + by]!, next[index]!];
    onChange(next);
  };
  return (
    <fieldset className="skill-checks">
      <legend>Rules</legend>
      <p className="field-hint">Agents cite rule ids for their decisions and questions.</p>
      {rows.length > 0 && (
        <table aria-label="Rules" className="skill-rules-table">
          <thead>
            <tr>
              <th scope="col">Id</th>
              <th scope="col">Rule</th>
              <th scope="col">
                <span className="visually-hidden">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => {
              const error = errors[i];
              const errorId = `skill-rule-error-${r.key}`;
              return (
                <tr key={r.key}>
                  <td>
                    <input
                      ref={(element) => idRef(r.key, element)}
                      className="input skill-rule-id"
                      aria-label={`Rule ${i + 1} id`}
                      aria-invalid={error !== undefined}
                      aria-describedby={error ? errorId : undefined}
                      value={r.id}
                      onChange={(e) => set(i, { id: e.target.value })}
                    />
                    {error && (
                      <span id={errorId} className="field-error">
                        {error}
                      </span>
                    )}
                  </td>
                  <td>
                    <input
                      className="input"
                      aria-label={`Rule ${i + 1} text`}
                      value={r.text}
                      onChange={(e) => set(i, { text: e.target.value })}
                    />
                  </td>
                  <td className="skill-rule-actions">
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      aria-label={`Move rule ${i + 1} up`}
                      disabled={i === 0}
                      onClick={() => move(i, -1)}
                    >
                      Up
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      aria-label={`Move rule ${i + 1} down`}
                      disabled={i === rows.length - 1}
                      onClick={() => move(i, 1)}
                    >
                      Down
                    </button>
                    <button
                      className="btn btn-ghost btn-sm"
                      type="button"
                      aria-label={`Remove rule ${i + 1}`}
                      onClick={() => onChange(rows.filter((_, j) => j !== i))}
                    >
                      Remove
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      <button className="btn btn-secondary btn-sm" type="button" onClick={onAdd}>
        Add rule
      </button>
    </fieldset>
  );
}

interface SkillFormEditorProps {
  artifact: Artifact;
  path: string;
  form: SkillForm;
  onSave(form: SkillForm): Promise<{ ok: true } | { ok: false; error: string }>;
}

/** US-119 AC-2: front-matter form (mode, required sections/fields; DoD and check commands for implementation) and text. */
function SkillFormEditor({ artifact, path, form, onSave }: SkillFormEditorProps) {
  const [mode, setMode] = useState(form.mode);
  const [sections, setSections] = useState(form.requiredSections.join('\n'));
  const [fields, setFields] = useState(form.requiredFields.join('\n'));
  const [dod, setDod] = useState(form.dod.map((d) => `${d.id}: ${d.text}`).join('\n'));
  const [checks, setChecks] = useState<CheckRow[]>(form.checks.map(toRow));
  const nextKey = useRef(form.rules.length);
  const [rules, setRules] = useState<RuleRow[]>(form.rules.map((r, key) => ({ key, ...r })));
  const ruleInputs = useRef(new Map<number, HTMLInputElement>());
  const [focusRule, setFocusRule] = useState<number | undefined>();
  const [body, setBody] = useState(form.body);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | undefined>();
  const implementation = artifact === 'implementation';
  const name = `skill-mode-${artifact}`;

  const setCheck = (index: number, patch: Partial<CheckRow>) =>
    setChecks((all) => all.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  useEffect(() => {
    if (focusRule === undefined) return;
    ruleInputs.current.get(focusRule)?.focus();
    setFocusRule(undefined);
  }, [focusRule]);

  const addRule = () => {
    const key = nextKey.current++;
    setRules((all) => [...all, { key, id: '', text: '' }]);
    setFocusRule(key);
  };

  const save = async () => {
    if (ruleErrors(rules).some((e) => e !== undefined)) {
      setStatus({ ok: false, text: 'Fix the rules before saving.' });
      return;
    }
    const result = await onSave({
      mode,
      requiredSections: lines(sections),
      requiredFields: lines(fields),
      dod: lines(dod).map((line) => {
        const colon = line.indexOf(':');
        return colon > 0 ? { id: line.slice(0, colon).trim(), text: line.slice(colon + 1).trim() } : { id: line, text: line };
      }),
      checks: checks.filter((c) => c.id.trim() || c.command.trim()).map(toCheck),
      rules: rules.filter((r) => r.id.trim() || r.text.trim()).map((r): Rule => ({ id: r.id.trim(), text: r.text.trim() })),
      body,
    });
    setStatus(result.ok ? { ok: true, text: 'Skill saved' } : { ok: false, text: result.error });
  };

  return (
    <form
      className="skill-form"
      aria-label={`Project skill ${path}`}
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <p className="field-hint">
        <code>{path}</code>
      </p>
      <div role="radiogroup" aria-label="Mode" className="segmented">
        <label className="segmented-option">
          <input type="radio" name={name} checked={mode === 'extend'} onChange={() => setMode('extend')} />
          Extend
        </label>
        <label className="segmented-option">
          <input type="radio" name={name} checked={mode === 'replace'} onChange={() => setMode('replace')} />
          Replace
        </label>
      </div>
      <p className="field-hint">
        {mode === 'extend' ? 'The text is added to the base skill under “Project rules”.' : 'The text replaces the base skill.'}
      </p>
      <label className="field">
        <span className="field-label">Required sections (one per line)</span>
        <textarea className="textarea" rows={3} value={sections} onChange={(e) => setSections(e.target.value)} />
      </label>
      <label className="field">
        <span className="field-label">Required fields (one per line)</span>
        <textarea className="textarea" rows={3} value={fields} onChange={(e) => setFields(e.target.value)} />
      </label>
      <RulesEditor
        rows={rules}
        onChange={setRules}
        onAdd={addRule}
        idRef={(key, element) => {
          if (element) ruleInputs.current.set(key, element);
          else ruleInputs.current.delete(key);
        }}
      />
      {implementation && (
        <>
          <label className="field">
            <span className="field-label">Definition of done (one item per line: id: text)</span>
            <textarea className="textarea" rows={4} value={dod} onChange={(e) => setDod(e.target.value)} />
          </label>
          <fieldset className="skill-checks">
            <legend>Check commands</legend>
            {checks.length > 0 && (
              <table aria-label="Check commands">
                <thead>
                  <tr>
                    <th scope="col">Id</th>
                    <th scope="col">Command</th>
                    <th scope="col">Timeout (s)</th>
                    <th scope="col">Pass pattern</th>
                    <th scope="col">Min</th>
                    <th scope="col">Max</th>
                    <th scope="col">
                      <span className="visually-hidden">Actions</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {checks.map((c, i) => (
                    <tr key={i}>
                      <td>
                        <input
                          className="input"
                          aria-label={`Check ${i + 1} id`}
                          value={c.id}
                          onChange={(e) => setCheck(i, { id: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          aria-label={`Check ${i + 1} command`}
                          value={c.command}
                          onChange={(e) => setCheck(i, { command: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          min={1}
                          aria-label={`Check ${i + 1} timeout (s)`}
                          value={c.timeout}
                          onChange={(e) => setCheck(i, { timeout: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          aria-label={`Check ${i + 1} pass pattern`}
                          value={c.pattern}
                          onChange={(e) => setCheck(i, { pattern: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          aria-label={`Check ${i + 1} min`}
                          value={c.min}
                          onChange={(e) => setCheck(i, { min: e.target.value })}
                        />
                      </td>
                      <td>
                        <input
                          className="input"
                          type="number"
                          aria-label={`Check ${i + 1} max`}
                          value={c.max}
                          onChange={(e) => setCheck(i, { max: e.target.value })}
                        />
                      </td>
                      <td>
                        <button
                          className="btn btn-ghost btn-sm"
                          type="button"
                          aria-label={`Remove check ${i + 1}`}
                          onClick={() => setChecks((all) => all.filter((_, j) => j !== i))}
                        >
                          Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <button
              className="btn btn-secondary btn-sm"
              type="button"
              onClick={() => setChecks((all) => [...all, { id: '', command: '', timeout: '', pattern: '', min: '', max: '' }])}
            >
              Add check command
            </button>
          </fieldset>
        </>
      )}
      {/* US-220: rendered and editable by default; placeholders such as {{intentPath}} stay protected source. */}
      <div className="field skill-body">
        <span className="field-label">Skill text</span>
        <MarkdownDocumentEditor value={body} onChange={setBody} label="Skill text" path={path} />
      </div>
      <div className="skill-form-actions">
        <button className="btn btn-primary" type="submit">
          Save skill
        </button>
        {status && (
          <span role={status.ok ? 'status' : 'alert'} className={status.ok ? 'field-hint' : 'field-error'}>
            {status.text}
          </span>
        )}
      </div>
    </form>
  );
}

type Candidate = QueryOutput<'skills.importCandidates'>[number];
type ImportItem = CommandInput<'skills.import'>['items'][number];
type ImportChoice = { selected: boolean; artifact: ImportArtifact; mode: 'extend' | 'replace' };

interface ImportClaudeSkillsDialogProps {
  session: CoreSession;
  projectId: string;
  onClose(): void;
  onImported(): void;
}

/** US-120: Claude skills from `.claude/skills/` with a preview; per skill artifact type and mode; copies on import. */
function ImportClaudeSkillsDialog({ session, projectId, onClose, onImported }: ImportClaudeSkillsDialogProps) {
  const [candidates, setCandidates] = useState<Candidate[] | undefined>();
  const [choices, setChoices] = useState<Record<string, ImportChoice>>({});
  const [conflict, setConflict] = useState<string | undefined>();
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void session
      .client()
      .query('skills.importCandidates', { projectId })
      .then((found) => {
        setCandidates(found);
        setChoices(
          Object.fromEntries(found.map((c) => [c.path, { selected: false, artifact: 'stories', mode: 'extend' } as ImportChoice])),
        );
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [session, projectId]);

  const items: ImportItem[] = Object.entries(choices)
    .filter(([, c]) => c.selected)
    .map(([path, c]) => ({ path, artifact: c.artifact, mode: c.mode }));
  const choose = (path: string, patch: Partial<ImportChoice>) => {
    setConflict(undefined);
    setChoices((all) => ({ ...all, [path]: { ...all[path]!, ...patch } }));
  };

  const submit = async (replace: boolean) => {
    setBusy(true);
    try {
      const result = await session.client().command('skills.import', { projectId, items, replace });
      if (result.ok) return onImported();
      if (result.conflicts.length > 0) setConflict(result.error);
      else setError(result.error);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Import Claude skills"
      description={
        <>
          Copies skills from <code>.claude/skills/</code> into <code>.specforge/skills/</code>. The originals stay unchanged; tool
          permissions in a skill are not taken over.
        </>
      }
      busy={busy}
      onClose={onClose}
      className="skill-import-dialog"
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose}>
            Cancel
          </button>
          {conflict ? (
            <button className="btn btn-danger" type="button" disabled={busy} onClick={() => void submit(true)}>
              Replace and import
            </button>
          ) : (
            <button className="btn btn-primary" type="button" disabled={busy || items.length === 0} onClick={() => void submit(false)}>
              Import selected
            </button>
          )}
        </>
      }
    >
      {error && <p role="alert">{error}</p>}
      {conflict && (
        <Callout tone="warning" title="Replace existing project skills?">
          {conflict} Importing replaces it.
        </Callout>
      )}
      {candidates === undefined && !error && <Skeleton label="Looking for Claude skills" />}
      {candidates?.length === 0 && <p>No Claude skills found in .claude/skills/.</p>}
      {candidates && candidates.length > 0 && (
        <ul className="skill-import-list">
          {candidates.map((c) => {
            const choice = choices[c.path];
            if (!choice) return null;
            return (
              <li key={c.path} className="skill-import-item">
                <label className="checkbox">
                  <input
                    type="checkbox"
                    aria-label={`Import ${c.name}`}
                    checked={choice.selected}
                    onChange={(e) => choose(c.path, { selected: e.target.checked })}
                  />
                  <strong>{c.name}</strong>
                </label>
                <span className="field-hint">
                  {c.description ?? 'No description'} · <code>{c.path}</code>
                </span>
                <pre className="skill-text">{c.preview}</pre>
                <div className="skill-import-choices">
                  <select
                    className="select"
                    aria-label={`Artifact type for ${c.name}`}
                    value={choice.artifact}
                    onChange={(e) => choose(c.path, { artifact: e.target.value as ImportArtifact })}
                  >
                    {IMPORT_ARTIFACTS.map((a) => (
                      <option key={a} value={a}>
                        {SKILL_LABELS[a]}
                      </option>
                    ))}
                  </select>
                  <select
                    className="select"
                    aria-label={`Mode for ${c.name}`}
                    value={choice.mode}
                    onChange={(e) => choose(c.path, { mode: e.target.value as 'extend' | 'replace' })}
                  >
                    <option value="extend">Extend the base skill</option>
                    <option value="replace">Replace the base skill</option>
                  </select>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Dialog>
  );
}
