// SPDX-License-Identifier: Apache-2.0
// Pipeline editor model (US-173, FR-139): pure editing steps on the draft stage list. The first stage always keeps the
// human gate (only a person starts work on a story); a stage not yet saved takes its id from its name.

export interface DraftStage {
  id: string;
  name: string;
  description?: string;
  skill: string;
  gate: 'human' | 'auto';
  writeScope: 'none' | 'code';
  maxDurationS?: number;
}

/** Board columns that cannot be stage ids (domain `RESERVED_STAGE_IDS`). */
const RESERVED = new Set(['backlog', 'ready', 'review', 'done']);

const slug = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .replace(/^[^a-z]+/, '');

function uniqueId(base: string, taken: ReadonlySet<string>): string {
  const root = base || 'stage';
  if (!taken.has(root) && !RESERVED.has(root)) return root;
  for (let n = 2; ; n++) if (!taken.has(`${root}-${n}`)) return `${root}-${n}`;
}

/** The first stage is started by a person. */
const humanFirst = (stages: DraftStage[]): DraftStage[] =>
  stages.length > 0 && stages[0]!.gate !== 'human' ? [{ ...stages[0]!, gate: 'human' }, ...stages.slice(1)] : stages;

/** A new stage at `at` (0 = first): *New stage*, implementation skill, human gate, code. */
export function addStage(stages: readonly DraftStage[], at: number): DraftStage[] {
  const id = uniqueId('new-stage', new Set(stages.map((s) => s.id)));
  const added: DraftStage = { id, name: 'New stage', skill: 'implementation', gate: 'human', writeScope: 'code' };
  return humanFirst([...stages.slice(0, at), added, ...stages.slice(at)]);
}

/** Renames a stage; one that is not saved yet (`saved` ids) takes its id from the new name. */
export function renameStage(stages: readonly DraftStage[], index: number, name: string, saved: ReadonlySet<string>): DraftStage[] {
  return stages.map((s, i) => {
    if (i !== index) return s;
    if (saved.has(s.id) || name.trim() === '') return { ...s, name };
    const taken = new Set(stages.filter((_, j) => j !== index).map((t) => t.id));
    return { ...s, name, id: uniqueId(slug(name), taken) };
  });
}

/** Moves the stage at `from` to `to`; out-of-range moves return the list unchanged. */
export function moveStage(stages: readonly DraftStage[], from: number, to: number): DraftStage[] {
  if (to < 0 || to >= stages.length || from === to) return stages as DraftStage[];
  const next = [...stages];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved!);
  return humanFirst(next);
}

/** A card dropped over another card takes that card's position. */
export function reorderOnDrop(stages: readonly DraftStage[], activeId: string, overId: string | null): DraftStage[] {
  if (!overId || overId === activeId) return stages as DraftStage[];
  const from = stages.findIndex((s) => s.id === activeId);
  const to = stages.findIndex((s) => s.id === overId);
  return from < 0 || to < 0 ? (stages as DraftStage[]) : moveStage(stages, from, to);
}

export function removeStage(stages: readonly DraftStage[], index: number): DraftStage[] {
  return humanFirst(stages.filter((_, i) => i !== index));
}

/** Validation issues by stage index and field (`stages[i].field`); the rest are general. */
export function stageIssues(issues: readonly { path: string; message: string }[]): {
  stages: Map<number, Record<string, string[]>>;
  general: string[];
} {
  const stages = new Map<number, Record<string, string[]>>();
  const general: string[] = [];
  for (const issue of issues) {
    const match = /^stages\[(\d+)\]\.(\w+)$/.exec(issue.path);
    if (!match) {
      general.push(issue.message);
      continue;
    }
    const fields = stages.get(Number(match[1])) ?? {};
    (fields[match[2]!] ??= []).push(issue.message);
    stages.set(Number(match[1]), fields);
  }
  return { stages, general };
}
