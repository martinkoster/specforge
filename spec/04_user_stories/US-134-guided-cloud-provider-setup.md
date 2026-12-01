---
id: US-134
title: Guided cloud provider setup
status: done
size: M
epic: Guided setup (Release 3)
---

## Business Value
Enterprise users on Bedrock, Vertex or Foundry are guided as well as API-key users.

## Description
As a **user on a cloud provider**, I want to **get a guide that shows the required settings and detects my existing credentials** so that **I can connect my cloud account without trial and error**.

## Acceptance Criteria
- [x] AC-1: Guides for Amazon Bedrock, Google Vertex AI and Microsoft Foundry list required settings (region / project / resource, model) with help links.
- [x] AC-2: Credential detection checks presence only (env var names, `~/.aws/config` profile names, gcloud application-default credentials file, `az` executable) and shows *found / not found*; no secret values are read or stored.
- [x] AC-3: *Test connection* runs the connection test and classifies errors (incl. missing model access).
- [x] AC-4: Tests with fake home directories per OS.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-23, spec/03_design/technical_design/c4_architecture.md#ADR-030
- Related requirements: FR-134
- Release: R3

## Dependencies
- US-133 Guided API key setup

## Implementation Details
- `packages/core/src/cloud-credentials.ts`: `detectCloudCredentials({platform, home, env})` — presence only: AWS profile names from the section headers of `~/.aws/config` (or `AWS_CONFIG_FILE`; `~/.aws/credentials` is never opened), `AWS_PROFILE`, `AWS_ACCESS_KEY_ID`/`AWS_SECRET_ACCESS_KEY`, `AWS_BEARER_TOKEN_BEDROCK`; the gcloud application-default credentials file (`%APPDATA%\gcloud` on Windows, `~/.config/gcloud` elsewhere, or `CLOUDSDK_CONFIG`), `GOOGLE_APPLICATION_CREDENTIALS`; `az` on PATH (PATHEXT on Windows), `AZURE_CLIENT_ID`/`AZURE_TENANT_ID`, `ANTHROPIC_FOUNDRY_API_KEY` — names only, values are never read or returned. IPC query `setup.cloudCredentials`.
- `packages/application/src/setup/setup-service.ts`: optional `model` for Bedrock, Vertex AI and Foundry → `ANTHROPIC_MODEL` (pre-filled when the wizard is re-opened). `connection-errors.ts`: new codes `cloud_credentials` (missing / expired cloud login) and `no_model_access` (AccessDenied, Model Garden / deployment not found, PERMISSION_DENIED) with explanation and next step.
- `packages/main/src/console-links.ts`: help pages `bedrock_help`, `vertex_help`, `foundry_help` (Claude Code documentation) in the constant allow-list.
- `packages/ui/src/setup/SetupWizard.tsx` (+ `setup.css`): per cloud provider an introduction with the prerequisite (model access), a *… setup guide* button, *Detected credentials* (found / not found; Bedrock profiles with *Use <profile>*), the required settings (region / project / resource, key for Foundry) and *Model (optional)*, *Test connection* (renamed from *Save and test connection*); results and classified errors as for the API key (US-133).
- The help URLs and the Foundry key requirement follow the Claude Code documentation as known at implementation time; please verify the documentation links once in the browser.

## Test Coverage
- Tests: `packages/core/test/cloud-credentials.test.ts` (7: fake home directories laid out like Windows, macOS and Linux, empty homes, `AWS_CONFIG_FILE` / `CLOUDSDK_CONFIG`; no secret value in the result), `packages/application/test/setup-service.test.ts` (+9: model setting, cloud error classes), `packages/ui/test/setup-wizard.test.tsx` (+3: Bedrock guide with detection and profile, Vertex AI / Foundry guides, missing model access), `packages/main/test/console-links.test.ts` (updated) — 19 new.
