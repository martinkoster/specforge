# Spike S4 — Claude Console OAuth for SpecForge

**Story:** US-135 · **Prepares:** decision on a key-less Console login (D31, CON-016, ADR-030) · **Date:** 2026-12-02
**Prototype:** none in the repository (no production code). The proof of concept used CLI calls against an isolated configuration under `%TEMP%`, which was deleted afterwards. · **Environment:** Windows 11, Claude Code 2.1.333

## Question

Do Anthropic's terms allow a third-party desktop app such as SpecForge to offer a Claude Console login via OAuth (API billing, not a claude.ai subscription)?

If so, can the agent runtime use the resulting credential while SpecForge keeps tokens only in the OS credential store?

## Sources (read 2026-12-02)

| Source | Relevant statement |
|---|---|
| [Claude Code — Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance), *Authentication and credential use* | "Developers building products or services … should use API key authentication through Claude Console or a supported cloud provider." · "Anthropic does not permit third-party developers to offer Claude.ai login into their own applications, or to route requests through Free, Pro, Max, or Ultra plan credentials on behalf of their users." · "developers may not collect, store, or intermediate Claude.ai credentials or session tokens"; "sign-in to a Claude account must complete through Anthropic's own flow." · Carve-out: "This does not restrict how customers provision and manage their own API keys or third-party inference provider credentials", provided usage is billed to the key owner. |
| [Agent SDK overview](https://code.claude.com/docs/en/agent-sdk/overview) | "Unless previously approved, Anthropic does not allow third party developers to offer claude.ai login or rate limits for their products, including agents built on the Claude Agent SDK." Recommends an API key or a cloud provider. |
| [Claude Code — Authentication](https://code.claude.com/docs/en/authentication) | The *Claude Console* login offers two options. **Sign in with your Console account (recommended):** Claude Code keeps the OAuth token as an *Anthropic profile* and creates no API key (Claude Code ≥ 2.1.242). **Create an API key (legacy):** Claude Code creates a Console API key. · Profiles are stored in `%APPDATA%\Anthropic` on Windows and in `~/.config/anthropic` on macOS/Linux. Subscription logins are stored in `.credentials.json` (Windows/Linux) or the macOS Keychain. · Precedence: cloud provider → `ANTHROPIC_AUTH_TOKEN` → `ANTHROPIC_API_KEY` → `apiKeyHelper` → `CLAUDE_CODE_OAUTH_TOKEN` (subscription) → Anthropic profile (`ANTHROPIC_PROFILE`, …) → subscription OAuth from `/login`. |
| [Claude Platform OAuth — overview](https://platform.claude.com/docs/en/manage-claude/oauth-apps/overview), [endpoints and parameters](https://platform.claude.com/docs/en/manage-claude/oauth-apps/endpoints-and-parameters), [set up your app](https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing/set-up-your-app), [credential for each customer](https://platform.claude.com/docs/en/manage-claude/oauth-apps/linked-billing/credential-for-each-customer) | Official OAuth apps with *Linked billing* (scope `billing:attribution`), **beta** ("might not be suitable for production use"; [Linked Billing Beta Terms](https://www.anthropic.com/legal/linked-billing-terms)). · Authorization code + PKCE + PAR. Every token request must carry a `private_key_jwt` client assertion **issued by the app operator's identity provider**; "Anthropic doesn't issue client secrets". · Access tokens last ≤ 1 h. Refresh tokens are single-use and rotating; reusing a replaced token after 30 s ends the connection. · The token authenticates as the **operator's** service account and bills the customer's organisation. |

## Findings

1. **Claude Platform OAuth (Linked billing) does not fit SpecForge.**
   - Every token request needs a client assertion signed by the operator's own identity provider. That requires a backend run by the SpecForge publisher, which a local-first desktop app without a server cannot provide.
   - SpecForge would become the billing operator ("intermediate Claude usage" on the user's behalf), which conflicts with NFR-009 and the local-first principle.
   - The service is a beta with its own beta terms.
2. **The Console login of Claude Code itself is permitted for the user.**
   - The user signs in through Anthropic's own flow (`claude auth login --console`), and the usage is billed to their Console organisation.
   - This falls under the carve-out for customer-managed credentials. SpecForge would not offer its own login, only start the user's unmodified Claude Code.
   - A claude.ai subscription login stays excluded.
3. **Proof of concept: the agent runtime can use a Console profile, but Claude Code stores the token itself in plaintext.** Results on Windows 11 with Claude Code 2.1.333:

   | Step | Result |
   |---|---|
   | `claude auth login --help` | `--console`: "Use Anthropic Console (API usage billing) instead of Claude subscription" |
   | `CLAUDE_CONFIG_DIR` + `ANTHROPIC_CONFIG_DIR` set to empty folders, then `claude auth status --json` | `loggedIn: false`, `authMethod: none` — no access to the developer's subscription login |
   | Same, plus `ANTHROPIC_PROFILE=missing` | `loggedIn: false` |
   | **Default** config folders + `ANTHROPIC_PROFILE=missing` | `loggedIn: true`, `authMethod: claude.ai` — **silent fallback to the subscription login** |
   | Isolated folders with a profile `configs/specforge.json` (`user_oauth`) and `credentials/specforge.json` (`oauth_token`, fake token), `ANTHROPIC_PROFILE=specforge` | `authMethod: oauth_token`; `claude -p` uses the profile ("Anthropic profile login expired · Re-authenticate", because the token is fake) |

   - **Usable:** Claude Code reads the token from a JSON file in the profile folder. Switching the profile with `ANTHROPIC_CONFIG_DIR` and `ANTHROPIC_PROFILE` works.
   - **Not in the OS credential store:** that file is plaintext on every OS (ACL / `0600` only). The design rule "credentials only in the OS credential store" can only be kept if SpecForge writes the token into a per-run folder for each run and reads it back afterwards.
   - **Refresh tokens make that fragile:** Claude Code refreshes on its own and rotates the refresh token. If SpecForge misses a rotation — crash, two runs in parallel — the next refresh with the old token ends the connection after 30 s, and the user has to sign in again.
   - **Fallback risk:** SpecForge would have to isolate both configuration folders for every run, otherwise a missing or expired profile falls back to a subscription login (see the table). The macOS Keychain was not tested; it may need its own isolation.
4. **Terms vs. design rules:** the terms allow the Console login through Claude Code. The blockers are SpecForge's own rules (CON-016 / ADR-030: tokens only in the OS credential store; guaranteed no subscription use) and the robustness of the token rotation.

## Recommendation

Do not offer a Console OAuth login now; keep the guided API key setup (US-133) and the cloud provider guides (US-134).

Re-evaluate when one of these becomes true:
- Claude Code can read the profile credential from the OS credential store, or from a credential helper that returns an OAuth token;
- Claude Platform OAuth supports public desktop clients without an identity provider of the publisher.

The isolation of `CLAUDE_CONFIG_DIR` / `ANTHROPIC_CONFIG_DIR` found here is also worth noting for the API key path: an isolated configuration rules out a fallback to a subscription login if a provider secret is missing.
