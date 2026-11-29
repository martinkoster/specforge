// SPDX-License-Identifier: Apache-2.0
// Open decision items in specification artifacts (US-111, FR-083, UC-033): entries under "Open questions" and
// "Assumptions" sections and ADRs with status Proposed. Pure parsing; agent recommendations are added by the caller.

export type DecisionItemType = 'question' | 'assumption' | 'adr' | 'recommendation';

export interface ExtractedDecisionItem {
  type: DecisionItemType;
  /** Stable reference: `<path>#ADR-006`, `<path>#question:<text>` or `<path>#assumption:<text>`. */
  sourceRef: string;
  title: string;
  context: string;
}

const HEADING = /^(#{1,6})\s+(.*)$/;
const LIST_ITEM = /^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s*)?(.+)$/;
const ADR_HEADING = /^#{1,6}\s+(ADR-\d+)\s*[:—-]\s*(.+)$/;
const PROPOSED = /^\s*(?:\*\*)?Status(?:\*\*)?\s*:\s*(?:\*\*)?\s*Proposed\b/i;
const MAX_CONTEXT = 1500;

export function extractDecisionItems(path: string, content: string): ExtractedDecisionItem[] {
  const lines = content.split(/\r?\n/);
  const items: ExtractedDecisionItem[] = [];
  let section: { type: 'question' | 'assumption'; name: string } | null = null;
  for (const line of lines) {
    const heading = HEADING.exec(line);
    if (heading) {
      const name = heading[2]!.trim();
      section = /^open questions?\b/i.test(name)
        ? { type: 'question', name }
        : /^assumptions?\b/i.test(name)
          ? { type: 'assumption', name }
          : null;
      continue;
    }
    const item = section ? LIST_ITEM.exec(line) : null;
    const text = item?.[1]?.trim();
    if (!section || !text) continue;
    items.push({
      type: section.type,
      sourceRef: `${path}#${section.type}:${text}`,
      title: text,
      context: `${section.type === 'question' ? 'Open question' : 'Assumption to confirm'} in ${path} (${section.name})`,
    });
  }
  for (let i = 0; i < lines.length; i++) {
    const adr = ADR_HEADING.exec(lines[i]!);
    if (!adr) continue;
    const level = /^#+/.exec(lines[i]!)![0].length;
    let end = lines.findIndex((l, j) => j > i && HEADING.test(l) && /^#+/.exec(l)![0].length <= level);
    if (end < 0) end = lines.length;
    const body = lines.slice(i + 1, end);
    if (!body.some((l) => PROPOSED.test(l))) continue;
    items.push({
      type: 'adr',
      sourceRef: `${path}#${adr[1]}`,
      title: `${adr[1]}: ${adr[2]!.trim()}`,
      context: body.join('\n').trim().slice(0, MAX_CONTEXT),
    });
  }
  return items;
}
