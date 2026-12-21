// SPDX-License-Identifier: Apache-2.0
// Editor tools of the Markdown toolbar on the IPC contract (D51, ADR-040): project images (US-232), required sections
// of a document kind (US-234) and element IDs and references (US-235).
import {
  assetFileName,
  assetMimeType,
  ASSET_MAX_BYTES,
  checkAsset,
  nextElementId,
  relativePath,
  resolveRelative,
  searchElements,
  skillArtifactOfKind,
  type SkillArtifact,
} from '@specforge/application';
import { specLayout } from '@specforge/domain';
import type { ContractHandlers } from '@specforge/ipc-contract';

export interface EditorToolFiles {
  writeBytes(path: string, bytes: Uint8Array): Promise<string>;
  readBytes(path: string): Promise<Uint8Array | undefined>;
  fileNames(folder: string): Promise<string[]>;
  stamp(path: string): Promise<{ size: number } | undefined>;
}

export interface EditorToolDeps {
  files(projectId: string): EditorToolFiles;
  specRoot(projectId: string): string;
  elements(projectId: string): { id: string; path: string; title: string }[];
  requiredSections(projectId: string, artifact: SkillArtifact): Promise<string[]>;
}

/** Sections of the base and project skills are `##` headings (the skill templates' level). */
const SECTION_LEVEL = 2;

export function createEditorToolHandlers(deps: EditorToolDeps): ContractHandlers {
  const assetsFolder = (projectId: string) => `${specLayout(deps.specRoot(projectId)).root}/assets`;
  return {
    'specs.addAsset': async ({ projectId, documentPath, name, bytes, mimeType }) => {
      const problem = checkAsset({ name, mimeType, bytes });
      if (problem) return { ok: false as const, reason: problem };
      const files = deps.files(projectId);
      const folder = assetsFolder(projectId);
      const fileName = assetFileName(name, await files.fileNames(folder));
      const assetPath = `${folder}/${fileName}`;
      await files.writeBytes(assetPath, bytes);
      return { ok: true as const, path: relativePath(documentPath, assetPath), assetPath };
    },
    'specs.asset': async ({ projectId, path, documentPath }) => {
      const target = documentPath === undefined ? resolveRelative('', path) : resolveRelative(documentPath, path);
      if (!target) return { url: null };
      const files = deps.files(projectId);
      try {
        const stamp = await files.stamp(target);
        if (!stamp || stamp.size > ASSET_MAX_BYTES) return { url: null };
        const bytes = await files.readBytes(target);
        const mime = bytes && assetMimeType(target, bytes);
        return { url: mime ? `data:${mime};base64,${Buffer.from(bytes).toString('base64')}` : null };
      } catch {
        return { url: null };
      }
    },
    'skills.sections': async ({ projectId, kind }) => {
      const artifact = skillArtifactOfKind(kind);
      if (!artifact) return { sections: [] };
      return { sections: (await deps.requiredSections(projectId, artifact)).map((heading) => ({ heading, level: SECTION_LEVEL })) };
    },
    'elements.nextId': async ({ projectId, prefix }) => ({
      id: nextElementId(
        deps.elements(projectId).map((e) => e.id),
        prefix,
      ),
    }),
    'elements.search': async ({ projectId, query, limit }) => ({ results: searchElements(deps.elements(projectId), query, limit) }),
  };
}
