// SPDX-License-Identifier: Apache-2.0
// Rendered Markdown preview (US-025): front-matter hidden; raw HTML is not rendered (react-markdown default), so
// artifact content cannot inject markup or scripts into the renderer.
import Markdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';

/** Removes a leading YAML front-matter block. */
export function stripFrontMatter(content: string): string {
  const text = content.replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) return text;
  const end = text.indexOf('\n---', 4);
  if (end < 0) return text;
  const next = text.indexOf('\n', end + 1);
  return next < 0 ? '' : text.slice(next + 1);
}

/** Task-list checkboxes are read-only checklists with a styled class (US-204 AC-3). */
const COMPONENTS: Components = {
  // Task-list checkboxes are read-only here; their name says the state (WCAG 4.1.2, axe `label`).
  input: ({ node: _node, ...props }) => (
    <input {...props} className="md-task-checkbox" aria-label={props.checked ? 'Completed task' : 'Open task'} />
  ),
};

export function MarkdownPreview({ markdown }: { markdown: string }) {
  return (
    <div className="markdown-preview">
      <Markdown remarkPlugins={[remarkGfm]} components={COMPONENTS}>
        {stripFrontMatter(markdown)}
      </Markdown>
    </div>
  );
}
