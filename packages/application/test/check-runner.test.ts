// SPDX-License-Identifier: Apache-2.0
// US-123: SpecForge runs the confirmed check commands of the implementation skill after a run (FR-130, FR-131, ADR-028).
import { describe, expect, it } from 'vitest';
import {
  CheckRunner,
  checkFingerprint,
  evaluateCheck,
  type CheckCommand,
  type CheckProcessResult,
  type CheckResultRecord,
  type RunEventRecord,
} from '../src/index.js';

const UNIT: CheckCommand = { id: 'unit', argv: ['pnpm', 'test'] };
const COVERAGE: CheckCommand = {
  id: 'coverage',
  argv: ['pnpm', 'coverage'],
  timeoutSec: 30,
  passCondition: { pattern: 'All files\\s*\\|\\s*([\\d.]+)', min: 75 },
};

describe('US-123 AC-6: fingerprint of the declared check list', () => {
  it('is stable for the same list and changes with any command change', () => {
    const a = checkFingerprint([UNIT, COVERAGE]);
    expect(a).toMatch(/^[0-9a-f]{64}$/);
    expect(checkFingerprint([{ argv: ['pnpm', 'test'], id: 'unit' }, { ...COVERAGE }])).toBe(a);
    expect(checkFingerprint([UNIT, { ...COVERAGE, argv: ['pnpm', 'coverage', '--all'] }])).not.toBe(a);
    expect(checkFingerprint([UNIT, { ...COVERAGE, timeoutSec: 60 }])).not.toBe(a);
    expect(checkFingerprint([COVERAGE, UNIT])).not.toBe(a);
  });
});

describe('US-123 AC-3/AC-4: evaluation of a finished check', () => {
  it('passes on exit code 0; a pass condition compares the measured value with min/max', () => {
    expect(evaluateCheck(UNIT, { kind: 'exited', exitCode: 0, output: '' })).toEqual({
      status: 'passed',
      exitCode: 0,
      measuredValue: null,
    });
    expect(evaluateCheck(UNIT, { kind: 'exited', exitCode: 1, output: '' })).toEqual({
      status: 'failed',
      exitCode: 1,
      measuredValue: null,
    });
    const out = (v: string) => ({ kind: 'exited' as const, exitCode: 0, output: `File | %\nAll files | ${v} | 80\n` });
    expect(evaluateCheck(COVERAGE, out('91.5'))).toEqual({ status: 'passed', exitCode: 0, measuredValue: 91.5 });
    expect(evaluateCheck(COVERAGE, out('62'))).toEqual({ status: 'failed', exitCode: 0, measuredValue: 62 });
    expect(evaluateCheck(COVERAGE, { kind: 'exited', exitCode: 0, output: 'no table' })).toEqual({
      status: 'failed',
      exitCode: 0,
      measuredValue: null,
    });
    const max: CheckCommand = { id: 'lint', argv: ['lint'], passCondition: { pattern: '(\\d+) warnings', max: 0 } };
    expect(evaluateCheck(max, { kind: 'exited', exitCode: 0, output: '3 warnings' })).toMatchObject({ status: 'failed', measuredValue: 3 });
    expect(evaluateCheck(COVERAGE, { kind: 'exited', exitCode: 2, output: 'All files | 99' })).toMatchObject({
      status: 'failed',
      measuredValue: 99,
    });
    expect(evaluateCheck(UNIT, { kind: 'timed_out', output: '' })).toEqual({ status: 'timed_out', exitCode: null, measuredValue: null });
    expect(evaluateCheck(UNIT, { kind: 'error', message: 'spawn pnpm ENOENT' })).toEqual({
      status: 'error',
      exitCode: null,
      measuredValue: null,
    });
  });
});

function setup(confirmed: string | undefined, outcomes: Record<string, CheckProcessResult>) {
  const runs: { argv: string[]; cwd: string; env: Record<string, string>; timeoutMs: number }[] = [];
  const saved: CheckResultRecord[] = [];
  const events: RunEventRecord[] = [];
  const progress: string[] = [];
  let seq = 10;
  const runner = new CheckRunner({
    processes: {
      run: async (argv, options) => {
        runs.push({ argv, ...options });
        return outcomes[argv.join(' ')] ?? { kind: 'exited', exitCode: 0, output: '' };
      },
    },
    store: {
      checkConfirmation: () => (confirmed ? { fingerprint: confirmed } : undefined),
      saveCheckResults: (_runId, records) => void saved.push(...records),
      appendEvents: (_runId, batch) => void events.push(...batch),
    },
    now: () => '2026-11-30T12:00:00.000Z',
  });
  const run = (checks: CheckCommand[]) =>
    runner.run({
      runId: 'run-1',
      projectId: 'p1',
      checks,
      cwd: '/wt/US-001',
      env: { PATH: '/bin' },
      redact: (text) => text.replaceAll('sk-secret', '[redacted]'),
      nextSeq: () => ++seq,
      onProgress: (done, total) => void progress.push(`${done}/${total}`),
    });
  return { run, runs, saved, events, progress };
}

describe('US-123 AC-1–AC-5: running the checks', () => {
  it('runs confirmed checks sequentially in the execution space with timeouts, stores results and redacted output', async () => {
    const checks = [UNIT, COVERAGE];
    const s = setup(checkFingerprint(checks), {
      'pnpm test': { kind: 'exited', exitCode: 0, output: '12 passed, key sk-secret\n' },
      'pnpm coverage': { kind: 'timed_out', output: 'partial' },
    });
    const results = await s.run(checks);

    expect(s.runs).toEqual([
      { argv: ['pnpm', 'test'], cwd: '/wt/US-001', env: { PATH: '/bin' }, timeoutMs: 600_000 },
      { argv: ['pnpm', 'coverage'], cwd: '/wt/US-001', env: { PATH: '/bin' }, timeoutMs: 30_000 },
    ]);
    expect(s.progress).toEqual(['0/2', '1/2', '2/2']);
    expect(results).toEqual(s.saved);
    expect(results).toEqual([
      expect.objectContaining({
        runId: 'run-1',
        attempt: 1,
        checkId: 'unit',
        argv: ['pnpm', 'test'],
        status: 'passed',
        exitCode: 0,
        outputRef: 'run_event:11',
      }),
      expect.objectContaining({ checkId: 'coverage', status: 'timed_out', exitCode: null, measuredValue: null, outputRef: 'run_event:12' }),
    ]);
    expect(s.events.map((e) => (e.payload as { text: string }).text)).toEqual([
      '[check unit] pnpm test — passed (exit code 0)\n12 passed, key [redacted]\n',
      '[check coverage] pnpm coverage — timed out after 30 s\npartial',
    ]);
    expect(s.events[0]).toMatchObject({ seq: 11, ts: '2026-11-30T12:00:00.000Z', type: 'output' });
  });

  it('AC-6: without a matching confirmation nothing runs and every check awaits confirmation', async () => {
    for (const confirmed of [undefined, checkFingerprint([UNIT])]) {
      const s = setup(confirmed, {});
      const results = await s.run([UNIT, COVERAGE]);
      expect(s.runs).toEqual([]);
      expect(results.map((r) => [r.checkId, r.status, r.outputRef])).toEqual([
        ['unit', 'awaiting_confirmation', null],
        ['coverage', 'awaiting_confirmation', null],
      ]);
    }
  });

  it('a check that cannot start is an error and the next check still runs', async () => {
    const s = setup(checkFingerprint([UNIT, COVERAGE]), { 'pnpm test': { kind: 'error', message: 'spawn pnpm ENOENT' } });
    const results = await s.run([UNIT, COVERAGE]);
    expect(results.map((r) => r.status)).toEqual(['error', 'failed']);
    expect((s.events[0]!.payload as { text: string }).text).toBe('[check unit] pnpm test — could not start: spawn pnpm ENOENT\n');
  });
});
