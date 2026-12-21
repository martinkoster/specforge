// SPDX-License-Identifier: Apache-2.0
// Editor tools of the Markdown toolbar (D51, ADR-040): project images (US-232, FR-191), the required sections of a
// document's kind (US-234, FR-192) and element IDs and references (US-235, FR-193). Pure functions; the core wires
// them to the file system and the index.
import type { SkillArtifact } from '../skills/skills.js';

/** Largest image the editor stores or shows (ADR-040 (2)). */
export const ASSET_MAX_BYTES = 10 * 1024 * 1024;

const TYPES: Readonly<Record<string, { label: string; extensions: readonly string[]; magic(bytes: Uint8Array): boolean }>> = {
  'image/png': { label: 'PNG', extensions: ['png'], magic: (b) => starts(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]) },
  'image/jpeg': { label: 'JPEG', extensions: ['jpg', 'jpeg'], magic: (b) => starts(b, [0xff, 0xd8, 0xff]) },
  'image/gif': { label: 'GIF', extensions: ['gif'], magic: (b) => ascii(b, 0, 6) === 'GIF87a' || ascii(b, 0, 6) === 'GIF89a' },
  'image/webp': { label: 'WebP', extensions: ['webp'], magic: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP' },
  'image/svg+xml': {
    label: 'SVG',
    extensions: ['svg'],
    magic: (b) => /^(\uFEFF)?\s*(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(ascii(b, 0, 1024)),
  },
};

function starts(bytes: Uint8Array, prefix: readonly number[]): boolean {
  return prefix.every((value, i) => bytes[i] === value);
}

function ascii(bytes: Uint8Array, from: number, to: number): string {
  return String.fromCharCode(...bytes.subarray(from, Math.min(to, bytes.length)));
}

const extensionOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? '';

/** Why an image cannot be stored (US-232 AC-2), or null. */
export function checkAsset(input: { name: string; mimeType: string; bytes: Uint8Array }): string | null {
  if (input.bytes.length > ASSET_MAX_BYTES) return 'The image is larger than 10 MB.';
  const type = TYPES[input.mimeType];
  if (!type) return 'Only PNG, JPEG, GIF, SVG or WebP images can be added.';
  if (!type.magic(input.bytes)) return `The file is not a ${type.label} image.`;
  return null;
}

/** The image type of a stored file by its extension, confirmed by its bytes (US-232 AC-3); null otherwise. */
export function assetMimeType(path: string, bytes: Uint8Array): string | null {
  const extension = extensionOf(path);
  const entry = Object.entries(TYPES).find(([, t]) => t.extensions.includes(extension));
  return entry && entry[1].magic(bytes) ? entry[0] : null;
}

/** A safe file name for `assets/`: lower case, no separators or dot segments, `-2`, `-3`, … on a clash. */
export function assetFileName(name: string, existing: readonly string[]): string {
  const base = name.split(/[\\/]/).filter((part) => part !== '' && part !== '.' && part !== '..');
  const raw = base.join('-').toLowerCase();
  const extension = extensionOf(raw);
  const stem = (extension ? raw.slice(0, -(extension.length + 1)) : raw).replace(/[^a-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '');
  const safeStem = stem || 'image';
  const suffix = extension ? `.${extension}` : '';
  const taken = new Set(existing.map((e) => e.toLowerCase()));
  let candidate = `${safeStem}${suffix}`;
  for (let n = 2; taken.has(candidate); n++) candidate = `${safeStem}-${n}${suffix}`;
  return candidate;
}

/** `to` relative to the folder of the document `from` (workspace-relative paths with `/`). */
export function relativePath(from: string, to: string): string {
  const fromParts = from.split('/').slice(0, -1);
  const toParts = to.split('/');
  let common = 0;
  while (common < fromParts.length && common < toParts.length - 1 && fromParts[common] === toParts[common]) common++;
  return [...fromParts.slice(common).map(() => '..'), ...toParts.slice(common)].join('/');
}

/** A link of the document `from` as a workspace-relative path; null for absolute paths or paths leaving the workspace. */
export function resolveRelative(from: string, link: string): string | null {
  if (/^([a-z][a-z0-9+.-]*:|\/|\\)/i.test(link)) return null;
  const parts = from.split('/').slice(0, -1);
  for (const part of decodeURI(link.split(/[?#]/)[0]!).split(/[\\/]/)) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (parts.length === 0) return null;
      parts.pop();
    } else parts.push(part);
  }
  return parts.join('/') || null;
}

/** Skill artifact of a document by its front-matter `kind` (as the spec validation maps it). */
const ARTIFACT_OF_KIND: Readonly<Record<string, SkillArtifact>> = {
  intent: 'intent',
  requirements: 'requirements',
  design: 'design',
  epic: 'epics',
  story: 'stories',
  test_concepts: 'test_concepts',
};

export function skillArtifactOfKind(kind: string): SkillArtifact | undefined {
  return ARTIFACT_OF_KIND[kind];
}

/** US-235 AC-1: the highest number of the prefix plus one, padded to the width the existing IDs use (at least 3). */
export function nextElementId(ids: readonly string[], prefix: string): string {
  const pattern = new RegExp(`^${prefix.replace(/[^A-Za-z]/g, '')}-(\\d+)$`);
  let highest = 0;
  let width = 0;
  for (const id of ids) {
    const digits = pattern.exec(id)?.[1];
    if (!digits) continue;
    width = Math.max(width, digits.length);
    highest = Math.max(highest, Number(digits));
  }
  if (width === 0) width = 3;
  return `${prefix}-${String(highest + 1).padStart(width, '0')}`;
}

export interface ElementHit {
  id: string;
  title: string;
  /** The artifact's file name without extension (requirements, use cases, a story file …). */
  kind: string;
  /** US-247: the element type (`fr`, `uc`, `adr`, `decision`, `story` …). */
  type: string;
  path: string;
  /** US-247: line of the element's heading in the file, when known. */
  line: number | null;
}

/** US-235 AC-3: elements whose id or title contain every word of the query; exact and prefix id matches first. */
export function searchElements(
  elements: readonly { id: string; title: string; path: string; type?: string; line?: number | null }[],
  query: string,
  limit: number,
  kinds?: readonly string[],
): ElementHit[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const q = query.trim().toLowerCase();
  const rank = (e: { id: string }) => (e.id.toLowerCase() === q ? 0 : e.id.toLowerCase().startsWith(q) ? 1 : 2);
  return elements
    .filter((e) => !kinds || kinds.includes(e.type ?? ''))
    .filter((e) => {
      const text = `${e.id} ${e.title}`.toLowerCase();
      return words.every((w) => text.includes(w));
    })
    .sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id, 'en', { numeric: true }))
    .slice(0, limit)
    .map((e) => ({
      id: e.id,
      title: e.title,
      kind: e.path.slice(e.path.lastIndexOf('/') + 1).replace(/\.md$/, ''),
      type: e.type ?? 'other',
      path: e.path,
      line: e.line ?? null,
    }));
}
