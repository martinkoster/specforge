// SPDX-License-Identifier: Apache-2.0
// Adopt-existing-code dialog (US-079, US-080, UC-030, UF-01b): folder, project name, specification folder (validated),
// "Initialise Git" and "Analyse the codebase now". US-179 (UC-060): a specification folder that already holds Markdown
// files switches to import mode — live preview, column per foreign status value, approval question, Import.
import { DEFAULT_SPEC_ROOT, specRootError } from '@specforge/domain';
import { useEffect, useState, type FormEvent } from 'react';
import type { CommandInput } from '@specforge/ipc-contract';
import { Dialog } from '../components/index.js';
import {
  IMPORT_KINDS,
  TARGET_OPTIONS,
  columnsLine,
  dependencyWaitsLine,
  filesLine,
  isOwnStatus,
  kindsLine,
  optionTarget,
  targetOption,
  usedStatusValues,
  withWrittenInput,
  type ImportKind,
  type ImportPreview,
  type SpecMapping,
  type TargetOption,
  type WrittenInput,
} from './import-format.js';
import { WrittenValues, writtenValuesValid } from './WrittenValues.js';
import { folderBaseName } from './CreateProjectDialog.js';

export type AdoptProjectInput = CommandInput<'projects.adopt'>;
export type ImportProjectInput = CommandInput<'projects.import'>;

/** US-179: the import of an existing specification (preview before a project exists, then Import). */
export interface SpecImporter {
  /** Without `mapping` the core returns the pre-filled one. */
  preview(path: string, specRoot: string, mapping?: SpecMapping): Promise<{ mapping: SpecMapping; preview: ImportPreview }>;
  /** Rejects with a user-facing message. */
  onImport(input: ImportProjectInput, options: { analyze: boolean }): Promise<void>;
}

/** Result of checking a specification folder: why it cannot be used, and whether it holds a specification to import. */
export type SpecRootCheck = string | null | { problem: string | null; importable?: boolean };

/** A picked folder with existing code, as inspected by the core. */
export interface AdoptFolder {
  path: string;
  git: 'none' | 'root' | 'subfolder';
  suggestedSpecRoot: string;
}

export interface AdoptProjectDialogProps {
  folder: AdoptFolder;
  gitAvailable: boolean;
  /** Why AI runs are disabled (limited mode, US-013), or null: the analysis option is then off and disabled. */
  aiDisabledReason?: string | null;
  /** Why the specification folder cannot be used (e.g. an existing non-empty folder), or null; US-179: importable. */
  checkSpecRoot(path: string, specRoot: string): Promise<SpecRootCheck>;
  /** Picks another folder; resolves null when cancelled. */
  onChangeFolder(): Promise<AdoptFolder | null>;
  /** Rejects with a user-facing message. */
  onAdopt(input: AdoptProjectInput, options: { analyze: boolean }): Promise<void>;
  onCancel(): void;
  /** US-179: import mode for an existing specification folder; without it such a folder is refused as before. */
  importer?: SpecImporter;
}

export const REPOSITORY_ROOT_HINT =
  'This folder lies inside a Git repository. Choose the repository root (or a folder without version control).';

export function AdoptProjectDialog({
  folder: initial,
  gitAvailable,
  aiDisabledReason = null,
  checkSpecRoot,
  onChangeFolder,
  onAdopt,
  onCancel,
  importer,
}: AdoptProjectDialogProps) {
  const [folder, setFolder] = useState(initial);
  const [name, setName] = useState(folderBaseName(initial.path));
  const [nameEdited, setNameEdited] = useState(false);
  const [specRoot, setSpecRoot] = useState(initial.suggestedSpecRoot);
  const [problem, setProblem] = useState<string | null>(null);
  const [importable, setImportable] = useState(false);
  const [imported, setImported] = useState<{ mapping: SpecMapping; preview: ImportPreview } | null>(null);
  // US-185: text typed into the *Value written for <column>* fields.
  const [written, setWritten] = useState<WrittenInput>({});
  // US-188: the workflow pinned for the imported project (Classic writes .specforge/pipeline.yaml).
  const [pipeline, setPipeline] = useState<'classic' | 'default'>('classic');
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [initGit, setInitGit] = useState(true);
  const [analyze, setAnalyze] = useState(true);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const local = specRootError(specRoot);
    if (local) {
      setProblem(local);
      setChecking(false);
      return;
    }
    let current = true;
    setChecking(true);
    void checkSpecRoot(folder.path, specRoot)
      .then((result) => {
        if (!current) return;
        const check = typeof result === 'object' && result !== null ? result : { problem: result, importable: false };
        const canImport = importer !== undefined && check.importable === true;
        setImportable(canImport);
        setProblem(canImport ? null : check.problem);
      })
      .catch((e: unknown) => current && setProblem(e instanceof Error ? e.message : String(e)))
      .finally(() => current && setChecking(false));
    return () => {
      current = false;
    };
  }, [specRoot, folder.path, checkSpecRoot, importer]);

  const importMode = importable && importer !== undefined;
  // US-179 AC-2: *Analyse the codebase now* is off in import mode (the specification already exists).
  useEffect(() => {
    if (importMode) setAnalyze(false);
  }, [importMode]);

  const loadPreview = (mapping?: SpecMapping): void => {
    if (!importer) return;
    void importer
      .preview(folder.path, specRoot, mapping)
      .then((result) => {
        setImported(result);
        setPreviewError(null);
      })
      .catch((e: unknown) => setPreviewError(e instanceof Error ? e.message : String(e)));
  };
  useEffect(() => {
    setImported(null);
    setWritten({});
    if (importMode && !checking) loadPreview();
    // loadPreview reads the current folder and root; re-run only when they or the mode change.
  }, [importMode, checking, folder.path, specRoot]);

  const changeTarget = (value: string, option: TargetOption | ''): void => {
    if (!imported) return;
    const storyStatus = { ...imported.mapping.storyStatus };
    if (option === '') delete storyStatus[value];
    else storyStatus[value] = optionTarget(option);
    loadPreview({ ...imported.mapping, storyStatus });
  };

  const changeApproval = (kind: ImportKind, approved: boolean): void => {
    if (!imported) return;
    const approval: 'approved' | 'draft' = approved ? 'approved' : 'draft';
    const approvalDefaults = { ...imported.mapping.approvalDefaults, [kind]: approval };
    setImported({ ...imported, mapping: { ...imported.mapping, approvalDefaults } });
  };

  const showGit = folder.git === 'none' && gitAvailable;
  const ready =
    name.trim() !== '' &&
    problem === null &&
    !checking &&
    folder.git !== 'subfolder' &&
    !busy &&
    (!importMode || (imported !== null && writtenValuesValid(imported.mapping, written)));

  const changeFolder = async (): Promise<void> => {
    try {
      const next = await onChangeFolder();
      if (!next) return;
      setFolder(next);
      if (!nameEdited) setName(folderBaseName(next.path));
      setSpecRoot(next.suggestedSpecRoot);
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };

  const submit = async (event: FormEvent): Promise<void> => {
    event.preventDefault();
    if (!ready) return;
    setBusy(true);
    try {
      const input = { name: name.trim(), path: folder.path, specRoot, initGit: showGit && initGit };
      const options = { analyze: aiDisabledReason === null && analyze };
      if (importMode && imported)
        await importer.onImport({ ...input, mapping: withWrittenInput(imported.mapping, written), pipeline }, options);
      else await onAdopt(input, options);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={importMode ? 'Import existing specification' : 'Adopt existing code'}
      className="adopt-dialog"
      onClose={onCancel}
      busy={busy}
    >
      <form onSubmit={(e) => void submit(e)}>
        <div>
          <span>Folder</span> <span className="path">{folder.path}</span>{' '}
          <button className="btn btn-secondary" type="button" onClick={() => void changeFolder()}>
            Change…
          </button>
        </div>
        {folder.git === 'subfolder' && <p role="alert">{REPOSITORY_ROOT_HINT}</p>}
        <label>
          Project name
          <input
            className="input"
            value={name}
            onChange={(e) => {
              setNameEdited(true);
              setName(e.target.value);
            }}
            autoFocus
          />
        </label>
        <label>
          Specification folder
          <input
            className="input"
            value={specRoot}
            aria-invalid={problem !== null}
            aria-describedby={problem !== null ? 'adopt-spec-root-problem' : 'adopt-spec-root-hint'}
            onChange={(e) => setSpecRoot(e.target.value)}
          />
        </label>
        {problem !== null ? (
          <p id="adopt-spec-root-problem" className="field-error">
            {problem}
          </p>
        ) : importMode ? (
          <p id="adopt-spec-root-hint" className="field-hint">
            {specRoot}/ already holds a specification. It is imported as it is: SpecForge writes only{' '}
            {pipeline === 'classic'
              ? '.specforge/project.yaml, .specforge/mapping.yaml and .specforge/pipeline.yaml.'
              : '.specforge/project.yaml and .specforge/mapping.yaml.'}
          </p>
        ) : (
          <p id="adopt-spec-root-hint" className="field-hint">
            {folder.suggestedSpecRoot !== DEFAULT_SPEC_ROOT && specRoot === folder.suggestedSpecRoot
              ? `${DEFAULT_SPEC_ROOT}/ already exists and is left untouched. `
              : ''}
            Specifications are written below this folder; existing files are not modified.
          </p>
        )}
        {importMode && (
          <ImportPreviewPanel
            imported={imported}
            error={previewError}
            written={written}
            onChangeWritten={setWritten}
            onChangeTarget={changeTarget}
            onChangeApproval={changeApproval}
          />
        )}
        {importMode && (
          <fieldset role="radiogroup" aria-label="Workflow on the board" className="import-workflow">
            <legend>Workflow on the board</legend>
            <label className="radio-option">
              <input type="radio" name="import-workflow" checked={pipeline === 'classic'} onChange={() => setPipeline('classic')} />
              Classic (In Progress)
            </label>
            <label className="radio-option">
              <input type="radio" name="import-workflow" checked={pipeline === 'default'} onChange={() => setPipeline('default')} />
              Default (Design → Build → Test)
            </label>
          </fieldset>
        )}
        {showGit && (
          <label>
            <input className="checkbox" type="checkbox" checked={initGit} onChange={(e) => setInitGit(e.target.checked)} />
            Initialise Git repository (commits only the SpecForge files)
          </label>
        )}
        <label>
          <input
            className="checkbox"
            type="checkbox"
            checked={aiDisabledReason === null && analyze}
            disabled={aiDisabledReason !== null}
            onChange={(e) => setAnalyze(e.target.checked)}
          />
          Analyse the codebase now to draft the intent and current-state specifications
        </label>
        {aiDisabledReason !== null && <p className="field-hint">{aiDisabledReason}</p>}
        {error && <p role="alert">{error}</p>}
        <div className="dialog-footer">
          <button className="btn btn-secondary" type="button" onClick={onCancel}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" disabled={!ready}>
            {importMode ? 'Import' : 'Adopt'}
          </button>
        </div>
      </form>
    </Dialog>
  );
}

/** US-179 AC-2/AC-3: what the import reads, the column of each foreign status value and the approval question. */
function ImportPreviewPanel({
  imported,
  error,
  written,
  onChangeWritten,
  onChangeTarget,
  onChangeApproval,
}: {
  imported: { mapping: SpecMapping; preview: ImportPreview } | null;
  error: string | null;
  written: WrittenInput;
  onChangeWritten(input: WrittenInput): void;
  onChangeTarget(value: string, option: TargetOption | ''): void;
  onChangeApproval(kind: ImportKind, approved: boolean): void;
}) {
  if (error) return <p role="alert">{error}</p>;
  if (!imported) return <p className="field-hint">Reading the specification…</p>;
  const { mapping, preview } = imported;
  const files = filesLine(preview);
  const foreign = preview.statusValues.filter((v) => !isOwnStatus(v.value));
  const kinds = IMPORT_KINDS.filter(([kind]) => (preview.kinds[kind] ?? 0) > 0);
  return (
    <section className="import-preview" aria-label="Import preview">
      <p>{kindsLine(preview.kinds)}</p>
      {files && <p className="field-hint">{files}</p>}
      {preview.unmatched.length > 0 && (
        <details>
          <summary>Files that match no pattern</summary>
          <ul>
            {preview.unmatched.map((p) => (
              <li key={p} className="path">
                {p}
              </li>
            ))}
          </ul>
        </details>
      )}
      {foreign.length > 0 && (
        <table className="import-status-table">
          <thead>
            <tr>
              <th scope="col">Status in the files</th>
              <th scope="col">Board column</th>
            </tr>
          </thead>
          <tbody>
            {foreign.map((v) => (
              <tr key={v.value}>
                <td>
                  {v.value} <span className="field-hint">({v.count})</span>
                </td>
                <td>
                  <select
                    className="select"
                    aria-label={`Column for "${v.value}" (${v.count} ${v.count === 1 ? 'story' : 'stories'})`}
                    value={targetOption(v.target)}
                    onChange={(e) => onChangeTarget(v.value, e.target.value as TargetOption | '')}
                  >
                    <option value="">Not mapped (Backlog, flagged)</option>
                    {TARGET_OPTIONS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <WrittenValues mapping={mapping} input={written} used={usedStatusValues(preview)} onChange={onChangeWritten} />
      <p>{columnsLine(preview)}</p>
      {preview.dependencyWaits.length > 0 && <p className="field-hint">{dependencyWaitsLine(preview.dependencyWaits)}</p>}
      {kinds.length > 0 && (
        <fieldset className="import-approval">
          <legend>Treat the existing specification as approved?</legend>
          {kinds.map(([kind, , , label]) => (
            <label key={kind}>
              <input
                className="checkbox"
                type="checkbox"
                checked={mapping.approvalDefaults[kind] === 'approved'}
                onChange={(e) => onChangeApproval(kind, e.target.checked)}
              />
              {label}
            </label>
          ))}
          <p className="field-hint">An approval: line in a file always wins; no file is changed by this answer.</p>
        </fieldset>
      )}
    </section>
  );
}
