// SPDX-License-Identifier: Apache-2.0
// Section tools (US-234, FR-192, ADR-040 (3)): pure section arithmetic over the top-level blocks of a document. A block
// is described by its heading level (null = not a heading); a section is a heading plus everything up to the next
// heading of the same or a higher level — the domain's `storySections`, generalised to any heading level.

export interface SectionRange {
  /** Index of the heading block. */
  start: number;
  /** Index after the last block of the section. */
  end: number;
  level: number;
}

/** The end of the section whose heading is at `start`. */
function sectionEnd(levels: readonly (number | null)[], start: number): number {
  const level = levels[start]!;
  let end = start + 1;
  while (end < levels.length && (levels[end] === null || levels[end]! > level)) end++;
  return end;
}

/** The innermost section holding the block at `index`; null before the first heading. */
export function sectionAt(levels: readonly (number | null)[], index: number): SectionRange | null {
  for (let i = Math.min(index, levels.length - 1); i >= 0; i--) {
    if (levels[i] !== null) return { start: i, end: sectionEnd(levels, i), level: levels[i]! };
  }
  return null;
}

/** The neighbouring section of the same level before (`up`) or after (`down`) a section; null at the parent's edge. */
export function siblingSection(levels: readonly (number | null)[], section: SectionRange, direction: 'up' | 'down'): SectionRange | null {
  if (direction === 'down') {
    const next = section.end;
    return next < levels.length && levels[next] === section.level
      ? { start: next, end: sectionEnd(levels, next), level: section.level }
      : null;
  }
  for (let i = section.start - 1; i >= 0; i--) {
    const level = levels[i];
    if (level === null || level === undefined) continue;
    if (level < section.level) return null;
    if (level === section.level) return { start: i, end: section.start, level };
  }
  return null;
}

/** The block order after moving a section past its neighbour: the indexes of the original blocks. */
export function movedOrder(count: number, section: SectionRange, neighbour: SectionRange): number[] {
  const order = Array.from({ length: count }, (_, i) => i);
  const [first, second] = neighbour.start < section.start ? [neighbour, section] : [section, neighbour];
  const a = order.slice(first.start, first.end);
  const b = order.slice(second.start, second.end);
  return [...order.slice(0, first.start), ...b, ...a, ...order.slice(second.end)];
}

const norm = (text: string) => text.trim().toLowerCase();

/**
 * Where a required section is inserted (block index): after the nearest preceding required section that is present,
 * else before the nearest following one, else at the end of the document.
 */
export function insertionIndex(
  levels: readonly (number | null)[],
  texts: readonly string[],
  order: readonly string[],
  heading: string,
): number {
  const position = order.findIndex((h) => norm(h) === norm(heading));
  const find = (name: string) => texts.findIndex((t, i) => levels[i] !== null && norm(t) === norm(name));
  for (let i = position - 1; i >= 0; i--) {
    const at = find(order[i]!);
    if (at >= 0) return sectionEnd(levels, at);
  }
  for (let i = position + 1; i < order.length; i++) {
    const at = find(order[i]!);
    if (at >= 0) return at;
  }
  return levels.length;
}

/** Headings of the document (normalised) — which required sections are present. */
export function presentHeadings(levels: readonly (number | null)[], texts: readonly string[]): Set<string> {
  return new Set(texts.filter((_, i) => levels[i] !== null).map(norm));
}
