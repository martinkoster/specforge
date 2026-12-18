// SPDX-License-Identifier: Apache-2.0
// PipelineService (US-165, service_design.md, ADR-032): reads and validates `.specforge/pipeline.yaml` on open and on
// watcher changes, caches it in `project_pipeline` with the last valid pipeline, saves it with optimistic concurrency
// and applies the templates. An invalid file keeps the last valid pipeline in force and blocks new stage starts (FR-137);
// without a file the project's `createdWith` chooses the Default or Classic pipeline (D40).
import { createHash, randomUUID } from 'node:crypto';
import {
  inFlightConflicts,
  pipelineForMissingFile,
  pipelineFromDocument,
  pipelineTemplate,
  validatePipeline,
  classicPipeline,
  defaultPipeline,
  type Pipeline,
  type PipelineIssue,
  type PipelineTemplate,
  type Stage,
} from '@specforge/domain';
import { ArtifactConflictError } from '../specs/artifact-service.js';
import { parsePipelineYaml, serializePipelineYaml } from './pipeline-yaml.js';

/** Workspace-relative path of the project pipeline (data model §1.8). */
export const PIPELINE_PATH = '.specforge/pipeline.yaml';

export type PipelineSource = 'file' | 'default' | 'classic';

/** Cached pipeline of a project (`project_pipeline`, data model §2.7). */
export interface ProjectPipelineRecord {
  projectId: string;
  source: PipelineSource;
  /** SHA-256 of the file content; without a file, of the template's YAML. */
  hash: string;
  /** The pipeline as read (null when the file could not be mapped). */
  pipeline: Pipeline | null;
  valid: boolean;
  issues: PipelineIssue[];
  /** The pipeline in force (the file's while it is valid). */
  lastValid: Pipeline;
  lastValidHash: string;
  updatedAt: string;
}

/** A story's journey from leaving *Ready* to *Review* or back to *Ready* (`pipeline_pass`, US-166, ADR-032). */
export interface PipelinePass {
  id: string;
  projectId: string;
  storyId: string;
  /** Hash of the pipeline in force when the pass started. */
  pipelineHash: string;
  /** The pinned stage list (FR-145). */
  stages: { id: string; name: string }[];
  startedAt: string;
  endedAt: string | null;
  outcome: PassOutcome | null;
}

export type PassOutcome = 'review' | 'ready' | 'cancelled';

export interface PipelineStore {
  get(projectId: string): ProjectPipelineRecord | undefined;
  put(record: ProjectPipelineRecord): void;
  createPass(pass: PipelinePass): void;
  /** The story's pass that has not ended (at most one). */
  openPass(projectId: string, storyId: string): PipelinePass | undefined;
  pass(passId: string): PipelinePass | undefined;
  endPass(passId: string, outcome: PassOutcome, at: string): void;
  /** The story's latest pass (open or ended). */
  lastPass(projectId: string, storyId: string): PipelinePass | undefined;
  /** Opens an ended pass again (US-170: a correction continues the pass that reached Review). */
  reopenPass(passId: string): void;
  /** US-172: the project's open passes (stories between Ready and Review). */
  openPasses(projectId: string): PipelinePass[];
}

export interface PipelineFiles {
  read(path: string): Promise<{ content: string; hash: string } | undefined>;
  /** `expectedHash` null: the file must not exist; a mismatch throws ArtifactConflictError. */
  writeAtomic(path: string, content: string, options: { expectedHash: string | null }): Promise<string>;
}

export interface PipelineServiceDeps {
  files(projectId: string): PipelineFiles;
  store: PipelineStore;
  /** `createdWith` of the project's `.specforge/project.yaml`. */
  createdWith(projectId: string): Promise<string | undefined>;
  /** Names of the project's effective stage skills (`implementation` included). */
  stageSkillNames(projectId: string): Promise<readonly string[]>;
  now(): string;
  /** The cached pipeline changed through a save (the watcher ignores SpecForge's own writes). */
  onChanged?(projectId: string): void;
  /** Ids of new pipeline passes. */
  newId?(): string;
}

/** What `pipeline.get` shows. */
export interface PipelineView {
  pipeline: Pipeline | null;
  source: PipelineSource;
  /** Hash of the file for `pipeline.save` (null: there is no file). */
  hash: string | null;
  valid: boolean;
  issues: PipelineIssue[];
  /** The pipeline in force. */
  lastValid: Pipeline;
  template: PipelineTemplate;
  /** Why new stage starts are blocked (invalid file), or null. */
  startBlock: string | null;
}

export type PipelineSaveResult =
  | { ok: true; hash: string; view: PipelineView }
  | { ok: false; kind: 'invalid'; issues: PipelineIssue[] }
  | { ok: false; kind: 'conflict'; message: string }
  /** US-172 (FR-145): stories in flight hold stages the change would remove or reorder, or the template would switch. */
  | { ok: false; kind: 'in_flight'; message: string; stories: InFlightStory[] };

/** A story in flight blocking a pipeline change, with the stage names of its pass. */
export interface InFlightStory {
  storyId: string;
  removed: string[];
  reordered: string[];
}

const names = (list: readonly string[]) => (list.length === 1 ? list[0]! : `${list.slice(0, -1).join(', ')} and ${list.at(-1)!}`);

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');
const TEMPLATES = { default: defaultPipeline, classic: classicPipeline } as const;

function startBlock(issues: readonly PipelineIssue[]): string {
  const count = issues.length === 1 ? '1 problem' : `${issues.length} problems`;
  const first = issues[0] ? ` ${issues[0].path ? `${issues[0].path}: ` : ''}${issues[0].message}` : '';
  return `${PIPELINE_PATH} has ${count}, so new stage starts are blocked until it is fixed; running stages continue.${first}`;
}

export class PipelineService {
  constructor(private readonly deps: PipelineServiceDeps) {}

  /** US-165 AC-4: the current pipeline, re-read from the file. */
  async get(projectId: string): Promise<PipelineView> {
    return (await this.refresh(projectId)).view;
  }

  /** US-165 AC-1: reads and validates the file (open, watcher change); `changed` when the cache changed. */
  async refresh(projectId: string): Promise<{ view: PipelineView; changed: boolean }> {
    const previous = this.deps.store.get(projectId);
    const file = await this.deps.files(projectId).read(PIPELINE_PATH);
    const fallback = async () => {
      const { pipeline, source } = pipelineForMissingFile(await this.deps.createdWith(projectId));
      return { pipeline, source, hash: sha256(serializePipelineYaml(pipeline)) };
    };
    let record: Omit<ProjectPipelineRecord, 'updatedAt'>;
    if (!file) {
      const { pipeline, source, hash } = await fallback();
      record = { projectId, source, hash, pipeline, valid: true, issues: [], lastValid: pipeline, lastValidHash: hash };
    } else {
      const parsed = parsePipelineYaml(file.content);
      const issues = parsed.pipeline
        ? [...parsed.issues, ...validatePipeline(parsed.pipeline, await this.deps.stageSkillNames(projectId))]
        : parsed.issues;
      const valid = parsed.pipeline !== null && issues.length === 0;
      // The last valid pipeline stays in force; without one, the project's template does (FR-137).
      const kept = valid ? undefined : previous ? { pipeline: previous.lastValid, hash: previous.lastValidHash } : await fallback();
      record = {
        projectId,
        source: 'file',
        hash: file.hash,
        pipeline: parsed.pipeline,
        valid,
        issues,
        lastValid: kept ? kept.pipeline : parsed.pipeline!,
        lastValidHash: kept ? kept.hash : file.hash,
      };
    }
    const changed =
      !previous ||
      previous.source !== record.source ||
      previous.hash !== record.hash ||
      previous.valid !== record.valid ||
      previous.lastValidHash !== record.lastValidHash ||
      JSON.stringify(previous.issues) !== JSON.stringify(record.issues);
    if (changed) this.deps.store.put({ ...record, updatedAt: this.deps.now() });
    return {
      changed,
      view: {
        pipeline: record.pipeline,
        source: record.source,
        hash: file?.hash ?? null,
        valid: record.valid,
        issues: record.issues,
        lastValid: record.lastValid,
        template: pipelineTemplate(record.lastValid),
        startBlock: record.valid ? null : startBlock(record.issues),
      },
    };
  }

  /** The pipeline in force (the last valid one). */
  async effective(projectId: string): Promise<Pipeline> {
    // US-168 AC-5: the cache is refreshed on open, save, watcher and skill changes; stage lookups (per board card, per
    // stage command) read it instead of reading and validating the file again.
    return this.deps.store.get(projectId)?.lastValid ?? (await this.get(projectId)).lastValid;
  }

  /** US-165 AC-3: why new stage starts are blocked, or null. */
  async startBlock(projectId: string): Promise<string | null> {
    return (await this.get(projectId)).startBlock;
  }

  /** US-165 AC-4: issues of an edited pipeline (structure and rules); nothing is written. */
  async validate(projectId: string, input: unknown): Promise<PipelineIssue[]> {
    const mapped = pipelineFromDocument(input);
    if (!mapped.pipeline) return mapped.issues;
    return validatePipeline(mapped.pipeline, await this.deps.stageSkillNames(projectId));
  }

  /**
   * US-174 AC-1/AC-2: the file diff of a save or a template — the current `.specforge/pipeline.yaml` (null: no file) and
   * the YAML that would be written. Nothing is written.
   */
  async preview(
    projectId: string,
    input: { pipeline: unknown } | { template: 'default' | 'classic' },
  ): Promise<{ path: string; before: string | null; after: string }> {
    const next = 'template' in input ? TEMPLATES[input.template] : pipelineFromDocument(input.pipeline).pipeline;
    if (!next) throw new Error('This pipeline cannot be previewed: it does not have the structure of a pipeline.');
    const file = await this.deps.files(projectId).read(PIPELINE_PATH);
    return { path: PIPELINE_PATH, before: file?.content ?? null, after: serializePipelineYaml(next) };
  }

  /** US-165 AC-4: writes a valid pipeline if the file still has `expectedHash` (null: no file). */
  async save(projectId: string, input: unknown, expectedHash: string | null): Promise<PipelineSaveResult> {
    const issues = await this.validate(projectId, input);
    if (issues.length > 0) return { ok: false, kind: 'invalid', issues };
    const pipeline = pipelineFromDocument(input).pipeline!;
    // US-172 AC-1: stories in flight keep their pinned stages; the change may not remove or reorder them.
    const blocked = this.inFlight(projectId, pipeline);
    if (blocked.length > 0) {
      const list = blocked
        .map(
          (b) =>
            `${b.storyId} (${[b.removed.length ? `removes ${names(b.removed)}` : '', b.reordered.length ? `moves ${names(b.reordered)}` : ''].filter(Boolean).join(', ')})`,
        )
        .join(', ');
      return {
        ok: false,
        kind: 'in_flight',
        message: `Stories in flight use these stages: ${list}. They keep their stage list until they reach Review or go back to Ready; save again then.`,
        stories: blocked,
      };
    }
    let hash: string;
    try {
      hash = await this.deps.files(projectId).writeAtomic(PIPELINE_PATH, serializePipelineYaml(pipeline), { expectedHash });
    } catch (e) {
      if (e instanceof ArtifactConflictError) return { ok: false, kind: 'conflict', message: e.message };
      throw e;
    }
    const { view, changed } = await this.refresh(projectId);
    if (changed) this.deps.onChanged?.(projectId);
    return { ok: true, hash, view };
  }

  /** US-166 AC-2: pins the stage list of the pipeline in force for the story leaving *Ready*. */
  async startPass(projectId: string, storyId: string): Promise<PipelinePass> {
    const view = await this.get(projectId);
    const pass: PipelinePass = {
      id: this.deps.newId?.() ?? randomUUID(),
      projectId,
      storyId,
      pipelineHash: this.deps.store.get(projectId)?.lastValidHash ?? '',
      stages: view.lastValid.stages.map((s) => ({ id: s.id, name: s.name })),
      startedAt: this.deps.now(),
      endedAt: null,
      outcome: null,
    };
    this.deps.store.createPass(pass);
    return pass;
  }

  openPass(projectId: string, storyId: string): PipelinePass | undefined {
    return this.deps.store.openPass(projectId, storyId);
  }

  /** Ends the story's open pass (Review, back to Ready); nothing happens without one. */
  endPass(projectId: string, storyId: string, outcome: PassOutcome): void {
    const pass = this.deps.store.openPass(projectId, storyId);
    if (pass) this.deps.store.endPass(pass.id, outcome, this.deps.now());
  }

  /** The story's latest pass if it ended in Review (and the story has not started a new one). */
  reviewPass(projectId: string, storyId: string): PipelinePass | undefined {
    const last = this.deps.store.lastPass(projectId, storyId);
    return last?.outcome === 'review' ? last : undefined;
  }

  /** US-170 AC-2: a correction continues the pass that reached Review, with its pinned stages; undefined without one. */
  reopenPass(projectId: string, storyId: string): PipelinePass | undefined {
    const pass = this.reviewPass(projectId, storyId);
    if (!pass) return undefined;
    this.deps.store.reopenPass(pass.id);
    return { ...pass, endedAt: null, outcome: null };
  }

  /** The open pass and the stage's 1-based position in its pinned list (scheduler, synchronous). */
  stageRun(projectId: string, storyId: string, stageId: string): { passId: string; seq: number } | undefined {
    const pass = this.deps.store.openPass(projectId, storyId);
    const index = pass?.stages.findIndex((s) => s.id === stageId) ?? -1;
    return pass && index >= 0 ? { passId: pass.id, seq: index + 1 } : undefined;
  }

  /**
   * The story's stages for stage commands: the pinned ids and order of its open pass with the current names and
   * settings (ADR-032 §4); a pinned stage the pipeline no longer has keeps its name with the implementation defaults.
   * Without a pass, the pipeline in force.
   */
  async passStages(projectId: string, storyId: string): Promise<Stage[]> {
    const current = (await this.effective(projectId)).stages;
    // A story in Review keeps the stages of the pass that brought it there (US-170: corrections return to them).
    const pass = this.deps.store.openPass(projectId, storyId) ?? this.reviewPass(projectId, storyId);
    if (!pass) return current;
    return pass.stages.map(
      (p) => current.find((s) => s.id === p.id) ?? { id: p.id, name: p.name, skill: 'implementation', gate: 'human', writeScope: 'code' },
    );
  }

  /** US-166: skill, gate, write scope and maximum duration of a stage, read when its run launches. */
  async stageSettings(projectId: string, stageId: string): Promise<Stage | undefined> {
    return (await this.effective(projectId)).stages.find((s) => s.id === stageId);
  }

  /** US-165 AC-4: writes the Default or Classic pipeline. */
  async applyTemplate(projectId: string, template: 'default' | 'classic', expectedHash: string | null): Promise<PipelineSaveResult> {
    // US-172 AC-3: no template switch while any story is between Ready and Review.
    const open = this.deps.store.openPasses(projectId);
    if (open.length > 0 && pipelineTemplate(await this.effective(projectId)) !== template) {
      const ids = open.map((p) => p.storyId).sort();
      return {
        ok: false,
        kind: 'in_flight',
        message: `The template cannot be switched while stories are between Ready and Review: ${ids.join(', ')}. Wait until they reach Review or move them back to Ready.`,
        stories: ids.map((storyId) => ({ storyId, removed: [], reordered: [] })),
      };
    }
    return this.save(projectId, TEMPLATES[template], expectedHash);
  }

  /** US-172 AC-1: the open passes whose pinned stages `next` removes or reorders, with the pinned stage names. */
  private inFlight(projectId: string, next: Pipeline): InFlightStory[] {
    const passes = this.deps.store.openPasses(projectId).sort((a, b) => a.storyId.localeCompare(b.storyId));
    const pinned = new Map(passes.map((p) => [p.storyId, new Map(p.stages.map((s) => [s.id, s.name]))]));
    return inFlightConflicts(
      next,
      passes.map((p) => ({ storyId: p.storyId, stageIds: p.stages.map((s) => s.id) })),
    ).map((c) => {
      const name = (id: string) => pinned.get(c.storyId)?.get(id) ?? id;
      return { storyId: c.storyId, removed: c.removed.map(name), reordered: c.reordered.map(name) };
    });
  }
}
