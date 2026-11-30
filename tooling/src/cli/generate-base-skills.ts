// SPDX-License-Identifier: Apache-2.0
// `pnpm gen:skills`: regenerates packages/skills/src/base-skills.generated.ts from the SKILL.md files (US-116).
import { writeFileSync } from 'node:fs';
import { GENERATED_MODULE, SKILLS_DIR, renderBaseSkillsModule } from '../base-skills.js';

writeFileSync(GENERATED_MODULE, renderBaseSkillsModule(SKILLS_DIR));
console.log(`Wrote ${GENERATED_MODULE}`);
