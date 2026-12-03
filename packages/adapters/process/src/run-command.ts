// SPDX-License-Identifier: Apache-2.0
// Runs one check command (US-123, ADR-028): `spawn` with an argument array and `shell: false` — arguments reach the
// program literally — in the given directory and environment; on timeout the whole process tree is killed.
import { spawn } from 'node:child_process';
import { killTree } from './kill-tree.js';

export type CommandOutcome =
  { kind: 'exited'; exitCode: number; output: string } | { kind: 'timed_out'; output: string } | { kind: 'error'; message: string };

export interface RunCommandOptions {
  cwd: string;
  env: Record<string, string>;
  timeoutMs: number;
  /** Output kept in memory (the tail). */
  maxOutput?: number;
}

const BATCH = /\.(cmd|bat)$/i;

export function runCommand(argv: readonly string[], options: RunCommandOptions): Promise<CommandOutcome> {
  const [command, ...args] = argv;
  if (!command) return Promise.resolve({ kind: 'error', message: 'The check has no command.' });
  if (process.platform === 'win32' && BATCH.test(command))
    return Promise.resolve({
      kind: 'error',
      message: `${command} is a batch script; Windows starts those only through a shell, which check commands never use. Call the program directly (e.g. node with the tool's script).`,
    });
  const max = options.maxOutput ?? 64 * 1024;
  return new Promise((resolve) => {
    let output = '';
    let timedOut = false;
    let settled = false;
    const finish = (outcome: CommandOutcome) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(outcome);
    };
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      // POSIX: own process group, so the tree can be killed (kill-tree.ts).
      detached: process.platform !== 'win32',
    });
    const collect = (chunk: Buffer) => {
      output += chunk.toString('utf8');
      if (output.length > 2 * max) output = output.slice(-max);
    };
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);
    child.on('error', (e) => finish({ kind: 'error', message: e.message }));
    child.on('close', (code) => {
      const text = output.slice(-max);
      finish(timedOut ? { kind: 'timed_out', output: text } : { kind: 'exited', exitCode: code ?? 1, output: text });
    });
    const timer = setTimeout(() => {
      timedOut = true;
      if (child.pid !== undefined) void killTree(child.pid, { graceMs: 2000 }).catch(() => undefined);
    }, options.timeoutMs);
  });
}
