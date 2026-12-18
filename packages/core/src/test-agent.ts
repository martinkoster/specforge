// SPDX-License-Identifier: Apache-2.0
// Scripted agent for end-to-end tests (US-063, NFR-016): only used in test mode with SPECFORGE_MOCK_AGENT=1. It
// produces plausible specification artifacts and code through the normal tool/permission path, so the e2e suite
// exercises SpecForge exactly like a real agent would (runs, permission prompts, reviews).
import {
  MockAdapter,
  decisionReport,
  dodItemIds,
  dodReport,
  splitReport,
  splitTitle,
  structuredResult,
  type MockStep,
} from '@specforge/agent-mock';
import type { QuestionAskItem, RunRequest } from '@specforge/application';

const write = (file_path: string, content: string): MockStep => ({ type: 'tool', toolName: 'Write', input: { file_path, content } });

const REQUIREMENTS = [
  '---',
  'kind: requirements',
  'approval: draft',
  '---',
  '# Functional requirements',
  '### FR-001: Log in',
  '**Description**: Users log in with e-mail and password.',
  '**Priority**: Must Have',
  '**Release**: R1',
  '**Acceptance**: A registered user can log in.',
  '### FR-002: Log out',
  '**Description**: Users end their session.',
  '**Priority**: Must Have',
  '**Release**: R1',
  '**Acceptance**: After logging out the session is gone.',
  '',
].join('\n');

const DESIGN = [
  '---',
  'kind: design',
  'approval: draft',
  '---',
  '# Design',
  '### UC-001: Log in',
  'Addresses FR-001 and FR-002.',
  '### ADR-001: Session tokens',
  '**Context**: Sessions must survive restarts. **Decision**: signed tokens. **Alternatives**: server sessions. **Consequences**: stateless.',
  '',
].join('\n');

const ANALYZED_INTENT = [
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

const ANALYZED_DESIGN = [
  '---',
  'kind: design',
  'approval: draft',
  '---',
  '# Current-state design',
  '## Technologies',
  '- Ruby 3.3, Rails 7.1',
  '## Components',
  '### UC-001: Log in',
  'Addresses FR-001 and FR-002.',
  '',
].join('\n');

const EPIC =
  '---\nkind: epic\nid: EP-001\ntitle: Accounts\napproval: draft\nrequirements: [FR-001, FR-002]\n---\n## Goal\nUsers manage their sessions.\n## Value\nAccess control.\n## Acceptance criteria\n- [ ] Users can log in and out.\n';

const story = (id: string, title: string, extra = '') =>
  `---\nkind: story\nid: ${id}\ntitle: ${title}\nstatus: backlog\napproval: draft\nsize: S\nepic: EP-001\nrequirements: [FR-001]\n${extra}---\n## Description\nAs a user I want ${title.toLowerCase()}.\n## Acceptance criteria\n- [ ] ${title} works.\n`;

/** The scripted behaviour per run kind and target. */
const TEST_CONCEPTS = [
  '---',
  'kind: test_concepts',
  'approval: draft',
  '---',
  '# Test concepts: accounts',
  '',
  '### TC-001: Log in with valid credentials',
  '**Covers**: FR-001, US-001',
  '**Steps**: Enter a valid e-mail and password, submit.',
  '**Expected**: The user is signed in.',
  '',
  '### TC-002: Reject a wrong password',
  '**Covers**: FR-001',
  '**Steps**: Enter a wrong password.',
  '**Expected**: An error message; the user stays signed out.',
  '',
].join('\n');

const WORKSHOP_MARKER = '<!-- workshop -->';

/**
 * US-127: an intent workshop turn. The opening turn writes the intent skeleton; an answer becomes the section of the
 * first open key point (Edit before the marker) and covers it; a skipped question leaves it partly covered. Every turn
 * asks about the next open key point and ends with a `specforge-workshop` block (no question once all are covered).
 */
function workshopTurn(prompt: string): MockStep[] {
  const path = /(?:in|Update) (\S+\.md)/.exec(prompt)?.[1] ?? 'spec/01_intent/intent.md';
  const points = [...prompt.matchAll(/^- (\w+) \(([^)]+)\): (open|partial|covered)$/gm)].map(([, id, label, state]) => ({
    id: id!,
    label: label!,
    state: state!,
  }));
  const steps: MockStep[] = [];
  const answer = /The user answered:\n([\s\S]*?)\n\n/.exec(prompt)?.[1];
  const current = points.find((p) => p.state === 'open');
  const coverage: { keyPointId: string; state: string }[] = [];
  const changedSections: string[] = [];
  // US-130: an adopted codebase's intent (as-is + Desired change) is kept; the desired change replaces the placeholder.
  const adopted = points[0]?.id === 'desired_change';
  if (/Start the workshop/.test(prompt) && adopted) {
    // The analysed intent is the starting point; nothing to write yet.
  } else if (answer && current?.id === 'desired_change') {
    steps.push({
      type: 'tool',
      toolName: 'Edit',
      input: { file_path: path, old_string: '_Describe the change you want to make._', new_string: `${answer}\n\n${WORKSHOP_MARKER}` },
    });
    coverage.push({ keyPointId: current.id, state: 'covered' });
    changedSections.push(current.label);
  } else if (/Start the workshop/.test(prompt)) {
    steps.push({
      type: 'tool',
      toolName: 'Write',
      input: { file_path: path, content: `---\nkind: intent\napproval: draft\n---\n# Intent\n\n${WORKSHOP_MARKER}\n` },
    });
  } else if (answer && current) {
    steps.push({
      type: 'tool',
      toolName: 'Edit',
      input: { file_path: path, old_string: WORKSHOP_MARKER, new_string: `## ${current.label}\n${answer}\n\n${WORKSHOP_MARKER}` },
    });
    coverage.push({ keyPointId: current.id, state: 'covered' });
    changedSections.push(current.label);
  } else if (/skipped this question/.test(prompt) && current) {
    coverage.push({ keyPointId: current.id, state: 'partial' });
  }
  const handled = new Set(coverage.map((c) => c.keyPointId));
  const next = points.find((p) => p.state === 'open' && !handled.has(p.id));
  const block = {
    question: next
      ? {
          text: `What should the intent say about ${next.label.toLowerCase()}?`,
          keyPointId: next.id,
          why: `${next.label} is still open.`,
          suggestions: [`${next.label}: option A`, `${next.label}: option B`],
        }
      : null,
    coverage,
    changedSections,
    proposeFinish: !next,
  };
  steps.push({ type: 'result', text: `Noted.\n\`\`\`specforge-workshop\n${JSON.stringify(block)}\n\`\`\`\n` });
  return steps;
}

export function testAgentScript(request: RunRequest): MockStep[] {
  const { prompt } = request;
  if (request.kind === 'workshop') return workshopTurn(prompt);
  // US-089: delta generation — a new element with the next free ID, a modified and a deprecated element (Edit), and in
  // the design phase a new ADR (written as Accepted; SpecForge makes it Proposed).
  const delta = /^Generate the delta (requirements|design) for the feature intent \S+ \((FI-\d+)\)/.exec(prompt);
  if (request.kind === 'generate' && delta) {
    const [, phase, fi] = delta as unknown as [string, string, string];
    const folder = /Write only files inside (\S+)\//.exec(prompt)?.[1] ?? '';
    const scoped = [...prompt.matchAll(/^- ((?:FR|NFR|CON|UC|BP|UF|ADR)-\d+) "([^"]*)" \(([^)]+)\):/gm)].map((m) => ({
      id: m[1]!,
      title: m[2]!,
      path: m[3]!,
    }));
    const prefix = phase === 'requirements' ? 'FR' : 'UC';
    const nextId = new RegExp(`Next free IDs: .*?\\b(${prefix}-\\d+)`).exec(prompt)?.[1] ?? `${prefix}-900`;
    const nextAdr = /Next free IDs: .*?\b(ADR-\d+)/.exec(prompt)?.[1] ?? 'ADR-900';
    const inFolder = scoped.filter((s) => s.path.startsWith(`${folder}/`) && s.id.startsWith(prefix));
    const steps: MockStep[] = [];
    const edit = (file_path: string, old_string: string, new_string: string): MockStep => ({
      type: 'tool',
      toolName: 'Edit',
      input: { file_path, old_string, new_string },
    });
    const [first, second] = inFolder;
    if (first) {
      const heading = `### ${first.id}: ${first.title}`;
      steps.push(
        edit(
          first.path,
          heading,
          `### ${nextId}: Comment on tasks\n**Feature**: ${fi}\nUsers comment on tasks and mention teammates.\n\n${heading}\nChanged by ${fi}: shows the comments.`,
        ),
      );
    }
    if (second)
      steps.push(
        edit(second.path, `### ${second.id}: ${second.title}`, `### ${second.id}: [DEPRECATED] ${second.title} — replaced by ${fi}`),
      );
    if (phase === 'design') {
      steps.push(
        write(
          `${folder}/adr-${fi.toLowerCase()}.md`,
          `---\nkind: adr\napproval: draft\n---\n### ${nextAdr}: Comment storage\n**Feature**: ${fi}\n**Status**: Accepted\n**Context**: Comments need storage.\n**Decision**: One table per comment.\n`,
        ),
      );
    }
    return [...steps, { type: 'result', text: 'Delta written.' }];
  }
  // US-093 (FR-108): the Epic & stories phase — the chosen epic (a new epic file, or the extended epic), four stories of
  // which one reworks a Done story of the scope, and an adjustment of a not-started story.
  const plan = /^Plan the epic and user stories for the feature intent \S+ \((FI-\d+)\)/.exec(prompt);
  if (request.kind === 'generate' && plan) {
    const folder = /Write only files inside (\S+)\//.exec(prompt)?.[1] ?? '';
    const created = /Create the new epic (EP-\d+) "([^"]*)" as (\S+\.md)/.exec(prompt);
    const epicId = created?.[1] ?? /Extend the existing epic (EP-\d+)/.exec(prompt)?.[1] ?? 'EP-900';
    const requirement = /^- ((?:FR|NFR)-\d+) /m.exec(prompt)?.[1] ?? 'FR-001';
    const done = [...prompt.matchAll(/^- (US-\d+) "([^"]*)" \(Done, (\S+)\):/gm)].map((m) => ({ id: m[1]!, title: m[2]! }));
    const notStarted = [...prompt.matchAll(/^- (US-\d+) "[^"]*" \((?:Backlog|Ready), (\S+)\):/gm)].map((m) => m[2]!);
    let next = Number(/Next free IDs: .*?\bUS-(\d+)/.exec(prompt)?.[1] ?? '900');
    const storyFile = (title: string, extra = '') => {
      const id = `US-${String(next++).padStart(3, '0')}`;
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      return write(
        `${folder}/${id}-${slug}.md`,
        `---\nkind: story\nid: ${id}\ntitle: ${title}\nstatus: backlog\napproval: draft\nsize: S\nepic: ${epicId}\nrequirements: [${requirement}]\n${extra}---\n## Description\nAs a user I want ${title.toLowerCase()}.\n## Acceptance criteria\n- [ ] ${title} works.\n`,
      );
    };
    const steps: MockStep[] = [];
    if (created) {
      steps.push(
        write(
          created[3]!,
          `---\nkind: epic\nid: ${epicId}\ntitle: ${created[2]}\napproval: draft\nrequirements: [${requirement}]\n---\n## Goal\n${created[2]}.\n## Value\nTeams discuss work where it happens.\n## Acceptance criteria\n- [ ] ${created[2]} is delivered.\n`,
        ),
      );
    }
    const titles = ['Comment list', 'Add a comment', 'Mention teammates', 'Comment notifications'];
    const first = `US-${String(next).padStart(3, '0')}`;
    for (const [i, title] of titles.slice(0, done.length > 0 ? 3 : 4).entries()) {
      steps.push(storyFile(title, i === 1 ? `depends_on:\n  - id: ${first}\n    rationale: Comments are listed first.\n` : ''));
    }
    if (done[0]) steps.push(storyFile(`Show comments in ${done[0].title}`, `reworks: [${done[0].id}]\n`));
    if (notStarted[0])
      steps.push({
        type: 'tool',
        toolName: 'Edit',
        input: { file_path: notStarted[0], old_string: '## Description', new_string: '## Description\nAlso shows the number of comments.' },
      });
    return [...steps, { type: 'result', text: 'Epic and stories written.' }];
  }
  // US-207: refining one story file adds a line below its description (Edit — a full rewrite of a story is denied).
  const refinedStory = request.kind === 'refine' ? /Edit only (\S+\/US-\d+[^\s/]*\.md) /.exec(prompt)?.[1] : undefined;
  if (refinedStory) {
    return [
      {
        type: 'tool',
        toolName: 'Edit',
        input: { file_path: refinedStory, old_string: '## Description\n', new_string: '## Description\nRefined with AI.\n' },
      },
      { type: 'result', text: 'Story refined.' },
    ];
  }
  if (request.kind === 'generate' || request.kind === 'refine') {
    // The target folder below the project's specification root (US-078), or the folder of a refined artifact.
    const target = /Write only files inside (\S+)\//.exec(prompt)?.[1] ?? /Edit only (\S+)\/[^/\s]+\.md /.exec(prompt)?.[1] ?? '';
    if (target.endsWith('/02_requirements'))
      return [write(`${target}/functional_requirements.md`, REQUIREMENTS), { type: 'result', text: 'Requirements written.' }];
    if (target.endsWith('/03_design')) return [write(`${target}/design.md`, DESIGN), { type: 'result', text: 'Design written.' }];
    // US-113 (FR-011): test scenarios referencing a requirement and a story.
    if (target.endsWith('/05_test_concepts'))
      return [write(`${target}/accounts.md`, TEST_CONCEPTS), { type: 'result', text: 'Test concepts written.' }];
    if (target.endsWith('/04_user_stories/epics'))
      return [write(`${target}/EP-001-accounts.md`, EPIC), { type: 'result', text: 'Epics written.' }];
    if (target.endsWith('/04_user_stories')) {
      // US-136 AC-1: a fix run ("Ask agent to fix") appends the sections the validation reported missing with Edit — a
      // full rewrite of an existing story file (with its status line) is denied by the built-in rules.
      const missing = [...new Set([...prompt.matchAll(/has no "## (.+?)" section/g)].map((m) => m[1]!))];
      if (missing.length > 0) {
        const sections = missing.map((section) => `## ${section}\n${section} of this story.\n`).join('');
        const edits = [...new Set([...prompt.matchAll(/^- (\S+\.md): \S+ has no "## /gm)].map((m) => m[1]!))].map((file): MockStep => {
          const title = /US-001/.test(file) ? 'Log in' : /US-002/.test(file) ? 'Log out slow' : 'Remember me';
          const last = `- [ ] ${title} works.\n`;
          return { type: 'tool', toolName: 'Edit', input: { file_path: file, old_string: last, new_string: `${last}${sections}` } };
        });
        return [...edits, { type: 'result', text: 'Missing sections added.' }];
      }
      return [
        write(`${target}/US-001-log-in.md`, story('US-001', 'Log in')),
        write(
          `${target}/US-002-log-out.md`,
          story('US-002', 'Log out slow', 'depends_on:\n  - id: US-001\n    rationale: Needs a session.\n'),
        ),
        write(`${target}/US-003-remember-me.md`, story('US-003', 'Remember me')),
        { type: 'result', text: 'Stories written.' },
      ];
    }
    return [{ type: 'result', text: 'Nothing to do.' }];
  }
  if (request.kind === 'analyze') {
    // US-080: current-state drafts below the specification root; the "intrude" variant (analysis limited to a folder
    // named intrude) also tries a source write (denied by the relay) and changes README.md around the relay.
    const root = /Write only files inside (\S+)\//.exec(prompt)?.[1] ?? '';
    const steps: MockStep[] = [
      write(`${root}/01_intent/intent.md`, ANALYZED_INTENT),
      write(`${root}/03_design/current_state.md`, ANALYZED_DESIGN),
      write(`${root}/02_requirements/current_requirements.md`, REQUIREMENTS),
    ];
    if (/Limit the analysis to these folders: .*\bintrude\b/.test(prompt)) {
      steps.push(write('src/intruder.ts', 'export {};\n'), { type: 'sneakWrite', file_path: 'README.md', content: 'overwritten\n' });
    }
    return [...steps, { type: 'result', text: 'Current-state drafts written.' }];
  }
  if (request.kind === 'impact') {
    // US-088 (FR-106 acceptance example): the data-model design element, the epic "Task management" and the Done story
    // implementing the task detail view, found in the element index of the prompt, streamed as IMPACT lines.
    const find = (pattern: RegExp) => pattern.exec(prompt)?.[1];
    const found = [
      ['design', find(/^- ((?:UC|BP|UF)-\d+): .*data model/im), 'medium', 'Comments need a new entity in the task data model.'],
      ['epic', find(/^- (EP-\d+): Task management/m), 'high', 'Comments extend task management.'],
      [
        'story_done',
        find(/^- (US-\d+): .*detail view.* \(done\)/im),
        'medium',
        'Its task detail view must show the comments (rework candidate).',
      ],
    ].filter((f) => f[1] !== undefined);
    const lines = found.map(
      ([category, targetRef, confidence, reason]) => `IMPACT ${JSON.stringify({ category, targetRef, confidence, reason })}`,
    );
    return [
      { type: 'output', text: 'Analysing code…' },
      ...lines.map((text): MockStep => ({ type: 'output', text })),
      { type: 'result', text: 'Impact analysed.' },
    ];
  }
  if (request.kind === 'feature_review') {
    // US-083 (FR-103 acceptance example): the first round enhances "Users can comment on tasks" and asks about the
    // formatting; the answer round records it and is done. An idea mentioning "duplicate" is reported as covered.
    const answer = /→ (.+)$/m.exec(prompt)?.[1]?.trim();
    const covered = /^Idea: .*\bduplicate\b/im.test(prompt)
      ? { ref: /^- (FI-\d+):/m.exec(prompt)?.[1] ?? 'FR-001', text: 'Already covered.' }
      : null;
    const review = {
      title: 'Task comments',
      draft: {
        problem: 'Team members cannot discuss a task where it lives.',
        goal: 'Users comment on tasks and mention teammates.',
        inScope: ['Comments on tasks', '@mentions of teammates'],
        outOfScope: ['Attachments'],
        successCriteria: ['A new comment is visible to everyone viewing the task'],
        constraints: [],
        assumptions: answer ? [`Comments use ${answer}`] : [],
      },
      overlaps: [],
      conflicts: [],
      suggestedEpic: null,
      covered: answer ? null : covered,
      questions: answer
        ? []
        : [
            {
              id: 'q1',
              text: 'Which formatting may comments use?',
              why: 'Affects storage and rendering.',
              options: ['Plain text', 'Markdown', 'Rich text'],
            },
          ],
      done: answer !== undefined,
    };
    return [
      { type: 'output', text: 'Reviewing the feature idea…' },
      { type: 'result', text: `Review done.\n\`\`\`specforge-result\n${JSON.stringify(review)}\n\`\`\`\n` },
    ];
  }
  if (request.kind === 'clarify') {
    return [{ type: 'result', text: `\`\`\`specforge-result\n${JSON.stringify({ done: true, items: [] })}\n\`\`\`\n` }];
  }
  // US-105 (FR-100): the epic completeness check reports a criterion about the password reset email as a gap.
  if (request.kind === 'quality_check' && prompt.startsWith('Epic completeness check')) {
    const criteria = [...prompt.matchAll(/^- ((?:EAC|AC)-\d+): (.*)$/gm)].map(([, id, text]) =>
      /password reset email/i.test(text!)
        ? {
            id,
            covered: false,
            explanation: 'Password reset email not covered',
            followUp: { title: 'Send the password reset email', description: 'No story sends the password reset email.' },
          }
        : { id, covered: true, explanation: 'Covered by the changes.' },
    );
    return [{ type: 'result', text: `\`\`\`specforge-result\n${JSON.stringify({ criteria })}\n\`\`\`\n` }];
  }
  // US-208: the AI review of a story file named `…review…` reports one finding on AC-1.
  if (request.kind === 'quality_check' && /^Review \S+\/US-\d+[^\s/]*review[^\s/]*\.md for quality/m.test(prompt)) {
    const finding = {
      severity: 'minor',
      element: 'AC-1',
      category: 'testability',
      explanation: 'AC-1 is not measurable.',
      suggestedFix: 'Name the limit.',
    };
    return [{ type: 'result', text: `\`\`\`specforge-result\n${JSON.stringify({ findings: [finding] })}\n\`\`\`\n` }];
  }
  if (request.kind === 'quality_check') return [{ type: 'result', text: '```specforge-result\n{"findings":[]}\n```\n' }];
  // US-209 AC-5: a two-part split for stories titled with `split`.
  if (request.kind === 'split') return [{ type: 'result', text: splitReport(splitTitle(prompt)) }];
  // US-111 AC-3: two options for an open question, the second recommended.
  if (request.kind === 'decision_options') {
    const options = [
      { label: 'Plain text', description: 'Simple to store and render.', recommended: false },
      { label: 'Markdown', description: 'Rich formatting, sanitised on rendering.', recommended: true },
    ];
    return [{ type: 'result', text: `\`\`\`specforge-result\n${JSON.stringify({ options })}\n\`\`\`\n` }];
  }
  // US-097/US-098 (FR-091): a chat request to fix a typo edits README.md and runs a build through the permission relay
  // (the mock does not execute shell commands; tests write the command's output while the request is pending).
  if (request.kind === 'chat' && /\btypo\b/i.test(prompt))
    return [
      { type: 'tool', toolName: 'Edit', input: { file_path: 'README.md', old_string: 'teh', new_string: 'the' } },
      ...(/\bbuild\b/i.test(prompt) ? [{ type: 'tool' as const, toolName: 'Bash', input: { command: 'echo built > build.log' } }] : []),
      { type: 'result', text: 'Fixed the typo in README.md.' },
    ];
  // US-098 AC-4: a chat request to change a requirement edits the requirements file.
  if (request.kind === 'chat' && /\brequirement\b/i.test(prompt))
    return [
      {
        type: 'tool',
        toolName: 'Edit',
        input: { file_path: 'spec/02_requirements/fr.md', old_string: 'Users log in.', new_string: 'Users log in with SSO.' },
      },
      { type: 'result', text: 'Changed FR-001.' },
    ];
  if (request.kind === 'chat')
    return [
      { type: 'output', text: 'Here is my answer.' },
      { type: 'result', text: 'Here is my answer.' },
    ];
  if (request.kind === 'implement' || request.kind === 'correct') {
    const story = /user story (US-\d+): (.*?)\./.exec(prompt);
    const id = story?.[1] ?? 'US-000';
    const title = story?.[2] ?? '';
    const steps: MockStep[] = [
      { type: 'output', text: `Implementing ${id}…` },
      write(`src/${id.toLowerCase()}.ts`, `export const ${id.replace('-', '_')} = true;\n`),
    ];
    // US-109 (FR-090): a title naming a cost ("costs $0.42") makes the run report that usage.
    const cost = /costs \$(\d+(?:\.\d+)?)/.exec(prompt)?.[1];
    if (cost) steps.push({ type: 'usage', usage: { costUsd: Number(cost), inputTokens: 1000, outputTokens: 100 } });
    // US-107 (FR-070): stories about the session all edit the same file, so parallel runs overlap.
    if (/\bsession\b/i.test(title)) steps.push(write('src/auth/session.ts', `export const session = '${id}';\n`));
    // US-176: in a pipeline pass only the first stage asks and assumes; later stages (Stage 2 of n …) just work.
    const laterStage = Number(/^Stage (\d+) of \d+ /.exec(prompt)?.[1] ?? 1) > 1;
    // US-157 AC-4: "ask" raises one blocking question, "ask3" three in one batch.
    if (!laterStage && /\bask\b/i.test(title)) steps.push({ type: 'ask', questions: [scriptedQuestion(1)] });
    if (!laterStage && /\bask3\b/i.test(title)) steps.push({ type: 'ask', questions: [1, 2, 3].map(scriptedQuestion) });
    if (/\bhang\b/i.test(title)) return [...steps, { type: 'hang' }];
    // US-078: a probe story also tries to write below `docs/spec` (denied where that is the specification root) and
    // into a top-level `spec/` folder (allowed there, e.g. RSpec tests).
    if (/\bprobe\b/i.test(title)) steps.push(write('docs/spec/probe.md', '# not allowed\n'), write('spec/probe_spec.rb', 'describe\n'));
    if (/\bslow\b/i.test(title)) steps.push({ type: 'delay', ms: 4000 });
    // US-065 benchmark: 10 lines every 80 ms (125 lines/s) for 16 s.
    if (/\bstream\b/i.test(title)) {
      for (let chunk = 0; chunk < 200; chunk++) {
        for (let line = 0; line < 10; line++) steps.push({ type: 'output', text: `${id} log line ${chunk * 10 + line}` });
        steps.push({ type: 'delay', ms: 80 });
      }
    }
    // US-122 AC-4: every definition-of-done item is reported; a title with "unmet" reports the first one as not met.
    const first = dodItemIds(request)[0];
    const dod = dodReport(request, /\bunmet\b/i.test(title) && first ? { [first]: 'not_met' } : {});
    // US-151 AC-5: one decision citing the skill's first rule; "deviate" declares a deviation, "unknownrule" adds a
    // decision citing a rule the skill does not declare.
    const decisions = decisionReport(request, { deviate: /\bdeviate\b/i.test(title), unknownRule: /\bunknownrule\b/i.test(title) });
    // "assume" decides two non-blocking questions itself and reports them as assumptions (US-161 shape).
    const assumptions = !laterStage && /\bassume\b/i.test(title) ? SCRIPTED_ASSUMPTIONS : undefined;
    const result = { outcome: 'success', summary: `${id} implemented.`, dod, decisions, ...(assumptions ? { assumptions } : {}) };
    // US-161 AC-1: the first assumption is also printed live, as a real agent may do.
    const live: MockStep[] = assumptions ? [{ type: 'output', text: `specforge-assumption: ${JSON.stringify(assumptions[0])}` }] : [];
    return [...steps, ...live, { type: 'result', text: structuredResult(result) }];
  }
  // US-136 AC-4: a key containing "no-credit" fails the connection test like an account without credit.
  if (request.kind === 'connection_test' && /no-credit/.test(request.config.env?.ANTHROPIC_API_KEY ?? ''))
    return [{ type: 'fail', reason: 'Your credit balance is too low to access the Anthropic API.' }];
  return [{ type: 'result', text: 'PONG' }];
}

/** A blocking question of the scripted agent (US-157): two options, the first recommended, own answers allowed. */
function scriptedQuestion(n: number): QuestionAskItem {
  return {
    text: `Scripted question ${n}: which storage should the story use?`,
    why: 'The acceptance criteria name no storage.',
    ruleIds: [],
    options: [
      { id: 'a', label: 'SQLite', tradeoffs: 'One local file.' },
      { id: 'b', label: 'Files', tradeoffs: 'No database.' },
    ],
    recommendedOptionId: 'a',
    allowOwn: true,
  };
}

const SCRIPTED_ASSUMPTIONS = [
  { question: 'Which date format should the list use?', chosen: 'ISO 8601', rationale: 'Matches the existing API.', rules: [] },
  { question: 'Should empty lists show a hint?', chosen: 'Yes', rationale: 'Other areas do the same.', rules: [] },
];

/** The scripted agent reports its provider and model like a real runtime (US-108). */
const MODEL_STEP: MockStep = { type: 'model', provider: 'Scripted test agent', model: 'test-model' };

export function createTestAgent(): MockAdapter {
  return new MockAdapter({ script: (request) => [MODEL_STEP, ...testAgentScript(request)] });
}
