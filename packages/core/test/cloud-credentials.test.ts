// SPDX-License-Identifier: Apache-2.0
// US-134 AC-2/AC-4 (FR-134, ADR-030): cloud credentials are detected by presence only — environment variable names,
// AWS profile names from ~/.aws/config, the gcloud application-default credentials file, an `az` executable — tested
// with fake home directories laid out like Windows, macOS and Linux.
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { detectCloudCredentials } from '../src/cloud-credentials.js';

const SECRET = 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY';

function fakeHome(platform: NodeJS.Platform, options: { aws?: boolean; gcloud?: boolean; az?: boolean } = {}) {
  const root = mkdtempSync(join(tmpdir(), `sf-home-${platform}-`));
  const home = join(root, 'home');
  const appData = join(root, 'AppData', 'Roaming');
  const bin = join(root, 'bin');
  mkdirSync(home, { recursive: true });
  mkdirSync(bin, { recursive: true });
  if (options.aws) {
    mkdirSync(join(home, '.aws'), { recursive: true });
    writeFileSync(
      join(home, '.aws', 'config'),
      '[default]\nregion = eu-central-1\n\n[profile dev-sso]\nsso_start_url = https://example.awsapps.com/start\n[sso-session corp]\nsso_region = eu-west-1\n',
    );
    writeFileSync(join(home, '.aws', 'credentials'), `[default]\naws_secret_access_key = ${SECRET}\n`);
  }
  if (options.gcloud) {
    const dir = platform === 'win32' ? join(appData, 'gcloud') : join(home, '.config', 'gcloud');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'application_default_credentials.json'), `{"refresh_token":"${SECRET}"}`);
  }
  if (options.az) writeFileSync(join(bin, platform === 'win32' ? 'az.cmd' : 'az'), '');
  const env: Record<string, string> = {
    PATH: bin,
    ...(platform === 'win32' ? { APPDATA: appData, PATHEXT: '.COM;.EXE;.BAT;.CMD' } : {}),
  };
  return { home, env };
}

describe('US-134 AC-2/AC-4: credential detection per OS (presence only)', () => {
  for (const platform of ['win32', 'darwin', 'linux'] as const) {
    it(`${platform}: finds AWS profiles, gcloud application-default credentials and the az CLI`, () => {
      const { home, env } = fakeHome(platform, { aws: true, gcloud: true, az: true });
      const found = detectCloudCredentials({ platform, home, env: { ...env, AWS_PROFILE: 'dev-sso', AZURE_TENANT_ID: 'tenant' } });

      expect(found.bedrock.profiles).toEqual(['default', 'dev-sso']);
      expect(found.bedrock.items).toEqual([
        { label: 'AWS profile default', found: true },
        { label: 'AWS profile dev-sso', found: true },
        { label: 'Environment variable AWS_PROFILE', found: true },
        { label: 'Environment variables AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY', found: false },
        { label: 'Environment variable AWS_BEARER_TOKEN_BEDROCK', found: false },
      ]);
      expect(found.vertex.items).toEqual([
        { label: 'gcloud application-default credentials', found: true },
        { label: 'Environment variable GOOGLE_APPLICATION_CREDENTIALS', found: false },
      ]);
      expect(found.foundry.items).toEqual([
        { label: 'Azure CLI (az)', found: true },
        { label: 'Environment variables AZURE_CLIENT_ID / AZURE_TENANT_ID', found: true },
        { label: 'Environment variable ANTHROPIC_FOUNDRY_API_KEY', found: false },
      ]);
      // No secret value is read or returned.
      expect(JSON.stringify(found)).not.toContain(SECRET);
      expect(JSON.stringify(found)).not.toContain('tenant');
    });

    it(`${platform}: an empty home reports everything as not found`, () => {
      const { home, env } = fakeHome(platform);
      const found = detectCloudCredentials({ platform, home, env });
      expect(found.bedrock.profiles).toEqual([]);
      expect([...found.bedrock.items, ...found.vertex.items, ...found.foundry.items].every((i) => !i.found)).toBe(true);
    });
  }

  it('honours AWS_CONFIG_FILE and CLOUDSDK_CONFIG', () => {
    const { home, env } = fakeHome('linux');
    const dir = mkdtempSync(join(tmpdir(), 'sf-cfg-'));
    writeFileSync(join(dir, 'aws-config'), '[profile ci]\nregion = us-east-1\n');
    writeFileSync(join(dir, 'application_default_credentials.json'), '{}');
    const found = detectCloudCredentials({
      platform: 'linux',
      home,
      env: { ...env, AWS_CONFIG_FILE: join(dir, 'aws-config'), CLOUDSDK_CONFIG: dir, GOOGLE_APPLICATION_CREDENTIALS: '/x.json' },
    });
    expect(found.bedrock.profiles).toEqual(['ci']);
    expect(found.vertex.items.every((i) => i.found)).toBe(true);
  });
});
