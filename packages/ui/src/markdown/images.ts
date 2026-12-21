// SPDX-License-Identifier: Apache-2.0
// Images in the rendered editor (US-232 AC-4, FR-191, ADR-040 (2)): the renderer may only show `data:` and same-origin
// images (CSP unchanged), so a relative path is resolved through the core (`specs.asset` → data URL); an image that
// cannot be shown is a muted placeholder with its path.
import { Plugin } from '@milkdown/prose/state';
import type { Node } from '@milkdown/prose/model';

/** A muted placeholder naming the image path (also the fallback while nothing resolves it). */
export function imagePlaceholder(src: string, alt: string): HTMLElement {
  const placeholder = document.createElement('span');
  placeholder.className = 'image-placeholder';
  placeholder.textContent = `Image not available: ${src || alt || '(no path)'}`;
  return placeholder;
}

/** Shows an image node; `resolve` turns its `src` into a displayable URL (null → placeholder). */
export function imageView(node: Node, resolve?: (src: string) => Promise<string | null>): { dom: HTMLElement; destroy(): void } {
  const dom = document.createElement('span');
  dom.className = 'rendered-image';
  const src = String(node.attrs.src ?? '');
  const alt = String(node.attrs.alt ?? '');
  let alive = true;
  const show = (url: string | null) => {
    if (!alive) return;
    if (!url) {
      dom.replaceChildren(imagePlaceholder(src, alt));
      return;
    }
    const img = document.createElement('img');
    img.src = url;
    img.alt = alt;
    img.addEventListener('error', () => dom.replaceChildren(imagePlaceholder(src, alt)));
    dom.replaceChildren(img);
  };
  if (src.startsWith('data:')) show(src);
  else if (!resolve || /^[a-z][a-z0-9+.-]*:/i.test(src)) show(null);
  else {
    dom.replaceChildren(imagePlaceholder(src, alt));
    dom.firstElementChild!.textContent = `Loading ${src}…`;
    void resolve(src).then(show, () => show(null));
  }
  return {
    dom,
    destroy: () => {
      alive = false;
    },
  };
}

export function imagePlugin(resolve?: (src: string) => Promise<string | null>): Plugin {
  return new Plugin({ props: { nodeViews: { image: (node) => imageView(node, resolve) } } });
}
