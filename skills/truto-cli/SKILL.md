---
name: Truto CLI
description: truto CLI commands, terminal admin for Truto, integration infrastructure for SaaS products and AI agents (1,500+ integrations). Use to log in or sign up, list integrations and accounts, run capabilities before any proxy, unified or custom call, export data, debug API calls, manage sync jobs, webhooks and MCP tokens, and build integrations from API docs. Does not generate application code.
whenToUse: truto command, truto login, truto signup, truto whoami, truto capabilities, truto proxy, truto unified, truto export, truto logs, truto integrations build, 429 or 402 plan-limit error from the CLI, terminal admin and debugging of Truto accounts, integrations, sync jobs, webhooks and MCP tokens.
---

# Truto CLI

Use this skill when you run `truto` commands in a terminal: set up platform resources, find what an integration supports, debug API calls, or do one-time data exports. The CLI is an **admin and debugging tool**; nothing it does ends up in the user's codebase. To write code that calls the Truto API from the user's application, use the **Truto** skill. For a first run with no account, use the **truto-quickstart** skill. To set up Gmail, Google Calendar or Google Drive for an AI product or agent, use the [truto-google-ai](../truto-google-ai/SKILL.md) skill.

Truto is integration infrastructure that connects SaaS products and AI agents to any app. It has 1,500+ integrations and 29 pre-built unified APIs. Customers connect their accounts through the Connect UI. Truto then runs each account's auth, token refresh, pagination, rate limits and webhooks, and reads each app live (pass-through: it keeps no copy of customer records unless a sync job writes to your own datastore). The CLI covers:

- **Setup and admin**: create and configure integrations, connect accounts, set up sync jobs, webhooks, MCP tokens and workflows.
- **Build missing integrations**: `truto integrations build` turns an app's API docs into an integration. It is free on every plan. See the **truto-integrations-build** skill.
- **Exploration and debugging**: discover resources and methods, inspect data, replay calls with `-v`.
- **One-time data tasks**: bulk export with auto-pagination, field-by-field diffing, log queries.

## Plans, calls and limits (read before bulk work)

Every `proxy`, `unified`, `custom`, `batch` and `export` command sends real requests to the customer's app. Each request the app answers with a 2xx counts as one API call. Do not loop a failing command: fix the cause first. A command that pages through results counts every successful page. Free gives 25,000 calls a month. Before an `export`, a loop or a load test on a Free team, warn the person that it spends that quota. Plans, prices and what a call is: [Plans and Billing](../truto/references/plans-and-billing.md). Prices: https://truto.one/pricing.

| Feature the command needs | Plan |
| --- | --- |
| `proxy`, `custom`, `batch`, `export` on proxy resources, MCP tokens, sync jobs, webhooks, `integrations build`, your own OAuth apps | Every plan (Free included) |
| `unified`, `export <model>/<resource>`, your own unified models (`truto unified-models create`), `datastores`, log streaming, SSO, your own key store | Pro add-on (30-day trial on Free). Without it the API answers 402 `unified_add_on_required` or `add_on_required` |

Errors you can see in CLI output (the body has `truto_error_code`). Never retry a 402. Fix it first. Retry rules for each 429 are in the rows below.

| Status, `truto_error_code` | Next action |
| --- | --- |
| 429 `free_plan_call_limit` | Free's 25,000 monthly calls are used. Tell the person to add a card (Pay as you go), or wait for `resets_at` (start of the UTC month). Stop bulk work. |
| 402 `free_plan_connection_limit` | More than 25 active connections on Free, after a 7-day grace, or 25 already on a Free team that isn't verified (checked when the end user finishes connecting or on `POST /integrated-account`, not at `link-tokens create`). Delete a connection with `truto accounts delete <id>`, or add a card. |
| 400 `truto_app_connection_limit` | Your team's plan sets a limit on connections through Truto's own OAuth app for this integration, and it is reached. No standard plan sets one. Add a card, or connect with your own OAuth app. |
| 429 `truto_app_call_limit` | Free calls on Truto's own Google or QuickBooks OAuth app are used. It never resets. Add a card, or use your own OAuth app. |
| 402 `unified_add_on_required`, `add_on_required` | The command needs Pro. Use `truto proxy` instead, or turn on Pro in the dashboard. |
| 429 `spend_limit_reached` | The team's hard spend limit is hit. Raise it in Settings > Billing. |
| 402 `billing_restricted`, `truto_app_balance_empty` | Payment problem. The person must update the card in Settings > Billing. |
| 429 `plan_api_rate_limit` | More than 250 API requests in 10 s across the team on Free (1,000 on Pay as you go). A [Free team that isn't verified](../truto/references/plans-and-billing.md#free-teams-that-arent-verified): 300 in 60 s, 30 in 60 s through Truto's own OAuth apps, or 30 test calls in an hour. Wait `Retry-After`, then retry. |
| 429 `people_limit_reached` | A Free team that isn't verified: the call would reach more than 10 people in an hour or 20 in 24 hours, so it was not sent. With `Retry-After`, wait for it. Without, send the call to fewer people. Or the person adds a card. |
| 402 `free_plan_batch_limit` | A Free team that isn't verified: `truto batch` stops after 100 requests or 60 s. Never send the whole batch again: [find what is left](../truto/references/plans-and-billing.md#when-a-batch-stops). |
| 429 `plan_daily_limit` | Daily cap on sync runs, workflow runs, daemon job runs or webhook deliveries. A new sync or daemon job run gets the 429; scheduled runs and workflows are skipped, not retried. Wait for `resets_at` (00:00 UTC), or ask support@truto.one. |
| 429 `plan_concurrent_sync_runs` | Too many sync runs at once. Wait `Retry-After` (60), or for running syncs to end. |
| 400 `plan_count_limit` | A create over a `max_*` limit (for example `max_sync_jobs`; body has `limit_key`, `limit`, `used`). It does not reset. Delete one, or contact support@truto.one. |
| 503 `free_plan_limits_unavailable` | Retry after 60 seconds. |
| 429, no `truto_error_code`, no `truto_is_remote_error` | Truto's rate limit: 100 requests/s and 500/10 s per API token, 50/10 s per integrated account. Wait `Retry-After` seconds, then lower the request rate. |
| 429 with `truto_is_remote_error: true` | The app's own rate limit. Wait `Retry-After` and check `ratelimit-remaining`. |

The CLI cannot read or change billing: `/billing/*` answers 403 to an API token. Send the person to https://app.truto.one/settings/billing. Full table and rate limits: [Plans and Billing](../truto/references/plans-and-billing.md).

## Installation

**Linux / macOS:**

```bash
curl -fsSL https://cli.truto.one/install.sh | bash
```

This detects your OS/architecture, downloads the correct binary, and installs to `~/.truto/bin/truto`.

**Windows (PowerShell):**

```powershell
irm https://cli.truto.one/install.ps1 | iex
```

Installs to `%USERPROFILE%\.truto\bin\truto.exe`. Open a new terminal after install.

**Options:**

```bash
# Specific version
TRUTO_VERSION=1.0.1 curl -fsSL https://cli.truto.one/install.sh | bash

# Custom install directory (Linux / macOS)
TRUTO_INSTALL_DIR=/usr/local/bin curl -fsSL https://cli.truto.one/install.sh | bash
```

```powershell
# Specific version (Windows)
$env:TRUTO_VERSION='1.0.1'; irm https://cli.truto.one/install.ps1 | iex
```

**Upgrade:**

```bash
truto upgrade              # upgrade to latest
truto upgrade --check      # check without installing
truto upgrade --force      # re-download even if current
```

## Authentication

Sign-up is self-serve and free (work email, no card, no sales call). A person must do the sign-up form and its captcha; an agent cannot create the account. Plans, billing and team verification: [Plans and Billing](../truto/references/plans-and-billing.md).

Get access in this order. Stop at the first step that works:

1. Use what is set up: `truto whoami -o json`, `TRUTO_API_TOKEN`, or an existing Platform MCP server at `https://api.truto.one/platform/mcp`.
2. The person has an account: `truto login -p <profile>`. They approve it in the browser.
3. The person has no account: they run `truto signup` (CLI 1.0.49+; opens the sign-up form, saves a token after the email is confirmed). An agent can also register by email, see https://truto.one/auth.md.
4. An API token the person creates in the dashboard: `truto login --token <token>`.

First run for a coding agent: https://truto.one/setup.md, then the **truto-quickstart** skill. The CLI uses API tokens. A token is scoped to one environment. Commands:

```bash
# Browser (CLI 1.0.46+; asks for a profile name from 1.0.47 unless you pass --profile-name or -p): approve in the dashboard and the CLI saves a new token
truto login
truto login --no-browser                 # prints the sign-in URL, then asks for the code the dashboard shows
truto login --environment-id <uuid>      # preselects the environment on the browser page (1.0.48+)
truto login --manual                     # the old prompts: profile name, API URL, token

# Non-interactive (for scripting / LLM agents)
truto login --token <your-api-token>
truto login --token <token> --profile-name staging --api-url https://custom.truto.one   # -p staging works too
```

An existing profile keeps its stored API URL unless `--api-url` names another. `login` makes the profile it saves the active one, so commands without `-p` use it from then on. A re-login (`-p <existing> --token`) keeps everything stored on the profile, its model (BYOK) keys and `integrationConfigDir`/`unifiedMappingDir` folders included, except the marked test accounts and the default integrated account when the API URL changes -- those ids belong to the old environment, so they are dropped. The success line names what was kept and dropped.

Verify credentials:

```bash
truto whoami
truto whoami -o json        # machine-readable
```

CLI 1.0.50 and later also print `team_verified`, when the API sends it. It is false until a team admin adds a card in the dashboard (Settings > Billing) or support@truto.one verifies the team; until then end users see "Test connection" on the connect screen of a Free team in place of its name, or "Truto has not verified <team>" on any other plan. The CLI cannot add the card: `/billing/*` answers `403` to an API token. `truto limits` (CLI 1.0.50+) prints the team's plan, every limit by its key (the `limit_key` in a 402, 429 or 400 error), what is used and when it resets; `-o json` gives the `GET /team/{id}/limits` body. Run it before bulk exports, syncs or load tests.

Credentials are stored in `~/.truto/config.json` on macOS/Linux (`%USERPROFILE%\.truto\config.json` on Windows). Manage multiple profiles:

```bash
truto profiles list
truto profiles use staging
truto use staging
```

**Token resolution:** `--token` flag > with `-p <name>`, that profile's token, then `TRUTO_API_TOKEN`; without `-p`, `TRUTO_API_TOKEN`, then the active profile's token > error.
**API URL resolution:** `--api-url` flag > with `-p <name>`, that profile's URL, then `TRUTO_API_URL`; without `-p`, `TRUTO_API_URL`, then the active profile's URL > `https://api.truto.one`.
A token and URL from different places that name different hosts are refused: a profile token belongs to the profile's URL, and an environment token to `TRUTO_API_URL` when that is set (without it, the token is used with whichever URL resolves); a `--token` is never refused.

## Quick Reference

| Category                        | Commands                                                                                                                                                                                                                                                                                 | Description                                                                                          |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| **Auth**                        | `signup`, `login`, `logout`, `whoami`, `profiles`                                                                                                                                                                                                                                                  | Authentication and profile management                                                                |
| **Discovery**                   | `capabilities`, `accounts tools`, `accounts identify`, `integrations tools`, `integrations unified-apis`                                                                                                                                                                                 | Find which resources/methods an account or integration exposes — **start here before any data call** |
| **Core Resources**              | `integrations` (incl. `init`, `validate`, `rotate-secret`), `accounts` (aliases: `integrated-accounts`), `tenants` (incl. `create-bulk`), `environments`, `environment-integrations` (aliases: `env-integrations`; incl. `override-auth`, `override-pagination`, `override-rate-limit`, `override-webhook`, `show-override`, `rotate-secret`), `api-tokens` | Platform entity management                                                                           |
| **Unified Model Customization** | `unified-models`, `unified-model-mappings`, `env-unified-models`, `env-unified-model-mappings`, `unified-mappings` (`build`/`validate`/`apply`)                                                                                                                                                | Base + per-environment unified model definitions and field mappings; AI-build mapping rows with `unified-mappings build` (see the **truto-unified-mappings** skill) |
| **Automation**                  | `sync-jobs`, `sync-job-runs`, `sync-job-run-states`, `sync-job-triggers`, `sync-job-templates`, `workflows`, `workflow-runs`                                                                                                                                                             | Data sync and workflow automation                                                                    |
| **Data Plane**                  | `unified` (incl. `test-mapping`), `proxy`, `custom`, `batch`                                                                                                                                                                                                                             | Access third-party data (each successful request is a billed call; `unified` needs Pro); iterate on JSONata mappings locally |
| **Webhooks & Alerts**           | `webhooks`, `notification-destinations`                                                                                                                                                                                                                                                  | Event delivery and alerting                                                                          |
| **Platform**                    | `datastores`, `mcp-tokens`, `daemons`, `daemon-jobs`, `gates`, `docs`, `link-tokens`, `users`, `team`                                                                                                                                                                                    | Additional platform resources                                                                        |
| **Power Features**              | `jsonata` (incl. `eval`), `export`, `diff`, `open`, `interactive`, `logs`, `schema`, `files`                                                                                                                                                                                             | Local JSONata evaluation (free); bulk data (`export`, `diff` bill every page), logs, utilities       |
| **Meta**                        | `upgrade`, `context`                                                                                                                                                                                                                                                                     | CLI management and LLM agent reference                                                               |

## Querying Data from Connected Accounts (Discovery-First)

**Read this whenever the user asks you to fetch, list, create, update, delete, or otherwise query data from a connected account.** Agents guess resource names and methods, and the guess fails with a 404. Discover instead. `capabilities` and `accounts tools` read Truto's own catalog, so they send no request to the app and are not billed calls.

Which API: use `proxy` (every plan) for the app's own fields and any app. Use `unified` (Pro add-on, 30-day trial) for one schema across apps in a category. If `unified` returns 402 `unified_add_on_required`, switch to `proxy`.

### The rule

Never call `truto unified`, `truto proxy`, or `truto custom` blind. **Always run `truto capabilities <target>` first** to learn which resources and methods this account actually exposes. Capabilities is the source of truth: copy every argument for a data-plane command out of its response. A blind call that 404s costs time; a blind write can change real customer data.

### The 3-step loop

```bash
# 1. Find the integrated account ID
truto accounts list -o json

# 2. Discover what THIS account can do (proxy + unified + auth + AI readiness)
ACCOUNT=121aba7d-b4d4-4eb0-9654-2c784db5fc1f
truto capabilities $ACCOUNT -o json

# 3. Call with arguments copied from the capabilities response
truto unified ecommerce products -a $ACCOUNT -o json    # from capabilities.unified
truto proxy products -a $ACCOUNT -o json                 # from capabilities.proxy
```

### Capabilities response shape (real example, Bigcommerce account)

```json
{
  "integration": { "id": "...", "name": "bigcommerce", "label": "Bigcommerce", "category": "ecommerce" },
  "environment_id": "...",
  "proxy": [
    {
      "resource": "products",
      "methods": [
        { "method": "list",   "name": "list_all_bigcommerce_products",        "description": "...", "has_query_schema": true,  "has_body_schema": false, "has_response_schema": true  },
        { "method": "get",    "name": "get_single_bigcommerce_product_by_id", "description": "...", "has_query_schema": true,  "has_body_schema": false, "has_response_schema": true  },
        { "method": "create", "name": "create_a_bigcommerce_product",         "description": "...", "has_query_schema": false, "has_body_schema": true,  "has_response_schema": true  },
        { "method": "update", "name": "update_a_bigcommerce_product_by_id",   "description": "...", "has_query_schema": false, "has_body_schema": true,  "has_response_schema": true  },
        { "method": "delete", "name": "delete_a_bigcommerce_product_by_id",   "description": "...", "has_query_schema": false, "has_body_schema": false, "has_response_schema": false }
      ]
    },
    { "resource": "orders", "methods": [ ... ] }
  ],
  "unified": [
    {
      "model": "ecommerce",
      "model_label": "Unified E-Commerce API",
      "resource": "products",
      "description": "...",
      "docs_url": "https://truto.one/docs/api-reference/unified-e-commerce-api/products",
      "methods": ["get", "list"],
      "env_overridden": false
    }
  ],
  "auth": { "formats": ["api_key"], "fields": [ { "name": "store_hash", "required": true }, ... ] },
  "ai_readiness": { "proxy_methods": 10, "proxy_methods_with_descriptions": 5, "ai_ready_score": 0.5 },
  "account": { "id": "...", "status": "active", "authentication_method": "api_key", "is_blocked": false }
}
```

### How to read it

| Capabilities field                       | Maps to CLI args                                                                     |
| ---------------------------------------- | ------------------------------------------------------------------------------------ |
| `proxy[].resource`                       | `truto proxy <resource>`                                                             |
| `proxy[].methods[].method`               | `-m <method>` (`list` / `get` / `create` / `update` / `delete` / custom)             |
| `unified[].model` + `unified[].resource` | `truto unified <model> <resource>`                                                   |
| `unified[].methods[]`                    | `-m <method>` (typically `list`, `get`, sometimes `create`/`update`/`delete`/custom) |
| `auth.formats`, `auth.fields`            | What credentials the account already has — never invent these                        |

### `capabilities` vs `accounts tools`

| Use…                                | When you want…                                                                                                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `truto capabilities <id> -o json`   | The clean menu of resources × methods. **Default discovery tool.** Use this 95% of the time.                                                                                           |
| `truto accounts tools <id> -o json` | The full JSON Schema (`query_schema` / `body_schema`) for one method. Reach for this only after capabilities tells you the method exists and you need to know which fields it accepts. |

`capabilities` also works on an integration **slug** (no account required) — useful before connecting:

```bash
truto capabilities hubspot -o json     # what does hubspot support in general?
truto capabilities $ACCOUNT -o json    # what does THIS connected account expose?
```

The CLI auto-detects: anything matching a UUID is treated as an account, everything else as an integration slug. Pass `--target integration` or `--target account` to force.

See [references/querying-data.md](references/querying-data.md) for the full reference, copyable templates per method, pagination, and failure modes.

## Global Options

Every command accepts these flags:

| Flag                    | Description                              | Default                                  |
| ----------------------- | ---------------------------------------- | ---------------------------------------- |
| `-p, --profile <name>`  | Use a specific profile                   | Active profile                           |
| `--api-url <url>`       | Override API URL                         | Profile's URL or `https://api.truto.one` |
| `--token <token>`       | Override API token                       | Profile's token                          |
| `-o, --output <format>` | `json`, `table`, `yaml`, `csv`, `ndjson` | `table`                                  |
| `-v, --verbose`         | Print request/response details to stderr | Off                                      |
| `-y, --yes`             | Answer yes to every confirmation; never prompt (CLI 1.0.54 and later) | Off         |
| `--non-interactive`     | Never prompt; alias `--no-input` (CLI 1.0.54 and later) | Off                       |

## Output Formats

| Format   | Best for                                                | Notes                                                                                                                                                                |
| -------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `table`  | Interactive humans only                                 | Default. **Silently truncates** IDs, URLs, and JSON/HTML bodies. Never use for scripting or LLM workflows.                                                           |
| `json`   | One-shot to a file or in-memory `jq`                    | Pretty-printed, single document. **Truncates mid-token if the consumer (`head`/`less`) closes the pipe early** — redirect to a file before processing large results. |
| `ndjson` | Streaming, `head`/`tail`/`grep`/`jq -c`, log processing | One JSON object per line — safe to truncate at any newline. Ideal for `export` and any LLM-driven pipe.                                                              |
| `csv`    | Spreadsheets, data analysis                             | Auto-detects columns. Streams page-by-page for `export`.                                                                                                             |
| `yaml`   | Config files, human-readable                            | Uses yaml library. Buffered.                                                                                                                                         |

When `-o` is set to `json`, `yaml`, `csv`, or `ndjson`, decorative messages are suppressed — only structured data reaches stdout.

**Rule of thumb for agents:** default to `-o ndjson` for anything you'll pipe; default to `-o json > /tmp/out.json` for anything you'll `jq` over more than once.

## Integration engineering workflow

For build/edit/apply/verification, follow [the artifact workflow](references/integration-workflow.md). Reports and fresh checks are automatic; preserve `.committed` recovery state, explicit partial outcomes and concurrent edits. Use only authorized marked accounts for eligible reads, and keep saved/applied/local checks/live tests distinct.

## Updating an integration (version, publishing)

Every `truto integrations update` needs the integration's **current** `version` (an optimistic lock). Read it right before you update, and pass it with `--lock-version`:

```bash
truto integrations get <id> --select version,sharing,is_beta -o json
truto integrations update <id> -b '{"category":"crm"}' --lock-version <version>
```

`sharing` and `is_beta` also need `--publish`. An integration created by `truto integrations apply` starts private (`sharing: deny`) and in beta (`is_beta: true`). `truto integrations create` leaves `is_beta` at `false` unless the body sets it. To make an integration available to every team:

```bash
truto integrations update <id> -b '{"sharing":"allow","is_beta":false}' --publish --lock-version <version>
```

What each answer means, and what to do next:

| Answer | Meaning | Next step |
| --- | --- | --- |
| CLI: ``Refusing to update integration <id>: the body has no `version` `` (exit 1, nothing sent) | You left out the version. Only CLI 1.0.45 and later check this; an older CLI sends the body and gets `400 Version mismatch` (next row). | Read it with `get --select version`, add `--lock-version <version>`. |
| `400 Version mismatch ... Latest version is N` | Your version is not the live one: the integration changed since you read it (another person, or your own earlier `apply` or `update`). A CLI older than 1.0.45 also sends a body with no version, and gets this. | Read the integration again and check what changed. Then retry with the version you just read. |
| CLI: `Publishing a change needs --publish` (exit 1, nothing sent) | The body changes `sharing` or `is_beta`. | Add `--publish` if you mean to publish. |
| `403 Only the root team or a catalog publisher team can set sharing to ask or allow` | Your team may not publish integrations. | Ask the Truto team to publish it. This is not a fault. |
| `404 Integration not found` | The server looks the integration up among the integrations your token's team owns, before it checks the version. Reading it with `get` is not enough: a shared integration is readable but not yours to update. | Check the profile (`-p`), `truto whoami`, and `truto integrations get <id> --select team_id,team.name`. Check the id is the one `apply` or `create` printed. Waiting does not help: nothing in this lookup is cached. |

A 404 or a `Version mismatch` is not a server fault by itself. Report one only when the id, the profile's team and the current version are all right and it still fails, and include the command and the answer.

An integration's `config` has its own check: a body that would drop keys, resources or methods of the live config is refused unless `--merge-config` (keep what the body leaves out) or `--replace-config` (drop it on purpose); `--dry-run` shows the plan first.

## Updating JSON columns the server stores whole (CLI 1.0.55 and later)

The server stores most JSON columns exactly as an `update` sends them, with no merge: a body that leaves out a key, a map entry or a list item deletes it. So `update` reads the live record first and refuses (exit 1, nothing sent) a body that would drop part of such a column, and names what would go. Then send the whole value, or say what you mean:

```bash
# Keep the live keys the body leaves out (objects and maps only)
truto env-unified-model-mappings update <id> -b '{"config":{"response_mapping":"..."}}' --lock-version <version> --merge-config
truto environment-integrations update <id> -b '{"override":{"resources":{"new_resource":{...}}}}' --merge-override
# Send the value as given, removing what it leaves out (also how you clear a column with null or {})
truto tenants update <id> -b '{"metadata":{}}' --replace-metadata
# See the decision without sending anything
truto environment-integrations update <id> -b '{"override":{"resources":{...}}}' --merge-override --dry-run
```

- **The columns:** unified-models `resources`, `docs`, `scopes`, `webhooks`; both mapping commands `config`; env-unified-models `override`; environment-integrations `override` and `link_ui_config`; sync-jobs and sync-job-templates `resources` (a list: no merge) and `args_schema`; sync-job-triggers `args` and `meta`; workflows, notification-destinations and observability-destinations `config`; tenants and daemons `metadata`; daemon-jobs `args_schema`; accounts `context`, `integration_override` and `unified_model_override`. Each has its own `--merge-<column>` and `--replace-<column>` (underscores become hyphens: `--merge-unified-model-override`); `update --help` lists them.
- **A merge is one level deep.** `--merge-<column>` keeps the live top-level keys your body leaves out; a key you send replaces the live one whole. For an environment integration's `override`, `resources` is merged one level further: each resource you send replaces that resource, and the other resources stay.
- **Account `context`:** the read leaves out the stored secrets (API keys, passwords, `environment_variables`, ...), and a `context` update deletes every one it leaves out (the server keeps only `oauth`). So every `context` update needs `--replace-context` with the whole context, secrets included, and there is no `--merge-context`. As an agent, give the person the command to run in their own terminal; never ask for the secrets in chat.
- **Mappings** (`unified-model-mappings`, `env-unified-model-mappings`) need `--lock-version <version>` on every update.
- **Refusals:** with `-o json` a refusal is one JSON document (`refused: true`, `reason`, `hint`) on stdout, exit 1. `--stdin` takes one record on these resources. `truto interactive` refuses a drop too and points to `update`.
- An older CLI sends a partial body as it is, and the server deletes what it leaves out. Check with `truto --version`, and update with `truto upgrade` or the install script.

## Agent rules

1. **Output format.** Always pass `-o json` or `-o ndjson`. `table` is for humans: it silently truncates IDs, URLs and JSON/HTML bodies. `-o json` is one buffered document: when a consumer such as `head` or `less` closes the pipe early, it is cut mid-token and `jq` fails with `parse error`. For a pipe to `head`, `tail`, `grep` or `jq -c`, use `-o ndjson` (one object per line, safe to truncate). For a result you will process more than once, write a file first: `truto … -o json > /tmp/out.json && jq … /tmp/out.json`.
2. **Discover first.** Run `truto capabilities <account-id> -o json` before any `proxy`, `unified` or `custom` call. Never guess resource or method names. Use `truto accounts tools <id>` only when you need the full `query_schema` or `body_schema` of one method. See [Querying Data](#querying-data-from-connected-accounts-discovery-first).
3. **The resource ID is positional, not a flag.** For `get`/`update`/`delete`: `truto proxy contacts crd_xxx -a $ACCOUNT -m get` and `truto unified crm contacts crd_xxx -m get -a $ACCOUNT`. There is no `-d` or `--id`; `-d` gives `error: unknown option '-d'`. Full list-style CRUD: [references/querying-data.md](references/querying-data.md#worked-examples-per-method).
4. **Debug with `-v`.** It prints the raw HTTP request and response on stderr.
5. **Never wait on a prompt (CLI 1.0.54 and later).** The CLI asks nothing when stdin or stdout is not a terminal, `CI` or `TRUTO_NO_INPUT` is set (any value except empty, `0` or `false`), `--yes` or `--non-interactive` (`--no-input`) is given, or `-o` is `json`, `yaml`, `csv` or `ndjson`. Then a confirmation goes ahead only with `--yes` or the command's `-f`, and any other question stops the command with exit `2` and a message on stderr that names the flag to pass (under `-o json`, an `{"error": {"code": "input_required"}}` document). Pass the flag it names; never pipe answers into a prompt.
   **Exit codes:** `0` done (also `--help` and `--version`); `1` failed (an API error, or lint, audit, verify or validate findings); `2` a usage error or a question the run may not ask, nothing done; `3` held, something waits for a decision; `130` cancelled by the person (also "no" to a confirmation). `integrations apply`, `unified-mappings apply` and `integrations build` add their own codes. Older CLIs exit `1` on a usage error and `0` on a cancel.
   **Login without prompts.** `truto login --token <token>` skips all prompts and the browser. Without a terminal, plain `truto login` (CLI 1.0.48+) prints the sign-in URL and waits up to 5 minutes for a person to approve it. It saves to `default` (or the `-p` profile) and replaces an existing one without asking: pass `--profile-name <new>` to keep `default`. Older versions exit 1 and save nothing. `--manual` and `--no-browser` need a terminal.
6. **Self-documentation.** `truto context` prints a CLI reference as markdown. `truto context --full` adds the full command tree with all flags.
   **Set up an AI coding tool (CLI 1.0.54 and later).** `truto init` adds Truto's docs MCP server to the project's Claude Code (`.mcp.json`), Cursor (`.cursor/mcp.json`) and VS Code (`.vscode/mcp.json`) files, for the tools the project or terminal shows (`--client claude,cursor,vscode` to choose, `--dry-run -o json` to see the plan). `truto init --scope user --account <id>` also adds that integrated account's MCP server to your own user settings only, because its address holds a token; for VS Code it prints the steps instead. A second run changes nothing; `--replace` overwrites it and deletes the old entry's token only when this computer made it, so another computer's or teammate's token stays.
7. **Pagination.** List commands return 25 results by default; the next cursor is printed on stderr. It is opaque: send it back exactly as you received it, and don't read, check or build it. For all pages use `truto export`, and remember that every page is a billed call.
8. **Resource path in `export` and `diff`.** `crm/contacts` (with `/`) is a unified API; `tickets` (no `/`) is a proxy API. These two commands do not work on admin resources.
9. **Proxy 404 hint.** When `truto proxy` returns 404, the CLI re-runs capabilities and prints `Did you mean: <near-matches>?` or ``Run `truto capabilities <id> --type proxy` to list available resources.`` Follow the hint. It prints only with `-o table` or `-o csv`; with `-o json`, `ndjson` or `yaml`, stderr has only the `{"error": …}` envelope, so re-run without `-o` to see it. A missing method gets the same hint, for example `Method search is not implemented for contacts. Available: list, get, create, update, delete.`
10. **`truto accounts identify <id>`** answers "what is this account?" in one compact JSON: `integration_name`, `tenant_id`, `status` and a connection hint (subdomain, domain). It is faster than parsing `accounts get`.
11. **`--brief` and `--select` on `get`** cut the output. `truto accounts get <id> --brief -o json` returns the list-view columns. `truto accounts get <id> --select id,integration.name,status -o json` returns only the named fields. Both avoid the 100KB+ full dump.

## Key gotchas

- **`truto accounts list` filters** are server-side: `--tenant-id`, `--integration-name` (alias `--integration.name`), `--status` (`active` / `connecting` / `post_install_error` / `validation_error` / `needs_reauth`), `--features-super-query` (alias `--features.super_query`, values `apac` / `wnam`), `--created-at`, `--updated-at`. `-p` is not a substitute: it only swaps the token and API URL. Verify with `truto accounts list --help`. Examples:
  - `truto accounts list --integration-name hubspot --status active -o json`
  - `truto accounts list --integration-name front --created-at 2024-01-01T00:00:00Z -o json`
- **Command aliases** (all work interchangeably):
  - `accounts` (primary) = `integrated-accounts` = `integrated-account` = `account`
  - `environment-integrations` (primary) = `env-integrations` = `env-integration` = `environment-integration`
  - `notification-destinations` (primary) = `notifications` = `notification-destination`
  - `gates` (primary): the API path is `static-gate`
  - `docs` (primary): singular alias `documentation`
- **Optimistic locking.** `integrations update`, `unified-models update`, `unified-model-mappings update` and `env-unified-model-mappings update` need the current `version`. Read it with `get`, then pass `--lock-version <version>` (or `"version"` in the body). For integrations, see [Updating an integration](#updating-an-integration-version-publishing).
- **`environment_id` is implicit.** Your API token is scoped to one environment.
- **MCP tokens take the account ID as the first positional argument**, not `--account`. An MCP tool call is a billed call like any other.
- **`unified-mappings` (AI build) and `unified-model-mappings` (admin CRUD) are different tools.** `truto unified-mappings build/validate/apply` is the AI build flow: it writes JSONata mapping rows into a local `<integration>.<model>.mappings.json` and pushes them (see the **truto-unified-mappings** skill). `truto unified-model-mappings` is CRUD on those rows (API resource `unified-model-resource-method`). Build with the first; hand-edit single rows with the second.
- **Mapping command names.** `truto unified-model-mappings` and `truto env-unified-model-mappings` map to the API resources `unified-model-resource-method` and `environment-unified-model-resource-method`. Use the CLI names; the long forms appear only in raw HTTP debugging. The long spellings are also registered as aliases: `unified-model-resource-methods`, `environment-unified-models`, `environment-unified-model-resource-methods`.
- **`override-*` helpers are deep patches.** `truto environment-integrations override-auth`, `override-pagination`, `override-rate-limit` and `override-webhook` patch one key inside `override` and leave siblings alone. `show-override` inspects the current state. `--clear` nulls one key.
- **Rotating a secret is one command.** For "rotate my SharePoint secret", use `truto environment-integrations rotate-secret sharepoint`: with no `--secret` it sets the new client secret on every method that uses the team's own client id and keeps everything else (CLI 1.0.52 and later). From CLI 1.0.53, `--secret <name>` rotates any other secret the install holds (`jwt_private_key`, `aws_secret_access_key`, `aws_session_token`, `webhook_secret`, `webhook_password`, `env:<NAME>`), and `truto integrations rotate-secret` does the same in an owned integration's config. Never ask the person for the secret in chat. Run `--dry-run` yourself, then give them the command to run in their own terminal (hidden prompt), or to pipe the secret into `--secret-stdin` or read it with `--secret-file`. See [Admin Commands](references/admin-commands.md#rotate-a-secret-rotate-secret).
- **The server stores `override` as sent.** A raw `PATCH` with a partial `override` wipes omitted slots and `resources` keys. CLI 1.0.55 and later refuse such an `update` unless `--merge-override` (keeps the live slots and resources your body leaves out) or `--replace-override`; `--dry-run` shows the decision. The `override-*` helpers also fetch and merge one slot for you. See [Updating JSON columns](#updating-json-columns-the-server-stores-whole-cli-1055-and-later) and [Customizing Integrations §5](../truto/references/customizing-integrations.md#5-override-resources-full-override-required).
- **`truto jsonata eval` is offline and generic.** It evaluates any JSONata expression against a context JSON you supply (`--expression` / `--expression-file`, `--input` / `--context` / `--stdin`). It needs no API token and makes no calls. Prefer it over ad-hoc Node scripts.
- **`unified test-mapping` runs locally (`response_mapping` only).** It evaluates a JSONata `response_mapping` against a local sample raw body, with no call to the app (optionally it fetches the mapping from the platform). It still needs an API token, even with `--mapping` and `--input`. It cannot evaluate operator-style (object) mappings.

## References

| Reference                                        | Content                                                                                                                                                                                                                                                       |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Querying Data](references/querying-data.md)     | **Discovery-first walkthrough** — capabilities reference, response decode guide, copyable command templates per method, when to escalate to `accounts tools` for schemas, pagination, failure modes (proxy 404 hint, empty filters), `jq` recipes             |
| [Admin Commands](references/admin-commands.md)   | Full CRUD details for every platform resource — including `integrations init/validate`, `environment-integrations override-`\*, and the `unified-models` / `unified-model-mappings` / `env-unified-models` / `env-unified-model-mappings` customization group |
| [Data Plane](references/data-plane.md)           | Unified, proxy, custom, and batch API commands; `jsonata eval` for any local JSONata expression; `unified test-mapping` for `response_mapping` iteration                                                                                                      |
| [Power Features](references/power-features.md)   | Export, diff, interactive mode, logs, schema, open                                                                                                                                                                                                            |
| [Common Patterns](references/common-patterns.md) | Pagination, filtering, piping, stdin, profiles, scripting                                                                                                                                                                                                     |

## Companion: Truto API

To write integration code that calls the Truto API from the user's application — `fetch()` calls, webhook handlers, connection flows — use the **Truto** skill. This CLI skill is for admin setup and debugging in the terminal; the Truto skill is for code that ships in the user's product.
