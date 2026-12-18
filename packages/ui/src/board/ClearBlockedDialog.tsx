// SPDX-License-Identifier: Apache-2.0
// US-187 (FR-162): *Clear blocked* of a story whose file has a blocker section — shows the section and asks whether to
// remove it too (checked by default); the only write beyond the status key, and only on this explicit choice.
// US-192 (FR-165): in a project without its own Backlog status value it also asks *Then* — Move to Ready (pre-selected)
// or Keep in Backlog (SpecForge's word, which the project does not use).
import { useState } from 'react';
import { Dialog } from '../components/index.js';

export interface ClearBlockedChoice {
  removeSection: boolean;
  then: 'ready' | 'backlog';
}

export interface ClearBlockedDialogProps {
  storyId: string;
  section: { heading: string; text: string } | null;
  askThen?: { backlog: string; ready: string } | null;
  onConfirm(choice: ClearBlockedChoice): void;
  onCancel(): void;
}

export function ClearBlockedDialog({ storyId, section, askThen, onConfirm, onCancel }: ClearBlockedDialogProps) {
  const [remove, setRemove] = useState(true);
  const [then, setThen] = useState<'ready' | 'backlog'>(askThen ? 'ready' : 'backlog');
  return (
    <Dialog title={`Clear the Blocked marker of ${storyId}?`} onClose={onCancel}>
      {section && (
        <>
          <p>The story file explains the blocker in its {section.heading} section:</p>
          <pre className="blocker-section">{section.text}</pre>
          <label>
            <input className="checkbox" type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
            Also remove the {section.heading} section
          </label>
        </>
      )}
      {askThen && (
        <fieldset role="radiogroup" aria-label="Then" className="clear-then">
          <legend>Then</legend>
          <label className="radio-option">
            <input type="radio" name="clear-then" checked={then === 'ready'} onChange={() => setThen('ready')} />
            Move to Ready (writes "{askThen.ready}")
          </label>
          <label className="radio-option">
            <input type="radio" name="clear-then" checked={then === 'backlog'} onChange={() => setThen('backlog')} />
            Keep in Backlog (writes "{askThen.backlog}", not used by the project)
          </label>
        </fieldset>
      )}
      <div className="dialog-footer">
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button
          className="btn btn-primary"
          type="button"
          onClick={() => onConfirm({ removeSection: section !== null && remove, then })}
          autoFocus
        >
          Clear blocked
        </button>
      </div>
    </Dialog>
  );
}
