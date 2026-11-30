// SPDX-License-Identifier: Apache-2.0
// Artifact skills (US-116, FR-123/FR-124, ADR-027): base skills shipped with SpecForge and project skills in
// `.specforge/skills/<name>/SKILL.md` (Claude skill format plus SpecForge fields), resolved into one effective skill per
// artifact type. Skills are prompt content only — they never grant permissions (NFR-034).
import { createHash } from 'node:crypto';
import type { SpecLayout } from '@specforge/domain';
import { parse as parseYaml } from 'yaml';
import { z } from 'zod';

export const SKILL_ARTIFACTS = [
  'intent',
  'requirements',
  'design',
  'epics',
  'stories',
  'test_concepts',
  'implementation',
  'quality_check',
  'analyze',
] as const;
export type SkillArtifact = (typeof SKILL_ARTIFACTS)[number];
export type SkillMode = 'extend' | 'replace';

export const PROJECT_SKILLS_FOLDER = '.specforge/skills';

const uniqueIds = (items: readonly { id: string }[]) => new Set(items.map((i) => i.id)).size === items.length;

const CheckSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  argv: z.array(z.string().min(1)).min(1),
  timeoutSec: z.number().int().positive().optional(),
  passCondition: z
    .object({ pattern: z.string().min(1), min: z.number().optional(), max: z.number().optional() })
    .refine((c) => c.min !== undefined || c.max !== undefined, 'a pass condition needs min or max')
    .optional(),
});
const FrontMatterSchema = z.object({
  name: z.string().min(1),
  description: z.string().min(1),
  artifact: z.enum(SKILL_ARTIFACTS),
  mode: z.enum(['extend', 'replace']).default('extend'),
  requiredSections: z.array(z.string().min(1)).default([]),
  requiredFields: z.array(z.string().min(1)).default([]),
  keyPoints: z
    .array(z.object({ id: z.string().min(1), label: z.string().min(1) }))
    .default([])
    .refine(uniqueIds, 'duplicate key point id'),
  dod: z
    .array(z.object({ id: z.string().min(1), text: z.string().min(1) }))
    .default([])
    .refine(uniqueIds, 'duplicate DoD item id'),
  checks: z.array(CheckSchema).default([]).refine(uniqueIds, 'duplicate check id'),
});

export type CheckCommand = z.infer<typeof CheckSchema>;
export type SkillKeyPoint = { id: string; label: string };
export type DodItem = { id: string; text: string };

export interface ParsedSkill extends z.infer<typeof FrontMatterSchema> {
  /** Markdown after the front-matter, trimmed. */
  body: string;
}

export type SkillParseResult = { ok: true; skill: ParsedSkill } | { ok: false; error: string };

/** Which skill a run used (`run_skill`, FR-128). */
export interface RunSkillUse {
  artifact: SkillArtifact;
  source: 'base' | 'project';
  mode: SkillMode | null;
  /** SHA-256 of the effective skill text and lists. */
  contentHash: string;
  /** Content version of the base skills (`BASE_SKILLS_VERSION`). */
  baseVersion: string;
}

export interface EffectiveSkill {
  artifact: SkillArtifact;
  /** Prompt text; may contain layout placeholders (`renderSkill`). */
  text: string;
  requiredSections: string[];
  requiredFields: string[];
  keyPoints: SkillKeyPoint[];
  dod: DodItem[];
  checks: CheckCommand[];
  /** Workspace path of the project skill, null for the base skill. */
  path: string | null;
  uses: RunSkillUse;
}

export interface SkillIssue {
  path: string;
  message: string;
}

/** YAML front-matter of a SKILL.md file (group 1: the YAML). */
export const SKILL_FRONT_MATTER = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/;

/** Parses and validates a SKILL.md file (`origin` names it in error messages). */
export function parseSkill(content: string, origin: string): SkillParseResult {
  const match = SKILL_FRONT_MATTER.exec(content);
  if (!match) return { ok: false, error: `${origin}: the skill has no YAML front-matter.` };
  let raw: unknown;
  try {
    raw = parseYaml(match[1]!);
  } catch (e) {
    return { ok: false, error: `${origin}: invalid YAML front-matter (${e instanceof Error ? e.message.split('\n')[0] : String(e)}).` };
  }
  const parsed = FrontMatterSchema.safeParse(raw ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0]!;
    return { ok: false, error: `${origin}: ${issue.path.length ? `${issue.path.join('.')}: ` : ''}${issue.message}.` };
  }
  return { ok: true, skill: { ...parsed.data, body: content.slice(match[0].length).trim() } };
}

/** Replaces `{{specRoot}}`, `{{intentPath}}` and `{{folders.<name>}}` with the project's layout; others stay. */
export function renderSkill(text: string, layout: SpecLayout): string {
  return text.replace(/\{\{([\w.]+)\}\}/g, (token, key: string) => {
    if (key === 'specRoot') return layout.root;
    if (key === 'intentPath') return layout.intentPath;
    const folder = /^folders\.(\w+)$/.exec(key)?.[1];
    return folder && folder in layout.folders ? layout.folders[folder as keyof SpecLayout['folders']] : token;
  });
}

/** Union by id (or value), entries of `extra` replacing equal ids of `base` in place. */
function merge<T>(base: readonly T[], extra: readonly T[], key: (item: T) => string): T[] {
  const out = [...base];
  for (const item of extra) {
    const index = out.findIndex((existing) => key(existing) === key(item));
    if (index >= 0) out[index] = item;
    else out.push(item);
  }
  return out;
}

function effective(base: ParsedSkill, project: { skill: ParsedSkill; path: string } | undefined, baseVersion: string): EffectiveSkill {
  const own = project?.skill;
  const replace = own?.mode === 'replace';
  const pick = <T>(field: (s: ParsedSkill) => readonly T[], key: (item: T) => string): T[] =>
    !own ? [...field(base)] : replace ? [...field(own)] : merge(field(base), field(own), key);
  const byId = (item: { id: string }) => item.id;
  const byValue = (item: string) => item;
  const skill = {
    artifact: base.artifact,
    text: !own ? base.body : replace ? own.body : `${base.body}\n\n## Project rules\n\n${own.body}`,
    requiredSections: pick((s) => s.requiredSections, byValue),
    requiredFields: pick((s) => s.requiredFields, byValue),
    keyPoints: pick((s) => s.keyPoints, byId),
    dod: pick((s) => s.dod, byId),
    checks: pick((s) => s.checks, byId),
  };
  const { artifact: _artifact, ...content } = skill;
  const contentHash = createHash('sha256').update(JSON.stringify(content)).digest('hex');
  return {
    ...skill,
    path: project?.path ?? null,
    uses: { artifact: base.artifact, source: own ? 'project' : 'base', mode: own ? own.mode : null, contentHash, baseVersion },
  };
}

export interface ResolveSkillsInput {
  /** Base skill texts by artifact type (`BASE_SKILLS`). */
  base: Readonly<Record<string, string>>;
  baseVersion: string;
  /** Files below `.specforge/skills/`; only `<name>/SKILL.md` files are skills. */
  projectFiles: readonly { path: string; content: string }[];
}

export interface ResolvedSkills {
  skills: Record<SkillArtifact, EffectiveSkill>;
  issues: SkillIssue[];
}

const isSkillFile = (path: string) => /(^|\/)[^/]+\/SKILL\.md$/.test(path);

/** Effective skill for every artifact type; invalid or conflicting project skills fall back to the base skill. */
export function resolveSkills(input: ResolveSkillsInput): ResolvedSkills {
  const issues: SkillIssue[] = [];
  const byArtifact = new Map<SkillArtifact, { skill: ParsedSkill; path: string }[]>();
  for (const file of [...input.projectFiles].sort((a, b) => a.path.localeCompare(b.path))) {
    if (!isSkillFile(file.path)) continue;
    const parsed = parseSkill(file.content, file.path);
    if (!parsed.ok) issues.push({ path: file.path, message: parsed.error });
    else
      byArtifact.set(parsed.skill.artifact, [...(byArtifact.get(parsed.skill.artifact) ?? []), { skill: parsed.skill, path: file.path }]);
  }
  for (const [artifact, entries] of byArtifact) {
    if (entries.length < 2) continue;
    const message = `Several project skills for "${artifact}" (${entries.map((e) => e.path).join(', ')}); the base skill is used until only one remains.`;
    for (const entry of entries) issues.push({ path: entry.path, message });
  }
  const skills = Object.fromEntries(
    SKILL_ARTIFACTS.map((artifact) => {
      const text = input.base[artifact];
      if (text === undefined) throw new Error(`No base skill for "${artifact}".`);
      const base = parseSkill(text, `base skill "${artifact}"`);
      if (!base.ok) throw new Error(base.error);
      const entries = byArtifact.get(artifact);
      return [artifact, effective(base.skill, entries?.length === 1 ? entries[0] : undefined, input.baseVersion)];
    }),
  ) as Record<SkillArtifact, EffectiveSkill>;
  issues.sort((a, b) => a.path.localeCompare(b.path));
  return { skills, issues };
}

/** Artifact type of a specification path: the deepest phase folder containing it (epics lie below stories). */
export function skillArtifactOf(path: string, layout: SpecLayout): SkillArtifact | undefined {
  let best: { artifact: SkillArtifact; length: number } | undefined;
  for (const [name, folder] of Object.entries(layout.folders)) {
    if (!(SKILL_ARTIFACTS as readonly string[]).includes(name)) continue;
    if ((path === folder || path.startsWith(`${folder}/`)) && folder.length > (best?.length ?? -1)) {
      best = { artifact: name as SkillArtifact, length: folder.length };
    }
  }
  return best?.artifact;
}
