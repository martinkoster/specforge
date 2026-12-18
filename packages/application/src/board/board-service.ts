// SPDX-License-Identifier: Apache-2.0
// Kanban board (US-038, FR-019–FR-021): columns, human moves through the story state machine, card order.
import {
  BOARD_STATUSES,
  STANDARD_MAPPING,
  mapStoryStatus,
  isProjectStatusValue,
  ownsStatusValue,
  reverseStatus,
  settledStoryWaits,
  type SpecMapping,
  applyStageCommand,
  applyStoryCommand,
  moveStory,
  type Approval,
  type BoardStatus,
  type ExecSubState,
  type Initiator,
  type QueueReason,
  type StageCommand,
  type StageContext,
  type StoryCommand,
  type StoryDependency,
  deriveEpicStatus,
  reworkedBy,
  epicDependencies,
  type EpicProgress,
  type EpicStatus,
} from '@specforge/domain';
import type { ArtifactFiles } from '../stories/dependency-service.js';
import { splitFrontMatter } from '../indexing/parse-artifact.js';
import { isOwnFormat, removeSection, sectionText, setFrontMatterKeys, type FrontMatterValue } from '../stories/front-matter.js';
import { updateIndexTables } from '../stories/index-tables.js';

export interface BoardStoryRow {
  storyId: string;
  title: string;
  size: string | null;
  approval: Approval;
  status: BoardStatus;
  subState: ExecSubState;
  /** Position within the column (DB-only, ADR-004); null = not yet ordered. */
  order: number | null;
  queueReason: QueueReason | null;
  waitingFor: string[];
  statusNotice: string | null;
  authorisedAt: string | null;
  /** Epic of the story (`epic` front-matter), null = No epic. */
  epicId?: string | null;
  /** Done stories this rework story changes (`reworks`, US-092). */
  reworks?: string[];
  /** US-164: current work stage while In Progress (`story.stage_id`); null/absent outside. */
  stageId?: string | null;
  /** US-181 (FR-155): the Blocked marker — its reason (`''` = none given); null/absent = not blocked. */
  blocked?: string | null;
  /** US-183 (FR-158): the epic name of an imported story without an epic file. */
  epicName?: string | null;
  /** US-196 (FR-169): the status value the story file holds when it differs from the column word; null/absent = the word. */
  statusValue?: string | null;
  /** US-209 (FR-180): the parts a split story was replaced by — such a story is off the board and cannot move. */
  supersededBy?: string[];
}

/** Why a split story cannot be moved or started (US-209 AC-3). */
export const supersededReason = (storyId: string, parts: readonly string[]) =>
  `${storyId} was split into ${parts.join(', ')} — work on the new stories.`;

export interface BoardIndex {
  stories(projectId: string): BoardStoryRow[];
  storyPath(projectId: string, storyId: string): string | undefined;
  setSubState(projectId: string, storyId: string, subState: ExecSubState): void;
  setOrder(projectId: string, storyId: string, order: number): void;
  setAuthorisedAt(projectId: string, storyId: string, at: string): void;
  dependencies(projectId: string): StoryDependency[];
}

export type BoardCard = Omit<BoardStoryRow, 'order' | 'authorisedAt' | 'epicId' | 'reworks' | 'blocked'> & {
  epicId: string | null;
  /** The Blocked marker's reason (`''` = none given), null = not blocked (US-181). */
  blocked: string | null;
  /** Done stories this story reworks (US-092). */
  reworks: string[];
  /** Stories reworking this (Done) story: "Reworked by US-xxx" (US-092 AC-2). */
  reworkedBy: string[];
  /** Blocking predecessors (`depends_on`). */
  dependsOn: string[];
  /** Related stories in either direction (`related_to`). */
  related: string[];
  /** Potentially impacted flag of the story (US-086), or null. */
  impact: { sourceRef: string; reason: string } | null;
  /** Latest in-flight decision of the story (US-091), or null. */
  inFlight: { decision: 'continue' | 'cancel' | 'apply_in_corrections'; featureId: string } | null;
  /** Other active or unmerged stories changing the same files (US-107, FR-070). */
  overlaps: StoryOverlap[];
  /** Unconfirmed assumptions of the story's runs (US-161 AC-3). */
  assumptions: number;
};

export interface StoryOverlap {
  storyId: string;
  files: string[];
}

/** A swimlane of the board by epic (US-039, FR-096). */
export interface BoardLane {
  epicId: string | null;
  title: string;
  status: EpicStatus;
  progress: EpicProgress;
  /** Colour index of the epic tag (0–7); null for "No epic". */
  colour: number | null;
  /** Epics this epic depends on, derived from blocking story dependencies (US-101, FR-097). */
  dependsOn: string[];
  /** US-183 (FR-158): a lane named after the `epic:` value of imported stories without an epic file. */
  named?: boolean;
}

export interface Board {
  columns: { status: BoardStatus; cards: BoardCard[] }[];
  /** Lanes in lane order plus "No epic"; empty without epics. */
  lanes: BoardLane[];
  /** Queued stories in the order the Scheduler will consider them (US-043). */
  queue: string[];
  slots: { active: number; limit: number };
}

export type MoveOutcome = { ok: true } | { ok: false; reason: string };

export interface BoardServiceDeps {
  index: BoardIndex;
  files(projectId: string): Pick<ArtifactFiles, 'read' | 'writeAtomic'>;
  reindex(projectId: string, path: string): Promise<unknown>;
  now(): string;
  /** Called after a transition is persisted (→ Scheduler events). */
  onTransition(projectId: string, storyId: string, command: StoryCommand | StageCommand): void | Promise<void>;
  queueOrder?(projectId: string): string[];
  slots?(projectId: string): { active: number; limit: number };
  /** Potentially impacted flags by story (US-086). */
  impacts?(projectId: string): ReadonlyMap<string, { sourceRef: string; reason: string }>;
  /** Latest in-flight decision by story (US-091). */
  inFlight?(projectId: string): ReadonlyMap<string, NonNullable<BoardCard['inFlight']>>;
  /** Overlapping file changes by story (`file_touch`, US-107). */
  overlaps?(projectId: string): ReadonlyMap<string, StoryOverlap[]>;
  /** Unconfirmed assumptions by story (US-161). */
  assumptions?(projectId: string): ReadonlyMap<string, number>;
  /** Epics in lane order with the stored epic-review outcome (US-039). */
  epics?(projectId: string): { id: string; title: string; laneOrder: number | null; reviewOutcome: string | null }[];
  /** The story branch was merged (FR-115). */
  merged?(projectId: string, storyId: string): boolean;
  /** Why AI actions are disabled (capability gating, US-013), or null. */
  aiDisabledReason?(): string | null;
  /** Why new stage starts are blocked (invalid pipeline file, US-165 AC-3, FR-137), or null. */
  stageStartBlock?(projectId: string): Promise<string | null>;
  /** US-180 (D43): the project's specification mapping; statuses are written through its reverse mapping. */
  mapping?(projectId: string): SpecMapping | null;
  /** US-194 (FR-167): workspace paths of the specification's supporting files (index, backlog) — kept in step. */
  supportingFiles?(projectId: string): string[];
  /** Pipeline passes (US-166, ADR-032): pinned when a story leaves Ready, ended at Review or back in Ready. */
  passes?: {
    start(projectId: string, storyId: string): Promise<unknown>;
    end(projectId: string, storyId: string, outcome: 'review' | 'ready'): void;
  };
}

const ORDER_STEP = 1024;

function sortColumn(rows: BoardStoryRow[]): BoardStoryRow[] {
  return [...rows].sort((a, b) => {
    if (a.order !== null && b.order !== null) return a.order - b.order || a.storyId.localeCompare(b.storyId);
    if (a.order !== null) return -1;
    if (b.order !== null) return 1;
    return a.storyId.localeCompare(b.storyId);
  });
}

/** The lane of a story: its epic id, else its epic name (US-183), else none. */
const laneKey = (r: { epicId?: string | null; epicName?: string | null }): string | null => r.epicId ?? r.epicName ?? null;

const toCard = (
  { order: _o, authorisedAt: _a, epicId, reworks, blocked, ...card }: BoardStoryRow,
  deps: readonly StoryDependency[],
  impacts: ReadonlyMap<string, { sourceRef: string; reason: string }>,
  inFlight: ReadonlyMap<string, NonNullable<BoardCard['inFlight']>>,
  reworked: ReadonlyMap<string, string[]>,
  overlaps: ReadonlyMap<string, StoryOverlap[]>,
): Omit<BoardCard, 'assumptions'> => ({
  ...card,
  // US-183: an imported story's epic name stands for its lane (moving the card writes `epic: <name>`).
  epicId: laneKey({ epicId, epicName: card.epicName ?? null }),
  blocked: blocked ?? null,
  reworks: reworks ?? [],
  reworkedBy: reworked.get(card.storyId) ?? [],
  impact: impacts.get(card.storyId) ?? null,
  inFlight: inFlight.get(card.storyId) ?? null,
  overlaps: overlaps.get(card.storyId) ?? [],
  dependsOn: deps.filter((d) => d.type === 'blocking' && d.from === card.storyId).map((d) => d.to),
  related: [
    ...new Set(
      deps
        .filter((d) => d.type === 'related' && (d.from === card.storyId || d.to === card.storyId))
        .map((d) => (d.from === card.storyId ? d.to : d.from)),
    ),
  ],
});

export class BoardService {
  /** Tail of each project's serialised moves. */
  private readonly moves = new Map<string, Promise<unknown>>();

  constructor(private readonly deps: BoardServiceDeps) {}

  board(projectId: string): Board {
    // US-209 AC-3: a split story is replaced by its parts.
    const rows = this.deps.index.stories(projectId).filter((r) => !r.supersededBy?.length);
    const dependencies = this.deps.index.dependencies(projectId);
    const impacts = this.deps.impacts?.(projectId) ?? new Map<string, { sourceRef: string; reason: string }>();
    const inFlight = this.deps.inFlight?.(projectId) ?? new Map<string, NonNullable<BoardCard['inFlight']>>();
    const reworked = reworkedBy(rows.map((r) => ({ storyId: r.storyId, reworks: r.reworks ?? [] })));
    const overlaps = this.deps.overlaps?.(projectId) ?? new Map<string, StoryOverlap[]>();
    const assumptions = this.deps.assumptions?.(projectId) ?? new Map<string, number>();
    return {
      columns: BOARD_STATUSES.map((status) => ({
        status,
        cards: sortColumn(rows.filter((r) => r.status === status)).map((r) => ({
          ...toCard(r, dependencies, impacts, inFlight, reworked, overlaps),
          assumptions: assumptions.get(r.storyId) ?? 0,
        })),
      })),
      lanes: this.lanes(projectId, rows, dependencies),
      queue: this.deps.queueOrder?.(projectId) ?? [],
      slots: this.deps.slots?.(projectId) ?? { active: 0, limit: 0 },
    };
  }

  private lanes(projectId: string, rows: readonly BoardStoryRow[], dependencies: readonly StoryDependency[]): BoardLane[] {
    const epics = this.deps.epics?.(projectId) ?? [];
    // US-183: epic names of imported stories without an epic file get their own lanes, after the epic lanes.
    const names = [...new Set(rows.filter((r) => !r.epicId && r.epicName).map((r) => r.epicName!))].sort((a, b) => a.localeCompare(b));
    if (epics.length === 0 && names.length === 0) return [];
    // Colours follow the epic IDs (then the names), so an epic keeps its colour when lanes are reordered.
    const colourOf = new Map([...[...epics].map((e) => e.id).sort((a, b) => a.localeCompare(b)), ...names].map((key, i) => [key, i % 8]));
    const epicEdges = epicDependencies(
      rows.map((r) => ({ id: r.storyId, epicId: laneKey(r) })),
      dependencies,
    );
    const lane = (epicId: string | null, title: string, reviewOutcome: string | null): BoardLane => {
      const stories = rows.filter((r) => laneKey(r) === epicId);
      const derived = deriveEpicStatus(
        stories.map((r) => ({ status: r.status, size: r.size, merged: this.deps.merged?.(projectId, r.storyId) ?? false })),
        reviewOutcome,
      );
      return {
        epicId,
        title,
        ...derived,
        colour: epicId ? colourOf.get(epicId)! : null,
        dependsOn: epicEdges.filter((e) => e.from === epicId).map((e) => e.to),
      };
    };
    const ordered = [...epics].sort((a, b) => (a.laneOrder ?? Infinity) - (b.laneOrder ?? Infinity) || a.id.localeCompare(b.id));
    return [
      ...ordered.map((e) => lane(e.id, e.title, e.reviewOutcome)),
      ...names.map((name) => ({ ...lane(name, name, null), named: true })),
      lane(null, 'No epic', null),
    ];
  }

  /**
   * Moves a card to `to`, placed before `beforeStoryId` (null/undefined = end of the column).
   * A move within the same column only reorders; other moves are human transitions validated by the domain.
   */
  async move(
    projectId: string,
    storyId: string,
    to: BoardStatus,
    beforeStoryId?: string | null,
    options: { removeBlockerSection?: boolean } = {},
  ): Promise<MoveOutcome> {
    // Read, check and write one move at a time per project: a repeated move (double click, keyboard type-ahead) must
    // see the first one's result instead of starting the story twice. The transition is announced outside the lock.
    const moved = await this.serial(projectId, async (): Promise<MoveOutcome & { command?: StoryCommand }> => {
      const rows = this.deps.index.stories(projectId);
      const story = rows.find((r) => r.storyId === storyId);
      if (!story) return { ok: false, reason: `Unknown story ${storyId}.` };
      if (story.supersededBy?.length) return { ok: false, reason: supersededReason(storyId, story.supersededBy) };
      if (story.status === to) {
        this.place(projectId, rows, story, to, beforeStoryId);
        return { ok: true };
      }
      const result = moveStory(
        { status: story.status, subState: story.subState, approval: story.approval, blocked: story.blocked ?? null },
        to,
        'human',
      );
      if (!result.ok) return result;
      // Moving to In Progress starts an agent run: it needs the AI capability (ADR-018).
      const disabled = result.command === 'startImplementation' ? (this.deps.aiDisabledReason?.() ?? null) : null;
      if (disabled) return { ok: false, reason: disabled };
      const blocked = result.command === 'startImplementation' ? await this.startBlock(projectId) : null;
      if (blocked) return { ok: false, reason: blocked };
      // US-201 (FR-174): Backlog → Ready may drop a Blockers section whose story waits are over, in the same write.
      const dropSection = options.removeBlockerSection === true && story.status === 'backlog' && to === 'ready';
      const written = await this.writeStatus(projectId, storyId, result.state.status, result.state.subState, undefined, dropSection);
      if (!written.ok) return written;
      // The authorisation is persisted before the Scheduler hears of it (crash-safe, service_design.md).
      if (result.command === 'startImplementation') this.deps.index.setAuthorisedAt(projectId, storyId, this.deps.now());
      this.place(projectId, rows, story, to, beforeStoryId);
      return { ok: true, command: result.command };
    });
    if (!moved.ok) return moved;
    if (moved.command) await this.deps.onTransition(projectId, storyId, moved.command);
    return { ok: true };
  }

  /**
   * US-181 AC-5: *Mark as blocked…* — a human command on a Backlog story. SpecForge's own format gets `blocked: reason`;
   * an imported file gets its mapping's Blocked status value (the reason then lives in the file's blocker section).
   */
  async markBlocked(projectId: string, storyId: string, reason: string): Promise<MoveOutcome> {
    return this.serial(projectId, async (): Promise<MoveOutcome> => {
      const story = this.deps.index.stories(projectId).find((r) => r.storyId === storyId);
      if (!story) return { ok: false, reason: `Unknown story ${storyId}.` };
      if (story.status !== 'backlog') return { ok: false, reason: 'Only a story in Backlog can be marked as blocked.' };
      const text = reason.trim();
      if (!text) return { ok: false, reason: 'Give a reason for the Blocked marker.' };
      return this.writeKeys(projectId, storyId, (content, mapping) => {
        if (isOwnFormat(content)) return { blocked: text };
        const value = reverseStatus(mapping, 'backlog', { blocked: true });
        return mapStoryStatus(mapping, value)?.blocked
          ? { status: value }
          : 'The specification mapping has no Blocked status value for Backlog; add one in Settings → Specification mapping.';
      });
    });
  }

  /**
   * US-187 (FR-162): the blocker section of an imported story's file — what *Clear blocked* offers to remove; null in
   * SpecForge's own format (the `blocked:` key) or without the section.
   */
  async blockerSection(projectId: string, storyId: string): Promise<{ heading: string; text: string } | null> {
    const path = this.deps.index.storyPath(projectId, storyId);
    const file = path ? await this.deps.files(projectId).read(path) : undefined;
    if (!file || isOwnFormat(file.content)) return null;
    const heading = (this.deps.mapping?.(projectId) ?? STANDARD_MAPPING).sections.blockers;
    const text = sectionText(file.content, heading);
    return text === null ? null : { heading, text };
  }

  /**
   * What *Move to Ready* offers (US-201, FR-174): for an imported Backlog story without a Blocked marker, its blocker
   * section when every line only waits for stories and all of them are Done — the section is no longer true.
   */
  async moveOptions(
    projectId: string,
    storyId: string,
  ): Promise<{ staleBlockers: { heading: string; text: string; waitsFor: string[] } | null }> {
    const rows = this.deps.index.stories(projectId);
    const story = rows.find((r) => r.storyId === storyId);
    if (!story || story.status !== 'backlog' || story.blocked != null) return { staleBlockers: null };
    const section = await this.blockerSection(projectId, storyId);
    if (!section) return { staleBlockers: null };
    const lines = section.text
      .split(/\r?\n/)
      .map((l) => l.replace(/^\s*[-*+]\s+/, '').trim())
      .filter((l) => l !== '');
    const dependencies = this.deps.index
      .dependencies(projectId)
      .filter((d) => d.from === storyId && d.type === 'blocking')
      .map((d) => d.to);
    const done = new Set(rows.filter((r) => r.status === 'done').map((r) => r.storyId));
    const waitsFor = settledStoryWaits(lines, { dependencies, done });
    return { staleBlockers: waitsFor ? { ...section, waitsFor } : null };
  }

  /**
   * What *Clear blocked* asks (US-187, US-192): the blocker section, and — for an imported story in a project without
   * its own Backlog status value (no mapping entry, no unblocked story in Backlog) — the values of *Then*.
   */
  async clearOptions(
    projectId: string,
    storyId: string,
  ): Promise<{ section: { heading: string; text: string } | null; askThen: { backlog: string; ready: string } | null }> {
    const section = await this.blockerSection(projectId, storyId);
    const path = this.deps.index.storyPath(projectId, storyId);
    const file = path ? await this.deps.files(projectId).read(path) : undefined;
    if (!file || isOwnFormat(file.content)) return { section, askThen: null };
    const mapping = this.deps.mapping?.(projectId) ?? STANDARD_MAPPING;
    // US-196 (FR-169): a story counts only when its file holds an unblocked Backlog value — not a dependency wait.
    const inUse = this.deps.index.stories(projectId).some((r) => {
      if (r.status !== 'backlog' || r.blocked != null) return false;
      const target = mapStoryStatus(mapping, r.statusValue ?? r.status);
      return target?.status === 'backlog' && !target.blocked;
    });
    const askThen =
      ownsStatusValue(mapping, 'backlog') || inUse
        ? null
        : { backlog: reverseStatus(mapping, 'backlog'), ready: reverseStatus(mapping, 'ready') };
    return { section, askThen };
  }

  /**
   * US-181 AC-3: *Clear blocked* — removes `blocked:` and turns a Blocked status value into the mapped Backlog value;
   * with `removeSection` (US-187, the user's explicit choice) the blocker section goes too; with `then: 'ready'`
   * (US-192) the story moves on to Ready in the same write — the human transition, validated by the domain.
   */
  async clearBlocked(projectId: string, storyId: string, options: { removeSection?: boolean; then?: 'ready' } = {}): Promise<MoveOutcome> {
    const outcome = await this.serial(projectId, async (): Promise<MoveOutcome & { command?: StoryCommand }> => {
      const rows = this.deps.index.stories(projectId);
      const story = rows.find((r) => r.storyId === storyId);
      if (!story) return { ok: false, reason: `Unknown story ${storyId}.` };
      if (story.blocked == null) return { ok: false, reason: `${storyId} is not blocked.` };
      let command: StoryCommand | undefined;
      if (options.then === 'ready') {
        const moved = moveStory(
          { status: story.status, subState: story.subState, approval: story.approval, blocked: null },
          'ready',
          'human',
        );
        if (!moved.ok) return moved;
        command = moved.command;
      }
      const written = await this.writeKeys(
        projectId,
        storyId,
        (content, mapping, path) => {
          if (options.then === 'ready') return { blocked: null, status: reverseStatus(mapping, 'ready') };
          const value = splitFrontMatter(path, content).data['status'];
          const target = typeof value === 'string' ? mapStoryStatus(mapping, value) : null;
          return { blocked: null, ...(target?.blocked ? { status: reverseStatus(mapping, 'backlog') } : {}) };
        },
        options.removeSection ? (content, mapping) => removeSection(content, mapping.sections.blockers) : undefined,
      );
      if (!written.ok || options.then !== 'ready') return written;
      this.place(projectId, rows, story, 'ready', null);
      return command ? { ok: true, command } : { ok: true };
    });
    if (!outcome.ok) return outcome;
    if (outcome.command) await this.deps.onTransition(projectId, storyId, outcome.command);
    return { ok: true };
  }

  /** Writes front-matter keys line by line (US-180) and re-indexes the story. */
  private async writeKeys(
    projectId: string,
    storyId: string,
    changes: (content: string, mapping: SpecMapping, path: string) => Record<string, FrontMatterValue> | string,
    body?: (content: string, mapping: SpecMapping) => string,
  ): Promise<MoveOutcome> {
    const path = this.deps.index.storyPath(projectId, storyId);
    if (!path) return { ok: false, reason: `The file of ${storyId} is not indexed.` };
    const files = this.deps.files(projectId);
    const file = await files.read(path);
    if (!file) return { ok: false, reason: `The file of ${storyId} no longer exists.` };
    const mapping = this.deps.mapping?.(projectId) ?? STANDARD_MAPPING;
    const keys = changes(file.content, mapping, path);
    if (typeof keys === 'string') return { ok: false, reason: keys };
    const written = setFrontMatterKeys(file.content, keys);
    await this.writeStory(projectId, storyId, path, file, body ? body(written, mapping) : written);
    return { ok: true };
  }

  /**
   * Writes a story file and re-indexes it; US-194 (FR-167): for an imported story whose status value changed, the
   * specification's index files listing it follow (row status and *Status / Count*), each with its expected hash.
   */
  private async writeStory(projectId: string, storyId: string, path: string, file: { content: string; hash: string }, content: string) {
    const files = this.deps.files(projectId);
    await files.writeAtomic(path, content, { expectedHash: file.hash });
    await this.deps.reindex(projectId, path);
    if (isOwnFormat(file.content)) return;
    const statusOf = (text: string) => {
      const value = splitFrontMatter(path, text).data['status'];
      return typeof value === 'string' ? value : null;
    };
    const from = statusOf(file.content);
    const to = statusOf(content);
    if (from === null || to === null || from === to) return;
    const mapping = this.deps.mapping?.(projectId) ?? STANDARD_MAPPING;
    const vocabulary = (value: string) => isProjectStatusValue(mapping, value);
    for (const supporting of this.deps.supportingFiles?.(projectId) ?? []) {
      const index = await files.read(supporting);
      if (!index?.content.includes(storyId)) continue;
      const updated = updateIndexTables(index.content, { storyId, from, to }, { vocabulary });
      if (updated !== null) await files.writeAtomic(supporting, updated, { expectedHash: index.hash });
    }
  }

  private async startBlock(projectId: string): Promise<string | null> {
    return (await this.deps.stageStartBlock?.(projectId)) ?? null;
  }

  private serial<T>(projectId: string, work: () => Promise<T>): Promise<T> {
    const previous = this.moves.get(projectId) ?? Promise.resolve();
    const next = previous.then(work, work);
    this.moves.set(
      projectId,
      next.catch(() => undefined),
    );
    return next;
  }

  /** *Re-check* of a blocked (conflict) story (US-043 AC-4, FR-067): back into the queue. */
  async recheck(projectId: string, storyId: string): Promise<MoveOutcome> {
    const story = this.deps.index.stories(projectId).find((r) => r.storyId === storyId);
    if (!story) return { ok: false, reason: `Unknown story ${storyId}.` };
    const result = applyStoryCommand(
      { status: story.status, subState: story.subState, approval: story.approval },
      'recheckConflict',
      'human',
    );
    if (!result.ok) return result;
    this.deps.index.setSubState(projectId, storyId, result.state.subState);
    await this.deps.onTransition(projectId, storyId, 'recheckConflict');
    return { ok: true };
  }

  /** Recovery of a failed or interrupted run (US-055, UC-023): retry, resume (session) or discard (→ Ready). */
  async runAction(projectId: string, storyId: string, action: 'retry' | 'resume' | 'discard'): Promise<MoveOutcome> {
    const story = this.deps.index.stories(projectId).find((r) => r.storyId === storyId);
    if (!story) return { ok: false, reason: `Unknown story ${storyId}.` };
    const command = ({ retry: 'retryRun', resume: 'resumeRun', discard: 'discardRun' } as const)[action];
    const result = applyStoryCommand({ status: story.status, subState: story.subState, approval: story.approval }, command, 'human');
    if (!result.ok) return result;
    // Retry and resume start an agent run: they need the AI capability (ADR-018).
    const disabled = action === 'discard' ? null : (this.deps.aiDisabledReason?.() ?? null);
    if (disabled) return { ok: false, reason: disabled };
    if (result.state.status !== story.status) {
      const written = await this.writeStatus(projectId, storyId, result.state.status, result.state.subState);
      if (!written.ok) return written;
    } else {
      this.deps.index.setSubState(projectId, storyId, result.state.subState);
    }
    await this.deps.onTransition(projectId, storyId, command);
    return { ok: true };
  }

  /** A system transition (e.g. a completed run moves the story to Review, FR-024); validated by the domain. */
  async system(projectId: string, storyId: string, command: StoryCommand): Promise<MoveOutcome> {
    const story = this.deps.index.stories(projectId).find((r) => r.storyId === storyId);
    if (!story) return { ok: false, reason: `Unknown story ${storyId}.` };
    const result = applyStoryCommand({ status: story.status, subState: story.subState, approval: story.approval }, command, 'system');
    if (!result.ok) return result;
    return this.writeStatus(projectId, storyId, result.state.status, result.state.subState);
  }

  /**
   * A pipeline stage command (US-164, FR-142, ADR-032), validated by the domain against the given stage list (the
   * story's pinned pass or the project pipeline). Writes `status` and `stage` when they change.
   */
  async stage(projectId: string, storyId: string, command: StageCommand, initiator: Initiator, ctx: StageContext): Promise<MoveOutcome> {
    const done = await this.serial(projectId, async (): Promise<MoveOutcome> => {
      const story = this.deps.index.stories(projectId).find((r) => r.storyId === storyId);
      if (!story) return { ok: false, reason: `Unknown story ${storyId}.` };
      const before = { status: story.status, subState: story.subState, approval: story.approval, stageId: story.stageId ?? null };
      const result = applyStageCommand(before, command, initiator, ctx);
      if (!result.ok) return result;
      const { status, subState, stageId } = result.state;
      // A person's move that queues a stage run starts an agent: it needs the AI capability (ADR-018).
      const disabled = initiator === 'human' && subState === 'queued' ? (this.deps.aiDisabledReason?.() ?? null) : null;
      if (disabled) return { ok: false, reason: disabled };
      // An invalid pipeline file blocks every new stage start; finishing and leaving stages stay possible (FR-137).
      const blocked = subState === 'queued' ? await this.startBlock(projectId) : null;
      if (blocked) return { ok: false, reason: blocked };
      if (status !== before.status || (stageId ?? null) !== before.stageId) {
        const written = await this.writeStatus(projectId, storyId, status, subState, stageId ?? null);
        if (!written.ok) return written;
      } else {
        this.deps.index.setSubState(projectId, storyId, subState);
      }
      if (before.status === 'ready' && status === 'in_progress') {
        this.deps.index.setAuthorisedAt(projectId, storyId, this.deps.now());
        await this.deps.passes?.start(projectId, storyId);
      }
      if (before.status === 'in_progress' && (status === 'review' || status === 'ready')) this.deps.passes?.end(projectId, storyId, status);
      return { ok: true };
    });
    if (!done.ok) return done;
    await this.deps.onTransition(projectId, storyId, command);
    return { ok: true };
  }

  /**
   * Writes `status` (and, for a work stage, `stage`) to the story front-matter, re-indexes it and records the execution
   * sub-state. Leaving In Progress removes `stage` (US-164 AC-4).
   */
  private async writeStatus(
    projectId: string,
    storyId: string,
    status: BoardStatus,
    subState: ExecSubState,
    stageId?: string | null,
    removeBlockers = false,
  ): Promise<MoveOutcome> {
    const path = this.deps.index.storyPath(projectId, storyId);
    if (!path) return { ok: false, reason: `The file of ${storyId} is not indexed.` };
    const files = this.deps.files(projectId);
    const file = await files.read(path);
    if (!file) return { ok: false, reason: `The file of ${storyId} no longer exists.` };
    // US-180 (FR-157): only the changed keys, in the file's own status vocabulary.
    const mapping = this.deps.mapping?.(projectId) ?? STANDARD_MAPPING;
    const stage = status !== 'in_progress' ? null : stageId ? stageId : undefined;
    await this.writeStory(
      projectId,
      storyId,
      path,
      file,
      removeBlockers && !isOwnFormat(file.content)
        ? removeSection(setFrontMatterKeys(file.content, { status: reverseStatus(mapping, status), stage }), mapping.sections.blockers)
        : setFrontMatterKeys(file.content, { status: reverseStatus(mapping, status), stage }),
    );
    this.deps.index.setSubState(projectId, storyId, subState);
    return { ok: true };
  }

  /** Gives the card a position between its new neighbours (fractional ordering, renumbering when needed). */
  private place(projectId: string, rows: BoardStoryRow[], story: BoardStoryRow, to: BoardStatus, beforeStoryId?: string | null): void {
    const column = sortColumn(rows.filter((r) => r.status === to && r.storyId !== story.storyId));
    let index = beforeStoryId ? column.findIndex((r) => r.storyId === beforeStoryId) : -1;
    if (index < 0) index = column.length;
    const positioned = [...column.slice(0, index), story, ...column.slice(index)];
    // Renumber the whole column when unordered cards precede the insertion point or no gap is left.
    const needsRenumber = positioned.slice(0, index + 1).some((r) => r !== story && r.order === null);
    const prev = index > 0 ? column[index - 1]!.order : null;
    const next = index < column.length ? column[index]!.order : null;
    if (!needsRenumber && (next === null || prev === null || next - prev > 1e-6)) {
      const order =
        prev === null && next === null
          ? ORDER_STEP
          : prev === null
            ? next! - ORDER_STEP
            : next === null
              ? prev + ORDER_STEP
              : (prev + next) / 2;
      this.deps.index.setOrder(projectId, story.storyId, order);
      return;
    }
    positioned.forEach((r, i) => this.deps.index.setOrder(projectId, r.storyId, (i + 1) * ORDER_STEP));
  }
}
