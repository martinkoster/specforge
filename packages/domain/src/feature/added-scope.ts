// SPDX-License-Identifier: Apache-2.0
// New scope in a direct edit (US-137, FR-114): a direct edit of an approved artifact that adds a new element-ID heading
// or a new top-level section — or changes more than 30 % of the main intent's lines — suggests a feature intent.

const ELEMENT_HEADING = /^(#{1,6})\s+((?:FR|NFR|CON|UC|BP|UF|ADR|EP|US|FI|TC)-\d{1,4})\b/;
const HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;
const FENCE = /^\s*(```|~~~)/;
/** Headings of this level or higher (`#`, `##`) are top-level sections. */
const TOP_LEVEL = 2;
const INTENT_CHANGE_RATIO = 0.3;

interface Heading {
  line: number;
  level: number;
  text: string;
  id: string | null;
}

/** Body lines without the YAML front matter. */
function bodyLines(content: string): string[] {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  if (lines[0]?.trim() === '---') {
    const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
    if (end > 0) return lines.slice(end + 1);
  }
  return lines;
}

function headings(lines: readonly string[]): Heading[] {
  const found: Heading[] = [];
  let fenced = false;
  lines.forEach((line, i) => {
    if (FENCE.test(line)) fenced = !fenced;
    if (fenced) return;
    const heading = HEADING.exec(line);
    if (!heading) return;
    found.push({ line: i, level: heading[1]!.length, text: heading[2]!, id: ELEMENT_HEADING.exec(line)?.[2] ?? null });
  });
  return found;
}

/** The heading's section: up to the next heading of the same or a higher level, without trailing blank lines. */
function sectionEnd(lines: readonly string[], all: readonly Heading[], h: Heading): number {
  const next = all.find((o) => o.line > h.line && o.level <= h.level);
  let end = next ? next.line : lines.length;
  while (end > h.line + 1 && lines[end - 1]!.trim() === '') end--;
  return end;
}

/** The added text if `after` adds new scope compared with `before`, else null (a correction). */
export function addedScope(before: string, after: string, options: { mainIntent?: boolean } = {}): { added: string } | null {
  const [old, now] = [bodyLines(before), bodyLines(after)];
  const [oldHeadings, newHeadings] = [headings(old), headings(now)];
  const oldIds = new Set(oldHeadings.flatMap((h) => (h.id ? [h.id] : [])));
  const oldTop = oldHeadings.filter((h) => h.level <= TOP_LEVEL && !h.id).map((h) => h.text);
  const newTop = newHeadings.filter((h) => h.level <= TOP_LEVEL && !h.id);
  // A renamed section is no new scope: only more top-level sections than before count.
  const addedTop = newTop.length > oldTop.length ? newTop.filter((h) => !oldTop.includes(h.text)) : [];
  // US-249: a new ADR records a decision about existing scope; it adds none.
  const added = newHeadings.filter((h) => (h.id !== null && !oldIds.has(h.id) && !h.id.startsWith('ADR-')) || addedTop.includes(h));
  const sections: string[] = [];
  let coveredUntil = -1;
  for (const h of added) {
    if (h.line < coveredUntil) continue;
    const end = sectionEnd(now, newHeadings, h);
    sections.push(now.slice(h.line, end).join('\n'));
    coveredUntil = end;
  }
  if (sections.length > 0) return { added: sections.join('\n\n') };
  if (options.mainIntent) {
    const kept = new Set(old.map((l) => l.trim()).filter(Boolean));
    const changed = now.filter((l) => l.trim() !== '' && !kept.has(l.trim()));
    const total = Math.max(kept.size, 1);
    if (changed.length / total > INTENT_CHANGE_RATIO) return { added: changed.join('\n') };
  }
  return null;
}
