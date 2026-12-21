// SPDX-License-Identifier: Apache-2.0
// D51 editor tools in the application layer (ADR-040): US-232 project images, US-234 required sections of a document's
// kind, US-235 next element ID and element search.
import { describe, expect, it } from 'vitest';
import {
  ASSET_MAX_BYTES,
  assetFileName,
  assetMimeType,
  checkAsset,
  nextElementId,
  relativePath,
  resolveRelative,
  searchElements,
  skillArtifactOfKind,
} from '../src/specs/editor-tools.js';

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0]);
const GIF = new TextEncoder().encode('GIF89a....');
const WEBP = new Uint8Array([...new TextEncoder().encode('RIFF'), 0, 0, 0, 0, ...new TextEncoder().encode('WEBP')]);
const SVG = new TextEncoder().encode('<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg"></svg>');

describe('US-235 AC-1: next element ID', () => {
  it('takes the highest number of the prefix plus one, deprecated included, padded like the existing IDs', () => {
    expect(nextElementId(['FR-001', 'FR-188', 'NFR-043', 'FR-010'], 'FR')).toBe('FR-189');
    expect(nextElementId(['FR-001', 'FR-003'], 'FR')).toBe('FR-004');
    expect(nextElementId(['UC-1', 'UC-2'], 'UC')).toBe('UC-3');
    expect(nextElementId([], 'ADR')).toBe('ADR-001');
    expect(nextElementId(['US-099'], 'US')).toBe('US-100');
  });
});

describe('US-235 AC-3: element search', () => {
  const elements = [
    { id: 'FR-001', title: 'Create a project', path: 'spec/02_requirements/functional_requirements.md' },
    { id: 'FR-189', title: 'Formatting toolbar', path: 'spec/02_requirements/functional_requirements.md' },
    { id: 'UC-062', title: 'Edit a document rendered', path: 'spec/03_design/functional_design/use_cases.md' },
  ];

  it('finds elements by id or title words, exact ids first, limited', () => {
    expect(searchElements(elements, 'fr-189', 10).map((e) => e.id)).toEqual(['FR-189']);
    expect(searchElements(elements, 'toolbar', 10).map((e) => e.id)).toEqual(['FR-189']);
    expect(searchElements(elements, 'fr', 1).map((e) => e.id)).toEqual(['FR-001']);
    expect(searchElements(elements, 'edit document', 10)).toEqual([
      { id: 'UC-062', title: 'Edit a document rendered', kind: 'use_cases', type: 'other', path: elements[2]!.path, line: null },
    ]);
    expect(searchElements(elements, '  ', 10)).toEqual([]);
  });
});

describe('US-234 AC-1: the skill of a document kind', () => {
  it('maps front-matter kinds to skill artifacts; unknown kinds have none', () => {
    expect(skillArtifactOfKind('story')).toBe('stories');
    expect(skillArtifactOfKind('requirements')).toBe('requirements');
    expect(skillArtifactOfKind('skill')).toBeUndefined();
  });
});

describe('US-232 AC-1/AC-2: images', () => {
  it('sanitises names and adds -2, -3 on a clash', () => {
    expect(assetFileName('Flow diagram.PNG', [])).toBe('flow-diagram.png');
    expect(assetFileName('../../etc/passwd.png', [])).toBe('etc-passwd.png');
    expect(assetFileName('a\\b/c.png', [])).toBe('a-b-c.png');
    expect(assetFileName('flow.png', ['flow.png', 'flow-2.png'])).toBe('flow-3.png');
    expect(assetFileName('..png', [])).toBe('image.png');
  });

  it('accepts PNG, JPEG, GIF, SVG and WebP whose bytes match the type', () => {
    expect(checkAsset({ name: 'a.png', mimeType: 'image/png', bytes: PNG })).toBeNull();
    expect(checkAsset({ name: 'a.jpg', mimeType: 'image/jpeg', bytes: JPEG })).toBeNull();
    expect(checkAsset({ name: 'a.gif', mimeType: 'image/gif', bytes: GIF })).toBeNull();
    expect(checkAsset({ name: 'a.webp', mimeType: 'image/webp', bytes: WEBP })).toBeNull();
    expect(checkAsset({ name: 'a.svg', mimeType: 'image/svg+xml', bytes: SVG })).toBeNull();
  });

  it('refuses more than 10 MB, other types and mismatching bytes with a reason', () => {
    expect(checkAsset({ name: 'a.png', mimeType: 'image/png', bytes: new Uint8Array(ASSET_MAX_BYTES + 1) })).toMatch(/larger than 10 MB/);
    expect(checkAsset({ name: 'a.bmp', mimeType: 'image/bmp', bytes: PNG })).toMatch(/PNG, JPEG, GIF, SVG or WebP/);
    expect(checkAsset({ name: 'a.png', mimeType: 'image/png', bytes: JPEG })).toMatch(/not a PNG image/);
    expect(checkAsset({ name: 'a.svg', mimeType: 'image/svg+xml', bytes: PNG })).toMatch(/not a SVG image/);
  });

  it('paths relative to the document and back; MIME type from the extension and the bytes', () => {
    expect(relativePath('spec/04_user_stories/US-001.md', 'spec/assets/flow.png')).toBe('../assets/flow.png');
    expect(relativePath('spec/intent.md', 'spec/assets/flow.png')).toBe('assets/flow.png');
    expect(resolveRelative('spec/04_user_stories/US-001.md', '../assets/flow.png')).toBe('spec/assets/flow.png');
    expect(resolveRelative('spec/a.md', '../../outside.png')).toBeNull();
    expect(resolveRelative('spec/a.md', '/etc/x.png')).toBeNull();
    expect(resolveRelative('spec/a.md', 'C:/x.png')).toBeNull();
    expect(assetMimeType('spec/assets/flow.png', PNG)).toBe('image/png');
    expect(assetMimeType('spec/assets/flow.png', JPEG)).toBeNull();
    expect(assetMimeType('spec/assets/notes.md', PNG)).toBeNull();
  });
});
