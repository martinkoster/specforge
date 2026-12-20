// SPDX-License-Identifier: Apache-2.0
import { describe, expect, it } from 'vitest';
import {
  ASSUMPTION_LINE_PREFIX,
  QUESTION_BLOCK_INSTRUCTION,
  RESULT_INSTRUCTION,
  parseAssumptionLines,
  parseQuestionBlock,
  parseRunResult,
  questionAnswersPrompt,
} from '../src/index.js';

const fenced = (json: string) => `I implemented the story.\n\n\`\`\`specforge-result\n${json}\n\`\`\`\n`;

describe('US-051 AC-1: structured result (ADR-008, FR-036)', () => {
  it('extracts and validates the fenced specforge-result JSON', () => {
    const text = fenced(
      JSON.stringify({
        outcome: 'success',
        summary: 'Added login endpoint and tests.',
        tests: { run: 12, passed: 12, failed: 0 },
        coverage: 91.5,
        changedFiles: ['src/login.ts', 'test/login.test.ts'],
        openIssues: ['Password reset not covered'],
        recommendations: [{ type: 'follow_up', text: 'Add rate limiting' }],
      }),
    );

    expect(parseRunResult(text)).toEqual({
      available: true,
      result: {
        outcome: 'success',
        summary: 'Added login endpoint and tests.',
        tests: { run: 12, passed: 12, failed: 0 },
        coverage: 91.5,
        changedFiles: ['src/login.ts', 'test/login.test.ts'],
        openIssues: ['Password reset not covered'],
        recommendations: [{ type: 'follow_up', text: 'Add rate limiting' }],
      },
    });
  });

  it('uses the last block when several are present; optional fields may be missing', () => {
    const text = fenced('{"outcome":"failed","summary":"old"}') + fenced('{"outcome":"partial","summary":"Half done"}');
    expect(parseRunResult(text)).toEqual({
      available: true,
      result: { outcome: 'partial', summary: 'Half done', changedFiles: [], openIssues: [], recommendations: [] },
    });
  });

  it('reports "result unavailable" for a missing block, invalid JSON or a schema violation', () => {
    expect(parseRunResult('Done, no block.')).toEqual({ available: false, reason: 'The agent did not report a structured result.' });
    expect(parseRunResult(fenced('{not json'))).toEqual({ available: false, reason: expect.stringMatching(/not valid JSON/) });
    expect(parseRunResult(fenced('{"outcome":"great","summary":"x"}'))).toEqual({
      available: false,
      reason: expect.stringMatching(/outcome/),
    });
    expect(parseRunResult(fenced('{"outcome":"success","summary":"x","tests":{"run":-1,"passed":0,"failed":0}}'))).toMatchObject({
      available: false,
    });
  });

  it('publishes the instruction that tells the agent how to report', () => {
    expect(RESULT_INSTRUCTION).toContain('```specforge-result');
    expect(RESULT_INSTRUCTION).toMatch(/outcome/);
  });
});

describe('US-157 AC-2: the specforge-question fallback block (ADR-034)', () => {
  const block = (json: string) => ['I need a decision first.', '```specforge-question', json, '```', ''].join('\n');

  it('parses the questions of the last block; option ids default to their position and own answers are allowed', () => {
    const text = block(
      JSON.stringify({
        questions: [
          {
            text: 'Which store?',
            why: 'Sessions must survive restarts.',
            rules: ['IMP-3'],
            options: [{ id: 'a', label: 'SQLite', tradeoffs: 'One file.' }, { label: 'Files' }],
            recommended: 'a',
          },
          { text: 'Name of the table?', allowOwn: true },
        ],
      }),
    );
    expect(parseQuestionBlock(text)).toEqual({
      ask: {
        questions: [
          {
            text: 'Which store?',
            why: 'Sessions must survive restarts.',
            ruleIds: ['IMP-3'],
            options: [
              { id: 'a', label: 'SQLite', tradeoffs: 'One file.' },
              { id: '2', label: 'Files' },
            ],
            recommendedOptionId: 'a',
            allowOwn: true,
          },
          { text: 'Name of the table?', ruleIds: [], options: [], recommendedOptionId: null, allowOwn: true },
        ],
      },
    });
  });

  it('returns null without a block and the reason for an invalid one', () => {
    expect(parseQuestionBlock('Done.')).toBeNull();
    expect(parseQuestionBlock(block('{"questions": []}'))).toEqual({ invalid: expect.stringMatching(/question block is invalid/) });
    expect(parseQuestionBlock(block('not json'))).toEqual({ invalid: expect.stringMatching(/question block is invalid/) });
  });

  it('builds the resume prompt from the questions and answers, and documents the block', () => {
    const ask = parseQuestionBlock(block('{"questions":[{"text":"Which store?","options":[{"label":"SQLite"}]}]}'));
    if (!ask || !('ask' in ask)) throw new Error('expected an ask');
    expect(questionAnswersPrompt(ask.ask, [{ optionId: '1', text: 'SQLite' }])).toBe(
      ['Answers to your questions:', '1. Which store?', '   Answer: SQLite', '', 'Continue the task with these answers.'].join('\n'),
    );
    expect(QUESTION_BLOCK_INSTRUCTION).toContain('```specforge-question');
  });
});

describe('US-161 AC-2: assumptions in the result', () => {
  const result = (extra: object) =>
    ['Done.', '', '```specforge-result', JSON.stringify({ outcome: 'success', summary: 'Done.', ...extra }), '```', ''].join('\n');

  it('accepts assumptions with question, chosen option, rationale and rules (defaults for rationale and rules)', () => {
    const parsed = parseRunResult(
      result({
        assumptions: [
          { question: 'Date format?', chosen: 'ISO 8601', rationale: 'Matches the API.', rules: ['IMP-2'] },
          { question: 'Empty hint?', chosen: 'Yes' },
        ],
      }),
    );
    expect(parsed.available && parsed.result.assumptions).toEqual([
      { question: 'Date format?', chosen: 'ISO 8601', rationale: 'Matches the API.', rules: ['IMP-2'] },
      { question: 'Empty hint?', chosen: 'Yes', rationale: '', rules: [] },
    ]);
  });

  it('results without assumptions stay valid; an invalid assumption makes the result unavailable', () => {
    expect(parseRunResult(result({})).available).toBe(true);
    expect(parseRunResult(result({ assumptions: [{ question: '' }] })).available).toBe(false);
  });

  it('the result instruction asks for assumptions and for live assumption lines', () => {
    expect(RESULT_INSTRUCTION).toContain('"assumptions": [{"question"');
    expect(RESULT_INSTRUCTION).toContain(ASSUMPTION_LINE_PREFIX);
  });
});

describe('US-161 AC-1: live assumption lines', () => {
  it('parses every valid line of an output chunk and ignores other lines', () => {
    const text = [
      'Working on it.',
      `${ASSUMPTION_LINE_PREFIX} {"question":"Date format?","chosen":"ISO 8601","rationale":"Matches the API.","rules":["IMP-2"]}`,
      `  ${ASSUMPTION_LINE_PREFIX} {"question":"Empty hint?","chosen":"Yes"}`,
      `${ASSUMPTION_LINE_PREFIX} not json`,
      `${ASSUMPTION_LINE_PREFIX} {"chosen":"no question"}`,
    ].join('\n');
    expect(parseAssumptionLines(text)).toEqual([
      { question: 'Date format?', chosen: 'ISO 8601', rationale: 'Matches the API.', rules: ['IMP-2'] },
      { question: 'Empty hint?', chosen: 'Yes', rationale: '', rules: [] },
    ]);
    expect(parseAssumptionLines('nothing here')).toEqual([]);
  });
});
