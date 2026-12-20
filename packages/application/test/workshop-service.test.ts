// SPDX-License-Identifier: Apache-2.0
// US-127: intent workshop sessions — structured turns as resumable `workshop` runs, per-turn baselines of the intent
// file with undo, the `specforge-workshop` block and finishing (FR-118, FR-119, ADR-029).
import { describe, expect, it, vi } from 'vitest';
import {
  WorkshopService,
  parseWorkshopBlock,
  type AgentAdapter,
  type AgentOutcome,
  type PermissionRunContext,
  type RunHooks,
  type RunRequest,
  type SkillSource,
  type WorkshopDeps,
  type WorkshopSession,
  type WorkshopTurn,
} from '../src/index.js';
import { BASE_SKILL_SOURCE, baseSkill } from '../src/index.js';

const INTENT = 'spec/01_intent/intent.md';

type Step = (request: RunRequest, hooks: RunHooks) => Promise<string>;

/** Each run executes the next scripted step; a step may write the intent file through the permission hook. */
class WorkshopAgent implements AgentAdapter {
  readonly type = 'workshop-test';
  requests: RunRequest[] = [];
  steps: Step[] = [];
  resume = true;
  capabilities() {
    return { resume: this.resume, permissionRelay: true, structuredResult: true, models: [] };
  }
  async detect() {
    return { found: true };
  }
  async verify() {
    return { ok: true };
  }
  start(request: RunRequest, hooks: RunHooks) {
    this.requests.push(request);
    const step = this.steps.shift() ?? (async () => 'No block.');
    const done: Promise<AgentOutcome> = step(request, hooks).then(
      (resultText) => ({ status: 'completed', sessionId: request.resumeSessionId ?? 'agent-session-1', resultText }),
      (e: unknown) => ({ status: 'failed', reason: String(e) }),
    );
    return { sessionId: Promise.resolve('agent-session-1'), done, cancel: async () => undefined };
  }
}

const block = (value: unknown) => `Thanks.\n\`\`\`specforge-workshop\n${JSON.stringify(value)}\n\`\`\`\n`;
const turn = (question: string, keyPointId: string, coverage: { keyPointId: string; state: string }[], changedSections: string[] = []) =>
  block({
    question: { text: question, keyPointId, why: 'It shapes the rest.', suggestions: ['A', 'B'] },
    coverage,
    changedSections,
    proposeFinish: false,
  });

function setup(options: { skills?: SkillSource; file?: string; deps?: Partial<WorkshopDeps> } = {}) {
  const agent = new WorkshopAgent();
  const files = new Map<string, string>(options.file !== undefined ? [[INTENT, options.file]] : []);
  const blobs = new Map<string, string>();
  const sessions = new Map<string, WorkshopSession>();
  const turns: WorkshopTurn[] = [];
  const asked: PermissionRunContext[] = [];
  const changed: string[] = [];
  let ids = 0;
  let runs = 0;
  /** The agent writes the intent file (after the relay allows it). */
  const write =
    (content: string, result: string): Step =>
    async (request, hooks) => {
      const answer = await hooks.onPermission({
        toolUseId: `t${runs}`,
        toolName: 'Write',
        input: { file_path: `${request.cwd}/${INTENT}`, content },
        cwd: request.cwd,
      });
      if (answer.behavior === 'allow') files.set(INTENT, content);
      return result;
    };
  const deps: WorkshopDeps = {
    store: {
      createRun: () => `run-${++runs}`,
      setRunStatus: () => undefined,
      markStarted: () => undefined,
      setSessionId: () => undefined,
      appendEvents: () => undefined,
    },
    sessions: {
      saveSession: (s) => void sessions.set(s.id, structuredClone(s)),
      session: (id) => structuredClone(sessions.get(id)),
      openSession: (projectId, intentPath) =>
        structuredClone(
          [...sessions.values()].find((s) => s.projectId === projectId && s.intentPath === intentPath && s.state !== 'finished'),
        ),
      saveTurn: (t) => {
        const i = turns.findIndex((x) => x.sessionId === t.sessionId && x.seq === t.seq);
        if (i >= 0) turns[i] = structuredClone(t);
        else turns.push(structuredClone(t));
      },
      turns: (sessionId) => turns.filter((t) => t.sessionId === sessionId).map((t) => structuredClone(t)),
      recover: (reason) => {
        for (const s of sessions.values()) if (s.state === 'open') s.state = 'paused';
        for (const t of turns) if (t.status === 'running') Object.assign(t, { status: 'failed', error: reason });
      },
    },
    adapter: agent,
    skills: options.skills ?? BASE_SKILL_SOURCE,
    workspace: () => ({ root: '/ws', nonGit: false }),
    files: () => ({
      read: async (path) => (files.has(path) ? { content: files.get(path)!, hash: `h:${files.get(path)!}` } : undefined),
      writeAtomic: async (path, content) => {
        files.set(path, content);
        return `h:${content}`;
      },
      remove: async (path) => void files.delete(path),
    }),
    blobs: {
      put: async (_projectId, content) => {
        const ref = `blob-${blobs.size + 1}`;
        blobs.set(ref, content);
        return ref;
      },
      get: async (_projectId, ref) => blobs.get(ref),
    },
    env: async () => ({ env: {}, secrets: [] }),
    config: () => ({ maxRunDurationS: 3600, idleTimeoutS: 600, agent: {} }),
    permissions: {
      ask: async (run) => {
        asked.push(run);
        return { behavior: 'allow' };
      },
    },
    implementationActive: () => false,
    onIntentChanged: async (_projectId, path) => void changed.push(path),
    newId: () => `id${++ids}`,
    now: () => '2026-12-01T10:00:00.000Z',
  };
  const service = new WorkshopService({ ...deps, ...options.deps });
  return { service, agent, files, turns, asked, changed, write };
}

const V1 = '---\nkind: intent\napproval: draft\n---\n# Intent\n\n## Problem\nTeams lose track of decisions.\n';
const V2 = `${V1}\n## Target users\nProduct owners.\n`;

describe('US-127 AC-1: start opens or returns the single non-finished session', () => {
  it('creates a session with the key points of the effective intent skill and returns it again while not finished', async () => {
    const s = setup();
    s.agent.steps.push(async () => turn('What problem do you solve?', 'problem', []));
    const started = await s.service.start('p1');
    expect(started).toMatchObject({ ok: true });
    const session = started.ok ? started.session : undefined;
    expect(session).toMatchObject({ projectId: 'p1', intentPath: INTENT, state: 'open' });
    expect(session!.keyPoints.map((k) => [k.id, k.coverage])).toEqual(baseSkill('intent').keyPoints.map((k) => [k.id, 'open']));
    expect(session!.keyPoints).toHaveLength(8);
    await s.service.idle();

    const again = await s.service.start('p1');
    expect(again.ok && again.session.id).toBe(session!.id);
    expect(s.agent.requests).toHaveLength(1);
    // US-128: the intent area finds the open session (Resume workshop).
    expect(s.service.current('p1')?.session.id).toBe(session!.id);
    expect(s.service.current('p2')).toBeUndefined();
  });

  it('a project intent skill adding a key point makes it part of the next session', async () => {
    const base = baseSkill('intent');
    const s = setup({
      skills: { resolve: async () => ({ ...base, keyPoints: [...base.keyPoints, { id: 'compliance', label: 'Compliance' }] }) },
    });
    const started = await s.service.start('p1');
    expect(started.ok && started.session.keyPoints.at(-1)).toEqual({ id: 'compliance', label: 'Compliance', coverage: 'open' });
  });
});

describe('US-127 AC-2: each answer is a workshop run resuming the agent session; writes only to the intent file via the relay', () => {
  it('runs the opening turn and then one run per answer, skip or focus', async () => {
    const s = setup();
    s.agent.steps.push(
      s.write(V1, turn('Who are the users?', 'target_users', [{ keyPointId: 'problem', state: 'covered' }], ['Problem'])),
      s.write(V2, turn('What are the goals?', 'goals', [{ keyPointId: 'target_users', state: 'covered' }], ['Target users'])),
      async () => turn('Which constraints?', 'constraints', []),
      async () => turn('Any risks?', 'risks', []),
    );
    const started = await s.service.start('p1');
    const id = started.ok ? started.session.id : '';
    await s.service.idle();

    const opening = s.agent.requests[0]!;
    expect(opening).toMatchObject({ kind: 'workshop', cwd: '/ws' });
    expect(opening.resumeSessionId).toBeUndefined();
    expect(opening.prompt).toContain(INTENT);
    expect(opening.prompt).toContain('```specforge-workshop');
    expect(opening.prompt).toMatch(/- problem \(Problem\): open/);
    expect(s.asked[0]).toMatchObject({ runKind: 'workshop', writeScope: INTENT, nonGit: false });

    expect(await s.service.answer(id, { answer: 'Product owners in small teams.' })).toEqual({ ok: true });
    await s.service.idle();
    expect(s.agent.requests[1]).toMatchObject({ kind: 'workshop', resumeSessionId: 'agent-session-1' });
    expect(s.agent.requests[1]!.prompt).toContain('Product owners in small teams.');
    expect(s.files.get(INTENT)).toBe(V2);

    await s.service.answer(id, { skip: true });
    await s.service.idle();
    expect(s.agent.requests[2]!.prompt).toMatch(/skipped/i);
    await s.service.answer(id, { focusKeyPointId: 'risks' });
    await s.service.idle();
    expect(s.agent.requests[3]!.prompt).toMatch(/Risks/);

    const view = s.service.get(id)!;
    expect(view.turns.map((t) => [t.seq, t.question?.text, t.answer, t.skipped])).toEqual([
      [1, 'Who are the users?', 'Product owners in small teams.', false],
      [2, 'What are the goals?', null, true],
      [3, 'Which constraints?', 'Focus on Risks', false],
      [4, 'Any risks?', null, false],
    ]);
    expect(s.changed).toEqual([INTENT, INTENT]);
  });

  it('refuses answers while a turn runs or without a question, and starts a new agent session when resume is unavailable', async () => {
    const s = setup();
    let release!: () => void;
    s.agent.steps.push(
      () => new Promise<string>((r) => (release = () => r(turn('Problem?', 'problem', [])))),
      async () => turn('Users?', 'target_users', []),
    );
    const started = await s.service.start('p1');
    const id = started.ok ? started.session.id : '';
    expect(await s.service.answer(id, { answer: 'x' })).toEqual({ ok: false, reason: expect.stringMatching(/still/) });
    while (!release) await new Promise((r) => setTimeout(r, 0));
    release();
    await s.service.idle();
    s.agent.resume = false;
    await s.service.answer(id, { answer: 'Lost decisions.' });
    await s.service.idle();
    expect(s.agent.requests[1]!.resumeSessionId).toBeUndefined();
    expect(s.agent.requests[1]!.prompt).toContain('```specforge-workshop');
    expect(s.agent.requests[1]!.prompt).toContain('Lost decisions.');
    expect(await s.service.answer('nope', { answer: 'x' })).toEqual({ ok: false, reason: expect.stringMatching(/Unknown/) });
  });
});

describe('US-127 AC-3: per-turn baselines and undo', () => {
  async function twoTurns(s: ReturnType<typeof setup>) {
    s.agent.steps.push(
      s.write(V1, turn('Users?', 'target_users', [{ keyPointId: 'problem', state: 'covered' }], ['Problem'])),
      s.write(V2, turn('Goals?', 'goals', [], ['Target users'])),
    );
    const started = await s.service.start('p1');
    const id = started.ok ? started.session.id : '';
    await s.service.idle();
    await s.service.answer(id, { answer: 'Product owners.' });
    await s.service.idle();
    return id;
  }

  it('restores the intent file before the last update and marks the turn reverted; undo again goes one turn further', async () => {
    const s = setup();
    const id = await twoTurns(s);
    expect(await s.service.undo(id)).toEqual({ ok: true, seq: 2 });
    expect(s.files.get(INTENT)).toBe(V1);
    expect(s.service.get(id)!.turns.find((t) => t.seq === 2)!.revertedAt).toBe('2026-12-01T10:00:00.000Z');
    // The coverage of the undone turn is restored as well (Problem was covered by turn 1, not by turn 2).
    expect(s.service.get(id)!.session.keyPoints.find((k) => k.id === 'problem')!.coverage).toBe('covered');
    expect(await s.service.undo(id)).toEqual({ ok: true, seq: 1 });
    expect(s.files.has(INTENT)).toBe(false);
    expect(s.service.get(id)!.session.keyPoints.find((k) => k.id === 'problem')!.coverage).toBe('open');
    expect(await s.service.undo(id)).toEqual({ ok: false, reason: expect.stringMatching(/Nothing to undo/) });
  });

  it('merges three-way when the file was edited since the turn; overlapping edits are a conflict', async () => {
    const s = setup();
    const id = await twoTurns(s);
    s.files.set(INTENT, V2.replace('# Intent', '# Intent: Decision log'));
    expect(await s.service.undo(id)).toEqual({ ok: true, seq: 2 });
    expect(s.files.get(INTENT)).toBe(V1.replace('# Intent', '# Intent: Decision log'));

    const t = setup();
    const id2 = await twoTurns(t);
    t.files.set(INTENT, V2.replace('Product owners.', 'Product owners and architects.'));
    expect(await t.service.undo(id2)).toEqual({ ok: false, reason: expect.stringMatching(/edited since/), conflict: true });
    expect(t.files.get(INTENT)).toContain('architects');
  });
});

describe('US-127 AC-4: the specforge-workshop block', () => {
  it('parses question, suggestions, key point, coverage, changed sections and propose finish', () => {
    expect(
      parseWorkshopBlock(
        block({
          question: { text: 'Q?', keyPointId: 'goals', why: 'W', suggestions: ['a'] },
          coverage: [{ keyPointId: 'goals', state: 'partial' }],
          changedSections: ['Goals'],
          proposeFinish: true,
        }),
      ),
    ).toEqual({
      ok: true,
      block: {
        question: { text: 'Q?', keyPointId: 'goals', why: 'W', suggestions: ['a'] },
        coverage: [{ keyPointId: 'goals', state: 'partial' }],
        changedSections: ['Goals'],
        proposeFinish: true,
      },
    });
    expect(parseWorkshopBlock('no block')).toMatchObject({ ok: false });
    expect(parseWorkshopBlock(block({ coverage: [{ keyPointId: 'x', state: 'done' }] }))).toMatchObject({ ok: false });
  });

  it('updates coverage from a valid block; an invalid block keeps the previous coverage and stores the raw answer', async () => {
    const s = setup();
    s.agent.steps.push(
      async () =>
        turn('Users?', 'target_users', [
          { keyPointId: 'problem', state: 'covered' },
          { keyPointId: 'unknown', state: 'covered' },
        ]),
      async () => 'I forgot the block, sorry.',
    );
    const started = await s.service.start('p1');
    const id = started.ok ? started.session.id : '';
    await s.service.idle();
    const coverage = () => Object.fromEntries(s.service.get(id)!.session.keyPoints.map((k) => [k.id, k.coverage]));
    expect(coverage()).toMatchObject({ problem: 'covered', target_users: 'open' });
    await s.service.answer(id, { answer: 'Owners.' });
    await s.service.idle();
    expect(coverage()).toMatchObject({ problem: 'covered', target_users: 'open' });
    expect(s.service.get(id)!.turns.at(-1)).toMatchObject({
      seq: 2,
      question: null,
      rawAnswer: 'I forgot the block, sorry.',
      status: 'completed',
    });
  });
});

describe('US-127 AC-5: finish', () => {
  it('writes open key points under Open questions, sets the intent to Draft and finishes the session', async () => {
    const s = setup({ file: V1.replace('approval: draft', 'approval: approved') });
    s.agent.steps.push(async () =>
      turn('Users?', 'target_users', [
        { keyPointId: 'problem', state: 'covered' },
        { keyPointId: 'goals', state: 'partial' },
        ...['target_users', 'scope', 'constraints', 'success_criteria', 'risks', 'open_questions'].map((keyPointId) => ({
          keyPointId,
          state: 'covered',
        })),
      ]),
    );
    const started = await s.service.start('p1');
    const id = started.ok ? started.session.id : '';
    await s.service.idle();

    expect(await s.service.finish(id)).toEqual({ ok: true });
    const file = s.files.get(INTENT)!;
    expect(file).toMatch(/approval: draft/);
    expect(file).toMatch(/## Open questions\n- Goals: partly covered in the intent workshop\./);
    expect(file).not.toMatch(/- Problem:/);
    expect(s.service.get(id)!.session.state).toBe('finished');
    expect(s.changed).toContain(INTENT);

    const next = await s.service.start('p1');
    expect(next.ok && next.session.id).not.toBe(id);
    expect(await s.service.finish(id)).toEqual({ ok: false, reason: expect.stringMatching(/finished/) });
  });
});

describe('US-129 AC-1: pause keeps the session', () => {
  it('pauses an open session; an answer opens it again; recovery after a restart pauses open sessions and fails running turns', async () => {
    const s = setup();
    s.agent.steps.push(
      async () => turn('Problem?', 'problem', []),
      async () => turn('Users?', 'target_users', []),
    );
    const started = await s.service.start('p1');
    const id = started.ok ? started.session.id : '';
    await s.service.idle();
    expect(s.service.pause(id)).toEqual({ ok: true });
    expect(s.service.get(id)!.session.state).toBe('paused');
    expect((await s.service.start('p1')).ok && s.service.current('p1')?.session.id).toBe(id);
    await s.service.answer(id, { answer: 'Lost decisions.' });
    expect(s.service.get(id)!.session.state).toBe('open');
    await s.service.idle();
    expect(s.service.pause('nope')).toEqual({ ok: false, reason: expect.stringMatching(/Unknown/) });

    s.turns.push({ ...s.turns[0]!, seq: 3, status: 'running' });
    s.service.recover();
    expect(s.service.get(id)!.session.state).toBe('paused');
    expect(s.service.get(id)!.turns.at(-1)).toMatchObject({ status: 'failed', error: expect.stringMatching(/closed/) });
  });
});

describe('US-129 AC-3: a lost agent session continues in a new session with the summary and the current file', () => {
  it('retries a failed resumed turn once without resume, with summary, current file and coverage', async () => {
    const s = setup({ file: V1 });
    s.agent.steps.push(
      async () => turn('Users?', 'target_users', [{ keyPointId: 'problem', state: 'covered' }]),
      async () => {
        throw new Error('No conversation found with session ID agent-session-1');
      },
      async () => turn('Goals?', 'goals', [{ keyPointId: 'target_users', state: 'covered' }]),
    );
    const started = await s.service.start('p1');
    const id = started.ok ? started.session.id : '';
    await s.service.idle();
    await s.service.answer(id, { answer: 'Product owners in small teams.' });
    await s.service.idle();

    expect(s.agent.requests[1]!.resumeSessionId).toBe('agent-session-1');
    const fresh = s.agent.requests[2]!;
    expect(fresh.resumeSessionId).toBeUndefined();
    expect(fresh.prompt).toContain('Q: Users?\nA: Product owners in small teams.');
    expect(fresh.prompt).toContain('Teams lose track of decisions.');
    expect(fresh.prompt).toMatch(/- problem \(Problem\): covered/);
    expect(fresh.prompt).toMatch(/- goals \(Goals\): open/);
    const view = s.service.get(id)!;
    expect(view.turns.map((t) => [t.seq, t.status])).toEqual([
      [1, 'completed'],
      [2, 'completed'],
    ]);
    expect(view.turns[1]!.question?.text).toBe('Goals?');
  });
});

const ADOPTED = [
  '---',
  'kind: intent',
  'approval: draft',
  '---',
  '# Intent',
  '## As-is',
  'A small web shop: customers log in and place orders.',
  '## Desired change',
  '_Describe the change you want to make._',
  '',
].join('\n');

describe('US-130: workshop on an adopted codebase', () => {
  it('AC-2: an intent with an as-is part starts with the key point Desired change and says so in the prompt', async () => {
    const s = setup({ file: ADOPTED });
    s.agent.steps.push(async () => turn('What should change?', 'desired_change', []));
    const started = await s.service.start('p1');
    expect(started.ok && started.session.keyPoints[0]).toEqual({ id: 'desired_change', label: 'Desired change', coverage: 'open' });
    await s.service.idle();
    expect(s.agent.requests[0]!.prompt).toMatch(/as-is description from the codebase analysis/);
    expect(s.agent.requests[0]!.prompt).toMatch(/- desired_change \(Desired change\): open/);
  });

  it('AC-3: the as-is part stays as it was unless the user edited it', async () => {
    const s = setup({ file: ADOPTED });
    const agentEdit = ADOPTED.replace('place orders.', 'place orders and pay online.').replace(
      '_Describe the change you want to make._',
      'Add online payment.',
    );
    s.agent.steps.push(
      async () => turn('What should change?', 'desired_change', []),
      s.write(
        agentEdit,
        turn('Who pays?', 'target_users', [{ keyPointId: 'desired_change', state: 'covered' }], ['As-is', 'Desired change']),
      ),
      s.write(
        ADOPTED.replace('place orders.', 'place orders (edited by the user).').replace(
          '_Describe the change you want to make._',
          'Add vouchers.',
        ),
        turn('Goals?', 'goals', []),
      ),
    );
    const started = await s.service.start('p1');
    const id = started.ok ? started.session.id : '';
    await s.service.idle();
    await s.service.answer(id, { answer: 'Online payment.' });
    await s.service.idle();
    // The agent's change of the as-is part is reverted; its desired change stays.
    expect(s.files.get(INTENT)).toBe(ADOPTED.replace('_Describe the change you want to make._', 'Add online payment.'));

    // The user edits the as-is part between turns: that version is kept from now on.
    const userEdit = s.files.get(INTENT)!.replace('place orders.', 'place orders (edited by the user).');
    s.files.set(INTENT, userEdit);
    await s.service.answer(id, { answer: 'Customers.' });
    await s.service.idle();
    expect(s.files.get(INTENT)).toContain('place orders (edited by the user).');
    expect(s.files.get(INTENT)).toContain('Add vouchers.');
  });

  it('a regular intent keeps the key points of the skill', async () => {
    const s = setup({ file: V1 });
    const started = await s.service.start('p1');
    expect(started.ok && started.session.keyPoints[0]!.id).toBe('problem');
  });
});

describe('US-136 AC-5 (NFR-035): the workshop view learns about an applied turn without waiting for the reindex', () => {
  it('notifies the update as soon as the turn is saved, before the intent change is processed', async () => {
    const order: string[] = [];
    let release: () => void = () => undefined;
    const reindexed = new Promise<void>((resolve) => (release = resolve));
    const s = setup({
      deps: {
        onIntentChanged: async () => {
          order.push('reindex started');
          await reindexed;
          order.push('reindexed');
        },
        onUpdated: (session) => void order.push(`updated ${session.keyPoints.find((k) => k.id === 'problem')!.coverage}`),
      },
    });
    s.agent.steps.push(s.write(V1, turn('Users?', 'target_users', [{ keyPointId: 'problem', state: 'covered' }], ['Problem'])));
    await s.service.start('p1');
    await vi.waitFor(() => expect(order).toContain('reindex started'));
    expect(order.slice(0, order.indexOf('reindex started'))).toContain('updated covered');
    release();
    await s.service.idle();
    expect(order.at(-1)).toBe('updated covered');
  });
});

describe('US-160 AC-3: workshop runs keep their own question card', () => {
  it('workshop turns get no question hook even with a question broker', async () => {
    let hook: unknown = 'unset';
    const s = setup({ deps: { questions: { ask: async () => [], cancelRun: () => undefined } } });
    s.agent.steps.push(async (_request, hooks) => {
      hook = hooks.onQuestion;
      return turn('What problem do you solve?', 'problem', []);
    });
    await s.service.start('p1');
    await s.service.idle();
    expect(hook).toBeUndefined();
  });
});
