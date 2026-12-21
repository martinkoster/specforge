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
import { decisionRegister, insertAdr, nextAdrId, specLayout, type DecisionElementRow } from '@specforge/domain';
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
  elements(projectId: string): { id: string; path: string; title: string; type?: string; line?: number | null }[];
  /** US-247: ADRs and intent decisions from the index. */
  decisions?(projectId: string): DecisionElementRow[];
  requiredSections(projectId: string, artifact: SkillArtifact): Promise<string[]>;
  /** US-249: a specification file's text and hash (the editor's conflict check uses the same hash). */
  readArtifact?(projectId: string, path: string): Promise<{ content: string; hash: string }>;
  /** Today as `YYYY-MM-DD` (tests may fix it). */
  today?(): string;
}

/** Sections of the base and project skills are `##` headings (the skill templates' level). */
const SECTION_LEVEL = 2;

export function createEditorToolHandlers(deps: EditorToolDeps): ContractHandlers {
  const assetsFolder = (projectId: string) => `${specLayout(deps.specRoot(projectId)).root}/assets`;
  const register = (projectId: string) => decisionRegister(deps.decisions?.(projectId) ?? []);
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
    'elements.search': async ({ projectId, query, limit, kinds }) => ({
      results: searchElements(deps.elements(projectId), query, limit, kinds),
    }),
    // US-247 (FR-200): one indexed query; the register never reads files.
    'decisions.register': async ({ projectId }) => {
      const entries = register(projectId);
      const files = new Map<string, number>();
      for (const e of entries) if (e.kind === 'adr') files.set(e.path, (files.get(e.path) ?? 0) + 1);
      return {
        entries,
        files: [...files].map(([path, adrCount]) => ({ path, adrCount })),
        nextAdrId: nextAdrId(entries.map((e) => e.id)),
      };
    },
    // US-249 (FR-201): the template inserted into the file's text; nothing is written until the user saves.
    'decisions.newAdr': async ({ projectId, title, path }) => {
      const entries = register(projectId);
      const counts = new Map<string, number>();
      for (const e of entries) if (e.kind === 'adr') counts.set(e.path, (counts.get(e.path) ?? 0) + 1);
      const busiest = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
      const design = specLayout(deps.specRoot(projectId));
      const target = path ?? busiest;
      if (!target) return { ok: false as const, reason: 'No design file with ADRs yet — choose a file.' };
      if (!target.startsWith(`${design.root}/`) || !target.endsWith('.md')) {
        return { ok: false as const, reason: 'ADRs can only be added to Markdown files of the specification.' };
      }
      if (!deps.readArtifact) return { ok: false as const, reason: 'Files cannot be read.' };
      let file: { content: string; hash: string };
      try {
        file = await deps.readArtifact(projectId, target);
      } catch (e) {
        return { ok: false as const, reason: e instanceof Error ? e.message : String(e) };
      }
      const id = nextAdrId(entries.map((e) => e.id));
      const today = deps.today?.() ?? new Date().toISOString().slice(0, 10);
      const inserted = insertAdr(file.content, { id, title: title.trim(), date: today });
      return { ok: true as const, id, path: target, line: inserted.line, text: inserted.text, hash: file.hash };
    },
  };
}
