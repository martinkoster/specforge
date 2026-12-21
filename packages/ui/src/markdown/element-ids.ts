// SPDX-License-Identifier: Apache-2.0
// Element IDs at the cursor (US-235 AC-2, FR-193): which prefix *Next ID* continues — the nearest ID-bearing heading or
// list item above the cursor, else the document's file or kind — and the local numbering of acceptance criteria.

/** An ID at the start of a block's text (headings, list items, task items). */
const LEADING_ID = /^(?:\[[ xX]\]\s*)?[*_]*([A-Z]{1,6})-\d+\b/;

/** Prefixes by specification file name (the standard layout). */
const FILE_PREFIX: Readonly<Record<string, string>> = {
  functional_requirements: 'FR',
  non_functional_requirements: 'NFR',
  constraints: 'CON',
  use_cases: 'UC',
  business_processes: 'BP',
  user_flows: 'UF',
  c4_architecture: 'ADR',
  technical_decisions: 'ADR',
};

/** Prefixes by front-matter kind when the file name says nothing. */
const KIND_PREFIX: Readonly<Record<string, string>> = { requirements: 'FR', epic: 'EP', story: 'AC' };

/** IDs numbered inside their document, not across the project. */
export const LOCAL_PREFIXES: ReadonlySet<string> = new Set(['AC']);

/** Strips Markdown line prefixes (headings, list markers, quotes) from Source lines. */
export function blockText(line: string): string {
  return line.replace(/^\s*(?:>\s*)*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)?/, '');
}

export function idPrefixAt(blocksBefore: readonly string[], kind: string | null, path: string | null): string | null {
  for (let i = blocksBefore.length - 1; i >= 0; i--) {
    const match = LEADING_ID.exec(blocksBefore[i]!.trim());
    if (match) return match[1]!;
  }
  const file = path?.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
  return (file && FILE_PREFIX[file]) || (kind && KIND_PREFIX[kind]) || null;
}

/** The next ID of a document-local prefix: the highest number in the text plus one (`AC-4`). */
export function nextLocalId(text: string, prefix: string): string {
  let highest = 0;
  for (const m of text.matchAll(new RegExp(`\\b${prefix}-(\\d+)\\b`, 'g'))) highest = Math.max(highest, Number(m[1]));
  return `${prefix}-${highest + 1}`;
}
