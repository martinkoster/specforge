// SPDX-License-Identifier: Apache-2.0
// @vitest-environment happy-dom
// US-232 AC-4 (FR-191): the read-only preview resolves relative image paths through the core like the rendered editor;
// an image that cannot be shown is a muted placeholder with its path.
import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanupChecked } from './styled-controls.js';
import { EditorToolsValue, type EditorTools } from '../src/markdown/editor-tools.js';
import { MarkdownPreview } from '../src/specs/MarkdownPreview.js';

afterEach(cleanupChecked);

const tools = (asset: EditorTools['asset']): EditorTools => ({
  sections: vi.fn(),
  nextId: vi.fn(),
  search: vi.fn(),
  addAsset: vi.fn(),
  asset,
});

describe('US-232 AC-4: images in the preview', () => {
  it('resolves a relative path against the document through specs.asset', async () => {
    const asset = vi.fn(async () => 'data:image/png;base64,AA');
    render(
      <EditorToolsValue value={tools(asset)}>
        <MarkdownPreview markdown={'Text\n\n![Login screen](../assets/a.png)\n'} documentPath="spec/04_user_stories/US-1.md" />
      </EditorToolsValue>,
    );
    const img = await screen.findByRole('img', { name: 'Login screen' });
    expect(img.getAttribute('src')).toBe('data:image/png;base64,AA');
    expect(asset).toHaveBeenCalledWith('spec/04_user_stories/US-1.md', '../assets/a.png');
  });

  it('shows the placeholder for unresolvable, external or unknown-document images', async () => {
    render(
      <EditorToolsValue value={tools(async () => null)}>
        <MarkdownPreview markdown={'![A](missing.png)\n\n![B](https://x.example/b.png)\n'} documentPath="spec/r.md" />
        <MarkdownPreview markdown={'![C](c.png)\n'} />
      </EditorToolsValue>,
    );
    await waitFor(() => expect(screen.getByText('Image not available: missing.png')).toBeDefined());
    expect(screen.getByText('Image not available: https://x.example/b.png')).toBeDefined();
    expect(screen.getByText('Image not available: c.png')).toBeDefined();
    expect(screen.queryByRole('img')).toBeNull();
  });
});
