// SPDX-License-Identifier: Apache-2.0
// US-133 AC-1 (ADR-030): *Open Claude Console* opens only constant https pages of the Claude Console; the renderer names
// a page, never a URL.
import { describe, expect, it, vi } from 'vitest';
import { CONSOLE_PAGES, handleOpenConsole } from '../src/console-links.js';

describe('US-133 AC-1: Claude Console allow-list', () => {
  it('maps the known pages to constant https URLs of the Claude Console and the provider guides (US-134)', () => {
    expect(Object.keys(CONSOLE_PAGES).sort()).toEqual(['bedrock_help', 'billing', 'foundry_help', 'keys', 'limits', 'vertex_help']);
    for (const url of Object.values(CONSOLE_PAGES)) expect(url).toMatch(/^https:\/\/(console\.anthropic\.com|docs\.claude\.com)\//);
  });

  it('opens a known page and refuses anything else', async () => {
    const open = vi.fn(async () => undefined);
    expect(await handleOpenConsole('keys', open)).toBe(true);
    expect(open).toHaveBeenCalledWith(CONSOLE_PAGES.keys);
    for (const bad of ['https://evil.example', 'file:///etc/passwd', 'toString', '__proto__', 42, null, undefined]) {
      expect(await handleOpenConsole(bad, open)).toBe(false);
    }
    expect(open).toHaveBeenCalledTimes(1);
  });
});
