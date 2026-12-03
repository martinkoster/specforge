// SPDX-License-Identifier: Apache-2.0
// Base skills (US-116, ADR-027) are authored as `packages/skills/skills/<artifact>/SKILL.md` and embedded into a
// generated TypeScript module, so TypeScript, Vitest and the esbuild bundles need no Markdown loader.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..');
export const SKILLS_DIR = join(ROOT, 'packages', 'skills', 'skills');
export const GENERATED_MODULE = join(ROOT, 'packages', 'skills', 'src', 'base-skills.generated.ts');

/** Source of the generated module for the skill folders in `dir` (line endings normalised to LF). */
export function renderBaseSkillsModule(dir: string): string {
  const skills = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
    .map((name) => [name, readFileSync(join(dir, name, 'SKILL.md'), 'utf8').replace(/\r\n/g, '\n')] as const);
  const hash = createHash('sha256');
  for (const [name, text] of skills) hash.update(`${name}\0${text}\0`);
  const entries = skills.map(([name, text]) => `  ${JSON.stringify(name)}: ${JSON.stringify(text)},`);
  return [
    '// SPDX-License-Identifier: Apache-2.0',
    '// Generated from packages/skills/skills/*/SKILL.md by `pnpm gen:skills` — do not edit by hand.',
    '',
    '/** Base skill texts by artifact type (folder name). */',
    'export const BASE_SKILLS: Readonly<Record<string, string>> = {',
    ...entries,
    '};',
    '',
    '/** Content version of the base skills: changes whenever a base skill changes. */',
    `export const BASE_SKILLS_VERSION = ${JSON.stringify(hash.digest('hex').slice(0, 12))};`,
    '',
  ].join('\n');
}
