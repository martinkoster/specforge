// SPDX-License-Identifier: Apache-2.0
// Built-in permission denies, evaluated before any rule (ADR-013, FR-089, FR-116).
import { specLayout } from '../project/spec-layout.js';

export interface PermissionContext {
  runKind: string;
  toolName: string;
  input: Record<string, unknown>;
  /** Workspace-relative POSIX paths the tool writes (file tools); empty for other tools. */
  writes: readonly string[];
  /** Non-git mode: all runs share the main working copy. */
  nonGit: boolean;
  /** An implementation run is active in the shared working copy (non-git mode). */
  implementationActive: boolean;
  /** Specification runs: the only workspace folder (POSIX, relative) the run may write (ADR-014). */
  writeScope?: string;
  /** Read-only runs (quality checks, clarification questions): no writes and no shell commands. */
  readOnly?: boolean;
  /** Written paths that do not exist yet (new story files may start in Backlog, US-036). */
  newFiles?: readonly string[];
  /** The project's specification root (US-078, ADR-024); default `spec`. */
  specRoot?: string;
  /** Write scope of a pipeline stage run (US-166, ADR-033): `none` = read-only stage, `code` = implementation rules. */
  stageWriteScope?: 'none' | 'code';
}

export const FILE_WRITE_TOOLS: ReadonlySet<string> = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
export const SHELL_TOOLS: ReadonlySet<string> = new Set(['Bash', 'PowerShell']);
/** The only tools a stage with write scope `none` may use (ADR-033); the question tool goes to the QuestionBroker. */
export const READ_ONLY_STAGE_TOOLS: ReadonlySet<string> = new Set(['Read', 'Glob', 'Grep', 'LS', 'AskUserQuestion']);
const IMPLEMENTATION_KINDS = new Set(['implement', 'correct']);
const SETTINGS_FOLDER = '.specforge';
const STATUS_LINE = /^\s*status\s*:/m;
const STATUS_VALUES = /^\s*status\s*:\s*['"]?([\w-]+)/gm;

/** Text a file tool would write (Write content, Edit/MultiEdit new strings). */
function writtenText(input: Record<string, unknown>): string {
  const parts: unknown[] = [input.content, input.new_string, input.new_source];
  if (Array.isArray(input.edits)) for (const edit of input.edits) parts.push((edit as { new_string?: unknown } | null)?.new_string);
  return parts.filter((p): p is string => typeof p === 'string').join('\n');
}

/** Returns the reason a request is denied regardless of rules, or undefined if rules decide. */
export function builtInDenial(ctx: PermissionContext): string | undefined {
  const fileWrite = FILE_WRITE_TOOLS.has(ctx.toolName);
  const mayWrite = fileWrite || SHELL_TOOLS.has(ctx.toolName);
  const layout = specLayout(ctx.specRoot);

  // US-166 AC-4 (ADR-033): a read-only stage (write scope `none`) may only read and ask, whatever the rules say.
  if (ctx.stageWriteScope === 'none' && !READ_ONLY_STAGE_TOOLS.has(ctx.toolName)) {
    return 'This is a read-only stage (write scope none): only Read, Glob, Grep and LS are allowed. Report your plan in the result instead.';
  }

  // US-097 (FR-091): the chat may write after approval, but never SpecForge's own project files.
  if (ctx.runKind === 'chat' && fileWrite && ctx.writes.some((p) => p === SETTINGS_FOLDER || p.startsWith(`${SETTINGS_FOLDER}/`))) {
    return 'The chat may not change SpecForge project files (.specforge/**); change project settings in SpecForge instead.';
  }
  if (IMPLEMENTATION_KINDS.has(ctx.runKind) && ctx.writes.some(layout.isSpecPath)) {
    return `Implementation runs may not change specifications (${layout.root}/**, .specforge/**); report missing changes in the result instead.`;
  }
  // US-126 (NFR-034): skills, check commands and project settings are only changed by the human in SpecForge — no
  // agent run may write .specforge/**, whatever its write scope or the approval rules say.
  if (fileWrite && ctx.writes.some((p) => p === SETTINGS_FOLDER || p.startsWith(`${SETTINGS_FOLDER}/`))) {
    return 'Agents may not change SpecForge project files (.specforge/**: skills, check commands, settings); change them in SpecForge instead.';
  }
  if (ctx.readOnly && mayWrite) {
    return 'This run is read-only: file changes and shell commands are denied. Report your results in the structured result instead.';
  }
  if (ctx.writeScope !== undefined && mayWrite) {
    const scope = ctx.writeScope;
    if (!fileWrite) return `Specification runs may only change files in ${scope}; shell commands are denied.`;
    if (ctx.writes.some((p) => p !== scope && !p.startsWith(`${scope}/`))) {
      return `This specification run may only change files in ${scope}.`;
    }
  }
  const storyWrites = ctx.writes.filter(layout.isStoryFile);
  const newStories = storyWrites.length > 0 && storyWrites.every((p) => ctx.newFiles?.includes(p));
  const text = writtenText(ctx.input);
  const backlogOnly = [...text.matchAll(STATUS_VALUES)].every((m) => m[1] === 'backlog');
  if (fileWrite && storyWrites.length > 0 && STATUS_LINE.test(text) && !(newStories && backlogOnly)) {
    return 'Agents cannot change story status; they may only recommend transitions.';
  }
  if (ctx.nonGit && ctx.implementationActive && !IMPLEMENTATION_KINDS.has(ctx.runKind) && mayWrite) {
    return 'An implementation run is changing the shared workspace (no Git); writes are denied until it finishes.';
  }
  return undefined;
}
