# AGENTS.md

Guide for coding agents (Claude Code, Cursor, Codex and others) working in this repository or using it.

## What this repository is

Truto's official agent skills: Markdown instructions (`skills/<id>/SKILL.md`) that teach a coding agent to use [Truto](https://truto.one), integration infrastructure that connects SaaS products and AI agents to 1,500+ apps. Use them when your code calls `api.truto.one`, sets up integrations, connects your customers' apps, or gives an AI agent tools for those apps.

The same skills ship four ways:

| Channel | Files it reads |
|---|---|
| Claude Code plugin marketplace | `.claude-plugin/marketplace.json`, `.claude-plugin/plugin.json`, `skills/` |
| Cursor plugin and Remote Rule | `.cursor-plugin/plugin.json`, `skills/`, `rules/` |
| `npx skills add trutohq/truto-skills` (skills.sh) | `skills/` |
| `truto skills install` (the Truto CLI) | `manifest/skills.json`, `skills/` |

## Install the skills

- Claude Code: `claude plugin marketplace add trutohq/truto-skills && claude plugin install truto@truto-skills`. Update with `claude plugin update truto@truto-skills`.
- Any agent: `npx skills add trutohq/truto-skills`.
- With the Truto CLI: `truto skills install`.

Start with the `truto-quickstart` skill for a first run, and `truto-api-conventions` before any call to `api.truto.one`. For Gmail, Google Calendar or Google Drive in an AI product or agent, use `truto-google-ai`.

## Authenticate against Truto

1. A person signs up at https://app.truto.one/signup (free, no card). An agent cannot finish the form.
2. Install the CLI: `curl -fsSL https://cli.truto.one/install.sh | bash` (macOS, Linux) or `irm https://cli.truto.one/install.ps1 | iex` (Windows). Then `truto login`.
3. Application code sends an API token from the dashboard as `Authorization: Bearer <token>` to `https://api.truto.one`. Keep it in an environment variable, never in code.
4. To let an agent administer your Truto team, add the Platform MCP server (OAuth sign-in): `claude mcp add --transport http truto https://api.truto.one/platform/mcp`.

Agent quickstart: https://truto.one/setup.md. Access and tokens: https://truto.one/auth.md.

## Docs for agents

- Docs MCP server: `https://docs-mcp.truto.one/mcp` (`claude mcp add --transport http truto-docs https://docs-mcp.truto.one/mcp`).
- Docs index for LLMs: https://truto.one/docs/llms.txt. API reference index: https://truto.one/docs/api-reference/llms.txt.
- Example apps: https://github.com/trutohq/truto-sample-apps.

## Change this repository

- Each skill is `skills/<id>/SKILL.md` with YAML frontmatter. `name` and `description` are required; `description` (or `whenToUse`) must be at least 80 characters. Longer material goes in `skills/<id>/references/*.md`.
- After you add, rename or change a skill's frontmatter, regenerate the manifest and commit it:

  ```bash
  node scripts/generate-manifest.mjs
  git diff --exit-code manifest/skills.json   # what CI runs
  ```

  It also fails when a text about a plan limit leaves out what an agent must know there (`scripts/check-limit-texts.mjs`). The error names the file and what to add.

- Check the Claude Code plugin: `claude plugin validate .`. Try it locally with `claude --plugin-dir .`.
- Do not set `version` in `.claude-plugin/plugin.json`. Without it, Claude Code tracks the repository's commits, so `claude plugin update` delivers new skills.
- Add a line to `CHANGELOG.md` under `[Unreleased]` for every change to what an agent is told.
- Write for a coding agent: say when to use the skill first, then the exact calls, errors and next steps. No secrets, tokens or customer names in any file.
