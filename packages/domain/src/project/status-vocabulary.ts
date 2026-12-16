// SPDX-License-Identifier: Apache-2.0
// The status words SpecForge writes back into imported stories (D44, FR-160, ADR-037 7a): what a project declares in its
// skills and index files, the check that a written value reads back into its column, and setting such a value.
import type { BoardStatus } from '../story/state-machine.js';
import { mapStoryStatus, reverseStatus, suggestStatusTarget, type SpecMapping } from './spec-mapping.js';

/** A backticked or quoted word: `ready for development`, "in progress". */
const QUOTED = /`([^`\n]+)`|"([^"\n]+)"/g;
const WORD = /^[\p{L}][\p{L} _-]{0,38}$/u;

/**
 * Status values a project declares (US-185 AC-1): backticked or quoted words in lines mentioning *status* — e.g.
 * "must match … exactly (`ready for development`, `blocked`, or `done`)" or "set `status: blocked`" — that suggest a
 * board column. In order of appearance, lower-case, each once.
 */
export function declaredStatusValues(texts: readonly string[]): string[] {
  const found: string[] = [];
  for (const text of texts) {
    for (const line of text.split('\n')) {
      if (!/status/i.test(line)) continue;
      for (const m of line.matchAll(QUOTED)) {
        const word = (m[1] ?? m[2]!)
          .replace(/^status\s*:\s*/i, '')
          .trim()
          .toLowerCase();
        if (!WORD.test(word) || word === 'status' || found.includes(word)) continue;
        if (suggestStatusTarget(word)) found.push(word);
      }
    }
  }
  return found;
}

/**
 * Sets the value written for a column (US-185): SpecForge's own word needs no entry, a word no status value knows
 * yet becomes one of the column, a known word is reused as it maps (a conflict is reported by `writeIssues`).
 */
export function withWrittenValue(mapping: SpecMapping, column: BoardStatus, value: string): SpecMapping {
  const word = value.trim();
  const write = { ...mapping.write };
  delete write[column];
  if (word === '') return { ...mapping, write };
  // SpecForge's own word needs an entry only when a foreign value of the column would be written otherwise.
  if (word.toLowerCase() === column)
    return reverseStatus({ ...mapping, write }, column) === column
      ? { ...mapping, write }
      : { ...mapping, write: { ...write, [column]: column } };
  const storyStatus = mapStoryStatus(mapping, word) ? mapping.storyStatus : { ...mapping.storyStatus, [word]: { status: column } };
  return { ...mapping, storyStatus, write: { ...write, [column]: word } };
}
