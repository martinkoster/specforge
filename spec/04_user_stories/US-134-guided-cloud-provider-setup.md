---
id: US-134
title: Guided cloud provider setup
status: ready for development
size: M
epic: Guided setup (Release 3)
---

## Business Value
Enterprise users on Bedrock, Vertex or Foundry are guided as well as API-key users.

## Description
As a **user on a cloud provider**, I want to **get a guide that shows the required settings and detects my existing credentials** so that **I can connect my cloud account without trial and error**.

## Acceptance Criteria
- [ ] AC-1: Guides for Amazon Bedrock, Google Vertex AI and Microsoft Foundry list required settings (region / project / resource, model) with help links.
- [ ] AC-2: Credential detection checks presence only (env var names, `~/.aws/config` profile names, gcloud application-default credentials file, `az` executable) and shows *found / not found*; no secret values are read or stored.
- [ ] AC-3: *Test connection* runs the connection test and classifies errors (incl. missing model access).
- [ ] AC-4: Tests with fake home directories per OS.

## Technical Notes
- Related design document: spec/03_design/functional_design/user_flows.md#UF-23, spec/03_design/technical_design/c4_architecture.md#ADR-030
- Related requirements: FR-134
- Release: R3

## Dependencies
- US-133 Guided API key setup

## Implementation Details
<!-- Filled in by /implement-userstories after implementation -->

## Test Coverage
<!-- Filled in by /implement-userstories after implementation -->
