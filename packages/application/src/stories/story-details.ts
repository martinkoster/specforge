// SPDX-License-Identifier: Apache-2.0
// Story details (US-204, US-205; FR-176, FR-177, ADR-038 (1)/(2)): the drawer's view of a story file and section
// saves that change exactly one section (or the title) of a Backlog/Ready story.
import { editability, replaceSection, replaceTitle, storySections, type StorySection } from '@specforge/domain';
import type { BoardStoryRow } from '../board/board-service.js';
import { splitFrontMatter } from '../indexing/parse-artifact.js';

export type SaveSectionResult =
  | { ok: true; hash: string }
  | { ok: false; conflict: { theirs: string; theirsHash: string; diff: string } }
  | { ok: false; reason: string };

export interface StoryDetailsDeps {
  story(projectId: string, storyId: string): BoardStoryRow | undefined;
  storyPath(projectId: string, storyId: string): string | undefined;
  dependencies(projectId: string): ReadonlyArray<{ from: string; to: string; type: 'blocking' | 'related' }>;
  read(projectId: string, path: string): Promise<{ content: string; hash: string }>;
  /** Atomic save with the FR-012 conflict rules (ArtifactService.save, with history). */
  save(
    projectId: string,
    path: string,
    content: string,
    expectedHash: string | null,
  ): Promise<{ ok: true; hash: string } | { ok: false; conflict: { theirs: string; theirsHash: string; diff: string } }>;
  /** Null when AI runs are possible, otherwise why not (limited mode). */
  aiDisabledReason(): string | null;
}

export interface StoryDetails {
  path: string;
  hash: string;
  title: string;
  status: BoardStoryRow['status'];
  approval: BoardStoryRow['approval'];
  sections: StorySection[];
  properties: {
    size: string | null;
    epic: string | null;
    requirements: string[];
    design: string[];
    dependsOn: string[];
    related: string[];
    blocked: string | null;
  };
  supersededBy: string[];
  splitFrom: string | null;
  editable: string | null;
  aiActions: { refine: string | null; review: string | null; split: string | null; chat: string | null };
  /** The file could not be read (US-204 AC-5): no sections; the drawer offers *Open in Specifications*. */
  readError: string | null;
}

const UNREADABLE = 'The story file cannot be read.';

export class StoryDetailsError extends Error {
  constructor(
    readonly code: 'NOT_FOUND',
    message: string,
  ) {
    super(message);
    this.name = 'StoryDetailsError';
  }
}

/** Front-matter values as ids: scalars, lists and `{id}` objects. */
function ids(value: unknown): string[] {
  if (value === null || value === undefined || value === '') return [];
  if (Array.isArray(value)) return value.flatMap(ids);
  if (typeof value === 'object') {
    const id = (value as { id?: unknown }).id;
    return id === undefined ? [] : [String(id)];
  }
  return String(value)
    .split(',')
    .map((v) => v.trim())
    .filter((v) => v !== '');
}

export class StoryDetailsService {
  constructor(private readonly deps: StoryDetailsDeps) {}

  private async load(projectId: string, storyId: string) {
    const row = this.deps.story(projectId, storyId);
    const path = this.deps.storyPath(projectId, storyId);
    if (!row || !path) throw new StoryDetailsError('NOT_FOUND', `Unknown story ${storyId}.`);
    let file: { content: string; hash: string };
    try {
      file = await this.deps.read(projectId, path);
    } catch (e) {
      const readError = e instanceof Error ? e.message : String(e);
      const data: Record<string, unknown> = {};
      return { row, path, file: { content: '', hash: '' }, data, supersededBy: [] as string[], editable: UNREADABLE, readError };
    }
    let data: Record<string, unknown> = {};
    try {
      data = splitFrontMatter(path, file.content).data;
    } catch {
      // Invalid front matter: the sections still show; split links are unknown.
    }
    const supersededBy = ids(data.superseded_by);
    return { row, path, file, data, supersededBy, editable: editability(row, { supersededBy }), readError: null };
  }

  async details(projectId: string, storyId: string): Promise<StoryDetails> {
    const { row, path, file, data, supersededBy, editable, readError } = await this.load(projectId, storyId);
    const dependencies = this.deps.dependencies(projectId).filter((d) => d.from === storyId);
    const ai = this.deps.aiDisabledReason();
    return {
      path,
      hash: file.hash,
      title: row.title,
      status: row.status,
      approval: row.approval,
      sections: storySections(file.content),
      properties: {
        size: row.size,
        epic: row.epicId ?? row.epicName ?? null,
        requirements: ids(data.requirements),
        design: ids(data.design),
        dependsOn: dependencies.filter((d) => d.type === 'blocking').map((d) => d.to),
        related: dependencies.filter((d) => d.type === 'related').map((d) => d.to),
        blocked: row.blocked ?? null,
      },
      supersededBy,
      splitFrom: ids(data.split_from)[0] ?? null,
      editable,
      // Refine and split change the story: they follow its editability; review and chat only read it.
      aiActions: readError
        ? { refine: UNREADABLE, review: UNREADABLE, split: UNREADABLE, chat: ai }
        : { refine: ai ?? editable, review: ai, split: ai ?? editable, chat: ai },
      readError,
    };
  }

  /** Replaces one section's body, or the title for `sectionId === 'title'` (US-205 AC-2). */
  async saveSection(projectId: string, storyId: string, sectionId: string, body: string, expectedHash: string): Promise<SaveSectionResult> {
    const { path, file, editable } = await this.load(projectId, storyId);
    if (editable !== null) return { ok: false, reason: editable };
    const next = sectionId === 'title' ? replaceTitle(file.content, body.trim()) : replaceSection(file.content, sectionId, body);
    if (next === null) {
      return {
        ok: false,
        reason: sectionId === 'title' ? 'The story has no title line to change.' : `The section ${sectionId} does not exist (any more).`,
      };
    }
    // Applied to the file as it is now; a file changed since `expectedHash` comes back as the FR-012 conflict.
    return this.deps.save(projectId, path, next, expectedHash);
  }
}
