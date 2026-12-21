// SPDX-License-Identifier: Apache-2.0
// Project services of the formatting toolbar (D51, ADR-040): images (US-232/US-233), required sections (US-234),
// element IDs and references (US-235). Provided once for the open project; editors without a provider (tests, no
// project) show those tools disabled with the reason.
import { createContext, useContext, useMemo, type ReactNode } from 'react';
import type { CoreSession } from '../core/core-session.js';

export interface ElementHit {
  id: string;
  title: string;
  kind: string;
  path: string;
}

export type AddAssetResult = { ok: true; path: string; assetPath: string } | { ok: false; reason: string };

export interface EditorTools {
  sections(kind: string): Promise<{ heading: string; level: number }[]>;
  nextId(prefix: string): Promise<string>;
  search(query: string, limit?: number): Promise<ElementHit[]>;
  addAsset(input: { documentPath: string; name: string; bytes: Uint8Array; mimeType: string }): Promise<AddAssetResult>;
  /** A displayable URL for an image link of a document (data URL), or null. */
  asset(documentPath: string, src: string): Promise<string | null>;
}

const EditorToolsContext = createContext<EditorTools | null>(null);

export function useEditorTools(): EditorTools | null {
  return useContext(EditorToolsContext);
}

export function EditorToolsProvider({
  session,
  projectId,
  children,
}: {
  session: CoreSession;
  projectId: string | null;
  children: ReactNode;
}) {
  const tools = useMemo<EditorTools | null>(() => {
    if (!projectId) return null;
    const client = () => session.client();
    return {
      sections: async (kind) => (await client().query('skills.sections', { projectId, kind })).sections,
      nextId: async (prefix) => (await client().query('elements.nextId', { projectId, prefix })).id,
      search: async (query, limit = 10) => (await client().query('elements.search', { projectId, query, limit })).results,
      addAsset: (input) => client().command('specs.addAsset', { projectId, ...input }),
      asset: async (documentPath, src) => (await client().query('specs.asset', { projectId, path: src, documentPath })).url,
    };
  }, [session, projectId]);
  return <EditorToolsContext.Provider value={tools}>{children}</EditorToolsContext.Provider>;
}

/** For tests and the gallery: a fixed tools object. */
export function EditorToolsValue({ value, children }: { value: EditorTools | null; children: ReactNode }) {
  return <EditorToolsContext.Provider value={value}>{children}</EditorToolsContext.Provider>;
}
