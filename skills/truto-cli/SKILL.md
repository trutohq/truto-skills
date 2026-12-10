---
name: Truto CLI
description: Admin and debugging tool for the Truto platform. Use to set up integrations, manage accounts, explore resources, export data, and debug API calls from the terminal. Does not generate application code.
whenToUse: Terminal admin with the Truto CLI — list integrations, connect accounts, export data, debug API calls, run integration build loops locally.
---

# Truto CLI

Use this skill when running Truto commands in the terminal — setting up platform resources, exploring what an integration supports, debugging API calls, or doing one-time data exports. The CLI is an **admin and debugging tool**; nothing it does ends up in the user's codebase.

To write integration code that calls the Truto API from the user's application, use the **Truto** skill instead.

## What is the Truto CLI?

The Truto CLI is a terminal tool for administering [Truto](https://truto.one), integration infrastructure that connects SaaS products and AI agents to any app. It covers:

- **Setup and admin** — create and configure integrations, connect accounts, set up sync jobs, webhooks, and workflows
- **Exploration and debugging** — discover available resources, inspect data, test API calls with verbose output
- **One-time data tasks** — bulk export with auto-pagination, field-by-field diffing, log queries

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

No Truto account? Sign-up is free (work email, no card): the person runs `truto signup` (CLI 1.0.49+), or an agent follows https://truto.one/auth.md. Plans, billing and team verification: [Plans and Billing](../truto/references/plans-and-billing.md).

The CLI uses API tokens. Authenticate with:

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

CLI 1.0.50 and later also print `team_verified`, when the API sends it. It is false until a team admin adds a card in the dashboard (Settings > Billing) or support@truto.one verifies the team; until then end users see "Truto has not verified <team>" on the connect screen. The CLI cannot add the card: `/billing/*` answers `403` to an API token.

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
| **Auth**                        | `login`, `logout`, `whoami`, `profiles`                                                                                                                                                                                                                                                  | Authentication and profile management                                                                |
| **Discovery**                   | `capabilities`, `accounts tools`, `accounts identify`, `integrations tools`, `integrations unified-apis`                                                                                                                                                                                 | Find which resources/methods an account or integration exposes — **start here before any data call** |
| **Core Resources**              | `integrations` (incl. `init`, `validate`), `accounts` (aliases: `integrated-accounts`), `tenants` (incl. `create-bulk`), `environments`, `environment-integrations` (aliases: `env-integrations`; incl. `override-auth`, `override-pagination`, `override-rate-limit`, `override-webhook`, `show-override`), `api-tokens` | Platform entity management                                                                           |
| **Unified Model Customization** | `unified-models`, `unified-model-mappings`, `env-unified-models`, `env-unified-model-mappings`, `unified-mappings` (`build`/`validate`/`apply`)                                                                                                                                                | Base + per-environment unified model definitions and field mappings; AI-build mapping rows with `unified-mappings build` (see the **truto-unified-mappings** skill) |
| **Automation**                  | `sync-jobs`, `sync-job-runs`, `sync-job-run-states`, `sync-job-triggers`, `sync-job-templates`, `workflows`, `workflow-runs`                                                                                                                                                             | Data sync and workflow automation                                                                    |
| **Data Plane**                  | `unified` (incl. `test-mapping`), `proxy`, `custom`, `batch`                                                                                                                                                                                                                             | Access third-party data; iterate on JSONata mappings locally                                         |
| **Webhooks & Alerts**           | `webhooks`, `notification-destinations`                                                                                                                                                                                                                                                  | Event delivery and alerting                                                                          |
| **Platform**                    | `datastores`, `mcp-tokens`, `daemons`, `daemon-jobs`, `gates`, `docs`, `link-tokens`, `users`, `team`                                                                                                                                                                                    | Additional platform resources                                                                        |
| **Power Features**              | `jsonata` (incl. `eval`), `export`, `diff`, `open`, `interactive`, `logs`, `schema`, `files`                                                                                                                                                                                             | Local JSONata evaluation; bulk data, comparison, and utilities                                       |
| **Meta**                        | `upgrade`, `context`                                                                                                                                                                                                                                                                     | CLI management and LLM agent reference                                                               |

## Querying Data from Connected Accounts (Discovery-First)

**Read this whenever the user asks you to fetch, list, create, update, delete, or otherwise query data from a connected account.** LLMs hallucinate `unified`/`proxy`/`custom` calls when they guess resource names and methods. Don't guess — discover.

### The rule

Never call `truto unified`, `truto proxy`, or `truto custom` blind. **Always run `truto capabilities <target>` first** to learn which resources and methods this account actually exposes. Capabilities is the source of truth — every argument you pass to a data-plane command should be copied out of its response.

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

## Output Formats

| Format   | Best for                                                | Notes                                                                                                                                                                |
| -------- | ------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `table`  | Interactive humans only                                 | Default. **Silently truncates** IDs, URLs, and JSON/HTML bodies. Never use for scripting or LLM workflows.                                                           |
| `json`   | One-shot to a file or in-memory `jq`                    | Pretty-printed, single document. **Truncates mid-token if the consumer (`head`/`less`) closes the pipe early** — redirect to a file before processing large results. |
| `ndjson` | Streaming, `head`/`tail`/`grep`/`jq -c`, log processing | One JSON object per line — safe to truncate at any newline. Ideal for `export` and any LLM-driven pipe.                                                              |
| `csv`    | Spreadsheets, data analysis                             | Auto-detects columns. Streams page-by-page for `export`.                                                                                                             |
| `yaml`   | Config files, human-readable                            | Uses yaml library. Buffered.                                                                                                                                         |

When `-o` is set to `json`, `yaml`, `csv`, or `ndjson`, decorative messages are suppressed — only structured data reaches stdout.

**LLM rule of thumb:** default to `-o ndjson` for anything you'll pipe; default to `-o json > /tmp/out.json` for anything you'll `jq` over more than once.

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

## LLM Agent Tips

1. **For any LLM-driven workflow, always pass `-o json` or `-o ndjson` — `table` is for humans only and silently truncates IDs, URLs, and JSON/HTML bodies.** Prefer `ndjson` when piping to `head`, `tail`, `less`, `grep`, `jq -c`, etc. — `json` is buffered and gets truncated mid-token by SIGPIPE, causing `jq: parse error`. For larger results, redirect to a file first: `truto … -o json > /tmp/out.json && jq … /tmp/out.json`. See the gotcha below.
2. **Always run `truto capabilities <account-id> -o json` before any data-plane call.** It tells you which `proxy` resources/methods and which `unified` model/resource/methods are available for that account. Never guess them. See [Querying Data from Connected Accounts](#querying-data-from-connected-accounts-discovery-first) above and [references/querying-data.md](references/querying-data.md). Reach for `truto accounts tools <id>` only when you need the full `query_schema`/`body_schema` for a specific method.
3. **Resource ID is positional, not a flag.** For `get`/`update`/`delete` on `truto unified` and `truto proxy`, the resource ID is the second positional argument — there is no `-d` / `--id` flag. Correct: `truto proxy contacts crd_xxx -a $ACCOUNT -m get`. Wrong: `truto proxy contacts -a $ACCOUNT -m get -d crd_xxx` (returns `error: unknown option '-d'`). Same convention for unified: `truto unified crm contacts crd_xxx -m get -a $ACCOUNT`.
4. **Use `-v` (verbose)** to debug failures — shows raw HTTP request/response on stderr.
5. **Non-interactive login:** `truto login --token <token>` skips all prompts and the browser. Without a terminal, plain `truto login` (CLI 1.0.48+) prints the sign-in URL and waits up to 5 minutes for a person to approve it in a browser. It saves to `default` (or the `-p` profile) and replaces an existing one without asking: pass `--profile-name <new>` to avoid replacing `default`. Older versions exit 1 and save nothing. `--manual` and `--no-browser` still need a terminal.
6. **Use `truto context`** to get a full CLI reference as markdown, or `truto context --full` for the complete command tree with all flags.
7. **Pagination:** List commands return 25 results by default. Use `truto export` for exhaustive data.
8. **Resource path convention:** In `export`/`diff`, `crm/contacts` (with `/`) = unified API, `tickets` (no `/`) = proxy API.
9. **Read the proxy 404 hint.** When `truto proxy` returns 404, the CLI auto-runs capabilities and prints either `Did you mean: <near-matches>?` or `Run \`truto capabilities --type proxy to list available resources.` — follow that hint instead of switching to a different approach. The hint prints only with `-o table` or `-o csv`; with `-o json`, `ndjson`, or `yaml` stderr gets only the `{"error": …}` envelope, so re-run without `-o` to see it.
10. **Use `truto accounts identify <id>`** to quickly answer "what is this account?" — returns `integration_name`, `tenant_id`, `status`, and a connection hint (subdomain, domain, etc.) in a single compact JSON response. Much faster than parsing the full `accounts get` output.
11. **Use `--brief` or `--select` on `get`** to cut down output. `truto accounts get <id> --brief -o json` returns only the list-view columns. `truto accounts get <id> --select id,integration.name,status -o json` returns only the named fields. Both avoid the full 100KB+ JSON dump.
12. **Command name aliases:** `truto integrated-accounts` and `truto env-integrations` work as aliases. The canonical names are `accounts` and `environment-integrations`, but the aliases exist so you don't need to remember which got abbreviated.

## Key Gotchas

- **Resource ID is positional on `unified` / `proxy**`— for`-m get|update|delete`, the ID is the second positional argument, **not** a flag. There is no `-d`or`--id` flag.
  - Correct: `truto proxy conversations cnv_1mknzqn4 -a $ACCOUNT -m get`
  - Wrong: `truto proxy conversations -a $ACCOUNT -m get -d cnv_1mknzqn4` → `error: unknown option '-d'`
  - Same shape for unified: `truto unified crm contacts <id> -m get -a $ACCOUNT`. The full list-style CRUD is in [references/querying-data.md → Worked examples per method](references/querying-data.md#worked-examples-per-method).
- `**-o json` + `head`/`less`/early-close consumers ⇒ truncated JSON ⇒ `jq: parse error`.\*\* When the consumer closes the pipe early, the CLI's pretty-printed JSON is cut mid-token. Two safe patterns:
  - Streaming consumers: use `-o ndjson` and pipe to `head`, `jq -c`, `grep`, etc. — one JSON object per line, safe to truncate.
  - Anything that might be larger than a screen: redirect to a file first, then process. `truto … -o json > /tmp/out.json && jq … /tmp/out.json`.
  - The default `-o table` also truncates values silently — never rely on it for IDs, URLs, or anything you'll feed back into another command.
- **`truto accounts list` server-side filters** — `--tenant-id`, `--integration-name` (alias `--integration.name`), `--status` (`active` / `connecting` / `post_install_error` / `validation_error` / `needs_reauth`), `--features-super-query` (alias `--features.super_query`, values `apac` / `wnam`), `--created-at`, `--updated-at`. Setting `--profile` is **not** a substitute — it only swaps token + API URL; you still need the filter flag to scope by integration. Verify with `truto accounts list --help`. Examples:
  - `truto accounts list --integration-name hubspot --status active -o json`
  - `truto accounts list --integration-name front --created-at 2024-01-01T00:00:00Z -o json`
- **Command name aliases** — Several CLI commands have shorter names than their API/docs counterparts. All aliases work interchangeably:
  - `accounts` (primary) = `integrated-accounts` = `integrated-account` = `account`
  - `environment-integrations` (primary) = `env-integrations` = `env-integration` = `environment-integration`
  - `notification-destinations` (primary) = `notifications` = `notification-destination`
  - `gates` (primary) — API path is `static-gate`
  - `docs` (primary) — singular alias `documentation`
- **Optimistic locking** — `integrations update`, `unified-models update`, `unified-model-mappings update`, and `env-unified-model-mappings update` all require the current `version`. Read it with `get` first and pass `--lock-version <version>` (or `"version"` in the body). For integrations, see [Updating an integration](#updating-an-integration-version-publishing).
- `**environment_id` is implicit\*\* — your API token is scoped to one environment.
- **MCP tokens use positional args** — `mcp-tokens` takes account ID as first positional argument, not `--account`.
- **`unified-mappings` (AI build) vs `unified-model-mappings` (admin CRUD)** — confusingly close names, different tools. `truto unified-mappings build/validate/apply` is the **AI build flow** that generates JSONata mapping rows into a local `<integration>.<model>.mappings.json` and pushes them (see the **truto-unified-mappings** skill). `truto unified-model-mappings` is the **admin CRUD** command for those rows (`unified-model-resource-method`). Build with the former; hand-edit individual rows with the latter.
- `**-mappings` is the verb-friendly alias** — `truto unified-model-mappings` and `truto env-unified-model-mappings` map to the API resources `unified-model-resource-method` and `environment-unified-model-resource-method` respectively. Use the CLI names; the long forms only appear in raw HTTP debugging. **Hallucinated spellings still work:\*\* `unified-model-resource-methods`, `environment-unified-models`, and `environment-unified-model-resource-methods` are registered aliases.
- `**override-*` helpers are deep patches\*\* — `truto environment-integrations override-auth/override-pagination/override-rate-limit/override-webhook` patch the relevant key inside `override` and leave siblings alone. Use `show-override` to inspect the current state, and pass `--clear` to null out a single key.
- **`override` is a full replace on API and CLI `update`** — `PATCH` / `update -b '{"override":...}'` replace the stored `override` column wholesale. Always send the complete object (existing keys + changes). A partial body wipes omitted slots and `resources` keys. Only the `override-*` helpers fetch+merge for you. For `resources`: `show-override` → merge locally → `update` with the full override. See [Customizing Integrations §5](../truto/references/customizing-integrations.md#5-override-resources-full-override-required).
- **`truto jsonata eval` is offline and generic** — evaluates any JSONata expression against a context JSON you supply (`--expression` / `--expression-file`, `--input` / `--context` / `--stdin`). No API token. Prefer this over ad-hoc Node scripts for JSONata checks.
- **`unified test-mapping` runs locally (`response_mapping` only)** — evaluates a JSONata `response_mapping` against a local sample raw body (no third-party HTTP call), optionally fetched from the platform. It still needs an API token, even with `--mapping` and `--input`. It cannot evaluate operator-style (object) mappings yet.
- **Proxy 404s come with a "Did you mean…?" hint** — when `truto proxy` 404s, the CLI silently re-runs capabilities and either suggests near-matches (e.g. `Did you mean: contacts, companies?`) or points you at `truto capabilities <id> --type proxy`. The hint replaces guessing — read it instead of trying random resource names. Methods get the same treatment: `truto proxy contacts -m search` on an account that doesn't expose `search` yields `Method \`search is not implemented for contacts. Available: list, get, create, update, delete.` The hint prints only with `-o table` or `-o csv`; with `-o json`, `ndjson`, or `yaml` stderr gets only the `{"error": …}` envelope, so re-run without `-o` to see it.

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
