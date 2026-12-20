// SPDX-License-Identifier: Apache-2.0
// Story sections (US-204, US-205, US-206; FR-176, FR-177, ADR-038 (1)/(2)): a story body split at its headings, edits of
// exactly one section or the title that keep every other byte, and which stories the drawer may edit.
import type { StoryState } from './state-machine.js';

export interface StorySection {
  /** Slug of the heading, numbered from the second occurrence (`description-2`); `intro` for text before any heading. */
  id: string;
  /** Heading text ('' for the intro). */
  heading: string;
  /** 1–6, 0 for the intro. */
  level: number;
  /** The text up to the next heading without surrounding blank lines, line endings as `\n`. */
  body: string;
}

const FRONT_MATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
const HEADING = /^ {0,3}(#{1,6})[ \t]+(.*?)(?:[ \t]+#+)?[ \t]*$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})/;

const eolOf = (text: string) => (text.includes('\r\n') ? '\r\n' : '\n');

const slug = (heading: string) =>
  heading
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '') || 'section';

interface Located extends StorySection {
  /** Line index of the heading (-1 for the intro). */
  headingLine: number;
  /** First line of the body and the line after it (the next heading or the end). */
  from: number;
  to: number;
}

function locate(markdown: string): { lines: string[]; eol: string; sections: Located[] } {
  const eol = eolOf(markdown);
  const frontMatter = FRONT_MATTER.exec(markdown)?.[0] ?? '';
  const lines = markdown.split(eol);
  const first = frontMatter === '' ? 0 : frontMatter.split(eol).length - 1;
  const headings: Array<{ line: number; level: number; text: string }> = [];
  let fence: string | null = null;
  for (let i = first; i < lines.length; i++) {
    const fenceMatch = FENCE.exec(lines[i]!);
    if (fenceMatch) {
      const marker = fenceMatch[1]!;
      if (fence === null) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
      continue;
    }
    if (fence !== null) continue;
    const heading = HEADING.exec(lines[i]!);
    if (heading) headings.push({ line: i, level: heading[1]!.length, text: heading[2]!.trim() });
  }
  const seen = new Map<string, number>();
  const sections: Located[] = [];
  const body = (from: number, to: number) => {
    const part = lines.slice(from, to);
    while (part.length > 0 && part[0]!.trim() === '') part.shift();
    while (part.length > 0 && part.at(-1)!.trim() === '') part.pop();
    return part.join('\n');
  };
  const introEnd = headings[0]?.line ?? lines.length;
  if (body(first, introEnd) !== '') {
    sections.push({ id: 'intro', heading: '', level: 0, body: body(first, introEnd), headingLine: -1, from: first, to: introEnd });
  }
  headings.forEach((h, k) => {
    const to = headings[k + 1]?.line ?? lines.length;
    const base = slug(h.text);
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    sections.push({
      id: n === 1 ? base : `${base}-${n}`,
      heading: h.text,
      level: h.level,
      body: body(h.line + 1, to),
      headingLine: h.line,
      from: h.line + 1,
      to,
    });
  });
  return { lines, eol, sections };
}

/** The sections of a story file's body in file order (US-204 AC-1). */
export function storySections(markdown: string): StorySection[] {
  return locate(markdown).sections.map(({ id, heading, level, body }) => ({ id, heading, level, body }));
}

/**
 * Replaces the body of one section (US-205 AC-1): the blank lines around the old body stay, the new body is written in
 * the file's line ending, every other byte is kept. Null when the section does not exist.
 */
export function replaceSection(markdown: string, sectionId: string, body: string): string | null {
  const { lines, eol, sections } = locate(markdown);
  const section = sections.find((s) => s.id === sectionId);
  if (!section) return null;
  let start = section.from;
  let end = section.to;
  while (start < end && lines[start]!.trim() === '') start++;
  // The last line of the file is '' after its final newline: it belongs to the trailing blank lines.
  while (end > start && lines[end - 1]!.trim() === '') end--;
  const text = body.replace(/\r\n/g, '\n').replace(/^\n+|\n+$/g, '');
  const replacement = text === '' ? [] : text.split('\n');
  return [...lines.slice(0, start), ...replacement, ...lines.slice(end)].join(eol);
}

/** YAML scalar for a title: plain when safe, otherwise double-quoted. */
function yamlScalar(value: string): string {
  return /^[\p{L}\p{N}][^:#\n]*$/u.test(value) && !/^(?:true|false|null|yes|no|~)$/i.test(value) && !/\s$/.test(value)
    ? value
    : JSON.stringify(value);
}

/**
 * Sets a story's title (US-205 AC-1): the front matter's `title:` line and the `#` title line (keeping an id prefix such
 * as `US-7 ` or `US-7: `), whichever exist. Null when the file has neither.
 */
export function replaceTitle(markdown: string, title: string): string | null {
  const { lines, eol, sections } = locate(markdown);
  const frontMatter = FRONT_MATTER.exec(markdown)?.[0] ?? '';
  const frontLines = frontMatter === '' ? 0 : frontMatter.split(eol).length - 1;
  let changed = false;
  for (let i = 1; i < frontLines - 1; i++) {
    if (/^title:/.test(lines[i]!)) {
      lines[i] = `title: ${yamlScalar(title)}`;
      changed = true;
      break;
    }
  }
  const h1 = sections.find((s) => s.level === 1);
  if (h1) {
    const prefix = /^((?:[A-Z]+-\d+)(?::\s*|\s+[-–—]\s+|\s+))/.exec(h1.heading)?.[1] ?? '';
    const line = lines[h1.headingLine]!;
    lines[h1.headingLine] = line.slice(0, line.indexOf(h1.heading)) + prefix + title;
    changed = true;
  }
  return changed ? lines.join(eol) : null;
}

/**
 * Whether the drawer may edit a story (US-206 AC-1): Backlog and Ready only; superseded stories never. Null = editable,
 * otherwise the reason shown to the user.
 */
export function editability(state: Pick<StoryState, 'status'>, story: { supersededBy?: readonly string[] } = {}): string | null {
  if ((story.supersededBy?.length ?? 0) > 0) return `Split into ${story.supersededBy!.join(', ')} — edit the new stories.`;
  switch (state.status) {
    case 'backlog':
    case 'ready':
      return null;
    case 'in_progress':
      return 'Changes would not reach the running agent — use Request corrections once it is in Review.';
    case 'review':
      return 'Changes would not reach the agent — use Request corrections.';
    case 'done':
      return 'Done stories are not changed — create a rework story.';
  }
}
