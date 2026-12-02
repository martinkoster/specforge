---
id: US-135
title: Spike S4: Claude Console OAuth for third-party apps
status: done
size: S
epic: Guided setup (Release 3)
---

## Business Value
The product owner can decide on a key-less login based on facts, not assumptions.

## Description
As a **product owner**, I want to **know whether a Claude Console OAuth login is permitted and feasible for SpecForge** so that **I can decide whether to offer it**.

## Acceptance Criteria
- [x] AC-1: Written answer with sources (Anthropic terms and docs) on whether third-party desktop apps may use a Console OAuth login (API billing, not a subscription).
- [x] AC-2: If permitted: minimal proof of concept showing the agent runtime using the credential while SpecForge keeps tokens only in the OS credential store; if not: documented reasons.
- [x] AC-3: Result presented to the product owner as a decision (options, trade-offs, recommendation); no production code.

## Technical Notes
- Related design document: spec/03_design/technical_design/technical_decisions.md §9 (S4), spec/03_design/technical_design/c4_architecture.md#ADR-030
- Related requirements: CON-016
- Release: R3
- Outcome recorded as a new intent decision if adopted.

## Dependencies
- None

## Implementation Details
- `docs/spikes/S4-console-oauth.md`: written answer with sources (Claude Code legal and compliance, authentication, Agent SDK overview, Claude Platform OAuth docs, read 2026-12-02), proof of concept and recommendation.
- AC-1: third-party apps may not offer claude.ai login; a Console login is permitted only through the user's own, unmodified Claude Code (`claude auth login --console`, billed to the user's Console organisation). Claude Platform OAuth (Linked billing) requires a client assertion from the publisher's identity provider (a backend) and is a beta.
- AC-2: proof of concept with CLI calls against an isolated configuration (Windows 11, Claude Code 2.1.333): a Console profile (`ANTHROPIC_CONFIG_DIR` + `ANTHROPIC_PROFILE`) is used by the runtime, but its token is a plaintext JSON file with rotating refresh tokens, so SpecForge could not keep tokens only in the OS credential store without fragile per-run write-back. With the default config folders a missing profile silently falls back to the subscription login; isolated `CLAUDE_CONFIG_DIR`/`ANTHROPIC_CONFIG_DIR` prevent that.
- AC-3: presented to the product owner (options: not now / profile in Claude Code's store / vault + per-run file); decision **not now**, recorded as D33 in `spec/01_intent/intent.md`; CON-016, ADR-030 and the S4 row in `technical_decisions.md` updated, changelog row in `requirements_summary.md`. No production code.

## Test Coverage
- Spike without production code — no automated tests; the proof-of-concept steps and their results are recorded in `docs/spikes/S4-console-oauth.md`.
