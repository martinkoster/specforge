// SPDX-License-Identifier: Apache-2.0
// US-185 (FR-160): the status value SpecForge writes per board column — pre-filled from the files or the values the
// project declares, else SpecForge's own word marked *not used by the project*; a value reading back into another
// column is shown at its field. Shared by the import dialog and Settings → Specification mapping.
import { WRITE_COLUMNS, withWrittenInput, writtenIssues, writtenValue, type SpecMapping, type WrittenInput } from './import-format.js';

export interface WrittenValuesProps {
  /** The mapping before the typed values (pre-fill). */
  mapping: SpecMapping;
  input: WrittenInput;
  /** Words the project uses (lower-case); null while unknown (no hint). */
  used: string[] | null;
  onChange(input: WrittenInput): void;
}

export function WrittenValues({ mapping, input, used, onChange }: WrittenValuesProps) {
  const issues = writtenIssues(withWrittenInput(mapping, input));
  return (
    <fieldset className="written-values">
      <legend>Status values SpecForge writes</legend>
      {WRITE_COLUMNS.map(([column, label]) => {
        const value = input[column] ?? writtenValue(mapping, column);
        const issue = issues[column];
        const unused = !issue && used !== null && value.trim() !== '' && !used.includes(value.trim().toLowerCase());
        const describedBy = issue ? `written-${column}-issue` : unused ? `written-${column}-hint` : undefined;
        return (
          <div key={column} className="field">
            <label htmlFor={`written-${column}`}>Value written for {label}</label>
            <input
              id={`written-${column}`}
              className="input"
              value={value}
              aria-invalid={issue !== undefined}
              aria-describedby={describedBy}
              onChange={(e) => onChange({ ...input, [column]: e.target.value })}
            />
            {issue && (
              <span id={`written-${column}-issue`} className="field-error">
                {issue}
              </span>
            )}
            {unused && (
              <span id={`written-${column}-hint`} className="field-hint">
                not used by the project
              </span>
            )}
          </div>
        );
      })}
    </fieldset>
  );
}

/** True when the typed values leave no read-back issue. */
export const writtenValuesValid = (mapping: SpecMapping, input: WrittenInput) =>
  Object.keys(writtenIssues(withWrittenInput(mapping, input))).length === 0;
