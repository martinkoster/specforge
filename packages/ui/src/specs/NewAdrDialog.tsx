// SPDX-License-Identifier: Apache-2.0
// New ADR (US-249, D53, FR-201, ui_design_concept.md §8.12): a title, the design file (only when several files hold
// ADRs; the one with the most is the default) and the preview *Will be ADR-n in <file>*. The core inserts the template
// into the file's text; the editor shows it unsaved.
import { useId, useState } from 'react';
import { Dialog } from '../components/index.js';
import { useSpecLayout } from './spec-layout-context.js';

export interface AdrFile {
  path: string;
  adrCount: number;
}

export interface NewAdrDialogProps {
  files: readonly AdrFile[];
  nextAdrId: string;
  /** Resolves with a reason when the core refuses; the dialog stays open and shows it. */
  onCreate(title: string, path: string | undefined): Promise<string | null>;
  onClose(): void;
}

export function NewAdrDialog({ files, nextAdrId, onCreate, onClose }: NewAdrDialogProps) {
  const layout = useSpecLayout();
  const formId = useId();
  const busiest = [...files].sort((a, b) => b.adrCount - a.adrCount)[0]?.path;
  const [title, setTitle] = useState('');
  const [path, setPath] = useState(busiest);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    if (!title.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const reason = await onCreate(title.trim(), path);
      if (reason) setError(reason);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="New ADR"
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-secondary" type="button" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button className="btn btn-primary" type="submit" form={formId} disabled={!title.trim() || busy}>
            Create ADR
          </button>
        </>
      }
    >
      <form
        id={formId}
        className="new-adr-form"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label className="field">
          <span className="field-label">Title</span>
          <input className="input" type="text" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} />
        </label>
        {files.length > 1 && (
          <label className="field">
            <span className="field-label">File</span>
            <select className="select" value={path} onChange={(e) => setPath(e.target.value)}>
              {files.map((f) => (
                <option key={f.path} value={f.path}>
                  {layout.display(f.path)} ({f.adrCount} ADR{f.adrCount === 1 ? '' : 's'})
                </option>
              ))}
            </select>
          </label>
        )}
        {path && (
          <p className="hint">
            Will be {nextAdrId} in {layout.display(path)}
          </p>
        )}
        {error && (
          <p role="alert" className="field-error">
            {error}
          </p>
        )}
      </form>
    </Dialog>
  );
}
