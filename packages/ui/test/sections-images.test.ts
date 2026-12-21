// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-234 (FR-192): section arithmetic over top-level blocks; US-232 AC-4 (FR-191): images resolved through the core.
import { describe, expect, it, vi } from 'vitest';
import { imagePlaceholder, imageView } from '../src/markdown/images.js';
import { insertionIndex, movedOrder, presentHeadings, sectionAt, siblingSection } from '../src/markdown/sections.js';

// # T / p / ## A / p / ### A1 / ## B / p / ## C
const levels = [1, null, 2, null, 3, 2, null, 2];
const texts = ['T', 'intro', 'A', 'a', 'A1', 'B', 'b', 'C'];

describe('US-234 AC-3: sections', () => {
  it('a section runs to the next heading of the same or a higher level', () => {
    expect(sectionAt(levels, 3)).toEqual({ start: 2, end: 5, level: 2 });
    expect(sectionAt(levels, 4)).toEqual({ start: 4, end: 5, level: 3 });
    expect(sectionAt(levels, 1)).toEqual({ start: 0, end: 8, level: 1 });
    expect(sectionAt([null, 2], 0)).toBeNull();
  });

  it('siblings of the same level, none across a parent', () => {
    const b = sectionAt(levels, 6)!;
    expect(siblingSection(levels, b, 'up')).toEqual({ start: 2, end: 5, level: 2 });
    expect(siblingSection(levels, b, 'down')).toEqual({ start: 7, end: 8, level: 2 });
    expect(siblingSection(levels, sectionAt(levels, 7)!, 'down')).toBeNull();
    expect(siblingSection(levels, sectionAt(levels, 2)!, 'up')).toBeNull();
    expect(siblingSection(levels, sectionAt(levels, 4)!, 'up')).toBeNull();
  });

  it('moving swaps the two block ranges', () => {
    const a = sectionAt(levels, 2)!;
    const b = sectionAt(levels, 5)!;
    expect(movedOrder(8, b, a)).toEqual([0, 1, 5, 6, 2, 3, 4, 7]);
    expect(movedOrder(8, a, b)).toEqual([0, 1, 5, 6, 2, 3, 4, 7]);
  });
});

describe('US-234 AC-1/AC-2: insertion position and present headings', () => {
  it('after the nearest preceding present section, else before the next, else at the end', () => {
    expect(insertionIndex(levels, texts, ['A', 'X', 'B'], 'X')).toBe(5);
    expect(insertionIndex(levels, texts, ['X', 'B'], 'X')).toBe(5);
    expect(insertionIndex(levels, texts, ['Y', 'X'], 'X')).toBe(8);
  });

  it('headings are compared trimmed and case-insensitive', () => {
    expect(presentHeadings(levels, texts)).toEqual(new Set(['t', 'a', 'a1', 'b', 'c']));
  });
});

describe('US-232 AC-4: images in the rendered view', () => {
  const node = (src: string, alt = 'Alt') => ({ attrs: { src, alt } }) as never;

  it('shows data URLs directly; external URLs and missing resolvers give the placeholder', () => {
    expect(imageView(node('data:image/png;base64,AA')).dom.querySelector('img')?.getAttribute('src')).toBe('data:image/png;base64,AA');
    expect(imageView(node('https://x.example/a.png'), vi.fn()).dom.textContent).toBe('Image not available: https://x.example/a.png');
    expect(imageView(node('a.png')).dom.textContent).toBe('Image not available: a.png');
    expect(imagePlaceholder('', '').textContent).toBe('Image not available: (no path)');
  });

  it('resolves relative paths through the core; a failure or broken image is the placeholder', async () => {
    const view = imageView(node('../assets/a.png'), async () => 'data:image/png;base64,BB');
    expect(view.dom.textContent).toBe('Loading ../assets/a.png…');
    await vi.waitFor(() => expect(view.dom.querySelector('img')?.alt).toBe('Alt'));
    view.dom.querySelector('img')!.dispatchEvent(new Event('error'));
    expect(view.dom.textContent).toBe('Image not available: ../assets/a.png');

    const failing = imageView(node('b.png'), async () => Promise.reject(new Error('x')));
    await vi.waitFor(() => expect(failing.dom.textContent).toBe('Image not available: b.png'));

    const late = imageView(node('c.png'), async () => 'data:,');
    late.destroy();
    await new Promise((r) => setTimeout(r, 0));
    expect(late.dom.querySelector('img')).toBeNull();
  });
});
