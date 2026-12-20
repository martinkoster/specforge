// SPDX-License-Identifier: Apache-2.0
// US-201 (FR-174, D47): *Move to Ready* of an imported story whose blocker section only waited for stories that are
// now Done — shows the section and offers to remove it in the same write (checked by default).
import { useState } from 'react';
import { Dialog } from '../components/index.js';

export interface StaleBlockersDialogProps {
  storyId: string;
  section: { heading: string; text: string; waitsFor: string[] };
  onConfirm(removeSection: boolean): void;
  onCancel(): void;
}

export function StaleBlockersDialog({ storyId, section, onConfirm, onCancel }: StaleBlockersDialogProps) {
  const [remove, setRemove] = useState(true);
  const stories = section.waitsFor.join(', ');
  return (
    <Dialog title={`Move ${storyId} to Ready?`} onClose={onCancel}>
      <p>
        The {section.heading} section only waits for {stories}, which {section.waitsFor.length === 1 ? 'is' : 'are'} Done:
      </p>
      <pre className="blocker-section">{section.text}</pre>
      <label>
        <input className="checkbox" type="checkbox" checked={remove} onChange={(e) => setRemove(e.target.checked)} />
        Also remove the {section.heading} section
      </label>
      <div className="dialog-footer">
        <button className="btn btn-secondary" type="button" onClick={onCancel}>
          Cancel
        </button>
        <button className="btn btn-primary" type="button" onClick={() => onConfirm(remove)} autoFocus>
          Move to Ready
        </button>
      </div>
    </Dialog>
  );
}
