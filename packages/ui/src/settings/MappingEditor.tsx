// SPDX-License-Identifier: Apache-2.0
// Settings → Project → Specification mapping (US-182, FR-154–FR-156, ADR-037): how SpecForge reads specification files
// it did not write — ordered artifact patterns, supporting files, foreign status values → board columns (incl. the
// Blocked marker) with optional write-back values, the dependency/blocker headings and the approval defaults. A live
// preview runs against the project's files; *Save* writes `.specforge/mapping.yaml` and re-indexes the project.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { QueryOutput } from '@specforge/ipc-contract';
import type { CoreSession } from '../core/core-session.js';
import { Dialog } from '../components/index.js';
import {
  IMPORT_KINDS,
  TARGET_OPTIONS,
  columnsLine,
  filesLine,
  kindsLine,
  optionTarget,
  targetOption,
  usedStatusValues,
  withWrittenInput,
  type ImportKind,
  type ImportPreview,
  type SpecMapping,
  type TargetOption,
} from '../projects/import-format.js';
import { WrittenValues } from '../projects/WrittenValues.js';

type View = QueryOutput<'mapping.get'>;
type Issue = { path: string; message: string };
type Column = 'backlog' | 'ready' | 'in_progress' | 'review' | 'done';

interface Draft {
  artifacts: { pattern: string; kind: ImportKind }[];
  supporting: string[];
  statuses: { value: string; option: TargetOption }[];
  write: Partial<Record<Column, string>>;
  sections: { dependencies: string; blockers: string };
  approvalDefaults: Partial<Record<ImportKind, 'approved' | 'draft'>>;
  epicFiles: Record<string, string>;
}

function toDraft(mapping: SpecMapping): Draft {
  return {
    artifacts: mapping.artifacts.map((a) => ({ ...a })),
    supporting: [...mapping.supporting],
    statuses: Object.entries(mapping.storyStatus).map(([value, target]) => ({
      value,
      option: (targetOption(target) || 'backlog') as TargetOption,
    })),
    write: { ...(mapping.write as Draft['write']) },
    sections: { ...mapping.sections },
    approvalDefaults: { ...(mapping.approvalDefaults as Draft['approvalDefaults']) },
    epicFiles: { ...mapping.epicFiles },
  };
}

/** The draft without its typed write values: the pre-fill of *Value written for <column>* (US-185). */
function baseOf(draft: Draft): SpecMapping {
  return {
    version: 1,
    artifacts: draft.artifacts,
    supporting: draft.supporting,
    storyStatus: Object.fromEntries(
      draft.statuses.filter((s) => s.value.trim() !== '').map((s) => [s.value.trim(), optionTarget(s.option)]),
    ),
    write: {},
    sections: draft.sections,
    approvalDefaults: draft.approvalDefaults,
    epicFiles: draft.epicFiles,
  };
}

/** US-185: typed write values apply through `withWrittenValue` (a new word becomes a status value of its column). */
const fromDraft = (draft: Draft): SpecMapping => withWrittenInput(baseOf(draft), draft.write);

const approvalLabel = (kind: ImportKind, heading: string) =>
  `${heading} ${kind === 'intent' || kind === 'design' ? 'counts' : 'count'} as approved`;

const move = <T,>(list: T[], from: number, to: number): T[] => {
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
};

export interface MappingEditorProps {
  session: CoreSession;
  projectId: string;
  /** US-244 AC-3: unsaved edits (Settings asks before another tab opens). */
  onDirtyChange?(dirty: boolean): void;
}

type Message = { tone: 'danger' | 'success'; text: string; reload?: boolean };

export function MappingEditor({ session, projectId, onDirtyChange }: MappingEditorProps) {
  const [view, setView] = useState<View | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [issues, setIssues] = useState<Issue[]>([]);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [message, setMessage] = useState<Message | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const loaded = await session.client().query('mapping.get', { projectId });
    setView(loaded);
    setDraft(toDraft(loaded.mapping ?? loaded.standard));
    setIssues(loaded.issues);
    setMessage(null);
  }, [session, projectId]);

  useEffect(() => {
    void load().catch((e: unknown) => setMessage({ tone: 'danger', text: e instanceof Error ? e.message : String(e) }));
  }, [load]);

  const base = useMemo(() => (view ? JSON.stringify(toDraft(view.mapping ?? view.standard)) : ''), [view]);
  const dirty = draft !== null && JSON.stringify(draft) !== base;
  const dirtyRef = useRef(dirty);
  const reportDirty = useRef(onDirtyChange);
  reportDirty.current = onDirtyChange;
  useEffect(() => reportDirty.current?.(dirty), [dirty]);
  useEffect(() => () => reportDirty.current?.(false), []);
  dirtyRef.current = dirty;

  // AC-4: external edits (and saves elsewhere) reload the form unless there are unsaved edits.
  useEffect(() => {
    const client = session.connectedClient();
    if (!client) return;
    return client.subscribe('mapping.changed', (e) => {
      if (e.projectId === projectId && !dirtyRef.current) void load().catch(() => undefined);
    });
  }, [session, projectId, load]);

  // AC-2: live preview of the draft (debounced); issues come back with their field paths.
  const request = useRef(0);
  useEffect(() => {
    if (!draft) return;
    const id = ++request.current;
    const timer = setTimeout(() => {
      void session
        .client()
        .query('mapping.previewProject', { projectId, mapping: fromDraft(draft) })
        .then((result) => {
          if (id !== request.current) return;
          if (result.ok) {
            setPreview(result.preview);
            setIssues([]);
          } else setIssues(result.issues);
        })
        .catch(() => undefined);
    }, 250);
    return () => clearTimeout(timer);
  }, [session, projectId, draft]);

  if (!view || !draft) {
    return (
      <section aria-label="Specification mapping" className="mapping-editor">
        <h2>Specification mapping</h2>
        {message ? <p role="alert">{message.text}</p> : <p className="field-hint">Loading…</p>}
      </section>
    );
  }

  const issueAt = (path: string) => issues.find((i) => i.path === path);
  const fieldIssue = (path: string) => {
    const issue = issueAt(path);
    return issue ? <p className="field-error">{issue.message}</p> : null;
  };
  const known = (path: string) =>
    /^artifacts\[\d+\]\.(pattern|kind)$/.test(path) ||
    /^supporting\[\d+\]$/.test(path) ||
    path.startsWith('sections.') ||
    path.startsWith('write.');
  const general = issues.filter((i) => !known(i.path));
  const update = (change: (d: Draft) => Draft) => setDraft((d) => (d ? change(d) : d));

  const save = async () => {
    setBusy(true);
    try {
      const result = await session.client().command('mapping.save', { projectId, mapping: fromDraft(draft), expectedHash: view.hash });
      if (result.ok) {
        await load();
        setMessage({ tone: 'success', text: 'Saved. The project was indexed again with this mapping.' });
      } else if (result.kind === 'invalid') setIssues(result.issues);
      else setMessage({ tone: 'danger', text: result.message, reload: true });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const reset = async () => {
    setConfirmReset(false);
    const result = await session.client().command('mapping.reset', { projectId, expectedHash: view.hash });
    if (result.ok) {
      await load();
      setMessage({ tone: 'success', text: 'The mapping file was removed; files are read by their front matter again.' });
    } else
      setMessage({ tone: 'danger', text: result.kind === 'conflict' ? result.message : 'The mapping could not be reset.', reload: true });
  };

  return (
    <section aria-label="Specification mapping" className="mapping-editor">
      <h2>Specification mapping</h2>
      <p className="field-hint">
        {view.source === 'file'
          ? 'From .specforge/mapping.yaml'
          : 'No mapping file: files are read by their front matter (kind:). Save to read the files below by these patterns.'}
      </p>
      {view.source === 'file' && !view.valid && (
        <p role="alert">The mapping file is invalid; SpecForge keeps using the last valid mapping. Fix it here and save.</p>
      )}

      <fieldset className="mapping-group">
        <legend>Artifact patterns</legend>
        <p className="field-hint">Globs relative to the specification folder; the first match decides. An explicit kind: always wins.</p>
        {draft.artifacts.map((a, i) => (
          <div key={i} className="mapping-row">
            <input
              className="input"
              aria-label={`Pattern ${i + 1}`}
              aria-invalid={issueAt(`artifacts[${i}].pattern`) !== undefined}
              value={a.pattern}
              onChange={(e) =>
                update((d) => ({ ...d, artifacts: d.artifacts.map((x, j) => (j === i ? { ...x, pattern: e.target.value } : x)) }))
              }
            />
            <select
              className="select"
              aria-label={`Kind of pattern ${i + 1}`}
              value={a.kind}
              onChange={(e) =>
                update((d) => ({
                  ...d,
                  artifacts: d.artifacts.map((x, j) => (j === i ? { ...x, kind: e.target.value as ImportKind } : x)),
                }))
              }
            >
              {IMPORT_KINDS.map(([kind, , , label]) => (
                <option key={kind} value={kind}>
                  {label}
                </option>
              ))}
            </select>
            <button
              className="btn btn-secondary"
              type="button"
              aria-label={`Move pattern ${i + 1} up`}
              disabled={i === 0}
              onClick={() => update((d) => ({ ...d, artifacts: move(d.artifacts, i, i - 1) }))}
            >
              ↑
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              aria-label={`Move pattern ${i + 1} down`}
              disabled={i === draft.artifacts.length - 1}
              onClick={() => update((d) => ({ ...d, artifacts: move(d.artifacts, i, i + 1) }))}
            >
              ↓
            </button>
            <button
              className="btn btn-secondary"
              type="button"
              aria-label={`Remove pattern ${i + 1}`}
              onClick={() => update((d) => ({ ...d, artifacts: d.artifacts.filter((_, j) => j !== i) }))}
            >
              Remove
            </button>
            {fieldIssue(`artifacts[${i}].pattern`)}
            {fieldIssue(`artifacts[${i}].kind`)}
          </div>
        ))}
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => update((d) => ({ ...d, artifacts: [...d.artifacts, { pattern: '', kind: 'story' }] }))}
        >
          Add pattern
        </button>
      </fieldset>

      <fieldset className="mapping-group">
        <legend>Supporting files</legend>
        <p className="field-hint">Files that are no artifacts (README, backlog tables, templates); they win over the patterns.</p>
        {draft.supporting.map((pattern, i) => (
          <div key={i} className="mapping-row">
            <input
              className="input"
              aria-label={`Supporting file pattern ${i + 1}`}
              aria-invalid={issueAt(`supporting[${i}]`) !== undefined}
              value={pattern}
              onChange={(e) => update((d) => ({ ...d, supporting: d.supporting.map((x, j) => (j === i ? e.target.value : x)) }))}
            />
            <button
              className="btn btn-secondary"
              type="button"
              aria-label={`Remove supporting file pattern ${i + 1}`}
              onClick={() => update((d) => ({ ...d, supporting: d.supporting.filter((_, j) => j !== i) }))}
            >
              Remove
            </button>
            {fieldIssue(`supporting[${i}]`)}
          </div>
        ))}
        <button className="btn btn-secondary" type="button" onClick={() => update((d) => ({ ...d, supporting: [...d.supporting, ''] }))}>
          Add supporting file pattern
        </button>
      </fieldset>

      <fieldset className="mapping-group">
        <legend>Story status values</legend>
        <p className="field-hint">Status values of the files and their board column; SpecForge&apos;s own values need no entry.</p>
        {draft.statuses.map((s, i) => (
          <div key={i} className="mapping-row">
            <input
              className="input"
              aria-label={`Status value ${i + 1}`}
              value={s.value}
              onChange={(e) =>
                update((d) => ({ ...d, statuses: d.statuses.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) }))
              }
            />
            <select
              className="select"
              aria-label={`Column for "${s.value}"`}
              value={s.option}
              onChange={(e) =>
                update((d) => ({
                  ...d,
                  statuses: d.statuses.map((x, j) => (j === i ? { ...x, option: e.target.value as TargetOption } : x)),
                }))
              }
            >
              {TARGET_OPTIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            <button
              className="btn btn-secondary"
              type="button"
              aria-label={`Remove status value ${i + 1}`}
              onClick={() => update((d) => ({ ...d, statuses: d.statuses.filter((_, j) => j !== i) }))}
            >
              Remove
            </button>
          </div>
        ))}
        <button
          className="btn btn-secondary"
          type="button"
          onClick={() => update((d) => ({ ...d, statuses: [...d.statuses, { value: '', option: 'backlog' }] }))}
        >
          Add status value
        </button>
        <WrittenValues
          mapping={baseOf(draft)}
          input={draft.write}
          used={preview ? usedStatusValues(preview) : null}
          onChange={(write) => update((d) => ({ ...d, write }))}
        />
      </fieldset>

      <fieldset className="mapping-group">
        <legend>Sections</legend>
        <label className="field">
          <span>Dependencies heading</span>
          <input
            className="input"
            value={draft.sections.dependencies}
            onChange={(e) => update((d) => ({ ...d, sections: { ...d.sections, dependencies: e.target.value } }))}
          />
        </label>
        {fieldIssue('sections.dependencies')}
        <label className="field">
          <span>Blockers heading</span>
          <input
            className="input"
            value={draft.sections.blockers}
            onChange={(e) => update((d) => ({ ...d, sections: { ...d.sections, blockers: e.target.value } }))}
          />
        </label>
        {fieldIssue('sections.blockers')}
      </fieldset>

      <fieldset className="mapping-group mapping-approval">
        <legend>Approval of files without approval:</legend>
        {IMPORT_KINDS.map(([kind, , , heading]) => (
          <label key={kind}>
            <input
              className="checkbox"
              type="checkbox"
              checked={draft.approvalDefaults[kind] === 'approved'}
              onChange={(e) =>
                update((d) => ({ ...d, approvalDefaults: { ...d.approvalDefaults, [kind]: e.target.checked ? 'approved' : 'draft' } }))
              }
            />
            {approvalLabel(kind, heading)}
          </label>
        ))}
      </fieldset>

      {general.length > 0 && (
        <ul className="mapping-issues" role="alert">
          {general.map((i) => (
            <li key={`${i.path}:${i.message}`}>{i.path ? `${i.path}: ${i.message}` : i.message}</li>
          ))}
        </ul>
      )}

      {preview && (
        <section className="import-preview" aria-label="Mapping preview">
          <p>{kindsLine(preview.kinds)}</p>
          {filesLine(preview) && <p className="field-hint">{filesLine(preview)}</p>}
          <p>{columnsLine(preview)}</p>
        </section>
      )}

      {message && (
        <p role={message.tone === 'danger' ? 'alert' : 'status'} className={message.tone === 'danger' ? 'field-error' : 'field-hint'}>
          {message.text}{' '}
          {message.reload && (
            <button className="btn btn-secondary" type="button" onClick={() => void load()}>
              Reload
            </button>
          )}
        </p>
      )}
      <div className="mapping-actions">
        {view.source === 'file' && (
          <button className="btn btn-secondary" type="button" onClick={() => setConfirmReset(true)}>
            Reset to standard layout
          </button>
        )}
        <button
          className="btn btn-primary"
          type="button"
          disabled={busy || issues.length > 0 || (view.source === 'file' && view.valid && !dirty)}
          onClick={() => void save()}
        >
          Save
        </button>
      </div>
      {confirmReset && (
        <Dialog title="Reset the specification mapping?" onClose={() => setConfirmReset(false)}>
          <p>
            .specforge/mapping.yaml is removed. Files without kind: in their front matter are no longer read as artifacts, and foreign
            status values are no longer mapped.
          </p>
          <div className="dialog-footer">
            <button className="btn btn-secondary" type="button" onClick={() => setConfirmReset(false)}>
              Cancel
            </button>
            <button className="btn btn-primary" type="button" onClick={() => void reset()}>
              Reset
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
