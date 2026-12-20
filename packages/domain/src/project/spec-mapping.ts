// SPDX-License-Identifier: Apache-2.0
// Specification mapping (US-177, D43, ADR-037, data model §1.9): how SpecForge reads specification files it did not
// write — which file is which artifact kind, which story status value means which board position, and where the
// dependencies and blockers stand. Pure: the YAML text of `.specforge/mapping.yaml` is parsed by the caller.
import { BOARD_STATUSES, type BoardStatus } from '../story/state-machine.js';

export const MAPPING_VERSION = 1;
/** Artifact kinds a pattern may assign (data model §1.2). */
export const MAPPABLE_KINDS = ['intent', 'feature_intent', 'requirements', 'design', 'epic', 'story', 'test_concept'] as const;
export type MappableKind = (typeof MAPPABLE_KINDS)[number];
export type MappingApproval = 'approved' | 'draft';

/** A board position: a column, and for Backlog optionally the Blocked marker. */
export interface StatusTarget {
  status: BoardStatus;
  blocked?: true;
}

export interface SpecMapping {
  version: 1;
  /** Ordered; the first matching pattern (glob relative to the specification root) decides. */
  artifacts: { pattern: string; kind: MappableKind }[];
  /** Files that are no artifacts (README, backlog tables, templates); they win over `artifacts`. */
  supporting: string[];
  /** Foreign status value (case-insensitive) → board position; SpecForge's own values need no entry. */
  storyStatus: Record<string, StatusTarget>;
  /** Optional reverse override: board status → the value written to files. */
  write: Partial<Record<BoardStatus, string>>;
  /** Headings (any level) whose list items are dependencies, and whose text is the blocked reason. */
  sections: { dependencies: string; blockers: string };
  /** Approval of artifacts without an `approval:` key, per kind (missing = draft). */
  approvalDefaults: Partial<Record<MappableKind, MappingApproval>>;
  /** Epic name → epic id, recorded when epic files were created for names (FR-159). */
  epicFiles: Record<string, string>;
}

export interface MappingIssue {
  path: string;
  message: string;
}

/** SpecForge's own layout: the pre-filled mapping of the import dialog and the settings editor. */
export const STANDARD_MAPPING: SpecMapping = {
  version: 1,
  artifacts: [
    { pattern: '01_intent/intent.md', kind: 'intent' },
    { pattern: '01_intent/FI-*.md', kind: 'feature_intent' },
    { pattern: '02_requirements/**/*.md', kind: 'requirements' },
    { pattern: '03_design/**/*.md', kind: 'design' },
    { pattern: '04_user_stories/epics/EP-*.md', kind: 'epic' },
    { pattern: '04_user_stories/US-*.md', kind: 'story' },
    { pattern: '05_test_concepts/**/*.md', kind: 'test_concept' },
  ],
  supporting: ['**/README.md', '**/backlog.md', '**/_TEMPLATE.md'],
  storyStatus: {},
  write: {},
  sections: { dependencies: 'Dependencies', blockers: 'Blockers' },
  approvalDefaults: {},
  epicFiles: {},
};

const KEYS = ['version', 'artifacts', 'supporting', 'storyStatus', 'write', 'sections', 'approvalDefaults', 'epicFiles'];

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStatus = (v: unknown): v is BoardStatus => typeof v === 'string' && (BOARD_STATUSES as readonly string[]).includes(v);
const isKind = (v: unknown): v is MappableKind => typeof v === 'string' && (MAPPABLE_KINDS as readonly string[]).includes(v);

function patternProblem(pattern: unknown): string | null {
  if (typeof pattern !== 'string' || pattern.trim() === '') return 'A pattern must be a non-empty text.';
  if (pattern.startsWith('/') || /^[a-zA-Z]:/.test(pattern) || pattern.split('/').includes('..'))
    return `"${pattern}" must stay inside the specification folder (relative, no "..").`;
  return null;
}

function statusTarget(value: unknown): StatusTarget | string {
  const raw = isRecord(value) ? value : { status: value };
  if (!isStatus(raw.status)) return `"${String(raw.status)}" is no board column (${BOARD_STATUSES.join(', ')}).`;
  if (raw.blocked === true && raw.status !== 'backlog') return 'The Blocked marker is allowed only with backlog.';
  return raw.blocked === true ? { status: raw.status, blocked: true } : { status: raw.status };
}

/** Maps a parsed `.specforge/mapping.yaml` document; any issue rejects it (the last valid mapping stays in force). */
export function mappingFromDocument(doc: unknown): { mapping: SpecMapping | null; issues: MappingIssue[] } {
  if (!isRecord(doc)) return { mapping: null, issues: [{ path: '', message: 'The mapping file must be a YAML mapping.' }] };
  const issues: MappingIssue[] = [];
  if (doc.version !== MAPPING_VERSION) issues.push({ path: 'version', message: `Only version ${MAPPING_VERSION} is supported.` });

  const artifacts: SpecMapping['artifacts'] = [];
  (Array.isArray(doc.artifacts) ? doc.artifacts : []).forEach((rule: unknown, i) => {
    const r = isRecord(rule) ? rule : {};
    const problem = patternProblem(r.pattern);
    if (problem) issues.push({ path: `artifacts[${i}].pattern`, message: problem });
    if (!isKind(r.kind)) issues.push({ path: `artifacts[${i}].kind`, message: `Unknown artifact kind "${String(r.kind)}".` });
    if (!problem && isKind(r.kind)) artifacts.push({ pattern: (r.pattern as string).trim(), kind: r.kind });
  });

  const supporting: string[] = [];
  (Array.isArray(doc.supporting) ? doc.supporting : []).forEach((pattern: unknown, i) => {
    const problem = patternProblem(pattern);
    if (problem) issues.push({ path: `supporting[${i}]`, message: problem });
    else supporting.push((pattern as string).trim());
  });

  const storyStatus: Record<string, StatusTarget> = {};
  for (const [value, target] of Object.entries(isRecord(doc.storyStatus) ? doc.storyStatus : {})) {
    const t = statusTarget(target);
    if (typeof t === 'string') issues.push({ path: `storyStatus.${value}`, message: t });
    else storyStatus[value] = t;
  }

  const write: SpecMapping['write'] = {};
  for (const [status, value] of Object.entries(isRecord(doc.write) ? doc.write : {})) {
    if (!isStatus(status) || typeof value !== 'string' || value.trim() === '')
      issues.push({ path: `write.${status}`, message: 'Write values map a board column to a status text.' });
    else write[status] = value.trim();
  }

  const sectionsDoc = isRecord(doc.sections) ? doc.sections : {};
  const heading = (key: 'dependencies' | 'blockers', fallback: string): string => {
    const v = sectionsDoc[key];
    if (v === undefined) return fallback;
    if (typeof v === 'string' && v.trim() !== '') return v.trim().replace(/^#+\s*/, '');
    issues.push({ path: `sections.${key}`, message: 'A section is the text of a heading.' });
    return fallback;
  };
  const sections = { dependencies: heading('dependencies', 'Dependencies'), blockers: heading('blockers', 'Blockers') };

  const approvalDefaults: SpecMapping['approvalDefaults'] = {};
  for (const [kind, value] of Object.entries(isRecord(doc.approvalDefaults) ? doc.approvalDefaults : {})) {
    if (!isKind(kind) || (value !== 'approved' && value !== 'draft'))
      issues.push({ path: `approvalDefaults.${kind}`, message: 'Approval defaults are approved or draft per artifact kind.' });
    else approvalDefaults[kind] = value;
  }

  const epicFiles: Record<string, string> = {};
  for (const [name, id] of Object.entries(isRecord(doc.epicFiles) ? doc.epicFiles : {})) {
    if (typeof id !== 'string' || !/^EP-\d{1,4}$/.test(id))
      issues.push({ path: `epicFiles.${name}`, message: 'An epic file is an EP-xxx id.' });
    else epicFiles[name] = id;
  }

  for (const key of Object.keys(doc)) if (!KEYS.includes(key)) issues.push({ path: key, message: `Unknown key "${key}".` });

  if (issues.length > 0) return { mapping: null, issues };
  const mapping: SpecMapping = { version: 1, artifacts, supporting, storyStatus, write, sections, approvalDefaults, epicFiles };
  // US-185 AC-3 (FR-160): a written value must read back into its own column.
  const readBack = writeIssues(mapping);
  return readBack.length > 0 ? { mapping: null, issues: readBack } : { mapping, issues };
}

/** The document written to `.specforge/mapping.yaml`; `{status}` targets are written as the plain column. */
export function mappingToDocument(mapping: SpecMapping): Record<string, unknown> {
  return {
    version: mapping.version,
    artifacts: mapping.artifacts.map((a) => ({ pattern: a.pattern, kind: a.kind })),
    supporting: [...mapping.supporting],
    storyStatus: Object.fromEntries(
      Object.entries(mapping.storyStatus).map(([value, t]) => [value, t.blocked ? { status: t.status, blocked: true } : t.status]),
    ),
    write: { ...mapping.write },
    sections: { ...mapping.sections },
    approvalDefaults: { ...mapping.approvalDefaults },
    epicFiles: { ...mapping.epicFiles },
  };
}

const globCache = new Map<string, RegExp>();
/** Glob → RegExp: `**` any folders, `*` within one segment, `?` one character. */
export function globToRegExp(pattern: string): RegExp {
  let re = globCache.get(pattern);
  if (re) return re;
  let out = '';
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i]!;
    if (c === '*' && pattern[i + 1] === '*') {
      const slash = pattern[i + 2] === '/';
      out += slash ? '(?:.*/)?' : '.*';
      i += slash ? 2 : 1;
    } else if (c === '*') out += '[^/]*';
    else if (c === '?') out += '[^/]';
    else out += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  re = new RegExp(`^${out}$`);
  globCache.set(pattern, re);
  return re;
}

/** Kind of a file by its path relative to the specification root; `supporting` wins; null = no pattern matches. */
export function classifyPath(mapping: SpecMapping, relativePath: string): MappableKind | 'supporting' | null {
  if (mapping.supporting.some((p) => globToRegExp(p).test(relativePath))) return 'supporting';
  return mapping.artifacts.find((a) => globToRegExp(a.pattern).test(relativePath))?.kind ?? null;
}

const normal = (value: string) => value.trim().toLowerCase();

/** Board position of a story status value: own values map to themselves; null = unknown value. */
export function mapStoryStatus(mapping: SpecMapping, value: string): StatusTarget | null {
  const v = normal(value);
  // US-197 (FR-170): a board word in the project's spelling (`in progress`, `in-progress`) is the board word.
  const word = v.replace(/[\s-]+/g, '_');
  if (isStatus(word)) return { status: word };
  const entry = Object.entries(mapping.storyStatus).find(([key]) => normal(key) === v);
  return entry ? { ...entry[1] } : null;
}

/** The status value SpecForge writes for a board position (FR-157). */
/**
 * US-192 (FR-165, D45): the project has its own status value for `column` — a `write` entry or a non-blocked status
 * value mapped to it. Without one, SpecForge would write its own word (e.g. `backlog`) into the project's files.
 */
export function ownsStatusValue(mapping: SpecMapping, column: BoardStatus): boolean {
  return mapping.write[column] !== undefined || Object.values(mapping.storyStatus).some((t) => t.status === column && !t.blocked);
}

export function reverseStatus(mapping: SpecMapping, status: BoardStatus, options: { blocked?: boolean } = {}): string {
  const entries = Object.entries(mapping.storyStatus);
  if (options.blocked) {
    const blocked = entries.find(([, t]) => t.status === status && t.blocked)?.[0];
    if (blocked) return blocked;
  }
  return mapping.write[status] ?? entries.find(([, t]) => t.status === status && !t.blocked)?.[0] ?? spelled(mapping, status);
}

/**
 * US-197 (FR-170, D46): SpecForge's word for a column the project has no value for, in the project's spelling — with
 * a space when its status values use spaces (`ready for development` → `in progress`), with a hyphen when they use
 * hyphens, otherwise unchanged. `mapStoryStatus` reads every spelling back into the column.
 */
function spelled(mapping: SpecMapping, status: BoardStatus): string {
  const values = [...Object.keys(mapping.storyStatus), ...Object.values(mapping.write)];
  const separator = values.some((v) => /\s/.test(v.trim())) ? ' ' : values.some((v) => v.includes('-')) ? '-' : '_';
  return status.replace(/_/g, separator);
}

/** US-198 (FR-171, D46): a value of the project's own vocabulary — mapped or written —, not one of SpecForge's words. */
export function isProjectStatusValue(mapping: SpecMapping, value: string): boolean {
  const v = normal(value);
  return [...Object.keys(mapping.storyStatus), ...Object.values(mapping.write)].some((known) => normal(known) === v);
}

const SUGGESTIONS: readonly [RegExp, StatusTarget][] = [
  [/block|wait|hold/, { status: 'backlog', blocked: true }],
  [/review|verif/, { status: 'review' }],
  [/progress|doing|develop(ing|ment)$|wip|implement/, { status: 'in_progress' }],
  [/ready|approved|selected/, { status: 'ready' }],
  [/done|closed|complete|finished|resolved/, { status: 'done' }],
  [/backlog|todo|to do|open|new|draft|planned|proposed/, { status: 'backlog' }],
];

/** A column suggestion for a foreign status word (import preview); null when nothing fits. */
export function suggestStatusTarget(value: string): StatusTarget | null {
  const v = normal(value);
  if (isStatus(v)) return { status: v };
  if (/ready for dev/.test(v)) return { status: 'ready' };
  const hit = SUGGESTIONS.find(([re]) => re.test(v));
  return hit ? { ...hit[1] } : null;
}

const COLUMN_LABELS: Record<BoardStatus, string> = {
  backlog: 'Backlog',
  ready: 'Ready',
  in_progress: 'In Progress',
  review: 'Review',
  done: 'Done',
};

/** US-185 AC-3: every `write` value must read back into its own column (Backlog: without the Blocked marker). */
export function writeIssues(mapping: SpecMapping): MappingIssue[] {
  const issues: MappingIssue[] = [];
  for (const [column, value] of Object.entries(mapping.write) as [BoardStatus, string][]) {
    const target = mapStoryStatus(mapping, value);
    const path = `write.${column}`;
    if (!target) issues.push({ path, message: `"${value}" is no known status value.` });
    else if (target.status !== column || target.blocked) {
      const label = target.blocked ? `${COLUMN_LABELS[target.status]} + Blocked` : COLUMN_LABELS[target.status];
      issues.push({ path, message: `"${value}" reads back as ${label}.` });
    }
  }
  return issues;
}
