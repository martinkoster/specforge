// SPDX-License-Identifier: Apache-2.0
// Guided API key setup (US-133, FR-133, ADR-030): main opens fixed Claude Console pages in the browser. The renderer
// only names a page; URLs never come from the renderer, so it cannot open arbitrary links.

export const CONSOLE_PAGES = Object.freeze({
  keys: 'https://console.anthropic.com/settings/keys',
  billing: 'https://console.anthropic.com/settings/billing',
  limits: 'https://console.anthropic.com/settings/limits',
  // US-134: help for the cloud provider guides.
  bedrock_help: 'https://docs.claude.com/en/docs/claude-code/amazon-bedrock',
  vertex_help: 'https://docs.claude.com/en/docs/claude-code/google-vertex-ai',
  foundry_help: 'https://docs.claude.com/en/docs/claude-code/microsoft-foundry',
} as const);

export type ConsolePage = keyof typeof CONSOLE_PAGES;

/** Opens the page if `page` names one of the allow-listed pages; returns whether it did. */
export async function handleOpenConsole(page: unknown, open: (url: string) => Promise<void>): Promise<boolean> {
  if (typeof page !== 'string' || !Object.prototype.hasOwnProperty.call(CONSOLE_PAGES, page)) return false;
  const url = CONSOLE_PAGES[page as ConsolePage];
  if (!url.startsWith('https://')) return false;
  await open(url);
  return true;
}
