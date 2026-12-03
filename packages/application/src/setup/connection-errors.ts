// SPDX-License-Identifier: Apache-2.0
// Connection test errors (US-133 AC-4, FR-133, ADR-030): the runtime's error output is mapped to a known cause with an
// explanation and the next step; unknown errors stay unclassified (the UI shows the redacted message).

export type ConnectionErrorCode =
  | 'invalid_key'
  | 'no_credit'
  | 'rate_limited'
  | 'network'
  | 'runtime_error'
  /** US-134: cloud providers. */
  | 'cloud_credentials'
  | 'no_model_access';
/** Claude Console pages main may open (constant allow-list in main). */
export type ConsolePage = 'keys' | 'billing' | 'limits';

export interface ConnectionErrorInfo {
  code: ConnectionErrorCode;
  explanation: string;
  nextStep: string;
  link: ConsolePage | null;
}

const RULES: readonly { code: ConnectionErrorCode; pattern: RegExp; info: Omit<ConnectionErrorInfo, 'code'> }[] = [
  {
    code: 'cloud_credentials',
    pattern:
      /unable to locate credentials|could not load (?:the default )?credentials|expired ?token|security token[^.]*(?:expired|invalid)|DefaultAzureCredential|run az login|no (?:valid )?credentials|sso session[^.]*expired|token has expired/i,
    info: {
      explanation: 'The cloud credentials are missing or expired.',
      nextStep: 'Sign in again (aws sso login, gcloud auth application-default login or az login), then test again.',
      link: null,
    },
  },
  {
    code: 'no_model_access',
    pattern:
      /AccessDeniedException|(?:don't|do not) have access to (?:the )?model|does not have access to it|not authori[sz]ed to (?:perform|invoke)|PERMISSION_DENIED|model access|DeploymentNotFound|Publisher Model|model[^.]*(?:not found|not available|not enabled)/i,
    info: {
      explanation: 'The credentials work, but this account cannot use the Claude model.',
      nextStep:
        'Enable the Claude model for your account (Bedrock model access, Vertex AI Model Garden or a Foundry deployment) or choose another model, then test again.',
      link: null,
    },
  },
  {
    code: 'no_credit',
    pattern: /credit balance|insufficient (?:credit|funds|balance)|billing/i,
    info: {
      explanation: 'The key is valid, but the account has no credit left.',
      nextStep: 'Add credit in the Claude Console (Plans & Billing), then verify again.',
      link: 'billing',
    },
  },
  {
    code: 'invalid_key',
    pattern: /invalid (?:x-)?api[ -]?key|authentication_error|\b401\b|unauthori[sz]ed|invalid bearer/i,
    info: {
      explanation: 'The API key was rejected — it is mistyped, revoked or belongs to another workspace.',
      nextStep: 'Create a new key in the Claude Console and paste it again.',
      link: 'keys',
    },
  },
  {
    code: 'rate_limited',
    pattern: /rate[ _-]?limit|\b429\b|too many requests/i,
    info: {
      explanation: 'The account hit a rate or spend limit.',
      nextStep: 'Wait a minute and verify again, or raise the limits in the Claude Console.',
      link: 'limits',
    },
  },
  {
    code: 'network',
    pattern:
      /ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|EAI_AGAIN|getaddrinfo|network|fetch failed|socket hang up|proxy|did not finish within/i,
    info: {
      explanation: 'Claude Code could not reach the Anthropic API.',
      nextStep: 'Check the internet connection, proxy and firewall settings, then verify again.',
      link: null,
    },
  },
  {
    code: 'runtime_error',
    pattern: /claude code|exited with code|spawn|executable|ENOENT|not found on PATH/i,
    info: {
      explanation: 'Claude Code itself failed before it could use the key.',
      nextStep: 'Check the Claude Code step of the setup (version and path), then verify again.',
      link: null,
    },
  },
];

export function classifyConnectionError(error: string): ConnectionErrorInfo | null {
  const rule = RULES.find((r) => r.pattern.test(error));
  return rule ? { code: rule.code, ...rule.info } : null;
}

/** US-133 AC-2: the suggested key name `specforge-<machine>`. */
export function suggestedKeyName(machine: string): string {
  const slug = machine
    .replace(/[^\x20-\x7e]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return `specforge-${slug || 'machine'}`;
}
