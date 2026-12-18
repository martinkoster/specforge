// SPDX-License-Identifier: Apache-2.0
// Validation of files produced by a specification run (US-027, ADR-014): front-matter schema, unique IDs, link targets,
// acyclic blocking dependencies, rework targets that exist and are Done (US-092), sections and front-matter fields the
// effective skill of the file's artifact type requires (US-118, FR-125).
import { DependencyGraph, reworkIssues, type BoardStatus } from '@specforge/domain';
import { ArtifactParseError, parseArtifact, splitFrontMatter, type ParsedArtifact } from '../indexing/parse-artifact.js';
import { baseSkill } from '../skills/skill-service.js';
import type { EffectiveSkill, SkillArtifact } from '../skills/skills.js';

export type SpecIssueKind =
  | 'front_matter'
  | 'duplicate_id'
  | 'broken_link'
  | 'unknown_dependency'
  | 'dependency_cycle'
  | 'missing_rationale'
  | 'incomplete'
  | 'invalid_rework'
  | 'skill_requirement';

const RELATION = { blocking: 'depends on', related: 'is related to' } as const;

export interface SpecValidationIssue {
  path: string;
  kind: SpecIssueKind;
  message: string;
}

/** The indexed workspace before the run. */
export interface SpecIndexView {
  elements: ReadonlyArray<{ id: string; path: string }>;
  dependencies: ReadonlyArray<{ from: string; to: string; type: 'blocking' | 'related'; path: string }>;
  /** Board status of the indexed stories (rework targets must be Done, US-092). */
  stories?: ReadonlyArray<{ id: string; status: BoardStatus }>;
}

/** Changed files of the run; `content: null` for deleted files. */
export interface ProducedFile {
  path: string;
  content: string | null;
}

/** Test scenarios must trace to a requirement or a story (US-113, FR-011). */
const TRACEABLE = /^(FR|NFR|CON|US)-\d+$/;

/** Intent decisions (D12) are referenced in text but are not indexed elements. */
const DECISION = /^D\d+$/;

/** Required sections and fields of the effective skill per artifact type (the base skills by default). */
export type SkillRulesOf = (artifact: SkillArtifact) => Pick<EffectiveSkill, 'requiredSections' | 'requiredFields'>;

export function validateSpecFiles(
  files: readonly ProducedFile[],
  index: SpecIndexView,
  skillOf: SkillRulesOf = baseSkill,
): SpecValidationIssue[] {
  const issues: SpecValidationIssue[] = [];
  const replaced = new Set(files.map((f) => f.path));
  const defined = new Map<string, string>();
  for (const e of index.elements) if (!replaced.has(e.path)) defined.set(e.id, e.path);
  const dependencies = index.dependencies.filter((d) => !replaced.has(d.path));

  const parsed: Array<{ path: string; content: string; artifact: ParsedArtifact }> = [];
  for (const file of files) {
    if (file.content === null || !file.path.endsWith('.md')) continue;
    try {
      parsed.push({ path: file.path, content: file.content, artifact: parseArtifact(file.path, file.content) });
    } catch (e) {
      if (!(e instanceof ArtifactParseError)) throw e;
      issues.push({ path: file.path, kind: 'front_matter', message: e.message.slice(file.path.length + 2) });
    }
  }

  for (const { path, artifact } of parsed) {
    for (const element of artifact.elements) {
      const existing = defined.get(element.id);
      if (existing !== undefined && existing !== path) {
        issues.push({ path, kind: 'duplicate_id', message: `${element.id} is already defined in ${existing}.` });
      } else {
        defined.set(element.id, path);
      }
    }
    for (const d of artifact.dependencies) {
      dependencies.push({ from: d.from, to: d.to, type: d.type, path });
      // US-036 AC-2: proposed blocking and related dependencies explain why.
      if (!d.rationale)
        issues.push({ path, kind: 'missing_rationale', message: `${d.from} ${RELATION[d.type]} ${d.to} without a rationale.` });
    }
  }

  const statuses = new Map((index.stories ?? []).filter((s) => !replaced.has(defined.get(s.id) ?? '')).map((s) => [s.id, s.status]));
  for (const { artifact } of parsed) if (artifact.story) statuses.set(artifact.story.id, artifact.story.status);
  // A defined story without a known status (index view without statuses) is not reported.
  const statusOf = (id: string): BoardStatus | undefined => statuses.get(id) ?? (defined.has(id) ? 'done' : undefined);

  for (const { path, content, artifact } of parsed) {
    issues.push(...completeness(path, artifact), ...skillRequirements(path, content, artifact, skillOf));
    // US-113 AC-2: every test scenario references at least one requirement or story.
    for (const tc of artifact.elements.filter((e) => e.type === 'tc')) {
      if (!artifact.links.some((l) => l.source === tc.id && TRACEABLE.test(l.target)))
        issues.push({ path, kind: 'incomplete', message: `${tc.id} references no requirement or story.` });
    }
    for (const link of artifact.links) {
      if (DECISION.test(link.target) || defined.has(link.target)) continue;
      issues.push({ path, kind: 'broken_link', message: `${link.source} references ${link.target}, which does not exist.` });
    }
    for (const d of artifact.dependencies) {
      if (defined.has(d.to)) continue;
      issues.push({ path, kind: 'unknown_dependency', message: `${d.from} ${RELATION[d.type]} ${d.to}, which does not exist.` });
    }
    if (artifact.story) {
      for (const message of reworkIssues(artifact.story.id, artifact.story.reworks, statusOf))
        issues.push({ path, kind: 'invalid_rework', message });
    }
  }

  const storyIds = new Set([...defined.keys()].filter((id) => id.startsWith('US-')));
  const graph = new DependencyGraph(
    storyIds,
    dependencies.filter((d) => storyIds.has(d.from) && storyIds.has(d.to)),
  );
  const cycle = graph.findCycle();
  if (cycle) {
    const producedStories = new Map(parsed.flatMap(({ path, artifact }) => (artifact.story ? [[artifact.story.id, path] as const] : [])));
    const start = cycle.findIndex((id) => producedStories.has(id));
    const ordered = start <= 0 ? cycle : [...cycle.slice(start, -1), ...cycle.slice(0, start), cycle[start]!];
    const path = producedStories.get(ordered[0]!) ?? defined.get(ordered[0]!) ?? '';
    issues.push({ path, kind: 'dependency_cycle', message: `Dependency cycle: ${ordered.join(' → ')}.` });
  }
  return issues;
}

const REQUIREMENT = /^(FR|NFR|CON)-\d+$/;

/** Epics (US-035 AC-1) and stories (US-036 AC-1) link at least one requirement. */
function completeness(path: string, artifact: ParsedArtifact): SpecValidationIssue[] {
  const subject = artifact.epic ?? artifact.story;
  if (!subject || artifact.links.some((l) => l.source === subject.id && REQUIREMENT.test(l.target))) return [];
  return [{ path, kind: 'incomplete', message: `${subject.id} has no linked requirements.` }];
}

/** Artifact type of a produced file by its front-matter `kind`; files of other kinds are not checked against a skill. */
const ARTIFACT_OF_KIND: Readonly<Record<string, SkillArtifact>> = {
  intent: 'intent',
  requirements: 'requirements',
  design: 'design',
  epic: 'epics',
  story: 'stories',
  test_concepts: 'test_concepts',
};

/** Artifact types whose skills the validation consults. */
export const CHECKED_SKILL_ARTIFACTS: readonly SkillArtifact[] = Object.values(ARTIFACT_OF_KIND);

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const blank = (value: unknown) =>
  value === undefined ||
  value === null ||
  (typeof value === 'string' && value.trim() === '') ||
  (Array.isArray(value) && value.length === 0);

/** US-118 AC-1/AC-2: the sections (headings of any level) and front-matter fields the effective skill requires. */
function skillRequirements(path: string, content: string, artifact: ParsedArtifact, skillOf: SkillRulesOf): SpecValidationIssue[] {
  const type = ARTIFACT_OF_KIND[artifact.kind];
  if (!type) return [];
  const { requiredSections, requiredFields } = skillOf(type);
  const { data, body } = splitFrontMatter(path, content);
  const element = artifact.story?.id ?? artifact.epic?.id ?? path.slice(path.lastIndexOf('/') + 1);
  const issue = (message: string): SpecValidationIssue => ({
    path,
    kind: 'skill_requirement',
    message: `${element} ${message} (${type} skill).`,
  });
  return [
    ...requiredSections
      .filter((section) => !new RegExp(`^#{1,6}[ \t]+${escape(section.trim())}[ \t]*#*[ \t]*$`, 'im').test(body))
      .map((section) => issue(`has no "## ${section}" section`)),
    ...requiredFields.filter((field) => blank(data[field])).map((field) => issue(`has no front-matter field "${field}"`)),
  ];
}
