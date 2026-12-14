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
/** Artifact skills plus `stage` skills, of which a project holds several, resolved by name (US-155, ADR-036). */
export const SKILL_TYPES = [...SKILL_ARTIFACTS, 'stage'] as const;
export type SkillType = (typeof SKILL_TYPES)[number];
export type SkillMode = 'extend' | 'replace';
export const QUESTION_MODES = ['blocking', 'non_blocking'] as const;
export type QuestionMode = (typeof QUESTION_MODES)[number];
export type WriteScopeHint = 'none' | 'code';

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
  artifact: z.enum(SKILL_TYPES),
  mode: z.enum(['extend', 'replace']).default('extend'),
  /** Default kind of the skill's questions (US-155, ADR-034); unset means blocking, or the base skill's value. */
  questions: z.enum(QUESTION_MODES).optional(),
  /** Hint for the pipeline editor (US-155); the pipeline decides the stage's write scope. */
  writeScope: z.enum(['none', 'code']).optional(),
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
  /** Numbered rules the agent cites for its decisions and questions (US-149, FR-149). */
  rules: z
    .array(z.object({ id: z.string().min(1), text: z.string().trim().min(1) }))
    .default([])
    .refine(uniqueIds, 'duplicate rule id'),
});

export type CheckCommand = z.infer<typeof CheckSchema>;
export type SkillKeyPoint = { id: string; label: string };
export type DodItem = { id: string; text: string };
export type SkillRule = { id: string; text: string };

export interface ParsedSkill extends z.infer<typeof FrontMatterSchema> {
  /** Markdown after the front-matter, trimmed. */
  body: string;
}

export type SkillParseResult = { ok: true; skill: ParsedSkill } | { ok: false; error: string };

/** Which skill a run used (`run_skill`, FR-128). */
export interface RunSkillUse {
  artifact: SkillType;
  source: 'base' | 'project';
  mode: SkillMode | null;
  /** SHA-256 of the effective skill text and lists. */
  contentHash: string;
  /** Content version of the base skills (`BASE_SKILLS_VERSION`). */
  baseVersion: string;
  /** Snapshot of the effective rules of the version used (`run_skill.rules_json`, NFR-040); texts unrendered. */
  rules: SkillRule[];
}

export interface EffectiveSkill {
  artifact: SkillType;
  /** The skill's name; stage skills are resolved by it (US-155). */
  name: string;
  /** Default kind of the skill's questions (US-155). */
  questions: QuestionMode;
  /** Front-matter description (US-173: shown in the pipeline editor); not part of the content hash. */
  description: string;
  /** Write-scope hint for the pipeline editor; null when the skill gives none. */
  writeScope: WriteScopeHint | null;
  /** Prompt text; may contain layout placeholders (`renderSkill`). */
  text: string;
  requiredSections: string[];
  requiredFields: string[];
  keyPoints: SkillKeyPoint[];
  dod: DodItem[];
  checks: CheckCommand[];
  rules: SkillRule[];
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

export const RULES_HEADING = '## Rules';
const CITE_RULES =
  'Cite the ids of the rules you follow (e.g. for your decisions and questions); state when you deviate from a rule and why.';

/** The prompt text of a skill: its rendered text, then its rules with their ids (US-149 AC-3). */
export function skillPrompt(skill: Pick<EffectiveSkill, 'text' | 'rules'>, layout: SpecLayout): string {
  const text = renderSkill(skill.text, layout);
  if (skill.rules.length === 0) return text;
  const rules = skill.rules.map((r) => `- ${r.id}: ${renderSkill(r.text, layout)}`);
  return [text, '', RULES_HEADING, '', CITE_RULES, '', ...rules].join('\n');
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
    name: base.name,
    description: own?.description ?? base.description,
    questions: own?.questions ?? base.questions ?? 'blocking',
    writeScope: own?.writeScope ?? base.writeScope ?? null,
    text: !own ? base.body : replace ? own.body : `${base.body}\n\n## Project rules\n\n${own.body}`,
    requiredSections: pick((s) => s.requiredSections, byValue),
    requiredFields: pick((s) => s.requiredFields, byValue),
    keyPoints: pick((s) => s.keyPoints, byId),
    dod: pick((s) => s.dod, byId),
    checks: pick((s) => s.checks, byId),
    rules: pick((s) => s.rules, byId),
  };
  // Rules, question mode and write-scope hint enter the hash only when set, so skills without them keep their R3 hash
  // (no false "changed since this run").
  const { artifact: _artifact, name: _name, description: _description, rules, questions, writeScope, ...lists } = skill;
  const content = {
    ...lists,
    ...(rules.length > 0 ? { rules } : {}),
    ...(questions !== 'blocking' ? { questions } : {}),
    ...(writeScope !== null ? { writeScope } : {}),
  };
  const contentHash = createHash('sha256').update(JSON.stringify(content)).digest('hex');
  return {
    ...skill,
    path: project?.path ?? null,
    uses: {
      artifact: base.artifact,
      source: own ? 'project' : 'base',
      mode: own ? own.mode : null,
      contentHash,
      baseVersion,
      rules: skill.rules.map((r) => ({ ...r })),
    },
  };
}

/** A project stage skill without a base stage skill of its name. */
function standalone(own: { skill: ParsedSkill; path: string }, baseVersion: string): EffectiveSkill {
  const skill = effective(own.skill, undefined, baseVersion);
  return { ...skill, path: own.path, uses: { ...skill.uses, source: 'project', mode: own.skill.mode } };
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
  /** Stage skills by name: the base stage skills and the project's (US-155). */
  stages: Record<string, EffectiveSkill>;
  issues: SkillIssue[];
}

/** US-155 AC-1: a stage skill by name; `implementation` is also a stage skill. */
export function resolveStage(resolved: Pick<ResolvedSkills, 'skills' | 'stages'>, name: string): EffectiveSkill | undefined {
  if (name === 'implementation') return resolved.skills.implementation;
  return Object.hasOwn(resolved.stages, name) ? resolved.stages[name] : undefined;
}

const isSkillFile = (path: string) => /(^|\/)[^/]+\/SKILL\.md$/.test(path);

/** Effective skill for every artifact type; invalid or conflicting project skills fall back to the base skill. */
export function resolveSkills(input: ResolveSkillsInput): ResolvedSkills {
  const issues: SkillIssue[] = [];
  const byArtifact = new Map<SkillArtifact, { skill: ParsedSkill; path: string }[]>();
  const byStage = new Map<string, { skill: ParsedSkill; path: string }[]>();
  const add = <K>(map: Map<K, { skill: ParsedSkill; path: string }[]>, key: K, entry: { skill: ParsedSkill; path: string }) =>
    map.set(key, [...(map.get(key) ?? []), entry]);
  for (const file of [...input.projectFiles].sort((a, b) => a.path.localeCompare(b.path))) {
    if (!isSkillFile(file.path)) continue;
    const parsed = parseSkill(file.content, file.path);
    if (!parsed.ok) issues.push({ path: file.path, message: parsed.error });
    else if (parsed.skill.artifact === 'stage') add(byStage, parsed.skill.name, { skill: parsed.skill, path: file.path });
    else add(byArtifact, parsed.skill.artifact, { skill: parsed.skill, path: file.path });
  }
  for (const [artifact, entries] of byArtifact) {
    if (entries.length < 2) continue;
    const message = `Several project skills for "${artifact}" (${entries.map((e) => e.path).join(', ')}); the base skill is used until only one remains.`;
    for (const entry of entries) issues.push({ path: entry.path, message });
  }
  for (const [name, entries] of byStage) {
    if (entries.length < 2) continue;
    const message = `Several project stage skills named "${name}" (${entries.map((e) => e.path).join(', ')}); none of them is used until only one remains.`;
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
  // US-155: base stage skills are the base skills of artifact `stage` (by name); project stage skills extend the base
  // stage skill of the same name or stand alone.
  const baseStages = new Map<string, ParsedSkill>();
  for (const [key, text] of Object.entries(input.base)) {
    if ((SKILL_ARTIFACTS as readonly string[]).includes(key)) continue;
    const base = parseSkill(text, `base skill "${key}"`);
    if (!base.ok) throw new Error(base.error);
    if (base.skill.artifact === 'stage') baseStages.set(base.skill.name, base.skill);
  }
  const stages: Record<string, EffectiveSkill> = {};
  for (const name of [...new Set([...baseStages.keys(), ...byStage.keys()])].sort()) {
    const entries = byStage.get(name);
    const own = entries?.length === 1 ? entries[0] : undefined;
    const base = baseStages.get(name);
    if (base) stages[name] = effective(base, own, input.baseVersion);
    else if (own) stages[name] = standalone(own, input.baseVersion);
  }
  issues.sort((a, b) => a.path.localeCompare(b.path));
  return { skills, stages, issues };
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
