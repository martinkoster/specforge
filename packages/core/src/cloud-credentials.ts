// SPDX-License-Identifier: Apache-2.0
// Cloud credential detection for the provider guides (US-134, FR-134, ADR-030): presence only — environment variable
// names, AWS profile names (section headers of ~/.aws/config), the gcloud application-default credentials file and an
// `az` executable on PATH. No secret value is read, returned or stored (~/.aws/credentials is never opened).
import { existsSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

export interface DetectedCredential {
  label: string;
  found: boolean;
}

export interface CloudCredentials {
  bedrock: { items: DetectedCredential[]; profiles: string[] };
  vertex: { items: DetectedCredential[] };
  foundry: { items: DetectedCredential[] };
}

export interface CredentialProbeInput {
  platform: NodeJS.Platform;
  home: string;
  env: Readonly<Record<string, string | undefined>>;
}

const present = (env: CredentialProbeInput['env'], ...names: string[]) => names.every((n) => (env[n] ?? '').trim() !== '');

/** Profile names of an AWS config file: `[default]`, `[profile name]` (not `[sso-session …]` / `[services …]`). */
export function awsProfileNames(config: string): string[] {
  const names: string[] = [];
  for (const match of config.matchAll(/^\s*\[\s*([^\]]+?)\s*\]\s*$/gm)) {
    const header = match[1]!;
    if (header === 'default') names.push('default');
    else if (header.startsWith('profile ')) names.push(header.slice('profile '.length).trim());
  }
  return [...new Set(names)];
}

function onPath(input: CredentialProbeInput, command: string): boolean {
  const dirs = (input.env.PATH ?? input.env.Path ?? '').split(delimiter).filter(Boolean);
  const extensions = input.platform === 'win32' ? ['', ...(input.env.PATHEXT ?? '.COM;.EXE;.BAT;.CMD').split(';').filter(Boolean)] : [''];
  return dirs.some((dir) =>
    extensions.some((ext) => existsSync(join(dir, `${command}${ext.toLowerCase()}`)) || existsSync(join(dir, `${command}${ext}`))),
  );
}

export function detectCloudCredentials(input: CredentialProbeInput): CloudCredentials {
  const { env, home, platform } = input;
  const awsConfig = env.AWS_CONFIG_FILE?.trim() || join(home, '.aws', 'config');
  let profiles: string[];
  try {
    profiles = existsSync(awsConfig) ? awsProfileNames(readFileSync(awsConfig, 'utf8')) : [];
  } catch {
    profiles = [];
  }
  const gcloudDir =
    env.CLOUDSDK_CONFIG?.trim() ||
    (platform === 'win32' ? join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'gcloud') : join(home, '.config', 'gcloud'));
  return {
    bedrock: {
      profiles,
      items: [
        ...profiles.map((p) => ({ label: `AWS profile ${p}`, found: true })),
        { label: 'Environment variable AWS_PROFILE', found: present(env, 'AWS_PROFILE') },
        {
          label: 'Environment variables AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY',
          found: present(env, 'AWS_ACCESS_KEY_ID', 'AWS_SECRET_ACCESS_KEY'),
        },
        { label: 'Environment variable AWS_BEARER_TOKEN_BEDROCK', found: present(env, 'AWS_BEARER_TOKEN_BEDROCK') },
      ],
    },
    vertex: {
      items: [
        { label: 'gcloud application-default credentials', found: existsSync(join(gcloudDir, 'application_default_credentials.json')) },
        { label: 'Environment variable GOOGLE_APPLICATION_CREDENTIALS', found: present(env, 'GOOGLE_APPLICATION_CREDENTIALS') },
      ],
    },
    foundry: {
      items: [
        { label: 'Azure CLI (az)', found: onPath(input, 'az') },
        {
          label: 'Environment variables AZURE_CLIENT_ID / AZURE_TENANT_ID',
          found: present(env, 'AZURE_TENANT_ID') || present(env, 'AZURE_CLIENT_ID'),
        },
        { label: 'Environment variable ANTHROPIC_FOUNDRY_API_KEY', found: present(env, 'ANTHROPIC_FOUNDRY_API_KEY') },
      ],
    },
  };
}
