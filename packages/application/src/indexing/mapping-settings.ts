// SPDX-License-Identifier: Apache-2.0
// Specification mapping in the settings (US-182, FR-154–FR-156): read, save and reset `.specforge/mapping.yaml`.
// Saving re-indexes the project (every file is parsed again with the new mapping, US-177 AC-4).
import { STANDARD_MAPPING, mappingFromDocument, type MappingIssue, type SpecMapping } from '@specforge/domain';
import { ArtifactConflictError } from '../specs/artifact-service.js';
import { MAPPING_PATH, parseMappingYaml, serializeMappingYaml } from './mapping-yaml.js';

export interface MappingView {
  /** The mapping in the file (null: no file — front matter only — or an invalid file). */
  mapping: SpecMapping | null;
  source: 'file' | 'none';
  hash: string | null;
  valid: boolean;
  issues: MappingIssue[];
  /** SpecForge's own layout: the starting point of a new mapping and of *Reset*. */
  standard: SpecMapping;
}

export type MappingSaveResult =
  | { ok: true; hash: string | null }
  | { ok: false; kind: 'invalid'; issues: MappingIssue[] }
  | { ok: false; kind: 'conflict'; message: string };

export interface MappingSettingsDeps {
  files(projectId: string): {
    read(path: string): Promise<{ content: string; hash: string } | undefined>;
    writeAtomic(path: string, content: string, options: { expectedHash: string | null }): Promise<string>;
    remove(path: string): Promise<void>;
  };
  /** Indexes the whole project again with the mapping now on disk. */
  reindexAll(projectId: string): Promise<unknown>;
  /** → event `mapping.changed`. */
  onChanged?(projectId: string): void;
}

const CONFLICT = 'The mapping file was changed meanwhile. Reload it and apply your edits again.';

export class MappingSettingsService {
  constructor(private readonly deps: MappingSettingsDeps) {}

  async get(projectId: string): Promise<MappingView> {
    const file = await this.deps.files(projectId).read(MAPPING_PATH);
    if (!file) return { mapping: null, source: 'none', hash: null, valid: true, issues: [], standard: STANDARD_MAPPING };
    const { mapping, issues } = parseMappingYaml(file.content);
    const valid = mapping !== null && issues.length === 0;
    return { mapping: valid ? mapping : null, source: 'file', hash: file.hash, valid, issues, standard: STANDARD_MAPPING };
  }

  /** AC-3: writes the draft when it is valid and the file is still the one the user edited. */
  async save(projectId: string, input: unknown, expectedHash: string | null): Promise<MappingSaveResult> {
    const { mapping, issues } = mappingFromDocument(input);
    if (!mapping || issues.length > 0) return { ok: false, kind: 'invalid', issues };
    let hash: string;
    try {
      hash = await this.deps.files(projectId).writeAtomic(MAPPING_PATH, serializeMappingYaml(mapping), { expectedHash });
    } catch (e) {
      if (e instanceof ArtifactConflictError) return { ok: false, kind: 'conflict', message: CONFLICT };
      throw e;
    }
    await this.changed(projectId);
    return { ok: true, hash };
  }

  /** AC-4: *Reset to standard layout* — removes the file; files are read by their front matter again. */
  async reset(projectId: string, expectedHash: string | null): Promise<MappingSaveResult> {
    const files = this.deps.files(projectId);
    const file = await files.read(MAPPING_PATH);
    if (!file) return { ok: true, hash: null };
    if (file.hash !== expectedHash) return { ok: false, kind: 'conflict', message: CONFLICT };
    await files.remove(MAPPING_PATH);
    await this.changed(projectId);
    return { ok: true, hash: null };
  }

  private async changed(projectId: string): Promise<void> {
    await this.deps.reindexAll(projectId);
    this.deps.onChanged?.(projectId);
  }
}
