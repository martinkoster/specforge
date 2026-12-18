// SPDX-License-Identifier: Apache-2.0
// Human approval of artifacts (US-026, FR-013, UC-007): Approve writes `approval: approved` + `approved_at`; any AI change
// makes the artifact Draft again; generation from Draft inputs needs confirmation.
import { STANDARD_MAPPING, reverseStatus, reworkIssues, type BoardStatus, type SpecMapping } from '@specforge/domain';
import { parseArtifact, type ParseContext } from '../indexing/parse-artifact.js';
import type { ArtifactFiles } from '../stories/dependency-service.js';
import { isOwnFormat, setFrontMatterKeys, type FrontMatterValue } from '../stories/front-matter.js';
import { ArtifactAccessError, type ArtifactListIndex, type IndexedArtifact } from './artifact-service.js';

export type GenerationTarget = 'requirements' | 'design' | 'epics' | 'stories' | 'test_concepts';

/** Artifact kinds each generation reads (FR-013: design from requirements, stories from design, …). */
const INPUT_KINDS: Record<GenerationTarget, readonly string[]> = {
  requirements: ['intent', 'feature_intent'],
  design: ['requirements'],
  epics: ['design'],
  stories: ['design', 'epic'],
  test_concepts: ['story'],
};

const TARGET_LABEL: Record<GenerationTarget, string> = {
  requirements: 'requirements',
  design: 'design',
  epics: 'epics',
  stories: 'stories',
  test_concepts: 'test concepts',
};

export function generationInputCheck(
  target: GenerationTarget,
  artifacts: readonly IndexedArtifact[],
): { drafts: string[]; warning: string | null } {
  const drafts = artifacts
    .filter((a) => INPUT_KINDS[target].includes(a.kind) && a.approval === 'draft')
    .map((a) => a.path)
    .sort();
  return {
    drafts,
    warning: drafts.length
      ? `Some inputs are still Draft: ${drafts.join(', ')}. Generated ${TARGET_LABEL[target]} may need rework. Continue anyway?`
      : null,
  };
}

export interface ApprovalServiceDeps {
  index: ArtifactListIndex;
  files(projectId: string): Pick<ArtifactFiles, 'read' | 'writeAtomic'>;
  reindex(projectId: string, path: string): Promise<unknown>;
  now(): string;
  /** Board status of an indexed story: rework targets must be Done (US-092 AC-1). */
  storyStatus?(projectId: string, storyId: string): BoardStatus | undefined;
  /** Specification root and mapping, so imported stories parse as stories (US-178). */
  parseContext?(projectId: string): ParseContext | undefined;
  /** The project's specification mapping: Backlog is written in the file's own vocabulary (US-207 AC-3). */
  mapping?(projectId: string): SpecMapping | null;
}

/** An artifact cannot be approved as it is (e.g. invalid rework targets). */
export class ApprovalError extends Error {
  readonly code = 'APPROVAL_REFUSED';
  constructor(message: string) {
    super(message);
    this.name = 'ApprovalError';
  }
}

export class ApprovalService {
  constructor(private readonly deps: ApprovalServiceDeps) {}

  async approve(projectId: string, path: string): Promise<{ ok: true; hash: string }> {
    await this.checkReworks(projectId, path);
    const hash = await this.edit(projectId, path, { approval: 'approved', approved_at: this.deps.now() });
    if (hash === undefined) throw new ArtifactAccessError(path);
    return { ok: true, hash };
  }

  /**
   * Called with the files a specification run changed (US-027): they need a new human approval. `backToBacklog`: Ready
   * stories among them also get the Backlog status in the same write — no Draft story is ever in Ready (US-207 AC-3).
   */
  async markDraftAfterAiChange(
    projectId: string,
    paths: readonly string[],
    runId: string,
    options: { backToBacklog?: readonly string[] } = {},
  ): Promise<void> {
    const known = new Set(this.deps.index.artifacts(projectId).map((a) => a.path));
    const backlog = new Set(options.backToBacklog ?? []);
    const mapping = this.deps.mapping?.(projectId) ?? STANDARD_MAPPING;
    for (const path of paths.filter((p) => known.has(p))) {
      const status = backlog.has(path) ? { status: reverseStatus(mapping, 'backlog') } : {};
      await this.edit(projectId, path, { approval: 'draft', approved_at: null, generated_by: runId, ...status });
    }
  }

  /** US-092 AC-1: a story with `reworks:` can only be approved when every target exists and is Done. */
  private async checkReworks(projectId: string, path: string): Promise<void> {
    const storyStatus = this.deps.storyStatus;
    if (!storyStatus || !this.deps.index.artifacts(projectId).some((a) => a.path === path && a.kind === 'story')) return;
    const file = await this.deps.files(projectId).read(path);
    const story = file ? parseArtifact(path, file.content, this.deps.parseContext?.(projectId)).story : undefined;
    if (!story) return;
    const issues = reworkIssues(story.id, story.reworks, (id) => storyStatus(projectId, id));
    if (issues.length) throw new ApprovalError(issues.join(' '));
  }

  check(projectId: string, target: GenerationTarget): { drafts: string[]; warning: string | null } {
    return generationInputCheck(target, this.deps.index.artifacts(projectId));
  }

  /**
   * Writes the given keys line by line (US-180). Imported files (no `kind:`, ADR-037) get only `approval:` — their own
   * format has no place for SpecForge's bookkeeping keys.
   */
  private async edit(projectId: string, path: string, keys: Record<string, FrontMatterValue>): Promise<string | undefined> {
    if (!this.deps.index.artifacts(projectId).some((a) => a.path === path)) throw new ArtifactAccessError(path);
    const files = this.deps.files(projectId);
    const file = await files.read(path);
    if (!file) return undefined;
    const changes = isOwnFormat(file.content)
      ? keys
      : { approval: keys['approval'], ...(keys['status'] !== undefined ? { status: keys['status'] } : {}) };
    const hash = await files.writeAtomic(path, setFrontMatterKeys(file.content, changes), { expectedHash: file.hash });
    await this.deps.reindex(projectId, path);
    return hash;
  }
}
