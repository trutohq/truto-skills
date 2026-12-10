# Truto Agent Skills

Official agent skills for [Truto](https://truto.one) — integration infrastructure that connects SaaS products and AI agents to any app. Works with [Cursor](https://cursor.com), [Claude Code](https://docs.claude.com/en/docs/claude-code), and any other agent that supports the [Agent Skills](https://www.anthropic.com/news/skills) (`SKILL.md`) convention.

## Installation

### Claude Code

Add this repo as a plugin marketplace, then install the plugin:

```bash
/plugin marketplace add trutohq/truto-skills
/plugin install truto@truto-skills
```

Skills become namespaced as `truto:truto`, `truto:truto-cli`, `truto:truto-operator`, `truto:truto-jsonata`, `truto:truto-link-sdk`, `truto:truto-integrations-build`, `truto:truto-unified-mappings`, `truto:truto-api-conventions`, and `truto:truto-quickstart`. To try it locally before installing, run `claude --plugin-dir /path/to/truto-skills`.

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
| [truto-link-sdk](./skills/truto-link-sdk/SKILL.md) | Embed the Truto connection flow in your frontend using `@truto/truto-link-sdk` |
| [truto-cli](./skills/truto-cli/SKILL.md) | Install, authenticate, and use the Truto CLI for managing integrations and accessing data |
| [truto-operator](./skills/truto-operator/SKILL.md) | Operate and debug a live Truto workspace from the in-dashboard Platform Assistant — adaptive playbooks for triaging issues and debugging proxy, unified/mapping, sync-job, webhook, and account failures, then making safe, approval-gated admin changes |
| [truto-jsonata](./skills/truto-jsonata/SKILL.md) | Write JSONata expressions for Truto config (mappings, sync jobs, workflows) using the custom `$functions` from `@truto/truto-jsonata` |
| [truto-integrations-build](./skills/truto-integrations-build/SKILL.md) | Generate a new Truto integration from API docs using the agentic `truto integrations build` loop, then lint and apply |
| [truto-unified-mappings](./skills/truto-unified-mappings/SKILL.md) | Generate unified API mapping rows (JSONata) for an integration using the agentic `truto unified-mappings build` loop, then validate and apply |
| [truto-api-conventions](./skills/truto-api-conventions/SKILL.md) | Truto API conventions — base URL, auth, URL patterns, pagination, idempotency, and skill routing |
| [truto-quickstart](./skills/truto-quickstart/SKILL.md) | First-run setup after `truto login`: pick apps from the codebase, install them, connect a test account, make a first API or MCP call, then build the integration in |

## Rules (Cursor only)

| Rule | Description |
|------|-------------|
| [truto-api](./rules/truto-api.mdc) | Always-apply rule with API conventions — base URL, auth header, URL patterns, pagination |

For Claude Code, the same content is delivered via the model-invoked `truto-api-conventions` skill above (Claude Code plugins do not have an "always-applied rule" primitive).

## What is Truto?

Truto is integration infrastructure that connects SaaS products and AI agents to any app, with 1,500+ integrations (CRMs, ticketing systems, HRIS, ATS, and more). Your customers connect their accounts once, and Truto runs each account's auth, token refresh, pagination, rate limits, webhooks and API changes.

Sign-up is self-serve at https://app.truto.one/signup: free, with no card and no sales call. The Free plan includes 25,000 API calls a month and up to 25 connections. For production, add a card for Pay as you go: 25,000 calls free every month, then $5 per 100,000, with connections free. Adding a card also verifies your team. Prices: https://truto.one/pricing

**Key capabilities:**

- **Unified APIs** — Read and write data across integrations using a single schema
- **Proxy APIs** — Pass through requests directly to the underlying tool's native API
- **Sync Jobs** — Automatically sync data from integrated accounts on a schedule
- **Webhooks** — Receive real-time notifications when data changes
- **Custom APIs** — Define your own API endpoints with custom logic
- **MCP Server** — Use Truto as a Model Context Protocol server for AI agents

## Resources

- [Truto Documentation](https://truto.one/docs)
- [Truto Dashboard](https://app.truto.one)
- [API Reference](https://truto.one/docs/api-reference/overview/introduction)
- [Truto Website](https://truto.one)

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for the full history of skill additions and changes.

## License

Apache-2.0 — see [LICENSE](./LICENSE) for details.
