// SPDX-License-Identifier: Apache-2.0
// SkillService (US-116, service_design.md): effective skills of a project from the bundled base skills and the
// project's `.specforge/skills/**/SKILL.md` files; managing project skills in the settings (US-119, FR-126, UF-21);
// importing Claude skills from `.claude/skills/` as copies (US-120, FR-127) — the only place `.claude/**` is read (NFR-034).
import { specLayout, type SpecLayout } from '@specforge/domain';
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { parse as parseYaml, stringify as stringifyYaml } from 'yaml';
import {
  PROJECT_SKILLS_FOLDER,
  SKILL_FRONT_MATTER,
  parseSkill,
  renderSkill,
  resolveSkills,
  resolveStage,
  skillPrompt,
  SKILL_ARTIFACTS,
  type CheckCommand,
  type DodItem,
  type EffectiveSkill,
  type ResolvedSkills,
  type SkillArtifact,
  type SkillIssue,
  type SkillType,
  type SkillMode,
  type SkillRule,
} from './skills.js';

/** Write access to the project's skill files (workspace-relative paths). */
export interface SkillFiles {
  read(path: string): Promise<{ content: string; hash: string } | undefined>;
  writeAtomic(path: string, content: string, options: { expectedHash: string | null }): Promise<string>;
  remove(path: string): Promise<void>;
}

export interface SkillServiceDeps {
  /** Files below `.specforge/skills/` of the project (workspace-relative POSIX paths), with their last change. */
  skillFiles(projectId: string): Promise<readonly { path: string; content: string; modifiedAt?: string | null }[]>;
  /** Needed to customize, save and reset project skills (US-119). */
  files?(projectId: string): SkillFiles;
  /** Skill files `.claude/skills/<name>/SKILL.md` of the workspace, read only for the explicit import (US-120, NFR-034). */
  claudeSkillFiles?(projectId: string): Promise<readonly { path: string; content: string }[]>;
  /** Specification layout for rendering skill texts (default root `spec`). */
  layout?(projectId: string): SpecLayout;
  /** Base skill texts and their version (default: the shipped `BASE_SKILLS`). */
  baseSkills?: { skills: Readonly<Record<string, string>>; version: string };
}

/** Effective skill per artifact type (SkillService or a test double). */
export interface SkillSource {
  resolve(projectId: string, artifact: SkillArtifact): Promise<EffectiveSkill>;
}

/** The base skills only (projects without skill wiring, tests). */
export const BASE_SKILL_SOURCE: SkillSource = {
  resolve: async (_projectId, artifact) => baseSkill(artifact),
};

/** The base skill of an artifact type. */
export function baseSkill(artifact: SkillArtifact): EffectiveSkill {
  return resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: [] }).skills[artifact];
}

export interface SkillSummary {
  artifact: SkillType;
  /** Skill name; stage skills are addressed by it (US-155). */
  name: string;
  source: 'base' | 'project';
  mode: SkillMode | null;
  /** The project skill file (also when it is invalid), null without one. */
  path: string | null;
  contentHash: string;
  status: 'ok' | 'invalid';
  error: string | null;
  modifiedAt: string | null;
  /** US-173: the front-matter description and write-scope hint (pipeline editor); null for a broken stage skill. */
  description: string | null;
  writeScope: 'none' | 'code' | null;
}

/** The front-matter form of a project skill (UF-21). */
export interface SkillForm {
  mode: SkillMode;
  requiredSections: string[];
  requiredFields: string[];
  dod: DodItem[];
  checks: CheckCommand[];
  /** The project skill's own rules in file order (US-150). */
  rules: SkillRule[];
  body: string;
}

/** A rule of the effective skill with where it comes from (US-150 AC-2). */
export interface EffectiveRule extends SkillRule {
  source: 'base' | 'project';
  /** A project rule that replaces the base rule with the same id. */
  overridesBase: boolean;
}

export interface SkillDetail {
  artifact: SkillType;
  name: string;
  source: 'base' | 'project';
  mode: SkillMode | null;
  /** Base skill prompt (text and rules), rendered with the project's layout. */
  base: string;
  /** Effective prompt (text and rules), rendered with the project's layout — what runs receive. */
  effective: string;
  /** Effective text without the rules, rendered (the Effective view lists the rules separately). */
  effectiveText: string;
  /** Effective rules with their source, texts rendered (US-150 AC-2). */
  rules: EffectiveRule[];
  requiredSections: string[];
  requiredFields: string[];
  dod: DodItem[];
  checks: CheckCommand[];
  /** The project skill file; `form` is null while it is invalid. */
  project: { path: string; hash: string; content: string; form: SkillForm | null } | null;
  error: string | null;
}

export type SkillChange = { ok: true } | { ok: false; error: string };

/** A Claude skill that can be imported (US-120 AC-1). */
export interface SkillImportCandidate {
  path: string;
  name: string;
  description: string | null;
  /** The skill text after the front-matter. */
  preview: string;
}

export interface SkillImportItem {
  path: string;
  artifact: SkillArtifact;
  mode: SkillMode;
}

export type SkillImportResult = { ok: true; imported: string[] } | { ok: false; error: string; conflicts: SkillArtifact[] };

const CLAUDE_SKILL = /^\.claude\/skills\/([^/]+)\/SKILL\.md$/;
/** Claude-only fields that would suggest permissions; skills never grant any (NFR-034). */
const DROPPED_FIELDS = ['allowed-tools'];

function splitClaudeSkill(content: string): { front: Record<string, unknown>; body: string } {
  const match = SKILL_FRONT_MATTER.exec(content);
  if (!match) return { front: {}, body: content.trim() };
  let raw: unknown;
  try {
    raw = parseYaml(match[1]!);
  } catch {
    raw = undefined;
  }
  const front = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  return { front, body: content.slice(match[0].length).trim() };
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

const LABELS: Readonly<Record<SkillArtifact, string>> = {
  intent: 'the intent',
  requirements: 'requirements',
  design: 'the design',
  epics: 'epics',
  stories: 'user stories',
  test_concepts: 'test concepts',
  implementation: 'implementation runs',
  quality_check: 'quality checks',
  analyze: 'codebase analyses',
};

const defaultPath = (folder: string) => `${PROJECT_SKILLS_FOLDER}/${folder}/SKILL.md`;

/** Stage skill names: lower-case words joined by hyphens, as folder names (US-155). */
const STAGE_NAME = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

/** What settings call a skill: its artifact type, or `stage:<name>` for a stage skill. */
const keyOf = (artifact: SkillType, name?: string) => (artifact === 'stage' ? `stage:${name ?? ''}` : artifact);
const labelOf = (artifact: SkillType, name?: string) => (artifact === 'stage' ? `the ${name ?? ''} stage` : LABELS[artifact]);

/** Settings key a (possibly invalid) skill file is meant for: its `artifact` field, else its folder name. */
function intendedKey(path: string, content: string): string | undefined {
  const yaml = SKILL_FRONT_MATTER.exec(content)?.[1];
  const folder = /([^/]+)\/SKILL\.md$/.exec(path)?.[1];
  const declared = yaml ? /^artifact:\s*["']?(\w+)/m.exec(yaml)?.[1] : undefined;
  if (declared !== 'stage') return declared ?? folder;
  const name = yaml ? /^name:\s*["']?([\w-]+)/m.exec(yaml)?.[1] : undefined;
  return keyOf('stage', name ?? folder);
}

/** The effective skill a settings key names. */
function pick(resolved: Pick<ResolvedSkills, 'skills' | 'stages'>, artifact: SkillType, name?: string): EffectiveSkill | undefined {
  if (artifact !== 'stage') return resolved.skills[artifact];
  return name === undefined ? undefined : resolved.stages[name];
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class SkillService implements SkillSource {
  constructor(private readonly deps: SkillServiceDeps) {}

  async all(projectId: string): Promise<ResolvedSkills> {
    return this.resolveFiles(await this.deps.skillFiles(projectId));
  }

  /** US-155 AC-1: a stage skill by name (`implementation` included); undefined for an unknown name. */
  async resolveStage(projectId: string, name: string): Promise<EffectiveSkill | undefined> {
    return resolveStage(await this.all(projectId), name);
  }

  async resolve(projectId: string, artifact: SkillArtifact): Promise<EffectiveSkill> {
    return (await this.all(projectId)).skills[artifact];
  }

  /** US-119 AC-1: every artifact type, then the stage skills (US-155), with source, validation status and last change. */
  async list(projectId: string): Promise<{ skills: SkillSummary[]; issues: SkillIssue[] }> {
    const files = await this.deps.skillFiles(projectId);
    const { skills, stages, issues } = this.resolveFiles(files);
    const invalid = this.invalidFiles(files, issues);
    // Invalid stage skill files without a usable skill of their name still appear (to fix or reset them).
    const brokenStages = [...invalid.keys()].filter((k) => k.startsWith('stage:') && !(k.slice(6) in stages));
    const entries = [...SKILL_ARTIFACTS.map((a) => skills[a]), ...Object.values(stages)];
    return {
      skills: [
        ...entries.map((s) => {
          const broken = invalid.get(keyOf(s.artifact, s.name));
          const path = s.path ?? broken?.path ?? null;
          return {
            artifact: s.artifact,
            name: s.name,
            source: s.uses.source,
            mode: s.uses.mode,
            path,
            contentHash: s.uses.contentHash,
            status: broken ? ('invalid' as const) : ('ok' as const),
            error: broken?.message ?? null,
            modifiedAt: files.find((f) => f.path === path)?.modifiedAt ?? null,
            description: s.description,
            writeScope: s.writeScope,
          };
        }),
        ...brokenStages.map((key) => {
          const broken = invalid.get(key)!;
          return {
            artifact: 'stage' as const,
            name: key.slice(6),
            source: 'project' as const,
            mode: null,
            path: broken.path,
            contentHash: '',
            status: 'invalid' as const,
            error: broken.message,
            modifiedAt: files.find((f) => f.path === broken.path)?.modifiedAt ?? null,
            description: null,
            writeScope: null,
          };
        }),
      ].sort(
        (a, b) =>
          Number(a.artifact === 'stage') - Number(b.artifact === 'stage') || (a.artifact === 'stage' ? a.name.localeCompare(b.name) : 0),
      ),
      issues,
    };
  }

  /**
   * US-119 AC-2/AC-3: base and effective text, the project skill file and its form; stage skills by `name` (US-155).
   * A stage skill without a base stage skill of its name has an empty base text.
   */
  async detail(projectId: string, artifact: SkillType, name?: string): Promise<SkillDetail> {
    const files = await this.deps.skillFiles(projectId);
    const resolved = this.resolveFiles(files);
    const base = pick(this.resolveFiles([]), artifact, name);
    const layout = this.deps.layout?.(projectId) ?? specLayout();
    const broken = this.invalidFiles(files, resolved.issues).get(keyOf(artifact, name));
    const skill = pick(resolved, artifact, name);
    if (!skill && !broken) throw new Error(`No skill "${keyOf(artifact, name)}".`);
    const path = skill?.path ?? broken?.path ?? null;
    const file = path ? await this.files(projectId).read(path) : undefined;
    const parsed = file ? parseSkill(file.content, path!) : undefined;
    const own = skill?.uses.source === 'project' && parsed?.ok ? parsed.skill.rules : [];
    const baseIds = new Set(skill?.uses.mode === 'replace' || !base ? [] : base.rules.map((r) => r.id));
    const effectiveSkill = skill ?? { text: '', rules: [], requiredSections: [], requiredFields: [], dod: [], checks: [] };
    return {
      artifact,
      name: skill?.name ?? name ?? artifact,
      source: skill?.uses.source ?? 'project',
      mode: skill?.uses.mode ?? null,
      base: base ? skillPrompt(base, layout) : '',
      effective: skillPrompt(effectiveSkill, layout),
      effectiveText: renderSkill(effectiveSkill.text, layout),
      rules: effectiveSkill.rules.map((r) => {
        const project = own.some((o) => o.id === r.id);
        return {
          id: r.id,
          text: renderSkill(r.text, layout),
          source: project ? 'project' : 'base',
          overridesBase: project && baseIds.has(r.id),
        };
      }),
      requiredSections: effectiveSkill.requiredSections,
      requiredFields: effectiveSkill.requiredFields,
      dod: effectiveSkill.dod,
      checks: effectiveSkill.checks,
      project:
        path && file
          ? {
              path,
              hash: file.hash,
              content: file.content,
              form: parsed?.ok
                ? {
                    mode: parsed.skill.mode,
                    requiredSections: parsed.skill.requiredSections,
                    requiredFields: parsed.skill.requiredFields,
                    dod: parsed.skill.dod,
                    checks: parsed.skill.checks,
                    rules: parsed.skill.rules,
                    body: parsed.skill.body,
                  }
                : null,
            }
          : null,
      error: broken?.message ?? null,
    };
  }

  /**
   * US-119 AC-2: creates `.specforge/skills/<artifact>/SKILL.md` from a template (mode extend); a base stage skill
   * (US-155) is customized as `.specforge/skills/<name>/SKILL.md`.
   */
  async customize(
    projectId: string,
    artifact: SkillType,
    name?: string,
  ): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
    const existing = (await this.list(projectId)).skills.find((s) => keyOf(s.artifact, s.name) === keyOf(artifact, name));
    if (!existing) return { ok: false, error: `There is no base skill for ${labelOf(artifact, name)}.` };
    const files = this.files(projectId);
    const path = defaultPath(artifact === 'stage' ? existing.name : artifact);
    const label = labelOf(artifact, existing.name);
    if (existing.path || (await files.read(path)))
      return { ok: false, error: `${label} already has a project skill (${existing.path ?? path}).` };
    const front: Record<string, unknown> = {
      name: artifact === 'stage' ? existing.name : artifact,
      description: `Project rules for ${label}.`,
      artifact,
      mode: 'extend',
      requiredSections: [],
      requiredFields: [],
      ...(artifact === 'implementation' || artifact === 'stage' ? { dod: [], checks: [] } : {}),
    };
    return this.create(files, path, `---\n${stringifyYaml(front)}---\n- Add this project's rules for ${label} here.\n`);
  }

  /** US-155 AC-4: a new project stage skill from a template (mode replace, blocking questions, write scope code). */
  async createStage(projectId: string, name: string): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
    if (!STAGE_NAME.test(name))
      return { ok: false, error: 'Use lower-case letters, digits and hyphens for the stage skill name (e.g. security-scan).' };
    if (name === 'implementation' || (SKILL_ARTIFACTS as readonly string[]).includes(name))
      return { ok: false, error: `"${name}" is the name of an artifact skill; choose another name.` };
    const { skills } = await this.list(projectId);
    const files = this.files(projectId);
    const path = defaultPath(name);
    if (skills.some((s) => s.artifact === 'stage' && s.name === name) || (await files.read(path)))
      return { ok: false, error: `A stage skill named "${name}" already exists.` };
    const front = {
      name,
      description: `What the ${name} stage does.`,
      artifact: 'stage',
      mode: 'replace',
      questions: 'blocking',
      writeScope: 'code',
      rules: [{ id: 'STG-1', text: 'Describe the first rule of this stage.' }],
      dod: [],
      checks: [],
    };
    const body = [
      `# ${name}`,
      '',
      'You are working on one user story in an isolated workspace managed by SpecForge.',
      'Describe what this stage does, which files it may change and what it reports in its final message.',
    ].join('\n');
    return this.create(files, path, `---\n${stringifyYaml(front)}---\n${body}\n`);
  }

  private async create(
    files: SkillFiles,
    path: string,
    content: string,
  ): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
    try {
      await files.writeAtomic(path, content, { expectedHash: null });
    } catch (e) {
      return { ok: false, error: message(e) };
    }
    return { ok: true, path };
  }

  /** US-119 AC-2: writes the form into the project skill; name, description and other fields stay. */
  async save(
    projectId: string,
    artifact: SkillType,
    form: SkillForm,
    expectedHash: string | null,
    name?: string,
  ): Promise<{ ok: true; hash: string } | { ok: false; error: string }> {
    if (artifact === 'stage' && name === undefined) return { ok: false, error: 'A stage skill is saved by its name.' };
    const files = this.files(projectId);
    const listed = (await this.list(projectId)).skills.find((s) => keyOf(s.artifact, s.name) === keyOf(artifact, name));
    const path = listed?.path ?? defaultPath(artifact === 'stage' ? name! : artifact);
    const current = await files.read(path);
    let front: Record<string, unknown> = {};
    try {
      const yaml = current ? SKILL_FRONT_MATTER.exec(current.content)?.[1] : undefined;
      const raw: unknown = yaml ? parseYaml(yaml) : undefined;
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) front = raw as Record<string, unknown>;
    } catch {
      // An unreadable front-matter is replaced by the form.
    }
    const next: Record<string, unknown> = {
      name: artifact,
      description: `Project rules for ${labelOf(artifact, name)}.`,
      ...front,
      // A stage skill keeps its name: it is how pipelines refer to it.
      ...(artifact === 'stage' ? { name } : {}),
      artifact,
      mode: form.mode,
      requiredSections: form.requiredSections,
      requiredFields: form.requiredFields,
    };
    for (const key of ['dod', 'checks'] as const) {
      if (form[key].length > 0 || artifact === 'implementation' || artifact === 'stage') next[key] = form[key];
      else delete next[key];
    }
    if (form.rules.length > 0) next.rules = form.rules;
    else delete next.rules;
    const content = `---\n${stringifyYaml(next)}---\n${form.body.trim()}\n`;
    const parsed = parseSkill(content, path);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    try {
      return { ok: true, hash: await files.writeAtomic(path, content, { expectedHash }) };
    } catch (e) {
      return { ok: false, error: message(e) };
    }
  }

  /** US-119 AC-4: deletes the project skill (also an invalid one); the base skill applies again (a stage skill by name). */
  async reset(projectId: string, artifact: SkillType, name?: string): Promise<SkillChange> {
    const files = await this.deps.skillFiles(projectId);
    const key = keyOf(artifact, name);
    const paths = files
      .filter((f) => {
        const parsed = parseSkill(f.content, f.path);
        const own = parsed.ok ? keyOf(parsed.skill.artifact, parsed.skill.name) : intendedKey(f.path, f.content);
        return /\/SKILL\.md$/.test(f.path) && own === key;
      })
      .map((f) => f.path);
    if (paths.length === 0) return { ok: false, error: `${labelOf(artifact, name)} has no project skill.` };
    for (const path of paths) await this.files(projectId).remove(path);
    return { ok: true };
  }

  /** US-120 AC-1: Claude skills of the workspace with a preview. */
  async importCandidates(projectId: string): Promise<SkillImportCandidate[]> {
    const files = (await this.deps.claudeSkillFiles?.(projectId)) ?? [];
    return files
      .filter((f) => CLAUDE_SKILL.test(f.path))
      .map((f) => {
        const { front, body } = splitClaudeSkill(f.content);
        return {
          path: f.path,
          name: text(front.name) ?? CLAUDE_SKILL.exec(f.path)![1]!,
          description: text(front.description),
          preview: body,
        };
      })
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  /**
   * US-120 AC-2/AC-3: copies Claude skills to `.specforge/skills/<folder>/SKILL.md` with artifact and mode. Artifact
   * types that already have a project skill are reported as conflicts unless `replace` confirms replacing them.
   */
  async import(projectId: string, items: readonly SkillImportItem[], replace: boolean): Promise<SkillImportResult> {
    const sources = new Map(((await this.deps.claudeSkillFiles?.(projectId)) ?? []).map((f) => [f.path, f.content]));
    const missing = items.find((i) => !CLAUDE_SKILL.test(i.path) || !sources.has(i.path));
    if (missing) return { ok: false, error: `Claude skill ${missing.path} not found.`, conflicts: [] };
    if (new Set(items.map((i) => i.artifact)).size !== items.length)
      return { ok: false, error: 'Choose one skill per artifact type.', conflicts: [] };
    const existing = await this.deps.skillFiles(projectId);
    const ownerOf = (f: { path: string; content: string }) => {
      const parsed = parseSkill(f.content, f.path);
      return parsed.ok ? keyOf(parsed.skill.artifact, parsed.skill.name) : intendedKey(f.path, f.content);
    };
    const targets = items.map((i) => ({ ...i, target: `${PROJECT_SKILLS_FOLDER}/${CLAUDE_SKILL.exec(i.path)![1]}/SKILL.md` }));
    const replaced = existing.filter(
      (f) => /\/SKILL\.md$/.test(f.path) && targets.some((t) => t.artifact === ownerOf(f) || t.target === f.path),
    );
    const conflicts = [
      ...new Set(replaced.map((f) => targets.find((t) => t.target === f.path)?.artifact ?? (ownerOf(f) as SkillArtifact))),
    ];
    if (replaced.length > 0 && !replace)
      return { ok: false, error: `${conflicts.map((a) => LABELS[a]).join(', ')} already have a project skill.`, conflicts };

    const contents = targets.map((t) => {
      const { front, body } = splitClaudeSkill(sources.get(t.path)!);
      const next: Record<string, unknown> = { ...front };
      for (const field of DROPPED_FIELDS) delete next[field];
      Object.assign(next, {
        name: text(front.name) ?? CLAUDE_SKILL.exec(t.path)![1],
        description: text(front.description) ?? `Imported from ${t.path}.`,
        artifact: t.artifact,
        mode: t.mode,
      });
      const content = `---\n${stringifyYaml(next)}---\n${body}\n`;
      return { ...t, content, parsed: parseSkill(content, t.path) };
    });
    const invalid = contents.find((c) => !c.parsed.ok);
    if (invalid && !invalid.parsed.ok) return { ok: false, error: invalid.parsed.error, conflicts: [] };

    const files = this.files(projectId);
    for (const f of replaced) await files.remove(f.path);
    for (const c of contents) await files.writeAtomic(c.target, c.content, { expectedHash: null });
    return { ok: true, imported: contents.map((c) => c.target) };
  }

  private resolveFiles(projectFiles: readonly { path: string; content: string }[]) {
    const base = this.deps.baseSkills ?? { skills: BASE_SKILLS, version: BASE_SKILLS_VERSION };
    return resolveSkills({ base: base.skills, baseVersion: base.version, projectFiles });
  }

  private files(projectId: string): SkillFiles {
    if (!this.deps.files) throw new Error('Project skills cannot be changed here.');
    return this.deps.files(projectId);
  }

  /** Invalid or conflicting skill files by the settings key they are meant for (artifact type or `stage:<name>`). */
  private invalidFiles(
    files: readonly { path: string; content: string }[],
    issues: readonly SkillIssue[],
  ): Map<string, { path: string; message: string }> {
    const out = new Map<string, { path: string; message: string }>();
    for (const issue of issues) {
      const file = files.find((f) => f.path === issue.path);
      const key = file && intendedKey(file.path, file.content);
      if (key && !out.has(key)) out.set(key, { path: issue.path, message: issue.message });
    }
    return out;
  }
}
