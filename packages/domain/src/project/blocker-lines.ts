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

/**
 * US-201 (FR-174, D47): the stories a blocker section waited for when that wait is over — every line only waits for
 * stories (`waitsOnlyForStories`) and each story it names (a line without ids: the story's dependencies) is Done.
 * Sorted ids; null when the section still says something (another id, an open story) or is empty.
 */
export function settledStoryWaits(
  lines: readonly string[],
  context: { dependencies: readonly string[]; done: ReadonlySet<string> },
): string[] | null {
  if (lines.length === 0) return null;
  const waits = new Set<string>();
  for (const line of lines) {
    if (!waitsOnlyForStories(line, { hasDependencies: context.dependencies.length > 0 })) return null;
    const ids = line.match(ID) ?? [];
    for (const id of ids.length > 0 ? ids : context.dependencies) waits.add(id);
  }
  const all = [...waits].sort();
  return all.every((id) => context.done.has(id)) ? all : null;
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
