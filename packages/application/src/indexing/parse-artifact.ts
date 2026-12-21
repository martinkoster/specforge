// SPDX-License-Identifier: Apache-2.0
// Parses a workspace Markdown artifact (data_model.md §1): front-matter, element-ID headings, ID references.
import {
  BOARD_STATUSES,
  FEATURE_STATUSES,
  adrStatus,
  blockerReason,
  intentDecisionRow,
  specLayout,
  type DecisionStatus,
  classifyPath,
  mapStoryStatus,
  STANDARD_MAPPING,
  type BoardStatus,
  type FeatureStatus,
  type SpecMapping,
} from '@specforge/domain';
import { parse as parseYaml } from 'yaml';
import { parseIdeas, type ParsedIdea } from '../specs/ideas.js';

export type Approval = 'draft' | 'approved';

export interface ParsedElement {
  id: string;
  type: string;
  title: string;
  anchor: string | null;
  /** US-247: 1-based line of the element's heading (or decision row) in the file; not set for primary elements. */
  line?: number;
  /** US-247 (D53): status of an ADR or intent decision. */
  decisionStatus?: DecisionStatus;
  /** US-247: date of an ADR's status line or an intent decision's title. */
  decisionDate?: string | null;
}

export interface ParsedStory {
  id: string;
  title: string;
  status: BoardStatus;
  approval: Approval;
  size: string | null;
  epicId: string | null;
  featureId: string | null;
  branch: string | null;
  reworks: string[];
  /** US-164: the `stage` front-matter of an In Progress story (pipeline work stage). */
  stageId?: string;
  /** US-178 (D43): the Blocked marker — its reason, `''` without one; several blocker lines newline-separated (US-189). */
  blocked?: string;
  /** US-186 (FR-161): a blocked status whose blocker lines all wait for other stories — no marker. */
  dependencyWait?: true;
  /** US-178: a free `epic:` value that is no epic id. */
  epicName?: string;
  /** US-178: the status as written in the file when it differs from the board status. */
  statusValue?: string;
  /** US-178: why the status could not be mapped (the story is shown in Backlog). */
  statusIssue?: string;
  /** US-209 (FR-180): the parts a split story was replaced by (`superseded_by`). */
  supersededBy?: string[];
  /** US-209: the story a part was split from (`split_from`). */
  splitFrom?: string;
}

/** US-178 (D43, ADR-037): how files that SpecForge did not write are read; no mapping = front matter only. */
export interface ParseContext {
  specRoot: string;
  mapping: SpecMapping | null;
}

export interface ParsedEpic {
  id: string;
  title: string;
  approval: Approval;
  featureId: string | null;
  reviewOutcome: string | null;
}

/** Feature intent (data_model.md §1.5, US-081). */
export interface ParsedFeature {
  id: string;
  title: string;
  approval: Approval;
  status: FeatureStatus;
  sourceIdea: string | null;
  baseline: string | null;
}

/** Typed trace links of the feature workflow (US-081 AC-3); untyped links are plain references. */
export type FeatureLinkType = 'introduces' | 'changes' | 'reworks';

export interface ParsedLink {
  source: string;
  target: string;
  type?: FeatureLinkType;
}

export interface ParsedDependency {
  from: string;
  to: string;
  type: 'blocking' | 'related';
  rationale: string | null;
}

export interface ParsedArtifact {
  kind: string;
  approval: Approval;
  elements: ParsedElement[];
  links: ParsedLink[];
  story?: ParsedStory;
  epic?: ParsedEpic;
  feature?: ParsedFeature;
  /** Ideas of the idea inbox file (`kind: ideas`, US-095). */
  ideas?: ParsedIdea[];
  /** Content hash per element: its section (heading elements) or the body (story, epic, feature intent) — US-086. */
  elementHashes?: Record<string, string>;
  dependencies: ParsedDependency[];
}

export class ArtifactParseError extends Error {
  constructor(
    readonly path: string,
    message: string,
  ) {
    super(`${path}: ${message}`);
    this.name = 'ArtifactParseError';
  }
}

const ID = /\b(?:FR|NFR|CON|UC|BP|UF|ADR|EP|US|FI|TC|IDEA)-\d{1,4}\b|\bD\d{1,3}\b/g;
const HEADING = /^#{1,6}\s+((?:FR|NFR|CON|UC|BP|UF|ADR|EP|US|FI|TC|IDEA)-\d{1,4}):\s*(.+?)\s*$/;
const TYPES: Record<string, string> = {
  FR: 'fr',
  NFR: 'nfr',
  CON: 'con',
  UC: 'uc',
  BP: 'bp',
  UF: 'uf',
  ADR: 'adr',
  EP: 'epic',
  US: 'story',
  FI: 'feature_intent',
  TC: 'tc',
  IDEA: 'idea',
};

const FEATURE_LINE = /^\s*\*\*Feature\*\*:\s*(FI-\d{1,4})\b/;
const CHANGED_BY = /\bChanged by (FI-\d{1,4})\b/;

const typeOf = (id: string) => TYPES[id.split('-')[0]!] ?? 'other';
const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');

/** Front-matter mapping and Markdown body of a workspace file. */
export function splitFrontMatter(path: string, content: string): { data: Record<string, unknown>; body: string } {
  const text = content.replace(/\r\n/g, '\n');
  if (!text.startsWith('---\n')) return { data: {}, body: text };
  const end = text.indexOf('\n---', 4);
  if (end < 0) throw new ArtifactParseError(path, 'Front-matter is not closed with ---');
  let data: unknown;
  try {
    data = parseYaml(text.slice(4, end));
  } catch (e) {
    throw new ArtifactParseError(path, `Invalid front-matter: ${e instanceof Error ? e.message : String(e)}`);
  }
  if (data !== null && (typeof data !== 'object' || Array.isArray(data)))
    throw new ArtifactParseError(path, 'Front-matter must be a mapping');
  return { data: (data ?? {}) as Record<string, unknown>, body: text.slice(text.indexOf('\n', end + 1) + 1) };
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() !== '' ? v.trim() : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v === undefined || v === null ? [] : [v]);
const ids = (v: unknown): string[] => list(v).map(String);

function approvalOf(path: string, value: unknown): Approval {
  if (value === undefined || value === null) return 'draft';
  if (value === 'draft' || value === 'approved') return value;
  throw new ArtifactParseError(path, `Invalid approval "${String(value)}"`);
}

function requireId(
  path: string,
  data: Record<string, unknown>,
  prefix: string,
  fallbackTitle: string | null = null,
): { id: string; title: string } {
  const id = str(data.id);
  if (!id || !new RegExp(`^${prefix}-\\d{1,4}$`).test(id)) throw new ArtifactParseError(path, `Missing or invalid ${prefix} id`);
  const title = str(data.title) ?? fallbackTitle;
  if (!title) throw new ArtifactParseError(path, 'Missing title');
  return { id, title };
}

const HEADING_LINE = /^#{1,6}\s+(.+?)\s*#*\s*$/;
const LIST_ITEM = /^\s*[-*+]\s+/;

/** Lines of the section under the heading `title` (any level, case-insensitive) up to the next heading. */
function sectionLines(body: string, title: string): string[] | null {
  const lines = body.split('\n');
  const want = title.trim().toLowerCase();
  const start = lines.findIndex((l) => HEADING_LINE.exec(l)?.[1]?.toLowerCase() === want);
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => HEADING_LINE.test(l));
  return (end < 0 ? rest : rest.slice(0, end)).map((l) => l.trim()).filter((l) => l !== '');
}

const firstHeading = (body: string): string | null => {
  for (const line of body.split('\n')) {
    const m = /^#\s+(.+?)\s*$/.exec(line);
    if (m) return m[1]!;
  }
  return null;
};

const STORY_ITEM = /^\s*[-*+]\s+(US-\d{1,4})\b(.*)$/;

/** Path relative to the specification root, or null outside it. */
const relativeToRoot = (path: string, specRoot: string): string | null => {
  const root = specRoot.replace(/\/+$/, '');
  return path.startsWith(`${root}/`) ? path.slice(root.length + 1) : null;
};

export function parseArtifact(path: string, content: string, context?: ParseContext): ParsedArtifact {
  const { data, body } = splitFrontMatter(path, content);
  const mapping = context?.mapping ?? null;
  const relative = mapping ? relativeToRoot(path, context!.specRoot) : null;
  // US-178 AC-1: an explicit `kind:` wins over the mapping's patterns.
  const kind = str(data.kind) ?? (mapping && relative !== null ? classifyPath(mapping, relative) : null) ?? 'other';
  // US-178 AC-5: the approval defaults of the import apply only to files without `approval:`.
  const defaultApproval = mapping?.approvalDefaults[kind as keyof SpecMapping['approvalDefaults']];
  const approval = data.approval === undefined && defaultApproval ? defaultApproval : approvalOf(path, data.approval);
  const result: ParsedArtifact = { kind, approval, elements: [], links: [], dependencies: [] };
  let primary: string | undefined;
  const frontMatterRefs: string[] = [];
  const typedRefs: ParsedLink[] = [];

  if (kind === 'story') {
    const { id, title } = requireId(path, data, 'US', mapping ? firstHeading(body) : null);
    const written = str(data.status) ?? 'backlog';
    let status = written as BoardStatus;
    let blocked: string | undefined;
    let blockerSection: string[] | undefined;
    let statusIssue: string | undefined;
    if (!BOARD_STATUSES.includes(status)) {
      if (!mapping) throw new ArtifactParseError(path, `Invalid story status "${written}"`);
      // US-178 AC-2/AC-3: foreign values through the status mapping; unknown ones are an issue in Backlog.
      const target = mapStoryStatus(mapping, written);
      status = target?.status ?? 'backlog';
      if (!target) statusIssue = `Unknown status "${written}"`;
      if (target?.blocked) blockerSection = (sectionLines(body, mapping.sections.blockers) ?? []).map((l) => l.replace(LIST_ITEM, ''));
    }
    // The Blocked marker in SpecForge's own format (`blocked: reason` or `blocked: true`), only in Backlog.
    if (status === 'backlog' && (data.blocked === true || str(data.blocked))) blocked = str(data.blocked) ?? '';
    const epic = str(data.epic);
    const epicIsId = epic !== null && /^EP-\d{1,4}$/.test(epic);
    result.story = {
      id,
      title,
      status,
      approval,
      size: str(data.size),
      // US-178 AC-5: with a mapping, a free epic name is a swimlane name, not a reference.
      epicId: mapping && epic && !epicIsId ? (mapping.epicFiles[epic] ?? null) : epic,
      featureId: str(data.feature),
      branch: str(data.branch),
      reworks: ids(data.reworks),
      ...(mapping && epic && !epicIsId ? { epicName: epic } : {}),
      ...(blocked !== undefined ? { blocked } : {}),
      ...(written !== status ? { statusValue: written } : {}),
      ...(statusIssue ? { statusIssue } : {}),
      ...(ids(data.superseded_by).length ? { supersededBy: ids(data.superseded_by) } : {}),
      ...(str(data.split_from) ? { splitFrom: str(data.split_from)! } : {}),
    };
    // US-164 AC-4: the work stage, only while In Progress (a left-over key elsewhere is ignored).
    const stage = str(data.stage);
    if (status === 'in_progress' && stage) result.story.stageId = stage;
    // `US-002` or `{ id: US-002, rationale: … }` for both blocking and related dependencies (US-036 AC-2).
    const dependencies = (field: 'depends_on' | 'related_to', type: 'blocking' | 'related') => {
      for (const dep of list(data[field])) {
        const object = typeof dep === 'object' && dep !== null;
        const depId = object ? str((dep as { id?: unknown }).id) : str(typeof dep === 'number' ? String(dep) : dep);
        if (!depId) throw new ArtifactParseError(path, `Invalid ${field} entry`);
        const rationale = object ? str((dep as { rationale?: unknown }).rationale) : null;
        result.dependencies.push({ from: id, to: depId, type, rationale });
      }
    };
    dependencies('depends_on', 'blocking');
    dependencies('related_to', 'related');
    // US-178 AC-4: without `depends_on`, the list items of the dependencies section that start with a story id.
    if (mapping && data.depends_on === undefined) {
      for (const line of sectionLines(body, mapping.sections.dependencies) ?? []) {
        const item = STORY_ITEM.exec(line);
        if (!item || item[1] === id) continue;
        const rationale = item[2]!.replace(/^[\s:–—-]+/, '').trim();
        result.dependencies.push({ from: id, to: item[1]!, type: 'blocking', rationale: rationale === '' ? null : rationale });
      }
    }
    // US-186 (FR-161): blocker lines that only wait for other stories are no Blocked reason (the dependencies cover them).
    if (blockerSection && blocked === undefined) {
      const reason = blockerReason(blockerSection, { hasDependencies: result.dependencies.some((d) => d.type === 'blocking') });
      if (reason === null) result.story.dependencyWait = true;
      else result.story.blocked = reason;
    }
    // US-210 AC-4: search and trace show a split story with its parts.
    const parts = result.story.supersededBy;
    result.elements.push({ id, type: 'story', title: parts ? `${title} (split into ${parts.join(', ')})` : title, anchor: null });
    primary = id;
    frontMatterRefs.push(...ids(data.requirements), ...ids(data.design), ...(result.story.epicId ? [result.story.epicId] : []));
    if (result.story.featureId) typedRefs.push({ source: id, target: result.story.featureId, type: 'introduces' });
    for (const reworked of result.story.reworks) typedRefs.push({ source: id, target: reworked, type: 'reworks' });
  } else if (kind === 'epic') {
    const { id, title } = requireId(path, data, 'EP');
    const review = data.epic_review as { outcome?: unknown } | undefined;
    result.epic = { id, title, approval, featureId: str(data.feature), reviewOutcome: str(review?.outcome) };
    result.elements.push({ id, type: 'epic', title, anchor: null });
    primary = id;
    frontMatterRefs.push(...ids(data.requirements));
    if (result.epic.featureId) typedRefs.push({ source: id, target: result.epic.featureId, type: 'introduces' });
  } else if (kind === 'feature_intent') {
    const { id, title } = requireId(path, data, 'FI');
    const status = (str(data.status) ?? 'draft') as FeatureStatus;
    if (!FEATURE_STATUSES.includes(status)) throw new ArtifactParseError(path, `Invalid feature status "${status}"`);
    result.feature = { id, title, approval, status, sourceIdea: str(data.source_idea), baseline: str(data.baseline) };
    result.elements.push({ id, type: 'feature_intent', title, anchor: null });
    primary = id;
    frontMatterRefs.push(
      ...ids(data.related_epics),
      ...ids(data.related_requirements),
      ...(result.feature.sourceIdea ? [result.feature.sourceIdea] : []),
    );
  }

  if (kind === 'ideas') result.ideas = parseIdeas(body);

  const links = new Map<string, ParsedLink>();
  const link = (source: string | undefined, target: string, type?: FeatureLinkType) => {
    if (!source || source === target) return;
    const key = `${source}>${target}`;
    // A typed link wins over a plain reference between the same IDs.
    if (type) links.set(key, { source, target, type });
    else if (!links.has(key)) links.set(key, { source, target });
  };
  for (const target of frontMatterRefs) link(primary, target);
  for (const l of typedRefs) link(l.source, l.target, l.type);

  let current = primary;
  // US-247: element lines count from the top of the file (front matter included); decision rows only in the intent.
  const lineOffset = content.replace(/\r\n/g, '\n').split('\n').length - body.split('\n').length;
  const intentFile = kind === 'intent' || (context !== undefined && path === specLayout(context.specRoot).intentPath);
  const bodyLines = body.split('\n');
  // US-086: the text of every element; primary elements (story, epic, feature intent) own the whole body.
  const texts = new Map<string, string[]>(primary ? [[primary, []]] : []);
  // US-193 (FR-166, D45): a story's blocker section is workflow state, not content — it never flags impact.
  const blockersHeading = kind === 'story' ? (mapping ?? STANDARD_MAPPING).sections.blockers.trim().toLowerCase() : null;
  let skipLevel: number | null = null;
  for (const [index, line] of bodyLines.entries()) {
    const markdownHeading = blockersHeading !== null ? MARKDOWN_HEADING.exec(line) : null;
    if (markdownHeading) {
      const level = markdownHeading[1]!.length;
      if (skipLevel !== null && level <= skipLevel) skipLevel = null;
      if (skipLevel === null && markdownHeading[2]!.trim().toLowerCase() === blockersHeading) skipLevel = level;
    }
    if (primary && skipLevel === null) texts.get(primary)!.push(line);
    const heading = HEADING.exec(line);
    if (heading) {
      const [, id, title] = heading as unknown as [string, string, string];
      const element: ParsedElement = { id, type: typeOf(id), title, anchor: slug(`${id}: ${title}`), line: lineOffset + index + 1 };
      if (element.type === 'adr') {
        const { status, date } = adrStatus(sectionBody(bodyLines, index));
        element.decisionStatus = status;
        element.decisionDate = date;
      }
      result.elements.push(element);
      current = id;
      if (!texts.has(id)) texts.set(id, []);
      if (id !== primary) texts.get(id)!.push(line);
      continue;
    }
    const decision = intentFile ? intentDecisionRow(line) : null;
    if (decision) {
      result.elements.push({
        id: decision.id,
        type: 'decision',
        title: decision.title,
        anchor: null,
        line: lineOffset + index + 1,
        decisionStatus: decision.status,
        decisionDate: decision.date,
      });
      for (const match of line.matchAll(ID)) link(decision.id, match[0]);
      continue;
    }
    if (current && current !== primary) texts.get(current)?.push(line);
    const introduced = FEATURE_LINE.exec(line)?.[1];
    const changedBy = CHANGED_BY.exec(line)?.[1];
    if (introduced) link(current, introduced, 'introduces');
    if (changedBy) link(current, changedBy, 'changes');
    for (const match of line.matchAll(ID)) link(current, match[0]);
  }
  result.links = [...links.values()];
  result.elementHashes = Object.fromEntries([...texts].map(([id, lines]) => [id, contentHash(lines)]));
  return result;
}

const MARKDOWN_HEADING = /^(#{1,6})\s+(.+?)\s*#*\s*$/;

/** Lines of the section that starts with the heading at `start`, up to the next heading of the same or a higher level. */
function sectionBody(lines: readonly string[], start: number): string[] {
  const level = MARKDOWN_HEADING.exec(lines[start]!)?.[1]?.length ?? 6;
  const out: string[] = [];
  for (let i = start + 1; i < lines.length; i++) {
    const heading = MARKDOWN_HEADING.exec(lines[i]!);
    if (heading && heading[1]!.length <= level) break;
    out.push(lines[i]!);
  }
  return out;
}

/** FNV-1a over the trimmed, non-empty lines: whitespace-only edits are no content change. */
function contentHash(lines: readonly string[]): string {
  let hash = 0x811c9dc5;
  const text = lines
    .map((l) => l.trim())
    .filter((l) => l !== '')
    .join('\n');
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
