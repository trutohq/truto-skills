# Truto Agent Skills

[![Ask DeepWiki](https://deepwiki.com/badge.svg)](https://deepwiki.com/trutohq/truto-skills) [![GitMCP](https://img.shields.io/endpoint?url=https://gitmcp.io/badge/trutohq/truto-skills)](https://gitmcp.io/trutohq/truto-skills)

Official agent skills for [Truto](https://truto.one) — integration infrastructure that connects SaaS products and AI agents to any app, with 1,500+ integrations. The skills teach your coding agent to call Truto correctly the first time: the right API, the exact endpoints, the error codes and the plan limits. They work with [Cursor](https://cursor.com), [Claude Code](https://docs.claude.com/en/docs/claude-code), Codex, and any other agent that supports the [Agent Skills](https://www.anthropic.com/news/skills) (`SKILL.md`) convention.

Install these skills when your coding agent writes code that calls Truto, sets up integrations, or connects your product or your AI agent to your customers' apps. Coding agents: read [AGENTS.md](./AGENTS.md) first.

## Start here

1. Sign up (free, work email, no card, no sales call): https://app.truto.one/signup. A person must finish the form; an agent cannot.
2. Install the CLI: `curl -fsSL https://cli.truto.one/install.sh | bash` (macOS and Linux) or `irm https://cli.truto.one/install.ps1 | iex` (Windows).
3. Sign in and install these skills: `truto login`, then `truto skills install`. For a new account, `truto signup` opens the sign-up form for you.
4. Tell your agent: "Read the `truto-quickstart` skill." It picks apps from your codebase, connects a test account and makes a first call. An agent with no access yet can follow https://truto.one/setup.md.

## Installation

### Claude Code

Add this repo as a plugin marketplace, then install the plugin:

```bash
/plugin marketplace add trutohq/truto-skills
/plugin install truto@truto-skills
```

From a terminal, the same in one line:

```bash
claude plugin marketplace add trutohq/truto-skills && claude plugin install truto@truto-skills
```

To get new skills later, run `claude plugin update truto@truto-skills`, or turn on auto-update for the `truto-skills` marketplace in `/plugin`.

Skills become namespaced as `truto:truto`, `truto:truto-cli`, `truto:truto-operator`, `truto:truto-jsonata`, `truto:truto-link-sdk`, `truto:truto-integrations-build`, `truto:truto-unified-mappings`, `truto:truto-api-conventions`, `truto:truto-quickstart`, and `truto:truto-google-ai`. To try it locally before installing, run `claude --plugin-dir /path/to/truto-skills`.

### Cursor

Open **Cursor Settings → Rules**, click **Add Rule** under **Project Rules**, choose **Remote Rule (GitHub)**, and enter:

```
https://github.com/trutohq/truto-skills
```

This pulls in both the skills and the always-applied `truto-api` rule.

### Any agent (via `npx skills`)

Install into the current project (or globally with `-g`):

```bash
npx skills add trutohq/truto-skills
```

Works for Cursor, Claude Code, and any other agent supported by the [`skills`](https://www.npmjs.com/package/skills) CLI.

## Skills

| Skill | Description |
|-------|-------------|
| [truto](./skills/truto/SKILL.md) | Build integrations with third-party tools on Truto: Proxy and unified APIs, MCP servers, webhooks, plans and billing |
| [truto-link-sdk](./skills/truto-link-sdk/SKILL.md) | Add a Connect button so your customers link their own accounts, using `@truto/truto-link-sdk` (link token, RapidForm, file pickers, branding, connect errors) |
| [truto-cli](./skills/truto-cli/SKILL.md) | Install, authenticate, and use the Truto CLI for managing integrations and accessing data |
| [truto-operator](./skills/truto-operator/SKILL.md) | Debug and operate a live Truto workspace from the in-dashboard Platform Assistant — playbooks for triage, proxy, unified/mapping, MCP, sync-job, webhook and account failures, rate limits and plan-limit errors (`402`, `429`), then safe, approval-gated admin changes |
| [truto-jsonata](./skills/truto-jsonata/SKILL.md) | Write JSONata expressions for Truto config (mappings, sync jobs, workflows) using the custom `$functions` from `@truto/truto-jsonata` |
| [truto-integrations-build](./skills/truto-integrations-build/SKILL.md) | Generate a new Truto integration from API docs using the agentic `truto integrations build` loop, then lint and apply |
| [truto-unified-mappings](./skills/truto-unified-mappings/SKILL.md) | Generate unified API mapping rows (JSONata) for an integration using the agentic `truto unified-mappings build` loop, then validate and apply |
| [truto-api-conventions](./skills/truto-api-conventions/SKILL.md) | `api.truto.one` conventions — base URL, auth, Proxy vs unified URL patterns, pagination, idempotency, rate limits, plan-limit errors, and skill routing |
| [truto-quickstart](./skills/truto-quickstart/SKILL.md) | First run after `truto login` or `truto signup`: pick apps from the codebase, install them, connect a test account, make a first Proxy, unified or MCP call, then build the integration in |
| [truto-google-ai](./skills/truto-google-ai/SKILL.md) | Set up Gmail, Google Calendar and Google Drive for an AI product or agent: the sign-in for AI agents, an MCP server per connection, new-mail push, approvals, attachments, limits and price |

## Rules (Cursor only)

| Rule | Description |
|------|-------------|
| [truto-api](./rules/truto-api.mdc) | Always-apply rule with API conventions — base URL, auth header, Proxy vs unified URL patterns, pagination, rate limits and plan-limit errors |

For Claude Code, the same content is delivered via the model-invoked `truto-api-conventions` skill above (Claude Code plugins do not have an "always-applied rule" primitive).

## What is Truto?

Truto is integration infrastructure that connects SaaS products and AI agents to any app. Building an integration is easy now. Running it in production for every customer is the hard part: each customer's auth and token refresh, rate limits, pagination, webhooks, and the app changing its API. Truto runs that part. It has 1,500+ integrations and 29 pre-built unified APIs.

- **SaaS products:** say yes to every integration request. Customers connect their accounts in Truto's Connect UI; your backend calls each app through the Proxy API (the app's own API, any app) or a unified API (one schema per category).
- **AI agents:** each connected account gets its own MCP server, scoped by method and tag, with an expiry. It works in Claude, ChatGPT and Cursor.
- **Pass-through by default:** Truto reads each app live and keeps no copy of customer records. Sync jobs can copy data to your own datastore.
- **Missing integration:** build it from its API docs with `truto integrations build` (free on every plan), or request it and Truto builds it in 48 hours.

**Key capabilities:**

- **Proxy API** — Pass requests through to the underlying app's native API (every plan)
- **Unified APIs** — Read and write data across integrations using one schema (Pro add-on; 30-day trial on Free)
- **MCP Server** — One scoped MCP server per connected account for AI agents
- **Connect UI and Link SDK** — Let customers connect their accounts from your product
- **Sync Jobs** — Pull data from connected accounts on a schedule to a webhook or your datastore
- **Webhooks** — Receive notifications when data or account state changes
- **Custom APIs** — Define your own API endpoints with custom logic

## Plans and limits

Prices and limits live at https://truto.one/pricing. The skills' plan reference is [skills/truto/references/plans-and-billing.md](./skills/truto/references/plans-and-billing.md).

| Plan | What it gives |
|------|---------------|
| Free ($0, no card, no time limit) | 25,000 API calls a month, up to 25 connections, every integration, Proxy API, MCP servers, sync jobs, webhooks, 3 environments, 7-day logs |
| Pay as you go | 25,000 calls free every month, then $5 per 100,000; unlimited connections at $0; 30-day logs; static IPs |
| Pro add-on (+$499 a month) | All unified APIs, white-label Connect UI, your own datastore, SSO, SCIM, 90-day logs |
| Enterprise (from $30,000 a year) | Volume pricing, single-tenant or self-hosted deployment, uptime SLA |

An API call is each request Truto sends to an app for you that the app answers with a 2xx. From 1 January 2027, 00:00 UTC, a webhook about a changed record is also 1 call when delivered, or free when Truto already made a counted request to fetch the record. Do not loop a failing call: fix the cause first. Adding a card in Settings > Billing moves a team to Pay as you go and verifies the team. Plan-limit errors (`402` and `429` with a `truto_error_code`) are listed in the plans reference and in the `truto-operator` error model.

## Resources

- [Truto Documentation](https://truto.one/docs)
- [Truto Dashboard](https://app.truto.one)
- [API Reference](https://truto.one/docs/api-reference/overview/introduction)
- [Truto Website](https://truto.one)

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for the full history of skill additions and changes.

## License

Apache-2.0 — see [LICENSE](./LICENSE) for details.
