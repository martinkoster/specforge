// SPDX-License-Identifier: Apache-2.0
// Blocker lines of imported stories (D44, FR-161, FR-164, ADR-037 7b): lines that only wait for other stories are no
// Blocked reason — SpecForge's dependencies already express that wait. Pure functions over the section's lines.

/** Element ids a line may reference: `US-002`, `ADR-001`, `FR-010`, intent decisions `D1`. */
const ID = /\b(?:[A-Z]{1,5}-\d{1,4}|D\d{1,3})\b/g;
const STORY_ID = /^US-\d{1,4}$/;
const NAMES_STORIES = /\bstor(?:y|ies)\b/i;

export interface BlockerContext {
  /** The story has blocking dependencies (front matter or the dependencies section). */
  hasDependencies: boolean;
}

/**
 * A blocker line that only waits for other stories: it references story ids and no other id, or no id at all while
 * it names stories and the story has dependencies.
 */
export function waitsOnlyForStories(line: string, context: BlockerContext): boolean {
  const ids = line.match(ID) ?? [];
  if (ids.length > 0) return ids.every((id) => STORY_ID.test(id));
  return context.hasDependencies && NAMES_STORIES.test(line);
}

/**
 * The Blocked reason from the blocker section's lines (list markers removed): the lines that are no story waits,
 * newline-separated; `''` for an empty section (blocked without a reason); null when only story waits remain.
 */
export function blockerReason(lines: readonly string[], context: BlockerContext): string | null {
  if (lines.length === 0) return '';
  const real = lines.filter((line) => !waitsOnlyForStories(line, context));
  return real.length === 0 ? null : real.join('\n');
}

/** The lines of a stored Blocked reason, for a list on the card, in the drawer and the import summary (FR-164). */
export const blockedReasonLines = (reason: string): string[] =>
  reason
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l !== '');

/** A stored Blocked reason as one sentence: its lines without trailing full stops, joined by `; ` (US-189). */
export const blockedReasonText = (reason: string): string =>
  blockedReasonLines(reason)
    .map((l) => l.replace(/\.+$/, ''))
    .join('; ');
