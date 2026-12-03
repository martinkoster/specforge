// SPDX-License-Identifier: Apache-2.0
// US-123 AC-2/AC-3: check commands run as argument arrays without a shell, with a timeout that kills the process tree.
import { describe, expect, it } from 'vitest';
import { isAlive, runCommand } from '../src/index.js';

const node = process.execPath;
const env = { PATH: process.env.PATH ?? '', SYSTEMROOT: process.env.SYSTEMROOT ?? '', CHECK_VALUE: 'from-env' };

describe('US-123: runCommand', () => {
  it('returns exit code and combined output; arguments reach the program literally (no shell)', async () => {
    const result = await runCommand(
      [node, '-e', 'console.log(process.argv[1]); console.error(process.env.CHECK_VALUE); process.exit(3)', 'a && echo injected'],
      { cwd: process.cwd(), env, timeoutMs: 20_000 },
    );
    expect(result).toEqual({ kind: 'exited', exitCode: 3, output: expect.stringContaining('a && echo injected') });
    expect(result.kind === 'exited' && result.output).toContain('from-env');
    expect(result.kind === 'exited' && result.output).not.toMatch(/^injected$/m);
  });

  it('kills the process tree on timeout', async () => {
    const script = `const { spawn } = require('node:child_process');
      const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
      console.log('child ' + child.pid);
      setInterval(() => {}, 1000);`;
    // Long enough for the child to start (and print its pid) on a loaded machine.
    const result = await runCommand([node, '-e', script], { cwd: process.cwd(), env, timeoutMs: 5000 });
    expect(result.kind).toBe('timed_out');
    const pid = Number(/child (\d+)/.exec(result.kind === 'timed_out' ? result.output : '')?.[1]);
    expect(pid).toBeGreaterThan(0);
    await expect.poll(() => isAlive(pid), { timeout: 10_000 }).toBe(false);
  }, 30_000);

  it('a program that cannot start is an error', async () => {
    expect(await runCommand(['specforge-no-such-tool-xyz'], { cwd: process.cwd(), env, timeoutMs: 5000 })).toEqual({
      kind: 'error',
      message: expect.stringMatching(/ENOENT|not found|cannot/i),
    });
    expect(await runCommand([], { cwd: process.cwd(), env, timeoutMs: 5000 })).toEqual({
      kind: 'error',
      message: 'The check has no command.',
    });
  });
});
