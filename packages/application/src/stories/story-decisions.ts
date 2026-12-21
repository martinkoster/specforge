// SPDX-License-Identifier: Apache-2.0
// Decisions that apply to a story (US-252, D53, FR-204): ADRs and intent decisions referenced in the story, in its epic,
// or by a requirement or design element the story links (one trace hop). `via` names the epic or element; null = direct.
import type { DecisionEntry } from '@specforge/domain';

export interface StoryDecision extends DecisionEntry {
  via: string | null;
}

export interface StoryDecisionsInput {
  storyId: string;
  epicId: string | null;
  /** Element IDs referenced by an element (the trace index). */
  linkTargets(id: string): readonly string[];
  /** The decision register (US-247). */
  register: readonly DecisionEntry[];
}

/** Elements whose references count as one hop: requirements and design elements, not stories, epics or features. */
const HOP = /^(?:FR|NFR|CON|UC|BP|UF)-\d+$/;

export function storyDecisions({ storyId, epicId, linkTargets, register }: StoryDecisionsInput): StoryDecision[] {
  const byId = new Map(register.map((e) => [e.id, e]));
  const found = new Map<string, StoryDecision>();
  const add = (ids: readonly string[], via: string | null) => {
    for (const id of ids) {
      const decision = byId.get(id);
      if (decision && !found.has(id)) found.set(id, { ...decision, via });
    }
  };
  const direct = linkTargets(storyId);
  add(direct, null);
  if (epicId) add(linkTargets(epicId), epicId);
  for (const id of direct) if (HOP.test(id)) add(linkTargets(id), id);
  return [...found.values()];
}
