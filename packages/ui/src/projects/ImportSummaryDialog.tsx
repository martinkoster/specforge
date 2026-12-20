// SPDX-License-Identifier: Apache-2.0
// Import summary (US-179 AC-4, UC-060 step 7): artifacts per kind, stories per column, blocked stories, files with
// issues and epic names without epic files.
import type { ReactNode } from 'react';
import { Dialog } from '../components/index.js';
import { BlockedReason } from '../board/BlockedReason.js';
import { columnsLine, dependencyWaitsLine, filesLine, kindsLine, type ImportPreview } from './import-format.js';

export interface ImportSummaryDialogProps {
  summary: ImportPreview;
  onClose(next: 'board' | 'dashboard'): void;
  /** US-183 AC-2: *Create epic files for n epic names*. */
  onCreateEpics?(): void;
  /** US-199 (FR-172): what runs would not see (the run base notice). */
  notice?: ReactNode;
}

export function ImportSummaryDialog({ summary, onClose, onCreateEpics, notice }: ImportSummaryDialogProps) {
  const files = filesLine(summary);
  return (
    <Dialog title="Specification imported" onClose={() => onClose('dashboard')}>
      <dl className="import-summary">
        <dt>Artifacts</dt>
        <dd>{kindsLine(summary.kinds)}</dd>
        {files && (
          <>
            <dt>Other files</dt>
            <dd>{files}</dd>
          </>
        )}
        <dt>Stories</dt>
        <dd>{columnsLine(summary)}</dd>
        {summary.blocked.length > 0 && (
          <>
            <dt>Blocked</dt>
            <dd>
              <ul>
                {summary.blocked.map((b) => (
                  <li key={b.storyId}>
                    <span className="mono">{b.storyId}</span>
                    <BlockedReason reason={b.reason} />
                  </li>
                ))}
              </ul>
            </dd>
          </>
        )}
        {summary.dependencyWaits.length > 0 && (
          <>
            <dt>Waiting for dependencies</dt>
            <dd>{dependencyWaitsLine(summary.dependencyWaits)}</dd>
          </>
        )}
        {summary.issues.length > 0 && (
          <>
            <dt>Files with issues</dt>
            <dd>
              <ul>
                {summary.issues.map((i) => (
                  <li key={i.path}>{`${i.path}: ${i.message}`}</li>
                ))}
              </ul>
            </dd>
          </>
        )}
        {summary.epicNames.length > 0 && (
          <>
            <dt>Epic names without epic files</dt>
            <dd>
              {summary.epicNames.join(', ')}
              {onCreateEpics && (
                <>
                  {' '}
                  <button className="btn btn-secondary btn-sm" type="button" onClick={onCreateEpics}>
                    {`Create epic files for ${summary.epicNames.length} epic ${summary.epicNames.length === 1 ? 'name' : 'names'}`}
                  </button>
                </>
              )}
            </dd>
          </>
        )}
      </dl>
      {notice}
      <div className="dialog-footer">
        <button className="btn btn-secondary" type="button" onClick={() => onClose('dashboard')}>
          Close
        </button>
        <button className="btn btn-primary" type="button" onClick={() => onClose('board')} autoFocus>
          Open the board
        </button>
      </div>
    </Dialog>
  );
}
