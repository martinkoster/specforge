// SPDX-License-Identifier: Apache-2.0
// Settings → Project → Skills (US-119, FR-126, UF-21): every artifact type with its effective skill, status and last
// change; detail with Effective / Project skill / Diff to base; Customize and Reset to base. Skills are workspace files.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { CommandInput, QueryOutput } from '@specforge/ipc-contract';
import { Callout, Dialog, Skeleton } from '../components/index.js';
import type { CoreSession } from '../core/core-session.js';
import { DiffView } from '../review/DiffView.js';

type SkillList = QueryOutput<'skills.list'>;
type SkillRow = SkillList['skills'][number];
type SkillDetail = QueryOutput<'skills.get'>;
type Artifact = SkillRow['artifact'];
type SkillForm = CommandInput<'skills.save'>['form'];
type Check = SkillForm['checks'][number];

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
};

const sourceLabel = (row: { source: 'base' | 'project'; mode: 'extend' | 'replace' | null }) =>
  row.source === 'base' ? 'Base' : row.mode === 'replace' ? 'Replaced' : 'Extended';

type Tab = 'effective' | 'project' | 'diff';

export interface SkillsSettingsProps {
  session: CoreSession;
  projectId: string;
}

export function SkillsSettings({ session, projectId }: SkillsSettingsProps) {
  const [list, setList] = useState<SkillList | undefined>();
  const [selected, setSelected] = useState<Artifact | undefined>();
  const [detail, setDetail] = useState<SkillDetail | undefined>();
  const [tab, setTab] = useState<Tab>('effective');
  const [confirmReset, setConfirmReset] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  const load = useCallback(async () => {
    try {
      setList(await session.client().query('skills.list', { projectId }));
      const artifact = selectedRef.current;
      if (artifact) setDetail(await session.client().query('skills.get', { projectId, artifact }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [session, projectId]);

  useEffect(() => {
    void load();
    // US-119 AC-5: skill files changed in the settings or outside SpecForge.
    return session.client().subscribe('skills.changed', (e) => {
      if (e.projectId === projectId) void load();
    });
  }, [session, projectId, load]);

  const open = async (artifact: Artifact) => {
    setSelected(artifact);
    selectedRef.current = artifact;
    setTab('effective');
    setDetail(undefined);
    setError(undefined);
    await load();
  };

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
      <h2>Skills</h2>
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
          <table aria-label="Skills">
            <thead>
              <tr>
                <th scope="col">Artifact</th>
                <th scope="col">Effective skill</th>
                <th scope="col">Status</th>
                <th scope="col">Last changed</th>
              </tr>
            </thead>
            <tbody>
              {list.skills.map((s) => (
                <tr key={s.artifact} aria-selected={s.artifact === selected}>
                  <td>
                    <button className="skills-open" type="button" onClick={() => void open(s.artifact)}>
                      {SKILL_LABELS[s.artifact]}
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
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {selected && !detail && <Skeleton label="Loading the skill" />}
      {selected && detail?.artifact === selected && (
        <div className="skill-detail">
          <header className="skill-detail-header">
            <h3>
              {SKILL_LABELS[selected]} skill <span className="field-hint">{sourceLabel(detail)}</span>
            </h3>
            {detail.project ? (
              <button className="btn btn-danger" type="button" onClick={() => setConfirmReset(true)}>
                Reset to base
              </button>
            ) : (
              <button
                className="btn btn-secondary"
                type="button"
                onClick={() => void run(() => session.client().command('skills.customize', { projectId, artifact: selected }))}
              >
                Customize
              </button>
            )}
          </header>
          <div role="tablist" aria-label="Skill views" className="tabs">
            {(
              [
                ['effective', 'Effective'],
                ...(detail.project ? [['project', 'Project skill'] as const] : []),
                ['diff', 'Diff to base'],
              ] as const
            ).map(([id, label]) => (
              <button key={id} className="tab" type="button" role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>
          {tab === 'effective' && <pre className="skill-text">{detail.effective}</pre>}
          {tab === 'diff' && <DiffView before={detail.base} after={detail.effective} mode="side-by-side" label="Diff to base" />}
          {tab === 'project' && detail.project && (
            <>
              {detail.error && <Callout tone="danger">{detail.error}</Callout>}
              {detail.project.form ? (
                <SkillFormEditor
                  key={`${detail.project.path}:${detail.project.hash}`}
                  artifact={selected}
                  path={detail.project.path}
                  form={detail.project.form}
                  onSave={async (form) => {
                    const result = await session.client().command('skills.save', {
                      projectId,
                      artifact: selected,
                      form,
                      expectedHash: detail.project!.hash,
                    });
                    if (result.ok) await load();
                    return result;
                  }}
                />
              ) : (
                <>
                  <p className="field-hint">
                    Fix <code>{detail.project.path}</code> in the editor of your choice or reset it to the base skill.
                  </p>
                  <pre className="skill-text">{detail.project.content}</pre>
                </>
              )}
            </>
          )}
        </div>
      )}
      {confirmReset && selected && (
        <Dialog
          role="alertdialog"
          tone="danger"
          title={<>Reset the {SKILL_LABELS[selected].toLowerCase()} skill?</>}
          description={<>The project skill {detail?.project?.path} is deleted; runs use the base skill again.</>}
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
                  void run(() => session.client().command('skills.reset', { projectId, artifact: selected }));
                }}
              >
                Reset to base
              </button>
            </>
          }
        />
      )}
    </section>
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
  const [body, setBody] = useState(form.body);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | undefined>();
  const implementation = artifact === 'implementation';
  const name = `skill-mode-${artifact}`;

  const setCheck = (index: number, patch: Partial<CheckRow>) =>
    setChecks((all) => all.map((c, i) => (i === index ? { ...c, ...patch } : c)));

  const save = async () => {
    const result = await onSave({
      mode,
      requiredSections: lines(sections),
      requiredFields: lines(fields),
      dod: lines(dod).map((line) => {
        const colon = line.indexOf(':');
        return colon > 0 ? { id: line.slice(0, colon).trim(), text: line.slice(colon + 1).trim() } : { id: line, text: line };
      }),
      checks: checks.filter((c) => c.id.trim() || c.command.trim()).map(toCheck),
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
      <label className="field">
        <span className="field-label">Skill text</span>
        <textarea className="textarea skill-body" rows={10} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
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
