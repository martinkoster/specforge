// SPDX-License-Identifier: Apache-2.0
// SkillService (US-116, service_design.md): effective skills of a project from the bundled base skills and the
// project's `.specforge/skills/**/SKILL.md` files.
import { BASE_SKILLS, BASE_SKILLS_VERSION } from '@specforge/skills';
import { resolveSkills, type EffectiveSkill, type SkillArtifact, type SkillIssue, type SkillMode } from './skills.js';

export interface SkillServiceDeps {
  /** Files below `.specforge/skills/` of the project (workspace-relative POSIX paths). */
  skillFiles(projectId: string): Promise<readonly { path: string; content: string }[]>;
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
  path: string | null;
  contentHash: string;
}

export class SkillService implements SkillSource {
  constructor(private readonly deps: SkillServiceDeps) {}

  async all(projectId: string): Promise<{ skills: Record<SkillArtifact, EffectiveSkill>; issues: SkillIssue[] }> {
    return resolveSkills({ base: BASE_SKILLS, baseVersion: BASE_SKILLS_VERSION, projectFiles: await this.deps.skillFiles(projectId) });
  }

  async resolve(projectId: string, artifact: SkillArtifact): Promise<EffectiveSkill> {
    return (await this.all(projectId)).skills[artifact];
  }

  async list(projectId: string): Promise<{ skills: SkillSummary[]; issues: SkillIssue[] }> {
    const { skills, issues } = await this.all(projectId);
    return {
      skills: Object.values(skills).map((s) => ({
        artifact: s.artifact,
        source: s.uses.source,
        mode: s.uses.mode,
        path: s.path,
        contentHash: s.uses.contentHash,
      })),
      issues,
    };
  }
}
