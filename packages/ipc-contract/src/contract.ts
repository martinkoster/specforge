// SPDX-License-Identifier: Apache-2.0
// The IPC contract between UI and core (ADR-015): every command, query and event with its zod schema.
import { z } from 'zod';

/** Semantic version of the contract; UI and core must agree on the major version. */
const SpecReview = z.object({
  runId: z.string(),
  projectId: z.string(),
  target: z.string(),
  kind: z.string(),
  instruction: z.string(),
  snapshotId: z.string(),
  parentRunId: z.string().nullable(),
  state: z.enum(['running', 'open', 'failed', 'cancelled', 'kept', 'discarded', 'superseded']),
  files: z.array(z.object({ path: z.string(), change: z.enum(['A', 'M', 'D']), patch: z.string().optional() })),
  issues: z.array(
    z.object({
      path: z.string(),
      kind: z.enum([
        'front_matter',
        'duplicate_id',
        'broken_link',
        'unknown_dependency',
        'dependency_cycle',
        'missing_rationale',
        'incomplete',
        'invalid_rework',
        'skill_requirement',
      ]),
      message: z.string(),
    }),
  ),
  reason: z.string().nullable(),
  createdAt: z.string(),
  /** Open blocking questions of the run (US-160 AC-4): *Keep* waits for answers or *Keep without answers*. */
  openQuestions: z.number().int().nonnegative().default(0),
});
const Capabilities = z.object({
  agentAvailable: z.boolean(),
  providerConfigured: z.boolean(),
  gitAvailable: z.boolean(),
  aiAvailable: z.boolean(),
  missing: z.string().nullable(),
  /** US-145: false while these are the stored capabilities of the last start (before this start's health check). */
  verified: z.boolean().optional(),
});
const Clarification = z.object({
  id: z.string(),
  intentPath: z.string(),
  state: z.enum(['running', 'awaiting_answers', 'complete', 'failed', 'cancelled', 'finished']),
  items: z.array(
    z.object({
      id: z.string(),
      type: z.enum(['question', 'ambiguity', 'alternative', 'assumption']),
      text: z.string(),
      options: z.array(z.string()),
      answer: z.string().nullable(),
    }),
  ),
  proposalRunId: z.string().nullable(),
  reason: z.string().nullable(),
});
const Answers = z.record(z.string(), z.string().max(5000));
/** US-204 (FR-176): the drawer's view of a story file (`stories.details`). */
/** US-247 / US-250: an ADR or intent decision of the register. */
const DecisionStatusSchema = z.enum(['proposed', 'accepted', 'deprecated', 'superseded', 'unknown']);
const DecisionEntrySchema = z.object({
  id: z.string(),
  kind: z.enum(['adr', 'intent']),
  title: z.string(),
  status: DecisionStatusSchema,
  date: z.string().nullable(),
  path: z.string(),
  line: z.number().nullable(),
});

/** US-252: a decision that applies to a story; `via` = the epic or linked element, null = referenced directly. */
const StoryDecisionSchema = DecisionEntrySchema.extend({ via: z.string().nullable() });

const StoryDetails = z.object({
  path: z.string(),
  hash: z.string(),
  title: z.string(),
  status: z.enum(['backlog', 'ready', 'in_progress', 'review', 'done']),
  approval: z.enum(['draft', 'approved']),
  sections: z.array(z.object({ id: z.string(), heading: z.string(), level: z.number().int(), body: z.string() })),
  properties: z.object({
    size: z.string().nullable(),
    epic: z.string().nullable(),
    requirements: z.array(z.string()),
    design: z.array(z.string()),
    dependsOn: z.array(z.string()),
    related: z.array(z.string()),
    blocked: z.string().nullable(),
  }),
  supersededBy: z.array(z.string()),
  splitFrom: z.string().nullable(),
  /** Null = the drawer may edit the story (Backlog/Ready), otherwise why not (US-206). */
  editable: z.string().nullable(),
  /** Per AI action: null = offered, otherwise why not (limited mode, not editable). */
  aiActions: z.object({
    refine: z.string().nullable(),
    review: z.string().nullable(),
    split: z.string().nullable(),
    chat: z.string().nullable(),
  }),
  /** The story file could not be read (no sections); the drawer offers *Open in Specifications* (US-204 AC-5). */
  readError: z.string().nullable(),
  /** US-252 (FR-204): ADRs and intent decisions of the story, its epic and one trace hop. */
  decisions: z.array(StoryDecisionSchema).optional(),
});

const TraceNode = z.object({
  kind: z.enum(['element', 'story', 'run', 'file']),
  id: z.string(),
  label: z.string(),
  path: z.string().optional(),
  runId: z.string().optional(),
  exists: z.boolean(),
  linkType: z.string().optional(),
  impact: z.string().optional(),
});
/** US-087: the feature impact list. */
const ImpactItem = z.object({
  id: z.string(),
  projectId: z.string(),
  featureId: z.string(),
  category: z.enum(['requirement', 'design', 'adr', 'epic', 'story_not_started', 'story_in_flight', 'story_done', 'run', 'code_area']),
  targetRef: z.string(),
  reason: z.string(),
  confidence: z.enum(['high', 'medium', 'low']),
  origin: z.enum(['trace', 'agent', 'user']),
  confirmed: z.boolean(),
});
const ImpactView = z.object({
  state: z.enum(['not_started', 'analysing', 'proposed', 'confirmed']),
  items: z.array(ImpactItem),
  columns: z.object({ specs: z.array(ImpactItem), work: z.array(ImpactItem), code: z.array(ImpactItem) }),
  analysing: z.boolean(),
  /** The running impact run (US-160: its questions are answered from the feature page). */
  runId: z.string().nullable().default(null),
});
/** US-089: a delta change set with its items. */
const ChangeSetView = z.object({
  id: z.string(),
  projectId: z.string(),
  featureId: z.string(),
  phase: z.enum(['requirements', 'design', 'stories']),
  runId: z.string(),
  state: z.enum(['running', 'open', 'failed', 'discarded', 'applied']),
  reason: z.string().nullable(),
  createdAt: z.string(),
  items: z.array(
    z.object({
      id: z.string(),
      changeSetId: z.string(),
      path: z.string(),
      elementId: z.string().nullable(),
      kind: z.enum(['new', 'modified', 'deprecated']),
      before: z.string().nullable(),
      after: z.string(),
      patch: z.string(),
      state: z.enum(['open', 'accepted', 'discarded', 'applied']),
    }),
  ),
});
/** US-095: an idea of the idea inbox (`01_intent/ideas.md`). */
const Idea = z.object({
  id: z.string(),
  text: z.string(),
  note: z.string().nullable(),
  source: z.string(),
  createdAt: z.string(),
  state: z.enum(['new', 'turned_into_feature', 'merged', 'dismissed']),
  featureId: z.string().nullable(),
  dismissReason: z.string().nullable(),
});
/** US-096: a spec baseline (annotated Git tag). */
const Baseline = z.object({
  projectId: z.string(),
  tag: z.string(),
  commit: z.string(),
  createdAt: z.string(),
  featureIds: z.array(z.string()),
  epicIds: z.array(z.string()),
  notes: z.string(),
});
/** US-093 AC-1: the epic proposal of a feature's Epic & stories phase and the approved choice. */
const EpicProposal = z.object({
  newEpic: z.object({ id: z.string(), title: z.string() }),
  extend: z.array(z.object({ id: z.string(), title: z.string(), reason: z.string() })),
  choice: z
    .object({
      projectId: z.string(),
      featureId: z.string(),
      mode: z.enum(['new', 'extend']),
      epicIds: z.array(z.string()),
      title: z.string().nullable(),
      decidedAt: z.string(),
    })
    .nullable(),
});
const FeaturePhase = z.enum(['intent', 'impact', 'requirements', 'design', 'stories', 'kanban', 'epic_review']);
const FeatureView = z.object({
  id: z.string(),
  title: z.string(),
  approval: z.enum(['draft', 'approved']),
  status: z.enum(['draft', 'approved', 'in_delivery', 'done', 'withdrawn']),
  sourceIdea: z.string().nullable(),
  baseline: z.string().nullable(),
  path: z.string(),
  storyCount: z.number().int(),
  /** US-084/US-085: feature-scoped stepper with soft gates, the current phase, next step and story progress. */
  phases: z.array(
    z.object({
      phase: FeaturePhase,
      state: z.enum(['not_started', 'in_progress', 'awaiting_approval', 'approved', 'impacted']),
      unapprovedEarlier: z.array(FeaturePhase),
      enabled: z.boolean(),
    }),
  ),
  current: FeaturePhase,
  nextStep: z.string().nullable(),
  progress: z.object({ done: z.number().int(), total: z.number().int() }),
});
const WizardDraft = z.object({
  text: z.string().max(20_000),
  motivation: z.string().max(5_000).optional(),
  targetUsers: z.string().max(1_000).optional(),
  priority: z.enum(['must', 'should', 'could']).optional(),
  epicId: z.string().optional(),
  title: z.string().max(200).optional(),
});
const WizardStep = z.enum(['describe', 'review', 'clarify', 'save']);
/** US-083: the AI review of a wizard draft (maintained by the core). */
const FeatureReview = z.object({
  state: z.enum(['running', 'ready', 'failed']),
  runId: z.string(),
  reason: z.string().nullable(),
  parts: z.array(
    z.object({
      id: z.string(),
      section: z.enum(['problem', 'goal', 'in_scope', 'out_of_scope', 'success', 'constraints', 'assumptions']),
      text: z.string(),
      origin: z.enum(['user', 'ai']),
      removed: z.boolean(),
    }),
  ),
  overlaps: z.array(z.object({ ref: z.string(), text: z.string() })),
  conflicts: z.array(z.object({ ref: z.string(), text: z.string() })),
  suggestedEpic: z.object({ id: z.string(), reason: z.string() }).nullable(),
  covered: z.object({ ref: z.string(), text: z.string(), dismissed: z.boolean() }).nullable(),
  questions: z.array(
    z.object({
      id: z.string(),
      text: z.string(),
      why: z.string(),
      options: z.array(z.string()),
      answer: z.string().nullable(),
      deferred: z.boolean(),
    }),
  ),
  done: z.boolean(),
});
const FeatureWizard = z.object({
  id: z.string(),
  projectId: z.string(),
  step: WizardStep,
  draft: WizardDraft.extend({ review: FeatureReview.optional() }),
  featureId: z.string().nullable(),
  updatedAt: z.string(),
});
const ChatMessageView = z.object({
  id: z.string(),
  role: z.enum(['user', 'assistant']),
  content: z.string(),
  runId: z.string().nullable(),
  toolUses: z.array(z.string()),
  recommendations: z.array(z.object({ type: z.string(), storyId: z.string().optional(), text: z.string() })),
  error: z.boolean(),
  createdAt: z.string(),
  /** US-098: the files this answer changed and those that are not tracked. */
  changes: z
    .array(
      z.object({
        id: z.string(),
        path: z.string(),
        change: z.enum(['A', 'M', 'D']),
        isSpec: z.boolean(),
        revertedAt: z.string().nullable(),
      }),
    )
    .optional(),
  untracked: z.array(z.string()).optional(),
});
/** US-111: an open decision item. */
const DecisionItem = z.object({
  id: z.string(),
  type: z.enum(['question', 'assumption', 'adr', 'recommendation']),
  sourceRef: z.string(),
  title: z.string(),
  context: z.string(),
  options: z.array(z.object({ label: z.string(), description: z.string(), recommended: z.boolean() })),
  state: z.enum(['open', 'decided', 'deferred', 'applied']),
  decision: z.string().nullable(),
  decidedAt: z.string().nullable(),
  optionsRunId: z.string().nullable(),
});
const SpecStart = z.union([z.object({ ok: z.literal(true), runId: z.string() }), z.object({ ok: z.literal(false), reason: z.string() })]);
const SpecDecision = z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), reason: z.string() })]);

// Artifact skills (US-119, FR-126, UF-21).
const SkillArtifact = z.enum([
  'intent',
  'requirements',
  'design',
  'epics',
  'stories',
  'test_concepts',
  'implementation',
  'quality_check',
  'analyze',
]);
/** Artifact skills plus stage skills, addressed by `name` (US-155). */
const SkillType = z.enum([...SkillArtifact.options, 'stage']);
/** A stage skill is addressed by its name (US-155). */
const SkillName = z.string().min(1).optional();
const SkillMode = z.enum(['extend', 'replace']);
const DodItem = z.object({ id: z.string().min(1), text: z.string().min(1) });
const CheckCommand = z.object({
  id: z.string().min(1),
  label: z.string().min(1).optional(),
  argv: z.array(z.string().min(1)).min(1),
  timeoutSec: z.number().int().positive().optional(),
  passCondition: z.object({ pattern: z.string().min(1), min: z.number().optional(), max: z.number().optional() }).optional(),
});
const SkillRule = z.object({ id: z.string().min(1), text: z.string().min(1) });
const SkillForm = z.object({
  mode: SkillMode,
  requiredSections: z.array(z.string().min(1)),
  requiredFields: z.array(z.string().min(1)),
  dod: z.array(DodItem),
  checks: z.array(CheckCommand),
  /** US-150: the project skill's own rules in file order. */
  rules: z.array(SkillRule),
  body: z.string(),
});
const CheckResult = z.object({
  runId: z.string(),
  attempt: z.number().int(),
  checkId: z.string(),
  argv: z.array(z.string()),
  status: z.enum(['passed', 'failed', 'timed_out', 'awaiting_confirmation', 'error']),
  exitCode: z.number().int().nullable(),
  measuredValue: z.number().nullable(),
  durationMs: z.number().int(),
  outputRef: z.string().nullable(),
  createdAt: z.string(),
});
const WorkshopSession = z.object({
  id: z.string(),
  projectId: z.string(),
  intentPath: z.string(),
  state: z.enum(['open', 'paused', 'finished', 'abandoned']),
  agentSessionId: z.string().nullable(),
  skillHash: z.string(),
  keyPoints: z.array(z.object({ id: z.string(), label: z.string(), coverage: z.enum(['open', 'partial', 'covered']) })),
  summary: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
const WorkshopTurn = z.object({
  sessionId: z.string(),
  seq: z.number().int(),
  status: z.enum(['running', 'completed', 'failed']),
  question: z
    .object({ text: z.string(), keyPointId: z.string().nullable(), why: z.string().nullable(), suggestions: z.array(z.string()) })
    .nullable(),
  answer: z.string().nullable(),
  skipped: z.boolean(),
  runId: z.string().nullable(),
  baselineRef: z.string().nullable(),
  afterRef: z.string().nullable(),
  changedSections: z.array(z.string()),
  proposeFinish: z.boolean(),
  coverageBefore: z.record(z.string(), z.enum(['open', 'partial', 'covered'])),
  rawAnswer: z.string().nullable(),
  error: z.string().nullable(),
  revertedAt: z.string().nullable(),
  createdAt: z.string(),
});
const WorkshopResult = z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), reason: z.string() })]);
const SkillChange = z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), error: z.string() })]);

export const CONTRACT_VERSION = '1.0.0';

const Vcs = z.union([z.object({ mode: z.literal('git'), branch: z.string().nullable() }), z.object({ mode: z.literal('none') })]);
const OpenedProject = z.object({
  id: z.string(),
  name: z.string(),
  path: z.string(),
  vcs: Vcs,
  /** Specification root, workspace-relative (US-078, ADR-024). */
  specRoot: z.string().optional(),
  isolationWarning: z.string().nullable(),
});
const BoardStatus = z.enum(['backlog', 'ready', 'in_progress', 'review', 'done']);
const ExecSubState = z.enum([
  'none',
  'queued',
  'blocked_conflict',
  'preparing',
  'running',
  'awaiting_permission',
  'awaiting_answer',
  'checking',
  'stage_done',
  'failed',
  'interrupted',
]);
const MoveOutcome = z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), reason: z.string() })]);
const Effort = z.enum(['low', 'medium', 'high', 'xhigh', 'max']);
const AgentSettingsView = z.object({
  model: z.string().optional(),
  effort: Effort.optional(),
  maxTurns: z.number().int().optional(),
  env: z.array(z.object({ name: z.string(), secret: z.boolean(), value: z.string().nullable() })),
});
const ExecDefaults = z.object({
  maxRunDurationS: z.number().int(),
  idleTimeoutS: z.number().int(),
  notifications: z.boolean(),
  logRetentionDays: z.number().int(),
  logLevel: z.enum(['error', 'warn', 'info', 'debug']),
  mergeCheckIntervalS: z.number().int(),
});
const SaveSettingsResult = z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), errors: z.array(z.string()) })]);
const ConnectionResult = z.union([
  z.object({ ok: z.literal(true) }),
  z.object({
    ok: z.literal(false),
    /** Always redacted. */
    error: z.string(),
    /** US-133 AC-4: known causes with explanation, next step and an optional Claude Console page. */
    code: z
      .enum(['invalid_key', 'no_credit', 'rate_limited', 'network', 'runtime_error', 'cloud_credentials', 'no_model_access'])
      .optional(),
    explanation: z.string().optional(),
    nextStep: z.string().optional(),
    link: z.enum(['keys', 'billing', 'limits']).nullable().optional(),
  }),
]);
const DetectedCredential = z.object({ label: z.string(), found: z.boolean() });
const SetupStepId = z.enum(['runtime', 'provider', 'git', 'rules', 'defaults', 'summary']);
const ProjectSettings = z.object({
  baseBranch: z.string(),
  branchPattern: z.string(),
  worktreeRoot: z.string(),
  snapshotExclusions: z.array(z.string()),
  concurrencyLimit: z.number(),
});
const PendingPermission = z.object({
  id: z.string(),
  runId: z.string(),
  projectId: z.string(),
  runKind: z.string(),
  toolName: z.string(),
  input: z.record(z.string(), z.unknown()),
  cwd: z.string(),
  outsideWorkspace: z.boolean(),
  requestedAt: z.string(),
  /** Stories whose touched files the write overlaps (US-097 AC-4). */
  overlaps: z.array(z.string()).optional(),
});
const PendingItem = z.union([
  z.object({ kind: z.literal('permission'), permission: PendingPermission }),
  z.object({ kind: z.enum(['failed', 'interrupted', 'blocked', 'review', 'epic_review']), detail: z.string() }),
  z.object({ kind: z.literal('recommendation'), detail: z.string(), id: z.string(), runId: z.string() }),
  /** US-158 AC-1: one item per question batch; `detail` is its first question. */
  z.object({ kind: z.literal('questions'), batchId: z.string(), runId: z.string(), count: z.number().int(), detail: z.string() }),
]);
const DependencyType = z.enum(['blocking', 'related']);
const DependencyChange = z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), reason: z.string() })]);

/** A stage of the project pipeline (US-163/US-165, ADR-032); gate and write scope stay texts so validation can name them. */
const PipelineStage = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().optional(),
  skill: z.string(),
  gate: z.string(),
  writeScope: z.string(),
  maxDurationS: z.number().optional(),
});
const PipelineValue = z.object({ version: z.number(), stages: z.array(PipelineStage) });
const PipelineIssue = z.object({ path: z.string(), message: z.string() });
/** US-177 (ADR-037): the specification mapping (`.specforge/mapping.yaml`), validated again by the core. */
const MappingKind = z.enum(['intent', 'feature_intent', 'requirements', 'design', 'epic', 'story', 'test_concept']);
const StatusTargetValue = z.object({ status: BoardStatus, blocked: z.literal(true).optional() });
const SpecMappingValue = z.object({
  version: z.literal(1),
  artifacts: z.array(z.object({ pattern: z.string(), kind: MappingKind })),
  supporting: z.array(z.string()),
  storyStatus: z.record(z.string(), StatusTargetValue),
  write: z.record(z.string(), z.string()),
  sections: z.object({ dependencies: z.string(), blockers: z.string() }),
  approvalDefaults: z.record(z.string(), z.enum(['approved', 'draft'])),
  epicFiles: z.record(z.string(), z.string()),
});
/** US-183: an epic file drafted from an epic name. */
const EpicDraftValue = z.object({
  name: z.string(),
  id: z.string(),
  path: z.string(),
  stories: z.array(z.string()),
  content: z.string(),
});
/** US-182: result of `mapping.save` / `mapping.reset`. */
const MappingSaveResult = z.union([
  z.object({ ok: z.literal(true), hash: z.string().nullable() }),
  z.object({ ok: z.literal(false), kind: z.literal('invalid'), issues: z.array(PipelineIssue) }),
  z.object({ ok: z.literal(false), kind: z.literal('conflict'), message: z.string() }),
]);
/** US-179 AC-2: what an import (or a changed mapping, US-182) reads. */
const ImportPreviewValue = z.object({
  kinds: z.record(z.string(), z.number().int()),
  unmatched: z.array(z.string()),
  supporting: z.array(z.string()),
  statusValues: z.array(z.object({ value: z.string(), count: z.number().int(), target: StatusTargetValue.nullable() })),
  columns: z.record(z.string(), z.number().int()),
  blocked: z.array(z.object({ storyId: z.string(), reason: z.string() })),
  /** US-185 (FR-160): status values the project declares (supporting files, Claude skills). */
  declaredStatusValues: z.array(z.string()),
  /** US-186 (FR-161): stories whose blocker lines only wait for other stories (no Blocked marker). */
  dependencyWaits: z.array(z.string()),
  epicNames: z.array(z.string()),
  issues: z.array(PipelineIssue),
});
/** US-165 AC-4: result of `pipeline.save` / `pipeline.applyTemplate`. */
const PipelineSaveResult = z.union([
  z.object({ ok: z.literal(true), hash: z.string() }),
  z.object({ ok: z.literal(false), kind: z.literal('invalid'), issues: z.array(PipelineIssue) }),
  z.object({ ok: z.literal(false), kind: z.literal('conflict'), message: z.string() }),
  /** US-172 (FR-145): stories in flight hold stages the change removes or reorders, or the template would switch. */
  z.object({
    ok: z.literal(false),
    kind: z.literal('in_flight'),
    message: z.string(),
    stories: z.array(z.object({ storyId: z.string(), removed: z.array(z.string()), reordered: z.array(z.string()) })),
  }),
]);

export const CONTRACT = {
  commands: {
    'system.ping': {
      input: z.object({ nonce: z.string() }),
      output: z.object({ nonce: z.string(), pid: z.number().int() }),
    },
    'system.crash': {
      // Honoured by the core only in test mode (SPECFORGE_TEST=1); used to test core restarts.
      input: z.object({}),
      output: z.object({ accepted: z.boolean() }),
    },
    'runtime.detect': {
      input: z.object({}),
      output: z.union([
        z.object({ found: z.literal(true), path: z.string(), version: z.string() }),
        z.object({ found: z.literal(false), searched: z.array(z.string()) }),
      ]),
    },
    'runtime.verify': {
      input: z.object({ path: z.string().min(1) }),
      output: z.union([
        z.object({ ok: z.literal(true), path: z.string(), version: z.string() }),
        z.object({ ok: z.literal(false), error: z.enum(['not_found', 'not_runnable', 'not_claude_code', 'too_old']), message: z.string() }),
      ]),
    },
    'projects.create': {
      input: z.object({ name: z.string(), path: z.string().min(1), initGit: z.boolean() }),
      output: OpenedProject,
    },
    // US-079: bring a folder with existing code under SpecForge (UC-030).
    'projects.adopt': {
      input: z.object({ name: z.string(), path: z.string().min(1), specRoot: z.string(), initGit: z.boolean() }),
      output: OpenedProject,
    },
    // US-179 (UC-060): adopt a folder with an existing specification as it is — writes only project.yaml + mapping.yaml.
    'projects.import': {
      input: z.object({
        name: z.string(),
        path: z.string().min(1),
        specRoot: z.string(),
        mapping: SpecMappingValue,
        initGit: z.boolean(),
        /** US-188 (FR-163): the board workflow; Classic (the default) is pinned in `.specforge/pipeline.yaml`. */
        pipeline: z.enum(['classic', 'default']).optional(),
      }),
      output: OpenedProject.extend({ summary: ImportPreviewValue }),
    },
    'projects.open': {
      input: z.object({ path: z.string().min(1) }),
      output: OpenedProject,
    },
    'projects.openById': {
      input: z.object({ projectId: z.string().min(1) }),
      output: OpenedProject,
    },
    'projects.close': {
      input: z.object({}),
      output: z.object({}),
    },
    'artifact.approve': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1) }),
      output: z.object({ ok: z.literal(true), hash: z.string() }),
    },
    'artifact.save': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1), content: z.string(), expectedHash: z.string().nullable() }),
      output: z.union([
        z.object({ ok: z.literal(true), hash: z.string() }),
        z.object({ ok: z.literal(false), conflict: z.object({ theirs: z.string(), theirsHash: z.string(), diff: z.string() }) }),
      ]),
    },
    'settings.saveAgent': {
      input: z.object({
        scope: z.union([z.object({ kind: z.literal('global') }), z.object({ kind: z.literal('project'), projectId: z.string().min(1) })]),
        settings: z.object({
          model: z.string().optional(),
          effort: Effort.optional(),
          maxTurns: z.number().int().optional(),
          env: z.array(
            z.union([
              z.object({ name: z.string(), secret: z.literal(false), value: z.string() }),
              // A secret without value keeps the stored secret.
              z.object({ name: z.string(), secret: z.literal(true), value: z.string().optional() }),
            ]),
          ),
        }),
      }),
      output: SaveSettingsResult,
    },
    'settings.saveExec': {
      input: z.object({ defaults: ExecDefaults }),
      output: SaveSettingsResult,
    },
    'setup.saveProvider': {
      input: z.object({
        provider: z.union([
          z.object({ kind: z.literal('anthropic_api_key'), apiKey: z.string() }),
          z.object({ kind: z.literal('bedrock'), region: z.string(), profile: z.string().optional(), model: z.string().optional() }),
          z.object({ kind: z.literal('vertex'), region: z.string(), projectId: z.string(), model: z.string().optional() }),
          z.object({ kind: z.literal('foundry'), resource: z.string(), apiKey: z.string(), model: z.string().optional() }),
        ]),
      }),
      output: SaveSettingsResult,
    },
    'setup.testConnection': {
      input: z.object({}),
      output: ConnectionResult,
    },
    'setup.enableRules': {
      input: z.object({ keys: z.array(z.string()) }),
      output: z.object({ created: z.number().int().nonnegative() }),
    },
    'setup.skipStep': {
      input: z.object({ step: SetupStepId }),
      output: z.object({}),
    },
    'setup.complete': {
      input: z.object({}),
      output: z.object({}),
    },
    'setup.skip': {
      input: z.object({}),
      output: z.object({}),
    },
    'projectSettings.save': {
      input: z.object({ projectId: z.string().min(1), settings: ProjectSettings }),
      output: SaveSettingsResult,
    },
    /** US-119 AC-2: creates the project skill of an artifact type (or base stage skill `name`) from a template. */
    'skills.customize': {
      input: z.object({ projectId: z.string().min(1), artifact: SkillType, name: SkillName }),
      output: z.union([z.object({ ok: z.literal(true), path: z.string() }), z.object({ ok: z.literal(false), error: z.string() })]),
    },
    /** US-119 AC-2: saves the front-matter form and body of the project skill. */
    'skills.save': {
      input: z.object({
        projectId: z.string().min(1),
        artifact: SkillType,
        name: SkillName,
        form: SkillForm,
        expectedHash: z.string().nullable(),
      }),
      output: z.union([z.object({ ok: z.literal(true), hash: z.string() }), z.object({ ok: z.literal(false), error: z.string() })]),
    },
    /** US-119 AC-4: deletes the project skill; the base skill applies again. */
    'skills.reset': {
      input: z.object({ projectId: z.string().min(1), artifact: SkillType, name: SkillName }),
      output: SkillChange,
    },
    /** US-165 AC-4: writes `.specforge/pipeline.yaml` if it still has `expectedHash` (null: no file yet); refuses invalid ones. */
    'pipeline.save': {
      input: z.object({ projectId: z.string().min(1), pipeline: PipelineValue, expectedHash: z.string().nullable() }),
      output: PipelineSaveResult,
    },
    /** US-165 AC-4: writes the Default (Design / Build / Test) or Classic pipeline. */
    'pipeline.applyTemplate': {
      input: z.object({ projectId: z.string().min(1), template: z.enum(['default', 'classic']), expectedHash: z.string().nullable() }),
      output: PipelineSaveResult,
    },
    /** US-155 AC-4: a new project stage skill `.specforge/skills/<name>/SKILL.md` from a template. */
    'skills.createStage': {
      input: z.object({ projectId: z.string().min(1), name: z.string() }),
      output: z.union([z.object({ ok: z.literal(true), path: z.string() }), z.object({ ok: z.literal(false), error: z.string() })]),
    },
    /**
     * US-156 AC-3/AC-5 (ADR-034, NFR-037): the user's answer to an open agent question — an option or an own text. This
     * renderer command is the only way a question is answered; the waiting run continues once all its questions are.
     */
    'questions.answer': {
      input: z.union([
        z.object({ questionId: z.string().min(1), optionId: z.string().min(1) }).strict(),
        z.object({ questionId: z.string().min(1), text: z.string() }).strict(),
      ]),
      output: z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), reason: z.string() })]),
    },
    /** US-158 AC-1: the user opened the batch's card — later questions of the run start a new batch. */
    'questions.openBatch': {
      input: z.object({ batchId: z.string().min(1) }),
      output: z.object({ ok: z.literal(true) }),
    },
    /** US-120 AC-2/AC-3: copies Claude skills into `.specforge/skills/`; existing project skills only with `replace`. */
    'skills.import': {
      input: z.object({
        projectId: z.string().min(1),
        items: z.array(z.object({ path: z.string().min(1), artifact: SkillArtifact, mode: SkillMode })).min(1),
        replace: z.boolean(),
      }),
      output: z.union([
        z.object({ ok: z.literal(true), imported: z.array(z.string()) }),
        z.object({ ok: z.literal(false), error: z.string(), conflicts: z.array(SkillArtifact) }),
      ]),
    },
    /** US-127 AC-1: the single non-finished workshop session of the intent file, or a new one (its first turn starts). */
    'workshop.start': {
      input: z.object({ projectId: z.string().min(1), intentPath: z.string().min(1).optional() }),
      output: z.union([
        z.object({ ok: z.literal(true), session: WorkshopSession }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    /** US-127 AC-2: the answer to the current question (or skip / focus on a key point) starts the next turn. */
    'workshop.answer': {
      input: z.object({
        sessionId: z.string().min(1),
        answer: z.union([
          z.object({ answer: z.string().min(1) }),
          z.object({ skip: z.literal(true) }),
          z.object({ focusKeyPointId: z.string().min(1) }),
        ]),
      }),
      output: WorkshopResult,
    },
    /** US-127 AC-3: restores the intent file before the last update (three-way if edited since). */
    'workshop.undo': {
      input: z.object({ sessionId: z.string().min(1) }),
      output: z.union([
        z.object({ ok: z.literal(true), seq: z.number().int() }),
        z.object({ ok: z.literal(false), reason: z.string(), conflict: z.literal(true).optional() }),
      ]),
    },
    /** US-132 AC-3: hides (or shows again) the setup checklist card on the dashboard; emits `project.changed`. */
    'setupChecklist.dismiss': {
      input: z.object({ projectId: z.string().min(1), dismissed: z.boolean() }),
      output: z.object({ ok: z.literal(true) }),
    },
    /** US-129 AC-1: pauses the session (dialogue, coverage and agent session are kept). */
    'workshop.pause': {
      input: z.object({ sessionId: z.string().min(1) }),
      output: WorkshopResult,
    },
    /** US-127 AC-5: open key points under Open questions, intent Draft, session finished. */
    'workshop.finish': {
      input: z.object({ sessionId: z.string().min(1) }),
      output: WorkshopResult,
    },
    /** US-124 AC-2: confirms the check commands with the fingerprint the user saw (machine-local). */
    'checks.confirm': {
      input: z.object({ projectId: z.string().min(1), fingerprint: z.string().min(1) }),
      output: SkillChange,
    },
    /** US-124 AC-3: runs the confirmed checks again for a run in Review (attempt + 1, same execution space). */
    'checks.runNow': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.union([
        z.object({ ok: z.literal(true), results: z.array(CheckResult) }),
        z.object({ ok: z.literal(false), error: z.string() }),
      ]),
    },
    'projectSettings.saveInstructions': {
      input: z.object({ projectId: z.string().min(1), content: z.string(), expectedHash: z.string().nullable() }),
      output: z.union([z.object({ ok: z.literal(true), hash: z.string() }), z.object({ ok: z.literal(false), error: z.string() })]),
    },
    'permission.decide': {
      input: z.object({
        id: z.string().min(1),
        decision: z.enum(['allow', 'deny']),
        message: z.string().optional(),
        /** "Always allow for this project" (not for outside-workspace actions). */
        alwaysAllow: z.boolean().optional(),
      }),
      output: z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), reason: z.string() })]),
    },
    'board.recheck': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: MoveOutcome,
    },
    /** Specification generation through the agent (US-027, ADR-014). */
    'specs.generate': {
      input: z.object({
        projectId: z.string().min(1),
        target: z.enum(['requirements', 'design', 'epics', 'stories', 'test_concepts']),
        instruction: z.string().min(1).max(20_000),
        /** Story generation for selected epics (US-036). */
        epicIds: z.array(z.string().min(1)).optional(),
      }),
      output: SpecStart,
    },
    /** Refine an artifact or one of its sections with AI (US-030). */
    'specs.refine': {
      input: z.object({
        projectId: z.string().min(1),
        path: z.string().min(1),
        section: z.string().min(1).optional(),
        instruction: z.string().trim().min(1).max(20_000),
      }),
      output: SpecStart,
    },
    /** Codebase analysis of an adopted project into draft specifications (US-080, UC-030). */
    'specs.analyze': {
      input: z.object({ projectId: z.string().min(1), limitTo: z.array(z.string().min(1)).optional() }),
      output: SpecStart,
    },
    /** Feature wizard (US-082, UC-043): drafts stored after every step (ADR-025), saved as FI-xxx-<slug>.md. */
    'features.wizard.create': {
      /** `sourceIdea`: *Turn into feature* of an idea (US-095 AC-3). */
      input: z.object({ projectId: z.string().min(1), draft: WizardDraft, sourceIdea: z.string().min(1).optional() }),
      output: FeatureWizard,
    },
    /** US-111 AC-3: options for an item without options (read-only `decision_options` run). */
    'decisions.proposeOptions': { input: z.object({ itemId: z.string().min(1) }), output: SpecStart },
    /** US-112: decide one item (option, own answer or defer). */
    'decisions.decide': {
      input: z.object({
        itemId: z.string().min(1),
        option: z.string().min(1).optional(),
        answer: z.string().max(5000).optional(),
        defer: z.boolean().optional(),
      }),
      output: DecisionItem,
    },
    /** US-112 AC-2: write the decisions back; the changed artifacts become Draft. */
    'decisions.apply': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({ applied: z.number().int(), files: z.array(z.string()) }),
    },
    /** US-104: *Confirm epic Done* with the ticked epic acceptance criteria. */
    'epicReview.confirm': {
      input: z.object({ projectId: z.string().min(1), epicId: z.string().min(1), checklist: z.array(z.string()) }),
      output: z.object({}),
    },
    'epicReview.skip': { input: z.object({ projectId: z.string().min(1), epicId: z.string().min(1) }), output: z.object({}) },
    /** US-104/US-105: a follow-up story in the epic (Backlog, Draft); the epic is In progress again. */
    'epicReview.addFollowUp': {
      input: z.object({
        projectId: z.string().min(1),
        epicId: z.string().min(1),
        title: z.string().min(1).max(200),
        description: z.string().max(10_000).optional(),
      }),
      output: z.object({ storyId: z.string(), path: z.string() }),
    },
    /** US-105: AI completeness check (read-only `quality_check` run, target epic). */
    'epicReview.aiCheck': { input: z.object({ projectId: z.string().min(1), epicId: z.string().min(1) }), output: SpecStart },
    /** US-102: moves the Ready stories of an epic to In Progress, each a human authorisation. */
    'board.startEpic': {
      input: z.object({ projectId: z.string().min(1), epicId: z.string().min(1) }),
      output: z.object({
        started: z.array(z.string()),
        failed: z.array(z.object({ storyId: z.string(), reason: z.string() })),
        skipped: z.array(z.object({ storyId: z.string(), status: BoardStatus })),
      }),
    },
    /** US-103 AC-3: moves the Ready stories of a wave (0-based) to In Progress. */
    'plan.startWave': {
      input: z.object({ projectId: z.string().min(1), wave: z.number().int().nonnegative() }),
      output: z.object({
        started: z.array(z.string()),
        failed: z.array(z.object({ storyId: z.string(), reason: z.string() })),
        skipped: z.array(z.object({ storyId: z.string(), status: BoardStatus })),
      }),
    },
    /** US-096 AC-2: creates the spec baseline tag on the base branch. */
    'baselines.create': {
      input: z.object({ projectId: z.string().min(1), tag: z.string().min(1).max(200) }),
      output: Baseline,
    },
    /** US-099: reverts the changes of a chat message (`runId`) or one file (`changeId`); `confirm` overrides later edits. */
    'chat.revert': {
      input: z.object({
        runId: z.string().min(1).optional(),
        changeId: z.string().min(1).optional(),
        confirm: z.boolean().optional(),
      }),
      output: z.union([
        z.object({ reverted: z.array(z.string()) }),
        z.object({
          needsConfirmation: z.array(
            z.object({ changeId: z.string(), path: z.string(), baseline: z.string(), chat: z.string(), current: z.string() }),
          ),
        }),
      ]),
    },
    /** US-095: capture and triage ideas. */
    'ideas.capture': {
      input: z.object({
        projectId: z.string().min(1),
        text: z.string().min(1).max(500),
        note: z.string().max(5_000).optional(),
        source: z.enum(['menu', 'dashboard', 'shortcut', 'chat']),
      }),
      output: Idea,
    },
    'ideas.merge': {
      input: z.object({ projectId: z.string().min(1), ideaId: z.string().min(1), featureId: z.string().min(1) }),
      output: Idea,
    },
    'ideas.dismiss': {
      input: z.object({ projectId: z.string().min(1), ideaId: z.string().min(1), reason: z.string().min(1).max(1_000) }),
      output: Idea,
    },
    'features.wizard.update': {
      input: z.object({ wizardId: z.string().min(1), step: WizardStep, draft: WizardDraft }),
      output: FeatureWizard,
    },
    'features.wizard.discard': { input: z.object({ wizardId: z.string().min(1) }), output: z.object({}) },
    /** Feature impact (US-087): propose the trace items, edit, approve. */
    'impact.propose': { input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1) }), output: ImpactView },
    'impact.add': {
      input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1), ref: z.string().max(500) }),
      output: ImpactView,
    },
    'impact.remove': {
      input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1), itemId: z.string().min(1) }),
      output: ImpactView,
    },
    'impact.approve': { input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1) }), output: ImpactView },
    /** US-089: delta generation as a change set; accept / discard per item. */
    /** US-094 AC-2: withdraws a feature (terminal); deletes the chosen not-started stories. */
    'features.withdraw': {
      input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1), deleteStories: z.array(z.string().min(1)) }),
      output: z.object({ discarded: z.array(z.string()), deleted: z.array(z.string()), kept: z.array(z.string()) }),
    },
    'delta.generate': {
      input: z.object({
        projectId: z.string().min(1),
        featureId: z.string().min(1),
        phase: z.enum(['requirements', 'design', 'stories']),
      }),
      output: SpecStart,
    },
    /** US-093 AC-1: approves the epic choice (a new epic, or epics of the impact list to extend). */
    'delta.chooseEpic': {
      input: z.object({
        projectId: z.string().min(1),
        featureId: z.string().min(1),
        choice: z.union([
          z.object({ mode: z.literal('new'), title: z.string().optional() }),
          z.object({ mode: z.literal('extend'), epicIds: z.array(z.string().min(1)).min(1) }),
        ]),
      }),
      output: EpicProposal,
    },
    'delta.decide': { input: z.object({ itemId: z.string().min(1), decision: z.enum(['accept', 'discard']) }), output: ChangeSetView },
    'delta.acceptAll': { input: z.object({ changeSetId: z.string().min(1) }), output: ChangeSetView },
    /** US-090: applies the accepted items; files changed since the generation are conflicts (nothing of them applied). */
    'delta.apply': {
      input: z.object({
        changeSetId: z.string().min(1),
        /** US-091: a decision per affected in-flight story. */
        decisions: z.record(z.string(), z.enum(['continue', 'cancel', 'apply_in_corrections'])).optional(),
      }),
      output: z.union([
        z.object({ applied: z.array(z.string()), conflicts: z.array(z.string()) }),
        z.object({
          needsDecision: z.array(
            z.object({ storyId: z.string(), title: z.string(), status: z.string(), subState: z.string(), changes: z.array(z.string()) }),
          ),
        }),
      ]),
    },
    /** US-088: the read-only `impact` agent run (background), cancel. */
    'impact.analyse': { input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1) }), output: SpecStart },
    'impact.cancel': { input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1) }), output: z.object({}) },
    /** *Clear flag* of a potentially impacted element or story (US-086). */
    'impact.clear': { input: z.object({ projectId: z.string().min(1), elementId: z.string().min(1) }), output: z.object({}) },
    /** US-083: AI review and clarification of a wizard draft. */
    'features.wizard.review': { input: z.object({ wizardId: z.string().min(1) }), output: SpecStart },
    'features.wizard.answer': {
      input: z.object({ wizardId: z.string().min(1), answers: z.record(z.string(), z.string().max(5_000)) }),
      output: SpecStart,
    },
    'features.wizard.editPart': {
      input: z.object({
        wizardId: z.string().min(1),
        partId: z.string().min(1),
        removed: z.boolean().optional(),
        text: z.string().max(5_000).optional(),
      }),
      output: FeatureWizard,
    },
    'features.wizard.deferQuestion': {
      input: z.object({ wizardId: z.string().min(1), questionId: z.string().min(1) }),
      output: FeatureWizard,
    },
    'features.wizard.dismissCovered': { input: z.object({ wizardId: z.string().min(1) }), output: FeatureWizard },
    'features.wizard.withdraw': { input: z.object({ wizardId: z.string().min(1) }), output: z.object({}) },
    'features.wizard.merge': {
      input: z.object({ wizardId: z.string().min(1), featureId: z.string().min(1) }),
      output: z.object({ path: z.string() }),
    },
    'features.wizard.save': {
      input: z.object({ wizardId: z.string().min(1), title: z.string(), approve: z.boolean() }),
      output: z.object({ featureId: z.string(), path: z.string() }),
    },
    /** US-162: confirm all (or the given) unconfirmed assumptions of a run. */
    'assumptions.confirm': {
      input: z.object({ runId: z.string().min(1), questionIds: z.array(z.string().min(1)).optional() }),
      output: z.object({ ok: z.literal(true), confirmed: z.number().int().nonnegative() }),
    },
    /** US-162: override one assumption with another option of its question or an own text. */
    'assumptions.override': {
      input: z.union([
        z.object({ questionId: z.string().min(1), optionId: z.string().min(1) }).strict(),
        z.object({ questionId: z.string().min(1), text: z.string().max(5_000) }).strict(),
      ]),
      output: SpecDecision,
    },
    /** US-232 AC-1/AC-2 (FR-191, ADR-040 (2)): stores an image under `<spec root>/assets/`; the path relative to the document. */
    'specs.addAsset': {
      input: z.object({
        projectId: z.string().min(1),
        documentPath: z.string().min(1),
        name: z.string().min(1),
        bytes: z.custom<Uint8Array>((v) => v instanceof Uint8Array, 'Expected the image bytes'),
        mimeType: z.string(),
      }),
      output: z.union([
        z.object({ ok: z.literal(true), path: z.string(), assetPath: z.string() }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    /** US-160 AC-4: refused while questions of the run are open, unless `withoutAnswers` (cancels them). */
    /** US-207 AC-3: keeping a change to a Ready story asks first (`confirm`); `backToBacklog` also writes Draft + Backlog. */
    'specs.keep': {
      input: z.object({ runId: z.string().min(1), withoutAnswers: z.boolean().optional(), backToBacklog: z.boolean().optional() }),
      output: z.union([
        z.object({ ok: z.literal(true) }),
        z.object({ ok: z.literal(false), reason: z.string(), confirm: z.literal('back_to_backlog'), stories: z.array(z.string()) }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    'specs.discard': { input: z.object({ runId: z.string().min(1) }), output: SpecDecision },
    /** US-209: split a Backlog/Ready story — a read-only run proposing 2–4 parts. */
    'specs.split': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1), instruction: z.string().max(20_000).optional() }),
      output: SpecStart,
    },
    /** US-209 AC-2: writes the parts, supersedes the original and rewires its dependents in one change. */
    'specs.keepSplit': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.union([
        z.object({ ok: z.literal(true), storyIds: z.array(z.string()) }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    'specs.discardSplit': { input: z.object({ runId: z.string().min(1) }), output: SpecDecision },
    /** Ask agent to fix the validation issues (US-027 AC-4). */
    'specs.fix': { input: z.object({ runId: z.string().min(1) }), output: SpecStart },
    /** Health check on demand (US-013 AC-1). */
    'capabilities.refresh': { input: z.object({}), output: Capabilities },
    /** Commit spec changes (US-023, FR-072): only spec/** and .specforge/** on the current branch. */
    'specCommit.commit': {
      input: z.object({
        projectId: z.string().min(1),
        paths: z.array(z.string().min(1)).min(1),
        message: z.string().trim().min(1).max(10_000),
      }),
      output: z.union([z.object({ ok: z.literal(true), commit: z.string() }), z.object({ ok: z.literal(false), output: z.string() })]),
    },
    /** Merge check on window focus and *Refresh* (US-024 AC-1). */
    'merge.check': { input: z.object({ projectId: z.string().min(1) }), output: z.object({ merged: z.array(z.string()) }) },
    /** Recovery of a failed or interrupted run (US-055): retry (fresh or reusing the branch), resume, discard. */
    /** US-167 AC-2: the recorded human override of a stopped automatic gate — on to the next stage or Review. */
    'stories.continueAnyway': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: MoveOutcome,
    },
    /**
     * US-183 AC-2/AC-3: *Keep* — writes the drafted epic files for `names` and records name → id in the mapping's
     * `epicFiles`; no story file changes. All or nothing.
     */
    'epics.createFromNames': {
      input: z.object({ projectId: z.string().min(1), names: z.array(z.string().min(1)).min(1) }),
      output: z.union([
        z.object({ ok: z.literal(true), created: z.array(z.object({ name: z.string(), id: z.string(), path: z.string() })) }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    /** US-182 AC-3: writes `.specforge/mapping.yaml` (optimistic concurrency) and re-indexes the project. */
    'mapping.save': {
      input: z.object({ projectId: z.string().min(1), mapping: z.unknown(), expectedHash: z.string().nullable() }),
      output: MappingSaveResult,
    },
    /** US-182 AC-4: *Reset to standard layout* — removes the mapping file (front matter only again). */
    'mapping.reset': {
      input: z.object({ projectId: z.string().min(1), expectedHash: z.string().nullable() }),
      output: MappingSaveResult,
    },
    /** US-181 AC-3 (FR-155): *Clear blocked* — a human command; writes the cleared marker back in the file's own format. */
    'stories.clearBlocked': {
      /** `removeSection` (US-187, FR-162): also remove the blocker section — only on the user's explicit choice. */
      /** `then: 'ready'` (US-192, FR-165): move on to Ready in the same write (a project without its own Backlog value). */
      input: z.object({
        projectId: z.string().min(1),
        storyId: z.string().min(1),
        removeSection: z.boolean().optional(),
        then: z.literal('ready').optional(),
      }),
      output: MoveOutcome,
    },
    /**
     * US-205 (FR-177, ADR-038 (1)): replaces one section's body (or the title) of a Backlog/Ready story; every other byte
     * stays. A changed file returns the FR-012 conflict; a story that is not editable returns the reason.
     */
    'stories.saveSection': {
      input: z.object({
        projectId: z.string().min(1),
        storyId: z.string().min(1),
        sectionId: z.string().min(1),
        body: z.string(),
        expectedHash: z.string(),
      }),
      output: z.union([
        z.object({ ok: z.literal(true), hash: z.string() }),
        z.object({ ok: z.literal(false), conflict: z.object({ theirs: z.string(), theirsHash: z.string(), diff: z.string() }) }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    /** US-181 AC-5: *Mark as blocked…* with a reason (Backlog only). */
    'stories.markBlocked': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1), reason: z.string().max(500) }),
      output: MoveOutcome,
    },
    /** US-167 AC-2: a story in a work stage back to Ready; ends its pipeline pass (an active run is cancelled). */
    'stories.backToReady': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: MoveOutcome,
    },
    /**
     * US-170 AC-4 (FR-144, UC-059): corrections to a stage — a story in Review returns to `stageId` of its pass; the
     * correction run resumes that stage's session unless `fresh`, then the later stages run again by their gates.
     */
    'stories.returnToStage': {
      input: z.object({
        projectId: z.string().min(1),
        storyId: z.string().min(1),
        stageId: z.string().min(1),
        feedback: z.string().trim().min(1).max(20_000),
        fresh: z.boolean().optional(),
      }),
      output: MoveOutcome,
    },
    'board.runAction': {
      input: z.object({
        projectId: z.string().min(1),
        storyId: z.string().min(1),
        action: z.enum(['retry', 'resume', 'discard']),
        reuseBranch: z.boolean().optional(),
        removeWorktree: z.boolean().optional(),
      }),
      output: MoveOutcome,
    },
    /** Open a file of the story's run in the OS default editor (US-057 AC-3). */
    'review.openFile': {
      input: z.object({ projectId: z.string().min(1), runId: z.string().min(1), path: z.string().min(1) }),
      output: z.object({ ok: z.literal(true) }),
    },
    /** AI quality check of an artifact (US-029): read-only `quality_check` run. */
    'quality.check': { input: z.object({ projectId: z.string().min(1), path: z.string().min(1) }), output: SpecStart },
    /** *Apply fix*: a refine proposal of the finding's artifact / section. */
    'quality.applyFix': { input: z.object({ findingId: z.string().min(1) }), output: SpecStart },
    'quality.dismiss': { input: z.object({ findingId: z.string().min(1), reason: z.string().max(2000) }), output: SpecDecision },
    /** Creates `spec/01_intent/intent.md` from the template (US-028 AC-1); refused if it exists. */
    'intent.create': { input: z.object({ projectId: z.string().min(1) }), output: z.object({ path: z.string() }) },
    /** *Analyse intent* (US-028 AC-2): a read-only clarify run. */
    'clarify.start': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1) }),
      output: z.union([
        z.object({ ok: z.literal(true), clarificationId: z.string() }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    'clarify.answer': { input: z.object({ clarificationId: z.string().min(1), answers: Answers }), output: SpecDecision },
    'clarify.saveDraft': { input: z.object({ clarificationId: z.string().min(1), answers: Answers }), output: SpecDecision },
    'clarify.finish': { input: z.object({ clarificationId: z.string().min(1) }), output: SpecStart },
    'clarify.cancel': { input: z.object({ clarificationId: z.string().min(1) }), output: SpecDecision },
    /** Approve a story in Review (US-058 AC-1): Done; returns the merge instructions (SpecForge never merges). */
    'review.approve': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.union([
        z.object({
          ok: z.literal(true),
          merge: z.object({ baseBranch: z.string().nullable(), order: z.array(z.object({ storyId: z.string(), branch: z.string() })) }),
        }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    /** Reject (US-058 AC-2): back to Ready; git: branch marked rejected; non-git: optional restore of the run's files. */
    'review.reject': {
      input: z.object({
        projectId: z.string().min(1),
        storyId: z.string().min(1),
        reason: z.string().max(2000).optional(),
        restoreSnapshot: z.boolean().optional(),
      }),
      output: MoveOutcome,
    },
    /** Request corrections (US-059): back to In Progress; resumes the agent session unless `fresh`. */
    'review.requestCorrections': {
      input: z.object({
        projectId: z.string().min(1),
        storyId: z.string().min(1),
        feedback: z.string().trim().min(1).max(20_000),
        fresh: z.boolean().optional(),
      }),
      output: MoveOutcome,
    },
    /** Epic management (US-035): create, merge, split, reorder, delete (stories → No epic), approve all. */
    'epics.create': {
      input: z.object({ projectId: z.string().min(1), title: z.string().trim().min(1).max(200) }),
      output: z.object({ id: z.string(), path: z.string() }),
    },
    'epics.merge': {
      input: z.object({ projectId: z.string().min(1), sourceId: z.string().min(1), targetId: z.string().min(1) }),
      output: z.object({}),
    },
    'epics.split': {
      input: z.object({
        projectId: z.string().min(1),
        epicId: z.string().min(1),
        storyIds: z.array(z.string()).min(1),
        title: z.string().trim().min(1).max(200),
      }),
      output: z.object({ id: z.string(), path: z.string() }),
    },
    'epics.reorder': { input: z.object({ projectId: z.string().min(1), epicIds: z.array(z.string()) }), output: z.object({}) },
    'epics.delete': { input: z.object({ projectId: z.string().min(1), epicId: z.string().min(1) }), output: z.object({}) },
    'epics.approveAll': { input: z.object({ projectId: z.string().min(1) }), output: z.object({ approved: z.array(z.string()) }) },
    /** Moves a story to another epic lane (US-039 AC-3); null = No epic. */
    'stories.setEpic': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1), epicId: z.string().min(1).nullable() }),
      output: z.object({}),
    },
    /** Read-only project chat (US-062). */
    /** US-211: `contextPaths` — workspace files attached to the thread (named in every message's context). */
    'chat.createThread': {
      input: z.object({
        projectId: z.string().min(1),
        title: z.string().max(200),
        contextPaths: z.array(z.string().min(1)).max(20).optional(),
      }),
      output: z.object({ id: z.string(), title: z.string() }),
    },
    'chat.send': { input: z.object({ threadId: z.string().min(1), text: z.string().trim().min(1).max(20_000) }), output: SpecStart },
    'runs.cancel': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.union([z.object({ ok: z.literal(true) }), z.object({ ok: z.literal(false), reason: z.string() })]),
    },
    /** Confirmed close with active runs: they are stopped and marked Interrupted (US-049 AC-2). */
    'runs.interruptAll': {
      input: z.object({}),
      output: z.object({}),
    },
    /** `stageId` (US-166, Release 4): move the story to that pipeline stage (`to` is then `in_progress`). */
    'board.move': {
      input: z.object({
        projectId: z.string().min(1),
        storyId: z.string().min(1),
        to: BoardStatus,
        beforeStoryId: z.string().nullable(),
        stageId: z.string().min(1).optional(),
        /** US-201 (FR-174): Backlog → Ready also removes the story's settled blocker section. */
        removeBlockerSection: z.boolean().optional(),
      }),
      output: MoveOutcome,
    },
    'projects.rename': {
      input: z.object({ projectId: z.string().min(1), name: z.string() }),
      output: z.object({}),
    },
    'projects.remove': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({}),
    },
    'projects.locate': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1) }),
      output: z.object({}),
    },
    'rules.setGlobalDisabled': {
      input: z.object({ projectId: z.string().min(1), ruleId: z.string().min(1), disabled: z.boolean() }),
      output: z.object({}),
    },
    'stories.addDependency': {
      input: z.object({
        projectId: z.string().min(1),
        from: z.string().min(1),
        to: z.string().min(1),
        type: DependencyType,
        rationale: z.string().optional(),
      }),
      output: DependencyChange,
    },
    'stories.removeDependency': {
      input: z.object({ projectId: z.string().min(1), from: z.string().min(1), to: z.string().min(1), type: DependencyType }),
      output: DependencyChange,
    },
  },
  queries: {
    'system.info': {
      input: z.object({}),
      output: z.object({ contractVersion: z.string(), platform: z.string() }),
    },
    'projects.gitAvailable': {
      input: z.object({}),
      output: z.object({ available: z.boolean() }),
    },
    // US-068: what a picked folder holds (SpecForge project, empty, or other content);
    // US-079: other content also reports its Git state and a suggested specification folder.
    'projects.inspectFolder': {
      input: z.object({ path: z.string().min(1) }),
      output: z.object({
        kind: z.enum(['project', 'empty', 'notEmpty']),
        git: z.enum(['none', 'root', 'subfolder']).optional(),
        suggestedSpecRoot: z.string().optional(),
        /** US-179: an existing specification folder (holding `01_intent/` or `04_user_stories/`). */
        detectedSpecRoot: z.string().nullable().optional(),
      }),
    },
    // US-079 AC-3: why a specification folder cannot be used for adopting `path` (null: valid).
    'projects.checkSpecRoot': {
      input: z.object({ path: z.string().min(1), specRoot: z.string() }),
      output: z.object({ problem: z.string().nullable(), importable: z.boolean().optional() }),
    },
    /**
     * US-179 AC-2: the import preview of `specRoot` in the folder `path` (no project yet); without `mapping` the
     * pre-filled one (standard layout + column suggestions + approval defaults, FR-156) is returned with it.
     */
    'mapping.preview': {
      input: z.object({ path: z.string().min(1), specRoot: z.string(), mapping: SpecMappingValue.optional() }),
      output: z.object({ mapping: SpecMappingValue, preview: ImportPreviewValue }),
    },
    /** US-183 AC-2 (FR-159): one Draft epic per epic name without an epic file — nothing is written. */
    'epics.draftFromNames': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({ drafts: z.array(EpicDraftValue) }),
    },
    /** US-182: the project's mapping file (null mapping: no file — front matter only — or an invalid file). */
    'mapping.get': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        mapping: SpecMappingValue.nullable(),
        source: z.enum(['file', 'none']),
        hash: z.string().nullable(),
        valid: z.boolean(),
        issues: z.array(PipelineIssue),
        standard: SpecMappingValue,
      }),
    },
    /** US-182 AC-2: the live preview of an unsaved mapping draft against the open project's files (nothing is written). */
    'mapping.previewProject': {
      input: z.object({ projectId: z.string().min(1), mapping: z.unknown() }),
      output: z.union([
        z.object({ ok: z.literal(true), preview: ImportPreviewValue }),
        z.object({ ok: z.literal(false), issues: z.array(PipelineIssue) }),
      ]),
    },
    'artifacts.list': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(
        z.object({
          kind: z.string(),
          label: z.string(),
          artifacts: z.array(
            z.object({
              path: z.string(),
              approval: z.enum(['draft', 'approved']),
              invalid: z.string().nullable(),
              impacted: z.boolean().optional(),
            }),
          ),
        }),
      ),
    },
    'artifacts.generationCheck': {
      input: z.object({ projectId: z.string().min(1), target: z.enum(['requirements', 'design', 'epics', 'stories', 'test_concepts']) }),
      output: z.object({ drafts: z.array(z.string()), warning: z.string().nullable() }),
    },
    /** US-106: revisions of an artifact (git log + working state, or local revisions in non-git mode), newest first. */
    'artifact.history': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1) }),
      output: z.array(
        z.object({
          id: z.string(),
          source: z.enum(['working', 'commit', 'local']),
          label: z.string(),
          at: z.string().nullable(),
          author: z.string().optional(),
          runId: z.string().nullable().optional(),
        }),
      ),
    },
    /** US-106: the content of two revisions for the diff view. */
    'artifact.compare': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1), before: z.string().min(1), after: z.string().min(1) }),
      output: z.object({ before: z.string(), after: z.string() }),
    },
    'artifact.read': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1) }),
      output: z.object({ content: z.string(), hash: z.string() }),
    },
    'settings.get': {
      input: z.object({ projectId: z.string().nullable() }),
      output: z.object({
        global: AgentSettingsView,
        project: AgentSettingsView.nullable(),
        effective: AgentSettingsView,
        exec: ExecDefaults,
        /** Models reported by the runtime's capabilities (empty until an adapter reports them). */
        modelSuggestions: z.array(z.string()),
      }),
    },
    'specs.review': { input: z.object({ runId: z.string().min(1) }), output: SpecReview.nullable() },
    /** US-210: the split proposal of a split run (parts, dependents that will depend on all parts). */
    'specs.splitProposal': {
      input: z.object({ runId: z.string().min(1) }),
      output: z
        .object({
          runId: z.string(),
          state: z.enum(['running', 'open', 'failed', 'cancelled', 'kept', 'discarded', 'superseded']),
          reason: z.string().nullable(),
          storyId: z.string().nullable(),
          parts: z.array(
            z.object({ title: z.string(), size: z.enum(['XS', 'S', 'M', 'L']), body: z.string(), dependsOn: z.array(z.number()) }),
          ),
          dependents: z.array(z.string()),
        })
        .nullable(),
    },
    /** The running or undecided codebase analysis (US-080). */
    'specs.openAnalysis': { input: z.object({ projectId: z.string().min(1) }), output: SpecReview.nullable() },
    /** US-080 AC-1: the workspace holds code besides the specifications (offers *Analyse codebase*). */
    'specs.analysisAvailable': { input: z.object({ projectId: z.string().min(1) }), output: z.object({ available: z.boolean() }) },
    /** The running or not yet decided specification run of a target (to resume the review). */
    'specs.openReview': {
      input: z.object({ projectId: z.string().min(1), target: z.enum(['requirements', 'design', 'epics', 'stories', 'test_concepts']) }),
      output: SpecReview.nullable(),
    },
    'capabilities.get': { input: z.object({}), output: Capabilities },
    'specCommit.status': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({ files: z.array(z.object({ path: z.string(), change: z.enum(['A', 'M', 'D']) })), message: z.string() }),
    },
    'specCommit.diff': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1) }),
      output: z.object({ patch: z.string() }),
    },
    /** What the recovery actions of a stopped story offer (US-055 AC-1). */
    'runs.recovery': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({
        lastRunId: z.string().nullable(),
        resumable: z.boolean(),
        gitMode: z.boolean(),
        hasWorktree: z.boolean(),
        /** US-170 AC-3: the stage of the stopped run; Retry and Resume stay in it, Discard is Back to Ready. */
        stage: z.object({ id: z.string(), name: z.string() }).nullable().optional(),
      }),
    },
    /** Review of a story (US-057 AC-1/AC-2): latest run with its result, computed changes and overlap warnings. */
    'review.get': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({
        runId: z.string().nullable(),
        overlaps: z.array(z.object({ storyId: z.string(), files: z.array(z.string()) })),
        gitMode: z.boolean(),
      }),
    },
    /**
     * US-171 (FR-151, UF-28): the stage timeline of the story's pass (open, or the one that brought it to Review) — per
     * pinned stage the skill and version of its latest run, outcome, duration, commit and counters — and the overall
     * diff of the story branch (the default view). Empty entries without a pass (Classic pipeline).
     */
    'stories.timeline': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({
        passId: z.string().nullable(),
        entries: z.array(
          z.object({
            stageId: z.string(),
            name: z.string(),
            seq: z.number().int(),
            writeScope: z.enum(['none', 'code']),
            skill: z
              .object({
                name: z.string(),
                source: z.enum(['base', 'project']),
                version: z.string(),
                baseVersion: z.string(),
                changed: z.boolean(),
              })
              .nullable(),
            status: z.enum(['done', 'failed', 'running', 'waiting', 'not_started']),
            current: z.boolean(),
            runId: z.string().nullable(),
            attempts: z.number().int(),
            outcome: z.string().nullable(),
            reason: z.string().nullable(),
            startedAt: z.string().nullable(),
            endedAt: z.string().nullable(),
            durationMs: z.number().nullable(),
            commit: z.string().nullable(),
            counts: z.object({
              decisions: z.number().int(),
              deviations: z.number().int(),
              questions: z.number().int(),
              openQuestions: z.number().int(),
              assumptions: z.number().int(),
              unconfirmedAssumptions: z.number().int(),
              dodMet: z.number().int(),
              dodTotal: z.number().int(),
            }),
            needsCorrection: z.boolean(),
            hasPlan: z.boolean(),
            files: z.number().int(),
          }),
        ),
        /** Base … story branch: the run whose `review.fileVersions` shows it, and its changed files. */
        overall: z.object({
          runId: z.string().nullable(),
          files: z.array(
            z.object({
              path: z.string(),
              change: z.enum(['A', 'M', 'D']),
              additions: z.number().int(),
              deletions: z.number().int(),
            }),
          ),
        }),
      }),
    },
    /**
     * Before/after contents of one changed file (vs. the run's base commit or snapshot). US-171 AC-3: `scope: 'stage'`
     * compares a stage run's commit with the commit the stage started from.
     */
    'review.fileVersions': {
      input: z.object({
        projectId: z.string().min(1),
        runId: z.string().min(1),
        path: z.string().min(1),
        scope: z.enum(['run', 'stage']).optional(),
      }),
      output: z.object({ before: z.string().nullable(), after: z.string().nullable(), binary: z.boolean() }),
    },
    /** Permission log of a run (US-057 AC-3, US-052 AC-3). */
    'runs.permissions': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.array(
        z.object({
          id: z.string(),
          toolName: z.string(),
          input: z.record(z.string(), z.unknown()),
          outsideWorkspace: z.boolean(),
          requestedAt: z.string(),
          decision: z.enum(['allow', 'deny']).nullable(),
          decidedBy: z.string().nullable(),
          message: z.string().nullable(),
        }),
      ),
    },
    'quality.findings': {
      input: z.object({ projectId: z.string().min(1), path: z.string().min(1).optional() }),
      output: z.array(
        z.object({
          id: z.string(),
          artifactPath: z.string(),
          elementId: z.string().nullable(),
          severity: z.enum(['critical', 'major', 'minor', 'info']),
          category: z.string(),
          explanation: z.string(),
          suggestedFix: z.string(),
          state: z.enum(['open', 'applied', 'dismissed']),
          dismissReason: z.string().nullable(),
          fixRunId: z.string().nullable(),
        }),
      ),
    },
    /** Phase stepper (US-033): status, loop step and availability per phase; the recommended phase; soft-gate inputs. */
    'phases.status': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        phases: z.array(
          z.object({
            phase: z.enum(['intent', 'requirements', 'design', 'stories', 'kanban']),
            state: z.enum(['not_started', 'in_progress', 'awaiting_approval', 'approved', 'impacted']),
            step: z.enum(['write', 'quality_check', 'review', 'approve']),
            enabled: z.boolean(),
            unapprovedInputs: z.array(z.string()),
          }),
        ),
        recommended: z.enum(['intent', 'requirements', 'design', 'stories', 'kanban']),
        /** US-084 AC-4: all initial epics are Done. */
        maintenance: z.boolean(),
      }),
    },
    'clarify.current': { input: z.object({ projectId: z.string().min(1), path: z.string().min(1) }), output: Clarification.nullable() },
    /** Whether corrections can resume the agent session of the story's last run (US-059). */
    'review.correctionOptions': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({
        resumable: z.boolean(),
        reason: z.string().nullable(),
        /**
         * US-170 AC-1: the stages of the pass that brought the story to Review (absent outside a pipeline pass), each
         * with whether its latest session can be resumed; the default is the last stage that changed code.
         */
        stages: z
          .array(
            z.object({
              id: z.string(),
              name: z.string(),
              writeScope: z.enum(['none', 'code']),
              resumable: z.boolean(),
              reason: z.string().nullable(),
            }),
          )
          .optional(),
        defaultStageId: z.string().optional(),
      }),
    },
    'review.rejectedBranches': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.array(z.string()),
    },
    /** Traceability (US-034): upstream and downstream links of an element, story, run or changed file. */
    'trace.get': {
      input: z.object({
        projectId: z.string().min(1),
        target: z.object({ kind: z.enum(['element', 'run', 'file']), id: z.string().min(1) }),
      }),
      output: z.object({ node: TraceNode, upstream: z.array(TraceNode), downstream: z.array(TraceNode), issues: z.array(z.string()) }),
    },
    /** Links to unknown IDs in all artifacts (US-034 AC-3). */
    'trace.issues': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(z.object({ path: z.string(), message: z.string() })),
    },
    'epics.list': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        epics: z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            approval: z.enum(['draft', 'approved']),
            path: z.string(),
            stories: z.array(z.string()),
            requirements: z.array(z.string()),
          }),
        ),
        /** Must-have requirements not covered by any epic (coverage strip, US-035 AC-2). */
        uncovered: z.array(z.string()),
      }),
    },
    /** Feature intents with their derived lifecycle (US-081, FR-104). */
    /** Potentially impacted elements and stories (US-086, FR-017/FR-071); orphaned = the ID no longer exists. */
    'impact.flags': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(
        z.object({
          elementId: z.string(),
          sourceRef: z.string(),
          reason: z.string(),
          flaggedAt: z.string(),
          path: z.string().nullable(),
          orphaned: z.boolean(),
        }),
      ),
    },
    'impact.view': { input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1) }), output: ImpactView },
    /** US-091: pending correction feedback from *Apply in corrections*. */
    'inflight.feedback': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({ feedback: z.string().nullable() }),
    },
    'delta.changeSet': {
      input: z.object({
        projectId: z.string().min(1),
        featureId: z.string().min(1),
        phase: z.enum(['requirements', 'design', 'stories']),
      }),
      output: ChangeSetView.nullable(),
    },
    'board.startEpicPreview': {
      input: z.object({ projectId: z.string().min(1), epicId: z.string().min(1) }),
      output: z.object({ start: z.array(z.string()), skipped: z.array(z.object({ storyId: z.string(), status: BoardStatus })) }),
    },
    /** US-111: open and deferred decision items (synchronised with the artifacts). */
    'decisions.list': { input: z.object({ projectId: z.string().min(1) }), output: z.array(DecisionItem) },
    /** US-112 AC-2: the decided items and the artifact changes before *Apply*. */
    'decisions.preview': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        decisions: z.array(DecisionItem),
        changes: z.array(z.object({ path: z.string(), before: z.string(), after: z.string() })),
      }),
    },
    /** US-104: stories with review outcomes, union of changed files, epic acceptance criteria, AI check (US-105). */
    'epicReview.get': {
      input: z.object({ projectId: z.string().min(1), epicId: z.string().min(1) }),
      output: z.object({
        epic: z.object({
          id: z.string(),
          title: z.string(),
          goal: z.string(),
          status: z.enum(['not_started', 'in_progress', 'ready_for_review', 'done', 'merged']),
          progress: z.object({ done: z.number(), total: z.number(), doneWeight: z.number(), totalWeight: z.number() }),
        }),
        stories: z.array(
          z.object({
            storyId: z.string(),
            title: z.string(),
            status: BoardStatus,
            runId: z.string().nullable(),
            runs: z.number().int(),
            corrections: z.number().int(),
            summary: z.string().nullable(),
          }),
        ),
        files: z.array(
          z.object({
            path: z.string(),
            changes: z.array(
              z.object({
                storyId: z.string(),
                runId: z.string(),
                change: z.enum(['A', 'M', 'D']),
                additions: z.number(),
                deletions: z.number(),
              }),
            ),
          }),
        ),
        criteria: z.array(z.object({ id: z.string(), text: z.string(), checked: z.boolean() })),
        outcome: z.enum(['confirmed', 'skipped']).nullable(),
        aiCheck: z
          .object({
            runId: z.string(),
            status: z.enum(['running', 'completed', 'failed']),
            reason: z.string().optional(),
            items: z.array(
              z.object({
                id: z.string(),
                text: z.string(),
                covered: z.boolean(),
                explanation: z.string(),
                followUp: z.object({ title: z.string(), description: z.string().optional() }).optional(),
              }),
            ),
          })
          .nullable(),
      }),
    },
    /** US-103: implementation waves, critical path and the derived epic graph. */
    'plan.get': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        limit: z.number().int(),
        waves: z.array(
          z.object({
            index: z.number().int(),
            size: z.number(),
            stories: z.array(
              z.object({
                id: z.string(),
                title: z.string(),
                status: BoardStatus,
                epicId: z.string().nullable(),
                size: z.string().nullable(),
              }),
            ),
          }),
        ),
        criticalPath: z.array(z.string()),
        epicEdges: z.array(z.object({ from: z.string(), to: z.string() })),
      }),
    },
    'plan.wavePreview': {
      input: z.object({ projectId: z.string().min(1), wave: z.number().int().nonnegative() }),
      output: z.object({ start: z.array(z.string()), skipped: z.array(z.object({ storyId: z.string(), status: BoardStatus })) }),
    },
    'baselines.offer': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        available: z.boolean(),
        reason: z.string().nullable(),
        uncommitted: z.array(z.string()),
        nextTag: z.string(),
        features: z.array(z.object({ id: z.string(), title: z.string() })),
        epics: z.array(z.object({ id: z.string(), title: z.string() })),
      }),
    },
    'baselines.list': { input: z.object({ projectId: z.string().min(1) }), output: z.array(Baseline) },
    /** US-096 AC-3: the file at the baseline and now. */
    'baselines.compare': {
      input: z.object({ projectId: z.string().min(1), tag: z.string().min(1), path: z.string().min(1) }),
      output: z.object({ before: z.string().nullable(), after: z.string().nullable() }),
    },
    'ideas.list': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({ ideas: z.array(Idea), untriaged: z.number().int().nonnegative() }),
    },
    'delta.epicProposal': {
      input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1) }),
      output: EpicProposal,
    },
    'features.list': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(FeatureView),
    },
    'features.wizard.get': { input: z.object({ wizardId: z.string().min(1) }), output: FeatureWizard.nullable() },
    'features.wizard.drafts': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(z.object({ id: z.string(), title: z.string(), step: WizardStep, updatedAt: z.string() })),
    },
    'features.wizard.preview': {
      input: z.object({ wizardId: z.string().min(1), title: z.string().optional() }),
      output: z.object({ featureId: z.string(), title: z.string(), path: z.string(), content: z.string() }),
    },
    'features.get': {
      input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1) }),
      output: FeatureView.extend({
        links: z.array(z.object({ id: z.string(), type: z.string() })),
        impact: ImpactView.nullable(),
        /** US-091: in-flight decisions of the feature. */
        decisions: z.array(
          z.object({ storyId: z.string(), decision: z.enum(['continue', 'cancel', 'apply_in_corrections']), decidedAt: z.string() }),
        ),
        /** Status changes (US-094 AC-3), newest first. */
        events: z
          .array(
            z.object({
              projectId: z.string(),
              featureId: z.string(),
              status: z.enum(['draft', 'approved', 'in_delivery', 'done', 'withdrawn']),
              note: z.string().nullable(),
              at: z.string(),
            }),
          )
          .optional(),
      }).nullable(),
    },
    /** US-094 AC-2: what *Withdraw* would discard, keep and ask about. */
    'features.withdrawPreview': {
      input: z.object({ projectId: z.string().min(1), featureId: z.string().min(1) }),
      output: z.object({
        openChangeSets: z.array(z.string()),
        appliedChanges: z.array(z.string()),
        notStartedStories: z.array(z.string()),
        blockedBy: z.string().nullable(),
      }),
    },
    /** Dashboard (US-061): statistics, runs, decisions, activity, artifacts per phase and epics. */
    'dashboard.get': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        storyCounts: z.record(BoardStatus, z.number().int()),
        progress: z.object({ done: z.number().int(), total: z.number().int() }),
        runs: z.object({ active: z.number().int(), queued: z.number().int() }),
        pendingDecisions: z.number().int(),
        unmerged: z.number().int(),
        /** Runs and feature status changes (US-094 AC-3); `runId` is null for feature events. */
        activity: z.array(
          z.object({
            runId: z.string().nullable(),
            storyId: z.string().nullable(),
            featureId: z.string().optional(),
            label: z.string(),
            at: z.string(),
          }),
        ),
        artifacts: z.array(
          z.object({
            phase: z.enum(['intent', 'requirements', 'design', 'stories']),
            items: z.array(z.object({ path: z.string(), approval: z.enum(['draft', 'approved']), impacted: z.boolean() })),
          }),
        ),
        epics: z.array(
          z.object({
            epicId: z.string(),
            title: z.string(),
            status: z.enum(['not_started', 'in_progress', 'ready_for_review', 'done', 'merged']),
            progress: z.object({ done: z.number(), total: z.number(), doneWeight: z.number(), totalWeight: z.number() }),
          }),
        ),
        kanbanEnabled: z.boolean(),
        /** US-250 (FR-202): ADRs per status, the proposed ones and the three latest; null before the design phase. */
        decisions: z
          .object({
            byStatus: z.record(DecisionStatusSchema, z.number().int()),
            proposed: z.array(DecisionEntrySchema),
            latest: z.array(DecisionEntrySchema),
          })
          .nullable()
          .optional(),
      }),
    },
    'chat.threads': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(
        z.object({
          id: z.string(),
          title: z.string(),
          updatedAt: z.string(),
          active: z.boolean(),
          contextPaths: z.array(z.string()).optional(),
        }),
      ),
    },
    'chat.messages': { input: z.object({ threadId: z.string().min(1) }), output: z.array(ChatMessageView) },
    /** US-098 AC-3: baseline and new content of one changed file. */
    'chat.changeDiff': {
      input: z.object({ changeId: z.string().min(1) }),
      output: z.object({ path: z.string(), before: z.string().nullable(), after: z.string().nullable() }),
    },
    'runs.active': {
      input: z.object({}),
      // US-159 AC-4: `awaitingAnswer` — the run waits for an answer; its questions stay open when SpecForge closes.
      output: z.array(
        z.object({ runId: z.string(), projectId: z.string(), storyId: z.string(), title: z.string(), awaitingAnswer: z.boolean() }),
      ),
    },
    /** US-121: skills a run used (`run_skill`); `changed` when the current effective skill differs. Empty before R3. */
    'runs.skills': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.array(
        z.object({
          artifact: SkillType,
          source: z.enum(['base', 'project']),
          mode: SkillMode.nullable(),
          contentHash: z.string(),
          baseVersion: z.string(),
          /** US-149: rules of the skill version the run used (empty for runs before R4). */
          rules: z.array(z.object({ id: z.string(), text: z.string() })).default([]),
          changed: z.boolean(),
        }),
      ),
    },
    /**
     * US-151 (FR-150, ADR-035): the decisions a run reported, in report order, and the rule snapshot of the skills it used
     * (texts of the version used, NFR-040). An empty list means *no decisions reported*.
     */
    'runs.decisions': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.object({
        decisions: z.array(
          z.object({
            seq: z.number(),
            text: z.string(),
            ruleIds: z.array(z.string()),
            unknownRuleIds: z.array(z.string()),
            rationale: z.string(),
            deviation: z.boolean(),
            deviationReason: z.string().nullable(),
          }),
        ),
        rules: z.array(z.object({ artifact: SkillType, id: z.string(), text: z.string() })),
      }),
    },
    /** US-156: open agent questions of the project, oldest first (pending queue and question card, US-158). */
    /** US-158 AC-5: the questions of a run with their answers (run panel *Questions* tab). */
    'questions.history': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.object({
        questions: z.array(
          z.object({
            id: z.string(),
            batchId: z.string(),
            seq: z.number().int(),
            text: z.string(),
            status: z.enum(['open', 'answered', 'assumed', 'confirmed', 'overridden', 'cancelled']),
            /** The chosen option's label or the own answer (redacted); null while open or cancelled. */
            answer: z.string().nullable(),
            ownAnswer: z.boolean(),
            /** US-161: a non-blocking question the agent answered itself, with its rationale. */
            assumption: z.boolean().default(false),
            rationale: z.string().nullable().default(null),
            askedAt: z.string(),
            answeredAt: z.string().nullable(),
          }),
        ),
      }),
    },
    /** US-162 (FR-148): the run's assumptions, whether an override marked it *needs correction*, and the feedback. */
    'assumptions.list': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.object({
        assumptions: z.array(
          z.object({
            id: z.string(),
            text: z.string(),
            chosen: z.string(),
            rationale: z.string().nullable(),
            ruleIds: z.array(z.string()),
            options: z.array(z.object({ id: z.string(), label: z.string(), tradeoffs: z.string().optional() })),
            status: z.enum(['assumed', 'confirmed', 'overridden']),
            override: z.string().nullable(),
            decidedAt: z.string().nullable(),
          }),
        ),
        needsCorrection: z.boolean(),
        /** *Request corrections* text for the overridden assumptions; empty without overrides. */
        feedback: z.string(),
      }),
    },
    'questions.pending': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        questions: z.array(
          z.object({
            id: z.string(),
            runId: z.string(),
            storyId: z.string().nullable(),
            batchId: z.string(),
            seq: z.number(),
            text: z.string(),
            why: z.string().nullable(),
            ruleIds: z.array(z.string()),
            options: z.array(z.object({ id: z.string(), label: z.string(), tradeoffs: z.string().optional() })),
            recommendedOptionId: z.string().nullable(),
            allowOwn: z.boolean(),
            askedAt: z.string(),
          }),
        ),
      }),
    },
    'runs.context': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.object({ context: z.string().nullable() }),
    },
    'runs.result': {
      input: z.object({ runId: z.string().min(1) }),
      output: z
        .object({
          result: z
            .object({
              outcome: z.enum(['success', 'partial', 'failed']),
              summary: z.string(),
              tests: z.object({ run: z.number(), passed: z.number(), failed: z.number() }).optional(),
              coverage: z.number().optional(),
              changedFiles: z.array(z.string()),
              openIssues: z.array(z.string()),
              recommendations: z.array(z.object({ type: z.string(), text: z.string() })),
              /** Plan of a planning stage (US-166). */
              plan: z.string().optional(),
            })
            .nullable(),
          unavailableReason: z.string().nullable(),
          computedFiles: z.array(
            z.object({ path: z.string(), change: z.enum(['A', 'M', 'D']), additions: z.number(), deletions: z.number() }),
          ),
          /** Definition-of-done item reports (US-122); empty for runs without a DoD. */
          dodItems: z
            .array(
              z.object({
                itemId: z.string(),
                /** Item text from the skill at run start; older rows have none (US-125). */
                text: z.string().default(''),
                status: z.enum(['met', 'not_met', 'not_applicable', 'not_reported']),
                note: z.string().nullable(),
              }),
            )
            .default([]),
        })
        .nullable(),
    },
    'runs.events': {
      input: z.object({
        runId: z.string().min(1),
        afterSeq: z.number().int().nonnegative().optional(),
        limit: z.number().int().positive().max(10_000).optional(),
      }),
      output: z.array(z.object({ seq: z.number().int(), ts: z.string(), type: z.string(), payload: z.unknown() })),
    },
    /** Full-text search in a run's log (US-054 AC-3, NFR-005): matching event sequence numbers. */
    'runs.search': {
      input: z.object({ runId: z.string().min(1), query: z.string().max(500) }),
      output: z.object({ seqs: z.array(z.number().int()), total: z.number().int().nonnegative() }),
    },
    /** Execution view (US-054 AC-1): active runs, queued stories, recent runs. */
    'runs.overview': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(
        z.object({
          runId: z.string().nullable(),
          storyId: z.string().nullable(),
          title: z.string(),
          kind: z.string(),
          status: z.string(),
          queuedAt: z.string().nullable(),
          startedAt: z.string().nullable(),
          endedAt: z.string().nullable(),
          touchedFiles: z.number().int().nonnegative(),
          pendingPrompts: z.number().int().nonnegative(),
          /** US-108: provider and model as reported by the adapter (null = n/a). */
          provider: z.string().nullable().optional(),
          model: z.string().nullable().optional(),
          /** US-109: usage as reported by the runtime (null = n/a). */
          usage: z
            .object({ inputTokens: z.number().optional(), outputTokens: z.number().optional(), costUsd: z.number().optional() })
            .nullable()
            .optional(),
        }),
      ),
    },
    /** US-109: usage per project and phase (as reported by the runtime), optionally since an instant. */
    'usage.summary': {
      input: z.object({ projectId: z.string().min(1), since: z.string().nullable() }),
      output: z.object({
        runtime: z.string(),
        total: z.object({
          costUsd: z.number(),
          inputTokens: z.number(),
          outputTokens: z.number(),
          runs: z.number().int(),
          unreported: z.number().int(),
        }),
        phases: z.array(
          z
            .object({
              costUsd: z.number(),
              inputTokens: z.number(),
              outputTokens: z.number(),
              runs: z.number().int(),
              unreported: z.number().int(),
            })
            .extend({ phase: z.enum(['intent', 'requirements', 'design', 'stories', 'implementation', 'chat', 'other']) }),
        ),
      }),
    },
    'runs.list': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(
        z.object({
          id: z.string(),
          storyId: z.string().nullable(),
          kind: z.string(),
          status: z.string(),
          startTrigger: z.string().nullable(),
          failureReason: z.string().nullable(),
          configSnapshot: z.unknown(),
          createdAt: z.string(),
          endedAt: z.string().nullable(),
          /** Pipeline stage runs (US-166). */
          stageId: z.string().nullable().optional(),
          passId: z.string().nullable().optional(),
          stageSeq: z.number().nullable().optional(),
          stageTransition: z.enum(['start', 'advance', 'return']).nullable().optional(),
          provider: z.string().nullable().optional(),
          model: z.string().nullable().optional(),
          usage: z
            .object({ inputTokens: z.number().optional(), outputTokens: z.number().optional(), costUsd: z.number().optional() })
            .nullable()
            .optional(),
        }),
      ),
    },
    'setup.state': {
      input: z.object({}),
      output: z.object({
        setupState: z.enum(['not_started', 'incomplete', 'complete']),
        steps: z.array(
          z.object({ id: SetupStepId, label: z.string(), status: z.enum(['ok', 'warning', 'missing', 'skipped']), detail: z.string() }),
        ),
      }),
    },
    /** US-110: environment status in Settings (never secret values). */
    'setup.environment': {
      input: z.object({}),
      output: z.object({
        runtime: z.object({
          status: z.enum(['ok', 'warning', 'missing', 'skipped']),
          path: z.string().nullable(),
          version: z.string().nullable(),
          verified: z.boolean(),
          detail: z.string(),
        }),
        provider: z.object({
          status: z.enum(['ok', 'warning', 'missing', 'skipped']),
          kind: z.string().nullable(),
          label: z.string().nullable(),
          connection: z.enum(['ok', 'failed', 'untested']).nullable(),
          settings: z.array(z.object({ name: z.string(), value: z.string().nullable() })),
          fields: z.record(z.string(), z.string()),
          /** US-133 AC-2: suggested name of a new Anthropic API key. */
          suggestedKeyName: z.string(),
        }),
        git: z.object({ status: z.enum(['ok', 'warning', 'missing', 'skipped']), version: z.string().nullable(), detail: z.string() }),
        rules: z.object({ count: z.number().int() }),
      }),
    },
    /** US-134 AC-2: existing cloud credentials, by presence only (no secret values). */
    'setup.cloudCredentials': {
      input: z.object({}),
      output: z.object({
        bedrock: z.object({ items: z.array(DetectedCredential), profiles: z.array(z.string()) }),
        vertex: z.object({ items: z.array(DetectedCredential) }),
        foundry: z.object({ items: z.array(DetectedCredential) }),
      }),
    },
    'setup.ruleSuggestions': {
      input: z.object({}),
      output: z.array(z.object({ key: z.string(), label: z.string(), enabled: z.boolean() })),
    },
    /**
     * US-165 AC-4: the project pipeline as read, its issues and the last valid pipeline in force; `hash` is the file's
     * (null: no file, the Default or Classic pipeline applies), `startBlock` why new stage starts are blocked.
     */
    'pipeline.get': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        pipeline: PipelineValue.nullable(),
        source: z.enum(['file', 'default', 'classic']),
        hash: z.string().nullable(),
        valid: z.boolean(),
        issues: z.array(PipelineIssue),
        lastValid: PipelineValue,
        template: z.enum(['default', 'classic', 'custom']),
        startBlock: z.string().nullable(),
      }),
    },
    /** US-174 AC-1/AC-2: the file diff of saving a pipeline or a template (`before` null: no file yet); nothing is written. */
    'pipeline.preview': {
      input: z.union([
        z.object({ projectId: z.string().min(1), pipeline: PipelineValue }),
        z.object({ projectId: z.string().min(1), template: z.enum(['default', 'classic']) }),
      ]),
      output: z.object({ path: z.string(), before: z.string().nullable(), after: z.string() }),
    },
    /** US-165 AC-4: live validation of an edited pipeline; nothing is written. */
    'pipeline.validate': {
      input: z.object({ projectId: z.string().min(1), pipeline: PipelineValue }),
      output: z.array(PipelineIssue),
    },
    /** US-119 AC-1: every artifact type with effective source, status and last change; skill file issues. */
    'skills.list': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        skills: z.array(
          z.object({
            artifact: SkillType,
            name: z.string(),
            source: z.enum(['base', 'project']),
            mode: SkillMode.nullable(),
            path: z.string().nullable(),
            contentHash: z.string(),
            status: z.enum(['ok', 'invalid']),
            error: z.string().nullable(),
            modifiedAt: z.string().nullable(),
            /** US-173: description and write-scope hint for the pipeline editor. */
            description: z.string().nullable().default(null),
            writeScope: z.enum(['none', 'code']).nullable().default(null),
          }),
        ),
        issues: z.array(z.object({ path: z.string(), message: z.string() })),
      }),
    },
    /** US-119 AC-2/AC-3: base and effective text and the project skill of an artifact type. */
    'skills.get': {
      input: z.object({ projectId: z.string().min(1), artifact: SkillType, name: SkillName }),
      output: z.object({
        artifact: SkillType,
        name: z.string(),
        source: z.enum(['base', 'project']),
        mode: SkillMode.nullable(),
        base: z.string(),
        effective: z.string(),
        /** US-150: the effective text without the rules; the rules with their source. */
        effectiveText: z.string(),
        rules: z.array(SkillRule.extend({ source: z.enum(['base', 'project']), overridesBase: z.boolean() })),
        requiredSections: z.array(z.string()),
        requiredFields: z.array(z.string()),
        dod: z.array(DodItem),
        checks: z.array(CheckCommand),
        project: z.object({ path: z.string(), hash: z.string(), content: z.string(), form: SkillForm.nullable() }).nullable(),
        error: z.string().nullable(),
      }),
    },
    /** US-120 AC-1: Claude skills in `.claude/skills/` with a preview (read only for this import, NFR-034). */
    'skills.importCandidates': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(z.object({ path: z.string(), name: z.string(), description: z.string().nullable(), preview: z.string() })),
    },
    /** US-132 AC-1: the project setup checklist (rule-based, like the next step) and whether its card was dismissed. */
    'setupChecklist.get': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        items: z.array(
          z.object({
            id: z.enum(['spec_root', 'intent', 'skills', 'dod', 'checks', 'pipeline', 'approval_rules', 'provider']),
            label: z.string(),
            status: z.enum(['done', 'recommended', 'missing']),
            detail: z.string(),
            action: z.string(),
            target: z.union([
              z.object({ area: z.enum(['intent', 'setup']) }),
              z.object({ area: z.literal('settings'), section: z.enum(['project', 'skills', 'pipeline', 'rules']) }),
            ]),
          }),
        ),
        dismissed: z.boolean(),
      }),
    },
    /** US-127: a workshop session with its turns; `running` while an agent turn is in progress. */
    'workshop.get': {
      input: z.object({ sessionId: z.string().min(1) }),
      output: z.object({ session: WorkshopSession, turns: z.array(WorkshopTurn), running: z.boolean() }).nullable(),
    },
    /** US-128: the non-finished workshop session of the project's intent file (*Resume workshop*). */
    'workshop.current': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({ session: WorkshopSession, turns: z.array(WorkshopTurn), running: z.boolean() }).nullable(),
    },
    /** US-124 AC-1: declared check commands of the implementation skill and their confirmation state. */
    'checks.pending': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        checks: z.array(CheckCommand),
        fingerprint: z.string(),
        state: z.enum(['none', 'unconfirmed', 'changed', 'confirmed']),
        confirmedAt: z.string().nullable(),
      }),
    },
    /** US-123/US-124: check results of a run, by attempt. */
    'runs.checks': {
      input: z.object({ runId: z.string().min(1) }),
      output: z.array(CheckResult),
    },
    'projectSettings.get': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        settings: ProjectSettings,
        vcsMode: z.enum(['git', 'none']),
        effectiveConcurrency: z.number().int(),
        concurrencyNote: z.string().nullable(),
        instructions: z.object({ content: z.string(), hash: z.string().nullable() }),
      }),
    },
    'pending.list': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(
        z.object({
          storyId: z.string().nullable(),
          runId: z.string().optional(),
          /** An epic ready for its review (US-104). */
          epicId: z.string().optional(),
          title: z.string(),
          items: z.array(PendingItem),
        }),
      ),
    },
    /** US-204 (FR-176, ADR-038): a story's content for the drawer — sections, properties, editability, AI actions. */
    'stories.details': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: StoryDetails,
    },
    /** US-234 AC-1 (FR-192, ADR-040 (3)): the required sections of the effective skill for a document kind, in order. */
    'skills.sections': {
      input: z.object({ projectId: z.string().min(1), kind: z.string().min(1) }),
      output: z.object({ sections: z.array(z.object({ heading: z.string(), level: z.number().int().min(1).max(6) })) }),
    },
    /** US-235 AC-1 (FR-193): the next free ID of a prefix across all indexed artifacts (deprecated elements included). */
    'elements.nextId': {
      input: z.object({ projectId: z.string().min(1), prefix: z.string().regex(/^[A-Z]{1,6}$/) }),
      output: z.object({ id: z.string() }),
    },
    /** US-235 AC-3 (FR-193): elements by id or title for the *Reference* search. */
    /** US-235 / US-247: elements by id or title words; `kinds` limits the element types; `line` is the heading line. */
    'elements.search': {
      input: z.object({
        projectId: z.string().min(1),
        query: z.string(),
        limit: z.number().int().positive().max(50).default(10),
        kinds: z.array(z.string()).optional(),
      }),
      output: z.object({
        results: z.array(
          z.object({
            id: z.string(),
            title: z.string(),
            kind: z.string(),
            type: z.string(),
            path: z.string(),
            line: z.number().nullable(),
          }),
        ),
      }),
    },
    /** US-247 (D53, FR-200): ADRs and intent decisions from the index; design files holding ADRs; the next ADR id. */
    'decisions.register': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        entries: z.array(DecisionEntrySchema),
        files: z.array(z.object({ path: z.string(), adrCount: z.number().int() })),
        nextAdrId: z.string(),
      }),
    },
    /** US-252 (FR-204): ADRs and intent decisions of a story, its epic and one trace hop, with *via*. */
    'decisions.forStory': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({ decisions: z.array(StoryDecisionSchema) }),
    },
    /**
     * US-249 (FR-201): the text of a design file with the next ADR inserted from the template (and a decision-log row);
     * writes nothing — the editor opens it unsaved. `path` defaults to the file with the most ADRs.
     */
    'decisions.newAdr': {
      input: z.object({ projectId: z.string().min(1), title: z.string().trim().min(1).max(200), path: z.string().min(1).optional() }),
      output: z.discriminatedUnion('ok', [
        z.object({ ok: z.literal(true), id: z.string(), path: z.string(), line: z.number().int(), text: z.string(), hash: z.string() }),
        z.object({ ok: z.literal(false), reason: z.string() }),
      ]),
    },
    /**
     * US-232 AC-3: an image inside the workspace as a `data:` URL (≤ 10 MB); null for anything else. `path` is
     * workspace-relative, or relative to `documentPath` when given.
     */
    'specs.asset': {
      input: z.object({ projectId: z.string().min(1), path: z.string(), documentPath: z.string().optional() }),
      output: z.object({ url: z.string().nullable() }),
    },
    /** US-187 (FR-162): the blocker section *Clear blocked* offers to remove; null in SpecForge's own format. */
    'stories.blockerSection': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({
        section: z.object({ heading: z.string(), text: z.string() }).nullable(),
        /** US-192 (FR-165): set when the project has no own Backlog status value — the dialog asks *Then*. */
        askThen: z.object({ backlog: z.string(), ready: z.string() }).nullable().optional(),
      }),
    },
    /** US-201 (FR-174, D47): Move to Ready offers to remove a blocker section whose story waits are over. */
    'stories.moveOptions': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({
        staleBlockers: z.object({ heading: z.string(), text: z.string(), waitsFor: z.array(z.string()) }).nullable(),
      }),
    },
    /** US-199 (FR-172, D47): what runs started now would not see (git mode; null otherwise). */
    'specCommit.runBase': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z
        .object({
          branch: z.string(),
          untrackedSpec: z.number().int(),
          skills: z.number().int(),
          codeChanges: z.number().int(),
          commitPaths: z.array(z.string()),
        })
        .nullable(),
    },
    'board.get': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.object({
        columns: z.array(
          z.object({
            status: BoardStatus,
            cards: z.array(
              z.object({
                storyId: z.string(),
                title: z.string(),
                size: z.string().nullable(),
                approval: z.enum(['draft', 'approved']),
                status: BoardStatus,
                subState: ExecSubState,
                queueReason: z.enum(['dependency', 'slot', 'workspace', 'conflict']).nullable(),
                waitingFor: z.array(z.string()),
                statusNotice: z.string().nullable(),
                dependsOn: z.array(z.string()),
                related: z.array(z.string()),
                /** Epic of the story (US-039); null = No epic. */
                epicId: z.string().nullable().optional(),
                /** US-183 (FR-158): epic name of an imported story without an epic file (swimlane by name). */
                epicName: z.string().nullable().optional(),
                /** US-181 (FR-155): the Blocked marker's reason (`''` = none given); null = not blocked. */
                blocked: z.string().nullable().optional(),
                /** Potentially impacted flag (US-086). */
                impact: z.object({ sourceRef: z.string(), reason: z.string() }).nullable().optional(),
                /** Other active or unmerged stories changing the same files (US-107). */
                overlaps: z.array(z.object({ storyId: z.string(), files: z.array(z.string()) })).optional(),
                /** Latest in-flight decision (US-091). */
                inFlight: z
                  .object({ decision: z.enum(['continue', 'cancel', 'apply_in_corrections']), featureId: z.string() })
                  .nullable()
                  .optional(),
                /** Done stories this rework story changes (US-092). */
                reworks: z.array(z.string()).optional(),
                /** Stories reworking this Done story: "Reworked by US-xxx" (US-092 AC-2). */
                reworkedBy: z.array(z.string()).optional(),
                /** Unconfirmed assumptions of the story's runs (US-161 AC-3). */
                assumptions: z.number().int().nonnegative().optional(),
                /** US-167: the story's work stage (Stage n of m) and what the card offers; null outside the stages. */
                stage: z
                  .object({
                    id: z.string(),
                    name: z.string(),
                    seq: z.number().int().positive(),
                    total: z.number().int().positive(),
                    moveTo: z.object({ id: z.string(), name: z.string() }).nullable(),
                    continueAnyway: z.boolean(),
                    backToReady: z.boolean(),
                  })
                  .nullable()
                  .optional(),
                /**
                 * US-168: per board column (backlog, ready, each stage id, review, done) null when a person may drop the
                 * card there, otherwise the reason (FR-143).
                 */
                targets: z.record(z.string(), z.string().nullable()).optional(),
              }),
            ),
          }),
        ),
        /** US-168: the work stages of the project pipeline in order (Classic: one stage `in_progress`). */
        stages: z.array(z.object({ id: z.string(), name: z.string(), gate: z.enum(['human', 'auto']) })).optional(),
        /** Swimlanes by epic (US-039): lane order, derived status, progress, colour; empty without epics. */
        lanes: z
          .array(
            z.object({
              epicId: z.string().nullable(),
              title: z.string(),
              status: z.enum(['not_started', 'in_progress', 'ready_for_review', 'done', 'merged']),
              progress: z.object({ done: z.number(), total: z.number(), doneWeight: z.number(), totalWeight: z.number() }),
              colour: z.number().int().nullable(),
              /** Derived epic dependencies (US-101): "depends on EP-001". */
              dependsOn: z.array(z.string()).optional(),
              /** US-183: a lane named after an epic name without an epic file (`epicId` is the name). */
              named: z.boolean().optional(),
            }),
          )
          .optional(),
        queue: z.array(z.string()),
        slots: z.object({ active: z.number().int().nonnegative(), limit: z.number().int().nonnegative() }),
      }),
    },
    'projects.recent': {
      input: z.object({}),
      output: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          path: z.string(),
          lastOpenedAt: z.string().nullable(),
          phase: z
            .object({
              phase: z.enum(['intent', 'requirements', 'design', 'stories', 'kanban']),
              state: z.enum(['not_started', 'in_progress', 'awaiting_approval', 'approved', 'impacted']),
            })
            .nullable(),
          phaseLabel: z.string().nullable(),
          missing: z.boolean(),
        }),
      ),
    },
    // US-115: the Projects area (UC-003) — every registered project with its mode and activity.
    'projects.overview': {
      input: z.object({}),
      output: z.array(
        z.object({
          id: z.string(),
          name: z.string(),
          path: z.string(),
          vcsMode: z.enum(['git', 'none']),
          lastOpenedAt: z.string().nullable(),
          phaseLabel: z.string().nullable(),
          missing: z.boolean(),
          activeRuns: z.number().int().nonnegative(),
          pendingDecisions: z.number().int().nonnegative(),
        }),
      ),
    },
    'rules.effective': {
      input: z.object({ projectId: z.string().min(1) }),
      output: z.array(
        z.object({
          id: z.string(),
          effect: z.enum(['allow', 'deny']),
          toolName: z.string(),
          pattern: z.string().nullable(),
          appliesTo: z.enum(['implementation', 'chat', 'spec', 'all']),
          origin: z.enum(['global', 'project']),
          disabled: z.boolean(),
        }),
      ),
    },
    'stories.dependencies': {
      input: z.object({ projectId: z.string().min(1), storyId: z.string().min(1) }),
      output: z.object({
        dependencies: z.array(z.object({ to: z.string(), type: DependencyType })),
        storyIds: z.array(z.string()),
      }),
    },
    'shell.state': {
      input: z.object({}),
      output: z.object({
        projects: z.array(z.object({ id: z.string(), name: z.string() })),
        currentProjectId: z.string().nullable(),
        /** Specification root of the open project (US-078); null without an open project. */
        specRoot: z.string().nullable().optional(),
        vcs: Vcs.nullable(),
        runs: z.object({ running: z.number().int().nonnegative(), queued: z.number().int().nonnegative() }),
        pendingDecisions: z.number().int().nonnegative(),
        storyCount: z.number().int().nonnegative(),
        /** US-145: the last project while it is being reopened in the background (the splash stays meanwhile). */
        reopening: z.object({ projectId: z.string(), name: z.string() }).nullable().optional(),
        /** US-146: the setup state (cheap; whether the setup wizard opens), without the runtime and Git checks. */
        setupState: z.enum(['not_started', 'incomplete', 'complete']).optional(),
        /** US-145: the last project could not be reopened at start (shown on the start screen). */
        reopenFailed: z.object({ name: z.string(), reason: z.string() }).nullable().optional(),
        /** Recommended next action (US-060, ADR-017); null without an open project. */
        nextStep: z
          .object({
            code: z.string(),
            label: z.string(),
            reason: z.string(),
            target: z.object({
              area: z.string(),
              storyId: z.string().optional(),
              generate: z.string().optional(),
              featureId: z.string().optional(),
            }),
          })
          .nullable()
          .optional(),
      }),
    },
  },
  events: {
    'run.output': z.object({ runId: z.string(), seq: z.number().int().nonnegative(), text: z.string() }),
    'run.finished': z.object({
      projectId: z.string(),
      runId: z.string(),
      storyId: z.string(),
      outcome: z.enum(['completed', 'failed', 'cancelled']),
      /** OS notification wanted (execution defaults). */
      notify: z.boolean(),
    }),
    'permission.requested': z.object({
      projectId: z.string(),
      id: z.string(),
      storyId: z.string().nullable(),
      toolName: z.string(),
      notify: z.boolean(),
    }),
    'pending.changed': z.object({ projectId: z.string() }),
    /** US-156: a question of the run was asked, answered or cancelled. */
    'questions.updated': z.object({ projectId: z.string(), runId: z.string() }),
    /** US-158 AC-4: a run opened a new question batch (one OS notification per batch). */
    'questions.asked': z.object({
      projectId: z.string(),
      runId: z.string(),
      storyId: z.string().nullable(),
      batchId: z.string(),
      count: z.number().int(),
      notify: z.boolean(),
    }),
    /** Project state relevant to the dashboard changed (board, index, runs, reviews; US-060 AC-3). */
    'project.changed': z.object({ projectId: z.string() }),
    /** A chat thread got a new message (US-062). */
    'chat.message': z.object({ projectId: z.string(), threadId: z.string() }),
    /** A clarification dialogue changed (new items, failure, cancel; US-028). */
    'clarify.updated': z.object({ projectId: z.string(), clarificationId: z.string(), state: z.string() }),
    /** A quality check ended (US-029): findings were stored or the run failed. */
    'quality.checked': z.object({ projectId: z.string(), path: z.string(), runId: z.string() }),
    /** US-111/US-112: decision items changed (options proposed, decided, applied). */
    'decisions.changed': z.object({ projectId: z.string() }),
    /** US-104/US-105: an epic review changed (decision, follow-up story, AI check). */
    'epicReview.changed': z.object({ projectId: z.string(), epicId: z.string() }),
    /** Capabilities changed (US-013): AI actions become enabled or disabled. */
    'capabilities.changed': Capabilities,
    /** A specification run ended; its changes await Keep / Discard (US-027). */
    'spec.reviewReady': z.object({ projectId: z.string(), runId: z.string(), state: z.string() }),
    /** A delta change set of a feature changed (US-089). */
    'features.deltaUpdated': z.object({ projectId: z.string(), featureId: z.string() }),
    /** The impact list of a feature changed (agent items, US-088). */
    'features.impactUpdated': z.object({ projectId: z.string(), featureId: z.string() }),
    /** The project pipeline changed: saved in SpecForge, edited outside, or its validity changed (US-165). */
    'pipeline.changed': z.object({ projectId: z.string() }),
    /** US-182 AC-3/AC-4: the mapping file was saved, reset or edited outside SpecForge (the project was re-indexed). */
    'mapping.changed': z.object({ projectId: z.string() }),
    /** Project skill files changed (settings or external edits, US-119 AC-5). */
    'skills.changed': z.object({ projectId: z.string() }),
    /** A workshop session changed: turn started or finished, undo, finish (US-127). */
    'workshop.updated': z.object({ projectId: z.string(), sessionId: z.string() }),
    /** A feature wizard draft changed (AI review finished, US-083). */
    'features.wizardUpdated': z.object({ projectId: z.string(), wizardId: z.string() }),
  },
} as const;

type Contract = typeof CONTRACT;
export type CommandName = keyof Contract['commands'];
export type QueryName = keyof Contract['queries'];
export type EventName = keyof Contract['events'];
export type OperationName = CommandName | QueryName;

export type CommandInput<N extends CommandName> = z.infer<Contract['commands'][N]['input']>;
export type CommandOutput<N extends CommandName> = z.infer<Contract['commands'][N]['output']>;
export type QueryInput<N extends QueryName> = z.infer<Contract['queries'][N]['input']>;
export type QueryOutput<N extends QueryName> = z.infer<Contract['queries'][N]['output']>;
export type EventPayload<N extends EventName> = z.infer<Contract['events'][N]>;

/** Core-side implementation of commands and queries; operations without a handler answer NOT_IMPLEMENTED. */
export type ContractHandlers = Partial<AllHandlers>;

type AllHandlers = { [N in CommandName]: (input: CommandInput<N>) => Promise<CommandOutput<N>> } & {
  [N in QueryName]: (input: QueryInput<N>) => Promise<QueryOutput<N>>;
};
