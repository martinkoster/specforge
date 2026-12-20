// SPDX-License-Identifier: Apache-2.0
// US-179: one-line summaries of an import preview, shared by the adopt dialog's import mode and the import summary.
import { reverseStatus, withWrittenValue, writeIssues, type BoardStatus, type SpecMapping as DomainMapping } from '@specforge/domain';
import type { QueryOutput } from '@specforge/ipc-contract';

export type ImportPreview = QueryOutput<'mapping.preview'>['preview'];
export type SpecMapping = QueryOutput<'mapping.preview'>['mapping'];

/** Artifact kinds in the order of the specification phases, with their labels (singular, plural, heading). */
export const IMPORT_KINDS = [
  ['intent', 'intent', 'intents', 'Intent'],
  ['feature_intent', 'feature intent', 'feature intents', 'Feature intents'],
  ['requirements', 'requirements', 'requirements', 'Requirements'],
  ['design', 'design', 'design', 'Design'],
  ['epic', 'epic', 'epics', 'Epics'],
  ['story', 'story', 'stories', 'Stories'],
  ['test_concept', 'test concept', 'test concepts', 'Test concepts'],
] as const;

export type ImportKind = (typeof IMPORT_KINDS)[number][0];

export const WRITE_COLUMNS = [
  ['backlog', 'Backlog'],
  ['ready', 'Ready'],
  ['in_progress', 'In Progress'],
  ['review', 'Review'],
  ['done', 'Done'],
] as const;

/** Text typed into the *Value written for <column>* fields (US-185); untouched columns have no entry. */
export type WrittenInput = Partial<Record<BoardStatus, string>>;

const asDomain = (mapping: SpecMapping) => mapping as unknown as DomainMapping;

/** US-185: the mapping with the typed values applied (a new word becomes a status value of its column). */
export function withWrittenInput(mapping: SpecMapping, input: WrittenInput): SpecMapping {
  let next = asDomain(mapping);
  for (const [column, value] of Object.entries(input) as [BoardStatus, string][]) next = withWrittenValue(next, column, value);
  return next as unknown as SpecMapping;
}

/** US-185 AC-3: the read-back issue per column (`write.<column>`). */
export function writtenIssues(mapping: SpecMapping): Partial<Record<BoardStatus, string>> {
  return Object.fromEntries(writeIssues(asDomain(mapping)).map((i) => [i.path.replace(/^write\./, ''), i.message]));
}

/** The value SpecForge writes for a column with this mapping. */
export const writtenValue = (mapping: SpecMapping, column: BoardStatus) => reverseStatus(asDomain(mapping), column);

/** US-185 AC-1: the words the project uses — in its files or declared by its skills and index files. */
export const usedStatusValues = (preview: ImportPreview): string[] =>
  [...preview.statusValues.map((v) => v.value), ...preview.declaredStatusValues].map((v) => v.trim().toLowerCase());

/** `1 intent · 2 requirements · 3 stories` (files without a kind count as *other*). */
export function kindsLine(kinds: ImportPreview['kinds']): string {
  const parts = IMPORT_KINDS.filter(([kind]) => (kinds[kind] ?? 0) > 0).map(
    ([kind, one, many]) => `${kinds[kind]} ${kinds[kind] === 1 ? one : many}`,
  );
  return parts.length ? parts.join(' · ') : 'No specification files found';
}

/** `1 supporting file · 2 files match no pattern`. */
export function filesLine(preview: ImportPreview): string | null {
  const parts = [];
  const s = preview.supporting.length;
  const u = preview.unmatched.length;
  if (s) parts.push(`${s} supporting ${s === 1 ? 'file' : 'files'}`);
  if (u) parts.push(`${u} ${u === 1 ? 'file matches' : 'files match'} no pattern`);
  return parts.length ? parts.join(' · ') : null;
}

/** US-186 AC-3: `1 story only waits for dependencies (no Blocked marker): US-002`. */
export const dependencyWaitsLine = (ids: readonly string[]) =>
  `${ids.length} ${ids.length === 1 ? 'story only waits' : 'stories only wait'} for dependencies (no Blocked marker): ${ids.join(', ')}`;

/** `Backlog 1 · Ready 1 · In Progress 0 · Review 0 · Done 1 · 1 blocked`. */
export function columnsLine(preview: ImportPreview): string {
  const line = WRITE_COLUMNS.map(([status, label]) => `${label} ${preview.columns[status] ?? 0}`).join(' · ');
  return preview.blocked.length ? `${line} · ${preview.blocked.length} blocked` : line;
}

export const TARGET_OPTIONS = [
  ['backlog', 'Backlog'],
  ['backlog_blocked', 'Backlog + Blocked'],
  ['ready', 'Ready'],
  ['in_progress', 'In Progress'],
  ['review', 'Review'],
  ['done', 'Done'],
] as const;

export type TargetOption = (typeof TARGET_OPTIONS)[number][0];
type Target = SpecMapping['storyStatus'][string];

export const targetOption = (target: Target | null): TargetOption | '' =>
  !target ? '' : target.blocked ? 'backlog_blocked' : target.status;

export const optionTarget = (option: TargetOption): Target =>
  option === 'backlog_blocked' ? { status: 'backlog', blocked: true } : { status: option };

const OWN_VALUES = new Set<string>(WRITE_COLUMNS.map(([s]) => s));
/** SpecForge's own status values map to themselves and cannot be changed in the mapping. */
export const isOwnStatus = (value: string) => OWN_VALUES.has(value.trim().toLowerCase());
