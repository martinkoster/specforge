---
id: US-133
title: Guided API key setup
status: done
size: M
epic: Guided setup (Release 3)
---

## Business Value
New users get from zero to a working provider without leaving the setup confused.

## Description
As a **new user**, I want to **be guided through creating and verifying an Anthropic API key** so that **I can start using SpecForge without searching for instructions**.

## Acceptance Criteria
- [x] AC-1: The provider step (setup wizard and Settings → Environment) shows numbered steps; *Open Claude Console* opens the API key page via main from a constant https allow-list.
- [x] AC-2: The suggested key name `specforge-<machine>` has a copy button; spend-limit advice is shown.
- [x] AC-3: *Verify & save* stores the key only in the OS credential store and runs the connection test.
- [x] AC-4: Errors are classified (`invalid_key`, `no_credit`, `rate_limited`, `network`, `runtime_error`) with explanation and next step; unknown errors show the redacted message.
- [x] AC-5: A note states that SpecForge cannot create keys (CON-016); no claude.ai login is offered.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-23, spec/03_design/functional_design/use_cases.md#UC-053, spec/03_design/technical_design/c4_architecture.md#ADR-030
- Related requirements: FR-133, FR-073, FR-075
- Release: R3
- No new network code in SpecForge (NFR-009).

## Dependencies
- US-110 Environment status and re-run setup

## Implementation Details
- `packages/main/src/console-links.ts` + `main.ts` + `preload.cts`: `specforge:open-console` (answers only SpecForge's own page) takes a page id (`keys`, `billing`, `limits`) and opens the matching constant https URL of the Claude Console with `shell.openExternal`; anything else is refused. The renderer never passes a URL (`specforgeShell.openConsole(page)`).
- `packages/application/src/setup/connection-errors.ts`: `classifyConnectionError(error)` → `invalid_key` / `no_credit` / `rate_limited` / `network` / `runtime_error` with explanation, next step and the Console page to open (`keys` / `billing` / `limits`); unknown errors stay unclassified. `suggestedKeyName(host)` → `specforge-<machine>`.
- `packages/application/src/setup/setup-service.ts`: `testConnection` redacts the runtime's error with the provider secrets (and the redactor's key patterns) before classifying it; `environment().provider.suggestedKeyName` from the host name (core: `os.hostname()`). The key is still stored only in the OS credential store (`setup.saveProvider`, unchanged) and verified by the existing `connection_test` run — no new network code (NFR-009).
- `packages/ui/src/setup/SetupWizard.tsx` (+ `setup.css`): for *Anthropic API key* the provider step shows numbered steps — (1) *Open Claude Console*, (2) workspace + key name `specforge-<machine>` with *Copy*, (3) spend limit (recommended) with *Open spend limits*, (4) masked *API key* field — the note "SpecForge cannot create keys for you — Anthropic only allows this in the Console." and *Verify & save*; the result is *Verified ✓* or a danger callout with explanation, next step, the redacted message and a button for the Console page. Without the desktop shell (tests, browser) the Console buttons are disabled with an explanation. Settings → Environment re-opens this step (US-110), so both places share it. No claude.ai login is offered anywhere.
- `packages/ipc-contract`: `ConnectionResult` failure carries the optional `code` / `explanation` / `nextStep` / `link`; `setup.environment.provider.suggestedKeyName`.

## Test Coverage
- Tests: `packages/application/test/setup-service.test.ts` (+10: classification table, unknown errors, redaction, key name, environment), `packages/main/test/console-links.test.ts` (2), `packages/ui/test/setup-wizard.test.tsx` (+3: numbered steps / copy / Console via main / note, classified error with Console button, disabled without the shell; 2 existing tests adapted to *Verify & save*) — 15 new.
