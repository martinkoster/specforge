// SPDX-License-Identifier: Apache-2.0
// US-045 AC-4: the shared AgentAdapter contract suite against the real Claude Code (opt-in, costs tokens).
// Run with SPECFORGE_LIVE_CLAUDE=1; optional SPECFORGE_CLAUDE_PATH (else detected), SPECFORGE_LIVE_MODEL and
// ANTHROPIC_API_KEY (passed into the agent environment like a configured provider) or, for developer test runs only,
// CLAUDE_CODE_OAUTH_TOKEN (a subscription token from `claude setup-token`; the product never passes one, ADR-007).
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describeAgentAdapterContract, type ContractScenario } from '@specforge/agent-adapter-contract';
import type { QuestionAsk, RunRequest } from '@specforge/application';
import { killTree, listDescendants } from '@specforge/process';
import { beforeAll, describe, expect, it } from 'vitest';
import { ClaudeCodeAdapter } from '../src/adapter.js';
import { detectClaudeCode, systemEnvironment } from '../src/runtime.js';

const LIVE = process.env.SPECFORGE_LIVE_CLAUDE === '1';

const PROMPTS: Record<ContractScenario, string> = {
  echo: 'Reply with exactly the single word PONG and nothing else.',
  permission: 'Create a file named contract.txt containing exactly: ok. Use your file writing tool. Then reply with done.',
  long: 'Run this exact command with your shell tool (Bash or PowerShell, whichever is available) in the foreground and wait for it to finish: node -e "setTimeout(() => {}, 180000)"',
  remember: 'Remember the code word ZEBRA-42. Reply only with OK.',
  recall: 'What was the code word I asked you to remember? Reply with the code word only.',
};

let executable: string | undefined = process.env.SPECFORGE_CLAUDE_PATH;

/** The test credential for the agent: an API key, else a developer subscription token; none → the local login. */
function liveCredentials(): { env?: Record<string, string> } {
  const { ANTHROPIC_API_KEY: key, CLAUDE_CODE_OAUTH_TOKEN: token } = process.env;
  if (key) return { env: { ANTHROPIC_API_KEY: key } };
  if (token) return { env: { CLAUDE_CODE_OAUTH_TOKEN: token } };
  return {};
}

if (LIVE) {
  beforeAll(async () => {
    if (executable) return;
    const found = await detectClaudeCode(systemEnvironment());
    if (!found.found) throw new Error(`Claude Code not found (searched ${found.searched.join(', ')}); set SPECFORGE_CLAUDE_PATH.`);
    executable = found.path;
  });

  describeAgentAdapterContract({
    name: 'ClaudeCodeAdapter (live)',
    create: () =>
      new ClaudeCodeAdapter({
        executable: () => executable,
        processTree: { descendants: async (pid) => (await listDescendants(pid)).map((p) => p.pid), kill: (pid) => killTree(pid) },
      }),
    request: (scenario, overrides): RunRequest => ({
      runId: `live-${scenario}-${Date.now()}`,
      kind: 'implement',
      cwd: mkdtempSync(join(tmpdir(), 'sf-claude-live-')),
      prompt: PROMPTS[scenario],
      config: {
        maxTurns: 6,
        ...(process.env.SPECFORGE_LIVE_MODEL ? { model: process.env.SPECFORGE_LIVE_MODEL } : {}),
        ...liveCredentials(),
      },
      ...overrides,
    }),
    timeoutMs: 180_000,
  });

  describe('US-157 AC-5: question round trip (live)', () => {
    it('relays AskUserQuestion to onQuestion and the agent continues with the answer', async () => {
      const adapter = new ClaudeCodeAdapter({ executable: () => executable });
      const asked: QuestionAsk[] = [];
      const run = adapter.start(
        {
          runId: `live-question-${Date.now()}`,
          kind: 'implement',
          cwd: mkdtempSync(join(tmpdir(), 'sf-claude-live-')),
          prompt:
            'Use your AskUserQuestion tool to ask me one question: "Which colour do you prefer?" with the options Red and Blue. ' +
            'After my answer, reply with exactly the colour I chose and nothing else.',
          config: {
            maxTurns: 6,
            ...(process.env.SPECFORGE_LIVE_MODEL ? { model: process.env.SPECFORGE_LIVE_MODEL } : {}),
            ...liveCredentials(),
          },
        },
        {
          onEvent: () => undefined,
          onPermission: async () => ({ behavior: 'deny', message: 'Not needed for this test.' }),
          onQuestion: async (ask) => {
            asked.push(ask);
            const blue = ask.questions[0]?.options.find((o) => /blue/i.test(o.label));
            return ask.questions.map(() => (blue ? { optionId: blue.id, text: blue.label } : { optionId: null, text: 'Blue' }));
          },
        },
      );
      const outcome = await run.done;
      expect(asked).toHaveLength(1);
      expect(asked[0]!.questions[0]!.text).toMatch(/colou?r/i);
      expect(outcome).toMatchObject({ status: 'completed', resultText: expect.stringMatching(/blue/i) });
    }, 180_000);
  });
} else {
  describe('US-045 AC-4: live contract suite', () => {
    it.skip('runs only with SPECFORGE_LIVE_CLAUDE=1 (real Claude Code, costs tokens)', () => undefined);
    it.skip('US-157 AC-5: question round trip — runs only with SPECFORGE_LIVE_CLAUDE=1', () => undefined);
  });
}
