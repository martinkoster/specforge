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
  type CheckCommand,
  type DodItem,
  type EffectiveSkill,
  type SkillArtifact,
  type SkillIssue,
  type SkillMode,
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
  artifact: SkillArtifact;
  source: 'base' | 'project';
  mode: SkillMode | null;
  /** The project skill file (also when it is invalid), null without one. */
  path: string | null;
  contentHash: string;
  status: 'ok' | 'invalid';
  error: string | null;
  modifiedAt: string | null;
}

/** The front-matter form of a project skill (UF-21). */
export interface SkillForm {
  mode: SkillMode;
  requiredSections: string[];
  requiredFields: string[];
  dod: DodItem[];
  checks: CheckCommand[];
  body: string;
}

export interface SkillDetail {
  artifact: SkillArtifact;
  source: 'base' | 'project';
  mode: SkillMode | null;
  /** Base skill text, rendered with the project's layout. */
  base: string;
  /** Effective text, rendered with the project's layout (what runs receive). */
  effective: string;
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

const defaultPath = (artifact: SkillArtifact) => `${PROJECT_SKILLS_FOLDER}/${artifact}/SKILL.md`;

/** Artifact type a (possibly invalid) skill file is meant for: its `artifact` field, else its folder name. */
function intendedArtifact(path: string, content: string): string | undefined {
  const yaml = SKILL_FRONT_MATTER.exec(content)?.[1];
  const declared = yaml ? /^artifact:\s*["']?(\w+)/m.exec(yaml)?.[1] : undefined;
  return declared ?? /([^/]+)\/SKILL\.md$/.exec(path)?.[1];
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export class SkillService implements SkillSource {
  constructor(private readonly deps: SkillServiceDeps) {}

  async all(projectId: string): Promise<{ skills: Record<SkillArtifact, EffectiveSkill>; issues: SkillIssue[] }> {
    return resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: await this.deps.skillFiles(projectId) });
  }

  async resolve(projectId: string, artifact: SkillArtifact): Promise<EffectiveSkill> {
    return (await this.all(projectId)).skills[artifact];
  }

  /** US-119 AC-1: every artifact type with effective source, validation status and last change. */
  async list(projectId: string): Promise<{ skills: SkillSummary[]; issues: SkillIssue[] }> {
    const files = await this.deps.skillFiles(projectId);
    const { skills, issues } = resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: files });
    const invalid = this.invalidFiles(files, issues);
    return {
      skills: Object.values(skills).map((s) => {
        const broken = invalid.get(s.artifact);
        const path = s.path ?? broken?.path ?? null;
        return {
          artifact: s.artifact,
          source: s.uses.source,
          mode: s.uses.mode,
          path,
          contentHash: s.uses.contentHash,
          status: broken ? 'invalid' : 'ok',
          error: broken?.message ?? null,
          modifiedAt: files.find((f) => f.path === path)?.modifiedAt ?? null,
        };
      }),
      issues,
    };
  }

  /** US-119 AC-2/AC-3: base and effective text, the project skill file and its form. */
  async detail(projectId: string, artifact: SkillArtifact): Promise<SkillDetail> {
    const files = await this.deps.skillFiles(projectId);
    const { skills, issues } = resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: files });
    const skill = skills[artifact];
    const layout = this.deps.layout?.(projectId) ?? specLayout();
    const broken = this.invalidFiles(files, issues).get(artifact);
    const path = skill.path ?? broken?.path ?? null;
    const file = path ? await this.files(projectId).read(path) : undefined;
    const parsed = file ? parseSkill(file.content, path!) : undefined;
    return {
      artifact,
      source: skill.uses.source,
      mode: skill.uses.mode,
      base: renderSkill(baseSkill(artifact).text, layout),
      effective: renderSkill(skill.text, layout),
      requiredSections: skill.requiredSections,
      requiredFields: skill.requiredFields,
      dod: skill.dod,
      checks: skill.checks,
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
                    body: parsed.skill.body,
                  }
                : null,
            }
          : null,
      error: broken?.message ?? null,
    };
  }

  /** US-119 AC-2: creates `.specforge/skills/<artifact>/SKILL.md` from a template (mode extend). */
  async customize(projectId: string, artifact: SkillArtifact): Promise<{ ok: true; path: string } | { ok: false; error: string }> {
    const existing = (await this.list(projectId)).skills.find((s) => s.artifact === artifact)!;
    const files = this.files(projectId);
    const path = defaultPath(artifact);
    if (existing.path || (await files.read(path)))
      return { ok: false, error: `${LABELS[artifact]} already has a project skill (${existing.path ?? path}).` };
    const front: Record<string, unknown> = {
      name: artifact,
      description: `Project rules for ${LABELS[artifact]}.`,
      artifact,
      mode: 'extend',
      requiredSections: [],
      requiredFields: [],
      ...(artifact === 'implementation' ? { dod: [], checks: [] } : {}),
    };
    const content = `---\n${stringifyYaml(front)}---\n- Add this project's rules for ${LABELS[artifact]} here.\n`;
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
    artifact: SkillArtifact,
    form: SkillForm,
    expectedHash: string | null,
  ): Promise<{ ok: true; hash: string } | { ok: false; error: string }> {
    const files = this.files(projectId);
    const path = (await this.list(projectId)).skills.find((s) => s.artifact === artifact)!.path ?? defaultPath(artifact);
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
      description: `Project rules for ${LABELS[artifact]}.`,
      ...front,
      artifact,
      mode: form.mode,
      requiredSections: form.requiredSections,
      requiredFields: form.requiredFields,
    };
    for (const key of ['dod', 'checks'] as const) {
      if (form[key].length > 0 || artifact === 'implementation') next[key] = form[key];
      else delete next[key];
    }
    const content = `---\n${stringifyYaml(next)}---\n${form.body.trim()}\n`;
    const parsed = parseSkill(content, path);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    try {
      return { ok: true, hash: await files.writeAtomic(path, content, { expectedHash }) };
    } catch (e) {
      return { ok: false, error: message(e) };
    }
  }

  /** US-119 AC-4: deletes the project skill (also an invalid one); the base skill applies again. */
  async reset(projectId: string, artifact: SkillArtifact): Promise<SkillChange> {
    const files = await this.deps.skillFiles(projectId);
    const paths = files
      .filter((f) => {
        const parsed = parseSkill(f.content, f.path);
        return /\/SKILL\.md$/.test(f.path) && (parsed.ok ? parsed.skill.artifact : intendedArtifact(f.path, f.content)) === artifact;
      })
      .map((f) => f.path);
    if (paths.length === 0) return { ok: false, error: `${LABELS[artifact]} has no project skill.` };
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
      return parsed.ok ? parsed.skill.artifact : intendedArtifact(f.path, f.content);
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

  private files(projectId: string): SkillFiles {
    if (!this.deps.files) throw new Error('Project skills cannot be changed here.');
    return this.deps.files(projectId);
  }

  /** Invalid or conflicting skill files by the artifact type they are meant for. */
  private invalidFiles(
    files: readonly { path: string; content: string }[],
    issues: readonly SkillIssue[],
  ): Map<string, { path: string; message: string }> {
    const out = new Map<string, { path: string; message: string }>();
    for (const issue of issues) {
      const file = files.find((f) => f.path === issue.path);
      const artifact = file && intendedArtifact(file.path, file.content);
      if (artifact && !out.has(artifact)) out.set(artifact, { path: issue.path, message: issue.message });
    }
    return out;
  }
}
