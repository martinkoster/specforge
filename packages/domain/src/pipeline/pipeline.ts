// SPDX-License-Identifier: Apache-2.0
// Project pipeline (US-163, FR-137, FR-138, NFR-037, ADR-032): the ordered work stages between the fixed Ready and
// Review columns, the Default and Classic templates, the derived transitions and the validation of
// `.specforge/pipeline.yaml` (version 1). Pure: the YAML text is parsed by the caller; this module maps the parsed
// document. The fixed anchors — Ready → first stage by a person, last stage → Review by SpecForge, Review → Done by
// the human approval — are not configurable.

export const STAGE_GATES = ['human', 'auto'] as const;
export type StageGate = (typeof STAGE_GATES)[number];
/** `none`: read-only stage; `code`: the implementation write rules. No path lists (NFR-037). */
export const STAGE_WRITE_SCOPES = ['none', 'code'] as const;
export type StageWriteScope = (typeof STAGE_WRITE_SCOPES)[number];

export interface Stage {
  id: string;
  name: string;
  description?: string;
  /** Name of an effective skill of artifact `stage` or `implementation`. */
  skill: string;
  /** Governs the transition into this stage. */
  gate: StageGate;
  writeScope: StageWriteScope;
  /** Optional override of the project's maximum run duration. */
  maxDurationS?: number;
}

export interface Pipeline {
  version: 1;
  stages: Stage[];
}

export const PIPELINE_VERSION = 1;
export const MAX_PIPELINE_STAGES = 8;
/** Board columns that are not work stages. */
export const RESERVED_STAGE_IDS = ['backlog', 'ready', 'review', 'done'] as const;

export const defaultPipeline: Pipeline = {
  version: 1,
  stages: [
    {
      id: 'design',
      name: 'Design',
      description: 'Plan the story without changing code; ask what is unclear',
      skill: 'design-story',
      gate: 'human',
      writeScope: 'none',
    },
    { id: 'build', name: 'Build', skill: 'implementation', gate: 'auto', writeScope: 'code' },
    { id: 'test', name: 'Test', skill: 'test', gate: 'auto', writeScope: 'code' },
  ],
};

export const classicPipeline: Pipeline = {
  version: 1,
  stages: [{ id: 'in_progress', name: 'In Progress', skill: 'implementation', gate: 'human', writeScope: 'code' }],
};

export type PipelineTemplate = 'default' | 'classic' | 'custom';

/**
 * Release marker SpecForge writes as `createdWith` into a new or adopted project's `.specforge/project.yaml` (US-165;
 * the application version is not a usable marker yet). Format `R<n>`.
 */
export const SPECFORGE_RELEASE = 'R4';
const FIRST_PIPELINE_RELEASE = 4;

/**
 * The pipeline in force without `.specforge/pipeline.yaml` (US-165 AC-2, D40): Default for projects created with R4
 * or later, Classic for older projects (no, an earlier or an unrecognised `createdWith`), so they keep their behaviour.
 */
export function pipelineForMissingFile(createdWith: string | null | undefined): { pipeline: Pipeline; source: 'default' | 'classic' } {
  const release = /^R(\d+)$/.exec(createdWith ?? '')?.[1];
  return release !== undefined && Number(release) >= FIRST_PIPELINE_RELEASE
    ? { pipeline: defaultPipeline, source: 'default' }
    : { pipeline: classicPipeline, source: 'classic' };
}

const same = (a: Pipeline, b: Pipeline): boolean => JSON.stringify(pipelineToDocument(a)) === JSON.stringify(pipelineToDocument(b));

export function pipelineTemplate(pipeline: Pipeline): PipelineTemplate {
  if (same(pipeline, defaultPipeline)) return 'default';
  if (same(pipeline, classicPipeline)) return 'classic';
  return 'custom';
}

export type TransitionKind = 'start' | 'advance' | 'complete' | 'return' | 'back_to_ready';

export interface PipelineTransition {
  kind: TransitionKind;
  /** `ready`, `review` or a stage id. */
  from: string;
  /** `ready`, `review` or a stage id — never `done`. */
  to: string;
  /** Who performs the move; agents never do (FR-023). */
  actor: 'user' | 'system';
  /** Skill, gate and write scope of the target stage (moves into a stage). */
  skill?: string;
  gate?: StageGate;
  writeScope?: StageWriteScope;
}

const into = (s: Stage) => ({ skill: s.skill, gate: s.gate, writeScope: s.writeScope });

/** The moves the board allows for this pipeline: forward moves, corrections from Review and *Back to Ready*. */
export function pipelineTransitions(pipeline: Pipeline): PipelineTransition[] {
  const { stages } = pipeline;
  if (stages.length === 0) return [];
  const result: PipelineTransition[] = [{ kind: 'start', from: 'ready', to: stages[0]!.id, actor: 'user', ...into(stages[0]!) }];
  for (let i = 1; i < stages.length; i++) {
    const next = stages[i]!;
    result.push({ kind: 'advance', from: stages[i - 1]!.id, to: next.id, actor: next.gate === 'human' ? 'user' : 'system', ...into(next) });
  }
  result.push({ kind: 'complete', from: stages[stages.length - 1]!.id, to: 'review', actor: 'system' });
  for (const s of stages) result.push({ kind: 'return', from: 'review', to: s.id, actor: 'user', ...into(s) });
  for (const s of stages) result.push({ kind: 'back_to_ready', from: s.id, to: 'ready', actor: 'user' });
  return result;
}

export interface PipelineIssue {
  /** Field path in the document, e.g. `stages[1].skill`; empty for the whole document. */
  path: string;
  message: string;
}

const STAGE_ID = /^[a-z][a-z0-9]*([-_][a-z0-9]+)*$/;

/**
 * Validates a pipeline against the names of the project's effective stage skills (`implementation` included). An
 * empty result means valid.
 */
export function validatePipeline(pipeline: Pipeline, stageSkillNames: readonly string[]): PipelineIssue[] {
  const issues: PipelineIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  if (pipeline.version !== PIPELINE_VERSION) add('version', `Unsupported pipeline version ${String(pipeline.version)} (expected 1).`);
  const { stages } = pipeline;
  if (stages.length === 0) add('stages', 'A pipeline needs at least one stage.');
  if (stages.length > MAX_PIPELINE_STAGES) add('stages', `A pipeline has at most ${MAX_PIPELINE_STAGES} stages.`);
  const skills = new Set(stageSkillNames);
  const seen = new Set<string>();
  stages.forEach((s, i) => {
    const at = (field: string) => `stages[${i}].${field}`;
    if ((RESERVED_STAGE_IDS as readonly string[]).includes(s.id)) add(at('id'), `Stage id "${s.id}" is reserved for a fixed board column.`);
    else if (!STAGE_ID.test(s.id))
      add(at('id'), `Stage id "${s.id}" must be kebab-case or snake_case (lowercase letters, digits, - or _).`);
    else if (seen.has(s.id)) add(at('id'), `Stage id "${s.id}" is used twice.`);
    seen.add(s.id);
    if (s.name.trim() === '') add(at('name'), `Stage "${s.id}" needs a name.`);
    if (!skills.has(s.skill)) add(at('skill'), `Stage "${s.id}" uses the unknown skill "${s.skill}".`);
    if (!(STAGE_GATES as readonly string[]).includes(s.gate))
      add(at('gate'), `Stage "${s.id}" has the unknown gate "${String(s.gate)}" (human or auto).`);
    else if (i === 0 && s.gate !== 'human')
      add(at('gate'), 'The first stage must have the gate "human": only a person starts work on a story.');
    if (!(STAGE_WRITE_SCOPES as readonly string[]).includes(s.writeScope))
      add(at('writeScope'), `Stage "${s.id}" has the unknown write scope "${String(s.writeScope)}" (none or code).`);
    if (s.maxDurationS !== undefined && !(Number.isInteger(s.maxDurationS) && s.maxDurationS > 0))
      add(at('maxDurationS'), `Stage "${s.id}": maxDurationS must be a positive whole number of seconds.`);
  });
  return issues;
}

/** The `.specforge/pipeline.yaml` document as plain data (key order as written). */
export interface PipelineDocument {
  version: number;
  stages: Array<Record<string, string | number>>;
}

const STAGE_KEYS = ['id', 'name', 'description', 'skill', 'gate', 'writeScope', 'maxDurationS'] as const;
const REQUIRED_TEXT = ['id', 'name', 'skill', 'gate', 'writeScope'] as const;

export function pipelineToDocument(pipeline: Pipeline): PipelineDocument {
  return {
    version: pipeline.version,
    stages: pipeline.stages.map((s) => {
      const doc: Record<string, string | number> = {};
      for (const key of STAGE_KEYS) if (s[key] !== undefined) doc[key] = s[key];
      return doc;
    }),
  };
}

const isMapping = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Maps a parsed YAML document to a pipeline. Structural problems (wrong types, unknown keys) are issues and give no
 * pipeline; the rules are checked separately by `validatePipeline`.
 */
export function pipelineFromDocument(doc: unknown): { pipeline: Pipeline | null; issues: PipelineIssue[] } {
  const issues: PipelineIssue[] = [];
  const add = (path: string, message: string) => issues.push({ path, message });
  if (!isMapping(doc)) return { pipeline: null, issues: [{ path: '', message: 'The pipeline file must be a YAML mapping.' }] };
  for (const key of Object.keys(doc)) if (key !== 'version' && key !== 'stages') add(key, `Unknown key "${key}".`);
  if (!Array.isArray(doc.stages)) {
    add('stages', 'stages must be a list.');
    return { pipeline: null, issues };
  }
  const stages: Stage[] = [];
  doc.stages.forEach((raw: unknown, i) => {
    const at = (field: string) => `stages[${i}]${field ? `.${field}` : ''}`;
    if (!isMapping(raw)) return add(at(''), 'Each stage must be a mapping.');
    for (const key of Object.keys(raw)) if (!(STAGE_KEYS as readonly string[]).includes(key)) add(at(key), `Unknown key "${key}".`);
    for (const key of REQUIRED_TEXT) if (typeof raw[key] !== 'string') add(at(key), `${key} must be a text.`);
    if (raw.description !== undefined && typeof raw.description !== 'string') add(at('description'), 'description must be a text.');
    if (raw.maxDurationS !== undefined && typeof raw.maxDurationS !== 'number') add(at('maxDurationS'), 'maxDurationS must be a number.');
    const stage: Stage = {
      id: raw.id as string,
      name: raw.name as string,
      skill: raw.skill as string,
      gate: raw.gate as StageGate,
      writeScope: raw.writeScope as StageWriteScope,
    };
    if (raw.description !== undefined) stage.description = raw.description as string;
    if (raw.maxDurationS !== undefined) stage.maxDurationS = raw.maxDurationS as number;
    stages.push(stage);
  });
  if (issues.length > 0) return { pipeline: null, issues };
  return { pipeline: { version: doc.version as 1, stages }, issues };
}
