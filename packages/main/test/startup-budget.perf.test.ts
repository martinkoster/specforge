// SPDX-License-Identifier: Apache-2.0
// US-148 (NFR-036, ADR-031): SpecForge's own start time. The packaged app (`pnpm package --dir`) reopens the NFR-003
// project (200 stories, 50 runs); the span is measured from the core's spawn mark, so the OS process start is left out
// (that is what the NFR-003 cold-start test's bare-Electron baseline covers). Budgets: core spawned → ready ≤ 1.0 s,
// core spawned → project interactive ≤ 2.5 s, and the first contentful paint shows the splash.
// The packaged app's fuses disable the Node inspector, so the test starts the executable and reads the page's User
// Timing marks over the Chromium DevTools protocol. Without a packaged app the test is skipped locally and fails in CI.
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { afterEach, describe, expect, it } from 'vitest';
import { unpackedExecutable } from '../../../tooling/src/packaging/builder-config.js';
import { ROOT, tempProfile } from './e2e-support.js';
import { seedNfr003Project } from './startup-fixture.js';

const PORT = 9334;
const READY_BUDGET_MS = 1000;
const INTERACTIVE_BUDGET_MS = 2500;
const MEASURED_STARTS = 3;
const EXECUTABLE = process.env.SPECFORGE_PACKAGED_EXECUTABLE || unpackedExecutable(join(ROOT, 'release'), process.platform);
const CORE_MARKS = ['core-spawned', 'modules-loaded', 'database-open', 'ready', 'reopen-done'] as const;

let app: ChildProcess | undefined;
let browser: Browser | undefined;
afterEach(async () => {
  await stop();
});

async function stop(): Promise<void> {
  await browser?.close().catch(() => undefined);
  browser = undefined;
  const running = app;
  app = undefined;
  if (!running || running.exitCode !== null) return;
  const exited = new Promise((resolve) => running.once('exit', resolve));
  running.kill();
  await exited;
  // The core (a child of main) releases the database shortly after main has gone.
  await new Promise((r) => setTimeout(r, 1000));
}

async function connect(deadline: number): Promise<Browser> {
  for (;;) {
    try {
      return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

/** One start of the packaged app with the seeded profile, until the project screen is interactive. */
async function start(profile: string): Promise<Page> {
  const args = [`--remote-debugging-port=${PORT}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])];
  const output: string[] = [];
  app = spawn(EXECUTABLE, args, { env: { ...process.env, SPECFORGE_TEST: '1', SPECFORGE_USER_DATA: profile } });
  app.stdout?.on('data', (d: Buffer) => output.push(d.toString()));
  app.stderr?.on('data', (d: Buffer) => output.push(d.toString()));
  browser = await connect(Date.now() + 60_000);
  const deadline = Date.now() + 30_000;
  let page = browser.contexts()[0]?.pages()[0];
  while (!page && Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 100));
    page = browser.contexts()[0]?.pages()[0];
  }
  expect(page, output.join('')).toBeDefined();
  await page!.waitForFunction(() => performance.getEntriesByName('specforge:project-interactive').length > 0, undefined, {
    timeout: 60_000,
  });
  return page!;
}

interface Breakdown {
  /** Wall-clock times relative to the core's spawn mark (ms). */
  marks: Record<string, number>;
  readyMs: number;
  interactiveMs: number;
  splashAtFirstPaint: boolean;
}

/** AC-1/AC-3: all start marks of the core and the renderer relative to the core's spawn. */
async function breakdown(page: Page): Promise<Breakdown> {
  const raw = await page.evaluate(() => {
    const at = (name: string) => {
      const entry = performance.getEntriesByName(name)[0] as PerformanceMark | undefined;
      if (!entry) return null;
      const detail = entry.detail as { at?: number } | null;
      return typeof detail?.at === 'number' ? detail.at : performance.timeOrigin + entry.startTime;
    };
    const paint = performance.getEntriesByName('first-contentful-paint')[0];
    return {
      core: Object.fromEntries(
        ['core-spawned', 'modules-loaded', 'database-open', 'ready', 'reopen-done'].map((m) => [m, at(`specforge:core:${m}`)]),
      ),
      page: performance.timeOrigin,
      firstContentfulPaint: paint ? performance.timeOrigin + paint.startTime : null,
      splashShown: at('specforge:splash-shown'),
      splashRemoved: at('specforge:splash-removed'),
      firstScreen: at('specforge:first-screen'),
      projectInteractive: at('specforge:project-interactive'),
    };
  });
  const spawned = raw.core['core-spawned'];
  expect(spawned, 'core spawn mark').toBeTypeOf('number');
  const rel = (t: number | null | undefined) => (typeof t === 'number' ? Math.round(t - spawned!) : NaN);
  const marks: Record<string, number> = {
    ...Object.fromEntries(CORE_MARKS.map((m) => [m, rel(raw.core[m])])),
    'page-start': rel(raw.page),
    'first-contentful-paint': rel(raw.firstContentfulPaint),
    'splash-shown': rel(raw.splashShown),
    'first-screen': rel(raw.firstScreen),
    'project-interactive': rel(raw.projectInteractive),
    'splash-removed': rel(raw.splashRemoved),
  };
  // AC-2: the first contentful paint happened while the splash (static markup, in the page before the bundle) was up.
  const splashAtFirstPaint =
    raw.firstContentfulPaint !== null &&
    raw.splashShown !== null &&
    (raw.splashRemoved === null || raw.firstContentfulPaint <= raw.splashRemoved);
  return { marks, readyMs: marks.ready!, interactiveMs: marks['project-interactive']!, splashAtFirstPaint };
}

describe('US-148 AC-2/AC-3: startup time budget of the packaged app', () => {
  const available = existsSync(EXECUTABLE);
  it.skipIf(!available && !process.env.CI)(
    'core spawned → ready ≤ 1.0 s and → project interactive ≤ 2.5 s with the NFR-003 project; the splash is in the first paint',
    async () => {
      expect(available, `packaged app missing: ${EXECUTABLE} (run pnpm package first)`).toBe(true);
      const profile = tempProfile();
      await seedNfr003Project(profile, 'Budget');
      // The first start indexes the 200 new story files and warms the build (on-access scanning); not measured.
      await start(profile);
      await stop();

      const runs: Breakdown[] = [];
      for (let i = 0; i < MEASURED_STARTS; i++) {
        runs.push(await breakdown(await start(profile)));
        await stop();
      }
      // Best of three, like the NFR-003 test: process scheduling on shared runners varies by seconds.
      const best = runs.reduce((a, b) => (b.interactiveMs < a.interactiveMs ? b : a));
      const report = { platform: process.platform, arch: process.arch, budget: { READY_BUDGET_MS, INTERACTIVE_BUDGET_MS }, best, runs };
      const lines = Object.entries(best.marks).map(([name, ms]) => `  ${name.padEnd(24)} ${String(ms).padStart(6)} ms`);
      process.stderr.write(
        `US-148 startup (${process.platform}, best of ${MEASURED_STARTS}, relative to the core spawn):\n${lines.join('\n')}\n` +
          `  all runs → interactive: ${runs.map((r) => r.interactiveMs).join(' / ')} ms\n`,
      );
      // AC-3: kept as a CI artifact.
      const dir = join(ROOT, 'test-results');
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, `startup-budget-${process.platform}.json`), JSON.stringify(report, null, 2));

      expect(
        runs.every((r) => r.splashAtFirstPaint),
        'first contentful paint shows the splash',
      ).toBe(true);
      expect(Math.min(...runs.map((r) => r.readyMs))).toBeLessThanOrEqual(READY_BUDGET_MS);
      expect(best.interactiveMs).toBeLessThanOrEqual(INTERACTIVE_BUDGET_MS);
    },
    600_000,
  );
});
