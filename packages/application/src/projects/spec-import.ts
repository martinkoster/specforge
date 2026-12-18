// SPDX-License-Identifier: Apache-2.0
// Import of an existing specification (US-179, UC-060, FR-153, FR-156, ADR-037): the pre-filled mapping and the
// preview of what SpecForge will read — computed from the files without writing anything.
import {
  BOARD_STATUSES,
  STANDARD_MAPPING,
  declaredStatusValues,
  mapStoryStatus,
  suggestStatusTarget,
  type BoardStatus,
  type MappingApproval,
  type MappableKind,
  type SpecMapping,
  type StatusTarget,
} from '@specforge/domain';
import { ArtifactParseError, parseArtifact, type ParsedArtifact } from '../indexing/parse-artifact.js';

/** The files of a folder as the indexer reads them (Markdown under the specification root). */
export interface ImportFiles {
  list(): Promise<string[]>;
  read(path: string): Promise<{ content: string } | undefined>;
  /** US-185 (FR-160): texts that may declare the project's status values — its Claude skills (`SKILL.md`). */
  declarations?(): Promise<string[]>;
}

export interface ImportPreview {
  /** Files per artifact kind (`other` = no kind). */
  kinds: Record<string, number>;
  /** Markdown files that match no pattern and have no `kind:` (they are indexed as *other*). */
  unmatched: string[];
  supporting: string[];
  /** Story status values found, with their board position (null = unknown → Backlog with an issue). */
  statusValues: { value: string; count: number; target: StatusTarget | null }[];
  columns: Record<BoardStatus, number>;
  blocked: { storyId: string; reason: string }[];
  /** US-185: status values the project declares in its supporting files and Claude skills. */
  declaredStatusValues: string[];
  /** US-186 (FR-161): stories with a blocked status whose blocker lines only wait for other stories (no marker). */
  dependencyWaits: string[];
  /** `epic:` values that name no epic file (FR-158). */
  epicNames: string[];
  /** Files that cannot be read as artifacts. */
  issues: { path: string; message: string }[];
}

interface Scanned {
  path: string;
  parsed?: ParsedArtifact;
  error?: string;
}

async function scan(files: ImportFiles, specRoot: string, mapping: SpecMapping | null): Promise<Scanned[]> {
  const prefix = `${specRoot}/`;
  const result: Scanned[] = [];
  for (const path of await files.list()) {
    if (!path.startsWith(prefix)) continue;
    const content = (await files.read(path))?.content;
    if (content === undefined) continue;
    try {
      result.push({ path, parsed: parseArtifact(path, content, { specRoot, mapping }) });
    } catch (e) {
      if (!(e instanceof ArtifactParseError)) throw e;
      result.push({ path, error: e.message });
    }
  }
  return result;
}

/** US-185 AC-1: status values declared in the supporting files of the specification and the project's Claude skills. */
async function declaredValues(files: ImportFiles, scanned: Scanned[]): Promise<string[]> {
  const texts: string[] = [];
  for (const { path, parsed } of scanned) {
    if (parsed?.kind !== 'supporting') continue;
    const content = (await files.read(path))?.content;
    if (content !== undefined) texts.push(content);
  }
  texts.push(...((await files.declarations?.()) ?? []));
  return declaredStatusValues(texts);
}

/** The status value as written in the file. */
const valueOf = (story: NonNullable<ParsedArtifact['story']>) => story.statusValue ?? story.status;

/**
 * A value the mapping already lists, or SpecForge's own word as written. US-197 (FR-170): a board word in another
 * spelling (`in progress`) still becomes an entry, so the project owns it.
 */
const known = (storyStatus: Record<string, StatusTarget>, value: string) =>
  (BOARD_STATUSES as readonly string[]).includes(value) || Object.keys(storyStatus).some((key) => key.trim().toLowerCase() === value);

/**
 * The mapping the import dialog starts with (FR-153, FR-156): the standard layout, a column suggestion for every
 * foreign status value found, and `approved` for stories (when one is beyond Backlog) and the intent (when stories exist).
 */
export async function suggestImportMapping(
  files: ImportFiles,
  specRoot: string,
  base: SpecMapping = STANDARD_MAPPING,
): Promise<SpecMapping> {
  const scanned = await scan(files, specRoot, base);
  const storyStatus: Record<string, StatusTarget> = { ...base.storyStatus };
  for (const { parsed } of scanned) {
    if (!parsed?.story) continue;
    const value = valueOf(parsed.story).trim().toLowerCase();
    if (known(storyStatus, value)) continue;
    storyStatus[value] = suggestStatusTarget(value) ?? { status: 'backlog' };
  }
  // US-185 AC-2: declared values no file uses read back too (after the file values, which reverse mapping prefers).
  for (const value of await declaredValues(files, scanned)) {
    if (!known(storyStatus, value)) storyStatus[value] = suggestStatusTarget(value)!;
  }
  const mapping: SpecMapping = { ...base, storyStatus };
  const stories = scanned.flatMap(({ parsed }) => (parsed?.story ? [parsed.story] : []));
  const beyondBacklog = stories.some((s) => (mapStoryStatus(mapping, valueOf(s))?.status ?? 'backlog') !== 'backlog');
  const approvalDefaults: Partial<Record<MappableKind, MappingApproval>> = { ...base.approvalDefaults };
  if (beyondBacklog) Object.assign(approvalDefaults, { intent: 'approved', story: 'approved' });
  return { ...mapping, approvalDefaults };
}

/** What the import would read with `mapping` (US-179 AC-2, US-182 live preview). */
export async function previewImport(files: ImportFiles, specRoot: string, mapping: SpecMapping): Promise<ImportPreview> {
  const scanned = await scan(files, specRoot, mapping);
  const declared = await declaredValues(files, scanned);
  const kinds: Record<string, number> = {};
  const unmatched: string[] = [];
  const supporting: string[] = [];
  const values = new Map<string, number>();
  const columns = Object.fromEntries(BOARD_STATUSES.map((s) => [s, 0])) as Record<BoardStatus, number>;
  const blocked: ImportPreview['blocked'] = [];
  const dependencyWaits: string[] = [];
  const epicNames = new Set<string>();
  const issues: ImportPreview['issues'] = [];
  for (const { path, parsed, error } of scanned) {
    if (error !== undefined || !parsed) {
      issues.push({ path, message: error ?? 'Unreadable.' });
      continue;
    }
    if (parsed.kind === 'supporting') {
      supporting.push(path);
      continue;
    }
    kinds[parsed.kind] = (kinds[parsed.kind] ?? 0) + 1;
    if (parsed.kind === 'other') unmatched.push(path);
    const story = parsed.story;
    if (!story) continue;
    const value = valueOf(story);
    values.set(value, (values.get(value) ?? 0) + 1);
    columns[story.status] += 1;
    if (story.blocked !== undefined) blocked.push({ storyId: story.id, reason: story.blocked });
    if (story.dependencyWait) dependencyWaits.push(story.id);
    if (story.epicName) epicNames.add(story.epicName);
  }
  return {
    kinds,
    unmatched,
    supporting,
    statusValues: [...values]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([value, count]) => ({ value, count, target: mapStoryStatus(mapping, value) })),
    columns,
    blocked,
    declaredStatusValues: declared,
    dependencyWaits,
    epicNames: [...epicNames].sort((a, b) => a.localeCompare(b)),
    issues,
  };
}
