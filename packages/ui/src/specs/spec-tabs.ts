// SPDX-License-Identifier: Apache-2.0
// Specification types as tabs (US-241, D53, FR-194) and the file choice within a tab (US-242, FR-195): pure helpers
// over the artifact groups of `artifacts.list`.
import type { QueryOutput } from '@specforge/ipc-contract';
import type { GenerationTarget } from './GeneratePanel.js';

export type ArtifactGroups = QueryOutput<'artifacts.list'>;
export type SpecFile = ArtifactGroups[number]['artifacts'][number];
export type SpecTabId = 'requirements' | 'design' | 'stories' | 'tests' | 'decisions' | 'supporting' | 'other';

/** A tab shows chips up to this many files, a searchable picker beyond (US-242 AC-1/AC-2). */
export const CHIP_LIMIT = 8;

interface TabDef {
  id: SpecTabId;
  label: string;
  kinds: readonly string[];
  generate: readonly GenerationTarget[];
  /** Hidden without files (imported projects, files of no specification type). */
  optional?: boolean;
  empty?: { reason: string; action: string };
}

const TABS: readonly TabDef[] = [
  {
    id: 'requirements',
    label: 'Requirements',
    kinds: ['requirements'],
    generate: ['requirements'],
    empty: { reason: 'No requirements yet', action: 'Generate requirements' },
  },
  {
    id: 'design',
    label: 'Design',
    kinds: ['design', 'adr'],
    generate: ['design'],
    empty: { reason: 'No design yet', action: 'Generate design' },
  },
  {
    id: 'stories',
    label: 'Epics & Stories',
    kinds: ['epic', 'story'],
    generate: ['epics', 'stories'],
    empty: { reason: 'No epics or stories yet', action: 'Generate epics' },
  },
  {
    id: 'tests',
    label: 'Test concepts',
    kinds: ['test_concept'],
    generate: ['test_concepts'],
    empty: { reason: 'No test concepts yet', action: 'Generate test concepts' },
  },
  { id: 'decisions', label: 'Decisions', kinds: [], generate: [] },
  { id: 'supporting', label: 'Supporting files', kinds: ['supporting'], generate: [], optional: true },
  { id: 'other', label: 'Intent & other', kinds: ['intent', 'feature_intent', 'other'], generate: [], optional: true },
];

export interface SpecTab {
  id: SpecTabId;
  label: string;
  files: SpecFile[];
  count: number;
  /** Some files are in Draft (supporting files have no approval). */
  draft: boolean;
  /** Why the tab is empty (shown greyed out), or null. */
  emptyReason: string | null;
  /** The action that creates the first files, when one exists. */
  emptyAction: string | null;
  generate: readonly GenerationTarget[];
}

export interface SpecTabOptions {
  /** Entries of the decision register (the Decisions tab's count). */
  decisionCount: number;
  /** US-078 phase filter: the folder per tab id that limits its files. */
  folderOf?: Partial<Record<SpecTabId, string>>;
}

const tabDefOfKind = (kind: string) => TABS.find((t) => t.kinds.includes(kind)) ?? TABS.find((t) => t.id === 'other')!;

export function specTabs(groups: ArtifactGroups, options: SpecTabOptions): SpecTab[] {
  return TABS.flatMap((def) => {
    const folder = options.folderOf?.[def.id];
    const files = groups
      .filter((g) => tabDefOfKind(g.kind).id === def.id)
      .flatMap((g) => g.artifacts)
      .filter((f) => !folder || f.path.startsWith(`${folder}/`));
    const count = def.id === 'decisions' ? options.decisionCount : files.length;
    if (def.optional && count === 0) return [];
    const empty = count === 0 ? def.empty : undefined;
    return [
      {
        id: def.id,
        label: def.label,
        files,
        count,
        draft: def.id !== 'supporting' && files.some((f) => f.approval === 'draft'),
        emptyReason: empty?.reason ?? null,
        emptyAction: empty?.action ?? null,
        generate: def.generate,
      },
    ];
  });
}

/** The tab that lists `path`, or null when no group holds it. */
export function tabOfPath(groups: ArtifactGroups, path: string): SpecTabId | null {
  const group = groups.find((g) => g.artifacts.some((a) => a.path === path));
  return group ? tabDefOfKind(group.kind).id : null;
}

/** Picker filter (US-242 AC-2): files whose title (or path) contains every word of the query. */
export function filterFiles<T extends { path: string; title: string }>(files: readonly T[], query: string): T[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return files.filter((f) => {
    const text = `${f.title} ${f.path}`.toLowerCase();
    return words.every((w) => text.includes(w));
  });
}
