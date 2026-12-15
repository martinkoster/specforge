// SPDX-License-Identifier: Apache-2.0
// Import of an existing specification (US-179, UC-060, FR-153, FR-156, ADR-037): the pre-filled mapping and the
// preview of what SpecForge will read — computed from the files without writing anything.
import {
  BOARD_STATUSES,
  STANDARD_MAPPING,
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

/** The status value as written in the file. */
const valueOf = (story: NonNullable<ParsedArtifact['story']>) => story.statusValue ?? story.status;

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
    if (mapStoryStatus({ ...base, storyStatus }, value)) continue;
    storyStatus[value] = suggestStatusTarget(value) ?? { status: 'backlog' };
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
  const kinds: Record<string, number> = {};
  const unmatched: string[] = [];
  const supporting: string[] = [];
  const values = new Map<string, number>();
  const columns = Object.fromEntries(BOARD_STATUSES.map((s) => [s, 0])) as Record<BoardStatus, number>;
  const blocked: ImportPreview['blocked'] = [];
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
    epicNames: [...epicNames].sort((a, b) => a.localeCompare(b)),
    issues,
  };
}
