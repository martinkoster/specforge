// SPDX-License-Identifier: Apache-2.0
// Rendered Markdown preview (US-025): front-matter hidden; raw HTML is not rendered (react-markdown default), so
// artifact content cannot inject markup or scripts into the renderer.
import { useEffect, useMemo, useState } from 'react';
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useEditorTools } from '../markdown/editor-tools.js';

/** Removes a leading YAML front-matter block. */
export function stripFrontMatter(content: string): string {
  const text = content.replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) return text;
  const end = text.indexOf('\n---', 4);
  if (end < 0) return text;
  const next = text.indexOf('\n', end + 1);
  return next < 0 ? '' : text.slice(next + 1);
}

/**
 * US-232 AC-4: a relative image path is resolved against the document through the core (`specs.asset` → `data:` URL,
 * CSP unchanged); anything else is a muted placeholder with its path, as in the rendered editor.
 */
function PreviewImage({ src, alt, documentPath }: { src: string; alt: string; documentPath: string | null }) {
  const tools = useEditorTools();
  const [url, setUrl] = useState<string | null>(null);
  const resolvable = !!tools && !!documentPath && !!src && !/^[a-z][a-z0-9+.-]*:/i.test(src);
  useEffect(() => {
    let current = true;
    setUrl(null);
    if (resolvable)
      void tools.asset(documentPath, src).then(
        (u) => current && setUrl(u),
        () => undefined,
      );
    return () => {
      current = false;
    };
  }, [tools, documentPath, src, resolvable]);
  if (url) return <img src={url} alt={alt} />;
  return <span className="image-placeholder">{`Image not available: ${src || alt || '(no path)'}`}</span>;
}

/** Task-list checkboxes are read-only checklists with a styled class (US-204 AC-3); images go through the core. */
function components(documentPath: string | null): Components {
  return {
    // Task-list checkboxes are read-only here; their name says the state (WCAG 4.1.2, axe `label`).
    input: ({ node: _node, ...props }) => (
      <input {...props} className="md-task-checkbox" aria-label={props.checked ? 'Completed task' : 'Open task'} />
    ),
    img: ({ src, alt }) => <PreviewImage src={typeof src === 'string' ? src : ''} alt={alt ?? ''} documentPath={documentPath} />,
  };
}

/** `documentPath`: the workspace-relative path of the document, against which relative image paths are resolved. */
export function MarkdownPreview({ markdown, documentPath = null }: { markdown: string; documentPath?: string | null }) {
  const parts = useMemo(() => components(documentPath), [documentPath]);
  return (
    <div className="markdown-preview">
      <Markdown remarkPlugins={[remarkGfm]} components={parts}>
        {stripFrontMatter(markdown)}
      </Markdown>
    </div>
  );
}
