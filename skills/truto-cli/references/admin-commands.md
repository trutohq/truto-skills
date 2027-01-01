# Admin Resource Commands

All admin commands follow the pattern `truto <resource> <operation> [args] [options]`. Most support the standard CRUD operations: `list`, `get`, `create`, `update`, `delete`.

Admin commands call Truto's own API, not the customer's app, so they are not billed API calls. They are rate limited: 100 requests/1 s and 500/10 s per API token. On a 429, wait `Retry-After` seconds. Plan gates are noted per resource below; plans and limit errors are in [Plans and Billing](../../truto/references/plans-and-billing.md). A 402 `add_on_required` means the resource needs the Pro add-on: tell the person, do not retry.

## Shared CRUD Flags

These flags are available across all resource commands:


| Flag                     | Operation          | Description                                                 |
| ------------------------ | ------------------ | ----------------------------------------------------------- |
| `--limit <n>`            | `list`             | Results per page (default: 25)                              |
| `--next-cursor <cursor>` | `list`             | Paginate to next page                                       |
| `--stdin`                | `create`, `update` | Read body from stdin (JSON array or NDJSON)                 |
| `-b, --body <json>`      | `create`, `update` | Inline JSON request body: one JSON object (anything else exits 1, nothing sent, the text never quoted) |
| `-i, --interactive`      | `update`           | Pre-fill fields from current record for interactive editing |
| `-f, --force`            | `delete`           | Skip confirmation prompt                                    |


---

## Core Resources

### Integrations (`truto integrations`)

Integration definitions: the connectors (1,500+ in the catalog). Create one only when the app is missing from the catalog. To build one from API docs, use `truto integrations build` (free on every plan; see the **truto-integrations-build** skill). To request one, Truto builds it in 48 hours. **Full CRUD.**

```bash
truto integrations list
truto integrations list --name slack
truto integrations get <id>
truto integrations create -b '{"name":"slack","config":{"label":"Slack","auth_type":"oauth2"}}'
truto integrations get <id> --select version                       # the current version
truto integrations update <id> --lock-version <version> -b '{"category":"crm"}'
truto integrations update <id> --lock-version <version> --merge-config -b '{"config":{...}}'
truto integrations update <id> --lock-version <version> --publish -b '{"sharing":"allow","is_beta":false}'
truto integrations delete <id>
```

**Filters:** `--name`

**Create fields:** `name` (required), `config` (JSON, required), `category`

**Update fields:** `category`, `config` (JSON), `version` (required — optimistic locking; `--lock-version <version>`). Read the current version right before the update. CLI 1.0.45 and later refuse a body with no version (exit 1, nothing sent); an older CLI sends it and gets `400 Version mismatch`, as does a version that is not the live one. See [Updating an integration](../SKILL.md#updating-an-integration-version-publishing) for each error and the next step.

`sharing` and `is_beta` need `--publish` (and the version, like any update): a body that would change either from its live value is refused (exit 1, nothing sent) unless `--publish` is given; sending back the value already live needs nothing. With several `--stdin` records (each sent to the same `<id>`), each is checked just before its own PATCH: a record refused after earlier ones were sent stops the run with exit 2 and names how many were sent.

**Extra commands:**

```bash
# List available tools/methods for an integration
truto integrations tools <id>

# List unified APIs mapped to an integration
truto integrations unified-apis <id>

# Interactively scaffold a starter integration.config and create the integration
truto integrations init                               # full interactive flow
truto integrations init acme-crm \
  --label "Acme CRM" --category crm \
  --auth oauth2 --base-url https://api.acme.com/v1 \
  --resources contacts,deals --webhook              # non-interactive when all flags supplied
truto integrations init --print                       # write JSON to stdout, do not create
truto integrations init --out integration.json        # write JSON to a file, do not create

# Best-effort client-side validation of an integration config
truto integrations validate <id>                      # validate the stored config
truto integrations validate --file integration.json   # validate a local file
cat integration.json | truto integrations validate --stdin
```

`init` supports auth formats `api_key`, `oauth2`, `oauth2_client_credentials`, `basic`, `keka_oauth`, `oauth`. The scaffold seeds `credentials`, `authorization`, a starter `resources` block (CRUD method skeletons per resource you list), and an optional `webhook` block. `validate` checks the config against the `IntegrationConfig` schema from the OpenAPI spec, plus local checks for `label`, `credentials`, and the `base_url` path prefix — server-side validation still happens at create/update time.

For the full `integration.config` schema, all five credential formats (`api_key`, `oauth2`, `oauth2_client_credentials`, `oauth`, `keka_oauth`), and an end-to-end Acme CRM worked example that uses `init → validate → create`, see the [Authoring Integrations](../../truto/references/authoring-integrations.md) reference in the `truto` skill.

For artifact-based integration/mapping work, optional prepared execution and explicit restores with `integrations update --body-file` / `docs update --body-file`, see [the artifact workflow](integration-workflow.md). Secret-preservation holds apply to ordinary updates and restores too.

### Integrated Accounts (`truto accounts`)

Live customer connections to integrations (also called connections). **Full CRUD.** A connection is free; Free allows up to 25 active connections (402 `free_plan_connection_limit` above that after a 7-day grace, or at 25 already on a Free team that isn't verified, checked when the end user finishes connecting or on `POST /integrated-account`: delete one with `truto accounts delete <id>`, or the person adds a card). Customers normally connect through the Connect UI (`link-tokens`), not `accounts create`.

> The CLI command is `accounts` for brevity. `integrated-accounts`, `integrated-account`, and `account` all work as aliases.

```bash
truto accounts list
truto accounts list --tenant-id <tid>
truto accounts list --integration-name hubspot                       # filter by integration slug
truto accounts list --status needs_reauth                            # filter by lifecycle status
truto accounts list --integration-name front --status active         # combine filters
truto accounts list --features-super-query wnam                      # SuperQuery accounts in a region
truto accounts list --created-at 2024-01-01T00:00:00Z                # ISO 8601 timestamp filters
truto accounts get <id>
truto accounts create -b '{"environment_integration_id":"...","tenant_id":"...","context":{...},"authentication_method":"oauth2","region":"wnam"}'
truto accounts update <id> --status active                          # resume a needs_reauth account once the problem is fixed at the provider
truto accounts update <id> -b '{"context":{...},"authentication_method":"api_key"}' --replace-context   # the whole context, secrets included
truto accounts delete <id>
```

**JSON columns (CLI 1.0.55 and later):** the server stores `context`, `integration_override` and `unified_model_override` exactly as sent. The read leaves out the stored secrets in `context` (API keys, passwords, `environment_variables`, ...), and a `context` update deletes every one it leaves out; only `oauth` is kept. So every `context` update needs `--replace-context` with the whole context, secrets included; there is no `--merge-context`. The two override columns take `--merge-integration-override` / `--merge-unified-model-override` (keep the live top-level keys your body leaves out) or the `--replace-` form. `--dry-run` shows the decision and sends nothing. See [Updating JSON columns](../SKILL.md#updating-json-columns-the-server-stores-whole-cli-1055-and-later).

**Filters exposed by the CLI** (mapped 1:1 to [the API docs](https://truto.one/docs/api-reference/admin/integrated-accounts/list.md)):


| Flag                              | API param              | Notes                                                                                                       |
| --------------------------------- | ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| `--tenant-id <tid>`               | `tenant_id`            | Filter by [tenant](../../truto/references/core-resources.md#tenants) id.                                       |
| `--integration-name <slug>`       | `integration.name`     | Integration slug, e.g. `hubspot`, `salesforce`, `front`. Also accepts the dotted form `--integration.name`. |
| `--status <state>`                | `status`               | One of `active`, `connecting`, `post_install_error`, `validation_error`, `needs_reauth`.                    |
| `--features-super-query <region>` | `features.super_query` | SuperQuery region: `apac` or `wnam`. Also accepts `--features.super_query`.                                 |
| `--created-at <ts>`               | `created_at`           | ISO 8601 timestamp.                                                                                         |
| `--updated-at <ts>`               | `updated_at`           | ISO 8601 timestamp.                                                                                         |


> **Heads up:** Setting `--profile` does **not** scope the listing by integration — profile only chooses the API token + URL. To narrow by integration you must pass `--integration-name`.

For broader `jq` shaping recipes (group-by, fall-back labels, manual pagination loops), see [Querying Data → `jq` recipes for finding the right account](querying-data.md#jq-recipes-for-finding-the-right-account).

**Create fields:** `environment_integration_id` (required), `tenant_id` (required), `context` (JSON, required), `authentication_method` (required — `oauth2`, `api_key`, `basic`, etc.), `region` (default: `wnam`)

**Update fields:** `tenant_id`, `status` (only `needs_reauth` to `active`; any other change is a `400` `integrated_account_status_transition`, and sending the current status changes nothing), `context` (JSON), `authentication_method`

**Extra commands:**

```bash
# Quick summary — "what is this account?" in one call
truto accounts identify <id> -o json
# Returns: id, tenant_id, integration_name, integration_label, status,
#          authentication_method, created_at, plus connection
#          hint fields (subdomain, domain, site_url, etc.) when present.

# Compact get — only list-view columns
truto accounts get <id> --brief -o json

# Pick specific fields
truto accounts get <id> --select id,integration.name,status,tenant_id -o json

# Refresh OAuth credentials
truto accounts refresh-credentials <id>

# Mint a short-lived (15 min) token scoped to one account
truto accounts create-token <id>
truto accounts create-token <id> -o json

# List available tools/methods with full JSON Schemas for one account (use `truto capabilities` first)
truto accounts tools <id>
truto accounts tools <id> --methods list,get --tags contacts,deals
```

**`get` output control:**

| Flag | Effect |
|---|---|
| `--brief` | Return only the summary fields shown by `list` (client-side projection) |
| `--select <fields>` | Return only the named fields (comma-separated, dotted paths supported) |

These flags are available on `get` for **all** resource commands, not just `accounts`.

### Tenants (`truto tenants`)

External identities that own integrated accounts. One tenant, many connected accounts. **Full CRUD, plus bulk create.**

> The CLI command is `tenants` (plural). The singular `tenant` is registered as an alias by `createResourceCommand`. API path is `/tenant`.

```bash
truto tenants list
truto tenants list --name acme
truto tenants get <id>
truto tenants create -b '{"id":"acme-corp","name":"Acme Corp","metadata":{"tier":"gold"}}'
truto tenants update <id> -b '{"name":"Acme Corp","metadata":{"tier":"platinum"}}' --merge-metadata   # keeps the other metadata keys
truto tenants update <id> -b '{"metadata":{"tier":"gold"}}' --replace-metadata                      # drops the other metadata keys
truto tenants delete <id>
```

**Filters:** `--id`, `--name`

**Create fields:** `id` (required — free-form, up to 255 chars; `/`, spaces, and non-ASCII are allowed; not `.` or `..`; no leading or trailing whitespace; immutable), `name` (optional; defaults to `id`), `metadata` (optional JSON object)

**Update fields:** `name`, `metadata` (`PATCH` replaces the whole metadata object; merge client-side for partial updates)

**Extra commands:**

```bash
# Bulk create/upsert up to 1000 tenants in a single request (POST /tenant/bulk)
truto tenants create-bulk -b '[{"id":"acme"},{"id":"globex"}]'
truto tenants create-bulk --mode upsert -b '[{"id":"acme","name":"Acme Corp"}]'
cat tenants.ndjson | truto tenants create-bulk --stdin
```

`create-bulk` accepts `--mode insert` (default) or `--mode upsert`. Insert uses `ON CONFLICT DO NOTHING` — existing ids come back in `skipped`. Upsert updates `name`/`metadata` on conflict and returns them in `updated`. Each row may only include `id`, `name`, and `metadata`. The client-side cap (1000) matches the server-side limit.
> **Delete guard:** `truto tenants delete <id>` returns `409 Conflict` if the tenant still has any connected integrated accounts. List them with `truto accounts list --tenant-id <id>` and delete them first — or use `POST /integrated-account/bulk-delete` with `{"tenant_id":"<id>"}` (capped at 1000 accounts per request; repeat until `matched_count < 1000`).

> **Auto-materialization:** Tenants are auto-created when an integrated account is created with a `tenant_id` matching the allowed pattern (after a successful connect, or via direct `POST /integrated-account`). Minting a link token alone does not materialize the tenant. Explicit `truto tenants create` is preferred when you want to attach `metadata` before the customer connects.

**Related endpoint** — bulk delete integrated accounts (no dedicated CLI subcommand; call the API directly):

```bash
# Delete every account for a tenant (capped at 1000 per request; repeat until matched_count < 1000)
curl -X POST https://api.truto.one/integrated-account/bulk-delete \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" -H 'Content-Type: application/json' \
  -d '{"tenant_id":"acme-corp"}'

# Or delete a specific list of account UUIDs (max 99 per request)
curl -X POST https://api.truto.one/integrated-account/bulk-delete \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" -H 'Content-Type: application/json' \
  -d '{"ids":["79a39d69-e27e-49cb-b9a9-79f5eea7aa26","0c74a4ad-7b8e-4f3a-9c1d-2e4f5a6b7c8d"]}'
```

Exactly one of `tenant_id` or `ids` must be supplied. `tenant_id` deletes up to 1000 accounts per call; `ids` accepts up to 99 UUIDs per call. Returns `{ matched_count, deleted_count }`.

### Environments (`truto environments`)

Isolated scopes within a team (Free and Pay as you go: 3 environments, more on request with Pro, Enterprise: unlimited). **List, get, update only** (create/delete requires dashboard).

```bash
truto environments list
truto environments get <id>
truto environments update <id> -b '{"name":"Production"}'
truto environments update <id> -b '{"sync_job_hold_runs":3}'     # hold the saved time after a run that missed records
truto environments update <id> -b '{"sync_job_hold_runs":null}' -o json  # turn it off; -o json shows null
```

`sync_job_hold_runs` (1 to 100, or `null`) reaches every version 4 sync job in the environment. Read [Hold the saved time](../../truto/references/sync-jobs.md#hold-the-saved-time-when-a-run-misses-records) before you set it. Use `-b`: the flag `--sync-job-hold-runs` is not in CLI 1.0.58.

Your API token is scoped to one environment — you never need to pass `environment_id`.

### Environment Integrations (`truto environment-integrations`)

Install and configure integrations per environment. **Full CRUD plus `override-`* helpers.** Aliases: `env-integrations`, `env-integration`.

```bash
truto environment-integrations list --integration_id <id>
truto environment-integrations get <id>
truto environment-integrations create -b '{"integration_id":"...","override":{...}}'
truto environment-integrations update <id> -b '{"is_enabled":false,"show_in_catalog":true}'
truto environment-integrations delete <id>
```

**Filters:** `--integration_id`

**Update fields:** `is_enabled` (boolean), `show_in_catalog` (boolean), `override` (JSON), `link_ui_config` (JSON). The server stores `override` and `link_ui_config` as sent.

**Override helpers** — all four `override-`* commands fetch the current override, patch a single key, and PATCH the **complete** override object back (the API replaces `override` wholesale). Each accepts `--body <json>` / `--stdin` for the full block, or convenience flags + `--config` for the common shape, plus `--clear` to null the key out.

**The server stores `override` as sent** — a raw `PATCH` with a partial override wipes every slot and resource it leaves out. CLI 1.0.55 and later read the live override first and refuse (exit 1, nothing sent) an `update` that would drop part of it, unless you say what you mean: `--merge-override` keeps the live slots and the live `resources` entries your body leaves out (each resource you send replaces that resource whole), `--replace-override` sends the override as given. Clearing it with `{"override":{}}` needs `--replace-override`. `--dry-run` prints the decision and sends nothing. See [Customizing Integrations §5](../../truto/references/customizing-integrations.md#5-override-resources-full-override-required).

```bash
# Refused by CLI 1.0.55+ (an older CLI sends it and wipes every override key / resource not listed)
truto environment-integrations update <id> -b '{"override":{"resources":{"only_new":{...}}}}'

# Check, then add the resource and keep everything else
truto environment-integrations update <id> -b '{"override":{"resources":{"only_new":{...}}}}' --merge-override --dry-run
truto environment-integrations update <id> -b '{"override":{"resources":{"only_new":{...}}}}' --merge-override

# Older CLI or raw HTTP: full override from show-override + your additions
truto environment-integrations show-override <id> -o json > /tmp/override.backup.json
# ... merge locally, then:
truto environment-integrations update <id> -b '{"override":{...full object...}}'
```

```bash
truto environment-integrations show-override <id>     # inspect current override block

# Authorization override (bearer / header / basic)
truto environment-integrations override-auth <id> \
  --format header \
  --config '{"header_name":"X-Api-Key","header_value":"{{credentials.api_key}}"}'
truto environment-integrations override-auth <id> --format bearer
truto environment-integrations override-auth <id> --clear

# Pagination override (page / cursor / link_header / offset / range / dynamic)
truto environment-integrations override-pagination <id> \
  --format cursor \
  --config '{"cursor_path":"meta.next","limit_param":"page_size"}'
truto environment-integrations override-pagination <id> --clear

# Rate-limit override (each value is a JSONata expression evaluated against { headers, status })
truto environment-integrations override-rate-limit <id> \
  --is-rate-limited 'status = 429' \
  --retry-after-header '$number(headers.`retry-after`)'

# Webhook override (signature verification)
truto environment-integrations override-webhook <id> \
  --signature-verification '{"format":"hmac","config":{"algorithm":"sha256","parts":["$body"],"secret":"{{context.webhook_secret}}","compare_with":"$header.x-signature"}}'
```

`--handle-verification` and `--payload-transform` take JSONata evaluated against the inbound payload (`body`, `raw_body`, `headers`, `query_params`, `context`). `payload_transform` runs first and its result replaces that payload. `handle_verification` must return an object whose `type` is `verify`, `payload`, or `meta`. On a `POST`, `null` or nothing fails the request, and an object with no `type` (or another one) is acknowledged without being processed on the per-account webhook URL but signature-checked and processed on the installed-integration URL. It also runs on a vendor's `GET` check of the URL (Meta's `hub.challenge`): only a `verify` answer is sent back, and a `GET` can't change the account.

#### Rotate a secret (`rotate-secret`)

Use it for "rotate my SharePoint secret" and similar requests. It finds the install by integration name in the signed-in environment and changes one secret, keeping the rest of the override, client ids included. With no `--secret` (CLI 1.0.52 and later) it rotates the client secret: it sets the new secret on every credential method whose client id is the team's own (`oauth2`, `oauth`, `keka_oauth`, `oauth2_client_credentials`, or a legacy single credential). Connected accounts use the new secret from their next token refresh; they don't reconnect.

From CLI 1.0.53, `--secret <name>` picks any secret the install holds. Truto lists the names (never the values), so a kind added later works with no CLI update:

| `--secret` | What it sets | Notes |
| --- | --- | --- |
| `client_secret` | `credentials.<method>.config.client.secret` | The default. `--client-id` sets a new client id with it |
| `jwt_private_key` | `credentials.<method>.config.signing.key` | Several lines: `--secret-file` or `--secret-stdin`. `--signing-id` sets a new key id with it |
| `aws_secret_access_key` | `credentials.<method>.config.signing.secret_access_key` | Needs `--access-key-id`: AWS issues them as a pair |
| `aws_session_token` | `credentials.<method>.config.signing.session_token` | With a new `--access-key-id`, rotate `aws_secret_access_key` first: the command refuses, because Truto would clear the stored secret access key |
| `webhook_secret`, `webhook_password` | `webhook.signature_verification.config.secret` / `.password` | |
| `env:<NAME>` | the secret environment variable `<NAME>` | |

```bash
truto environment-integrations rotate-secret sharepoint --dry-run     # what would change; asks for nothing
truto environment-integrations rotate-secret sharepoint               # client secret, hidden prompt
pbpaste | truto environment-integrations rotate-secret sharepoint --secret-stdin
truto environment-integrations rotate-secret sharepoint --method oauth2   # one method only
truto environment-integrations rotate-secret sharepoint --environment-integration-id <id>
truto environment-integrations rotate-secret acme --secret webhook_secret
truto environment-integrations rotate-secret acme --secret jwt_private_key --secret-file key.pem
truto environment-integrations rotate-secret acme --secret aws_secret_access_key --access-key-id <id>
truto integrations rotate-secret acme --secret client_secret          # an integration your team owns
```

- **Never take the secret in chat.** Run `--dry-run` yourself to confirm the install and the fields it would change. Then give the person the exact command to run in their own terminal (it asks with hidden input), or to pipe the secret from a file or the clipboard into `--secret-stdin`, or to read it with `--secret-file <path>`. A secret pasted into chat stays in your transcript.
- The secret is never an argument: `--secret` takes a field name, a value there is refused without being echoed, and the command never prints the secret, also with `--verbose` or `-o json`.
- With no `--secret` and no own OAuth app, the command asks which secret to rotate; with no terminal it refuses and lists the secret fields that are set (name, method, paired id; never a value). Pass one with `--secret`.
- A method whose client id or access key id is a placeholder (`{{client_id}}`), empty or `dummy` is skipped and listed. With no method left, rotating the client secret refuses ("no OAuth app of your own"): set an own app first.
- Methods with different client ids are different apps: the command refuses until `--method <name>` picks one.
- A new client id or access key id belongs to a new app, so Truto drops that app's other secrets you leave out. The command warns and names them; rotate each one next.
- More than one install of the name (a `truto login` profile can see several environments) is refused with each id and its environment; pick one with `--environment-integration-id`.
- No secret may start or end with a space. A client, AWS or webhook secret must be printable ASCII. A JWT private key may also have line breaks, and it can't be typed at the prompt. A secret environment variable may hold any character but a control character. The mask `********` is always refused, because sent back it keeps the old secret.
- An older Truto server can't list secret fields: there the command rotates the client secret only, as CLI 1.0.52 did, and refuses every other name.
- `truto integrations rotate-secret` changes the base config of an integration your team owns. Installs that set their own value keep it.
- Tell the person to keep the old secret active at the provider for about 10 minutes, then delete it.

For end-to-end workflows (when to override what, JSONata scope per surface, debugging tips), see the [Customizing Integrations](../../truto/references/customizing-integrations.md) reference in the `truto` skill.

### API Tokens (`truto api-tokens`)

Environment-scoped Bearer credentials. **List and get only** (create/delete via dashboard). Each token is rate limited to 100 requests/1 s and 500/10 s.

```bash
truto api-tokens list
truto api-tokens list --name ci-token
truto api-tokens get <id>
```

**Filters:** `--name`

---

## Automation

### Sync Jobs (`truto sync-jobs`)

Declarative data-sync pipeline definitions. **Full CRUD.** Sync jobs work on every plan. Each request a run sends to the app that gets a 2xx is a billed API call, and every page counts, so a run over a large resource can use a lot of the 25,000 monthly Free calls. A plan can cap daily sync runs (429 `plan_daily_limit`: wait for the next UTC day) and concurrent runs (429 `plan_concurrent_sync_runs`: wait for running syncs to end). Writing synced data to your own datastore needs the Pro add-on.

```bash
truto sync-jobs list
truto sync-jobs list --integration_name hubspot
truto sync-jobs get <id>
truto sync-jobs create -b '{"label":"Sync Contacts","integration_name":"hubspot","resources":[...],"default_runtime_version":4}'
truto sync-jobs update <id> -b '{"label":"Updated Label"}'
truto sync-jobs delete <id>
```

`resources` is a list the server stores as sent: an `update` whose `resources` drops a step is refused (CLI 1.0.55 and later) unless `--replace-resources`; a list has no merge, so send the whole list. `args_schema` takes `--merge-args-schema` or `--replace-args-schema`. The same holds for sync job templates.

**Filters:** `--integration_name`

**Create fields:** `label` (required), `integration_name` (required), `resources` (JSON list), `default_runtime_version` (number). Always send `4`: without it the job gets a legacy version.

### Sync Job Runs (`truto sync-job-runs`)

Pipeline execution records. **List, get, create, delete** (no update). `create` starts a run and spends calls.

```bash
truto sync-job-runs list --sync_job_id <id>
truto sync-job-runs list --integrated_account_id <id>
truto sync-job-runs get <id>
truto sync-job-runs create -b '{"sync_job_id":"...","integrated_account_id":"..."}'
truto sync-job-runs delete <id>
```

**Filters:** `--sync_job_id`, `--integrated_account_id`. Version 4 runs are not found by `--integrated_account_id`: filter those by `--sync_job_id`. The list is not in time order. A run that says `completed` can have missed records: see [Check that a run held](../../truto/references/sync-jobs.md#check-that-a-run-held).

Both `sync_job_id` and `integrated_account_id` are required when creating a run.

### Sync Job Run States (`truto sync-job-run-states`)

Key-value checkpoint data for incremental sync jobs, namespaced by `state_key` from the sync job definition:

```bash
truto sync-job-run-states list --state-key <state_key>
truto sync-job-run-states get <entry-key> --state-key <state_key>
truto sync-job-run-states create --state-key <state_key> --key cursor --value "..."
truto sync-job-run-states update <entry-key> --state-key <state_key> --value "..."
truto sync-job-run-states delete <entry-key> --state-key <state_key> -f
```

### Sync Job Triggers (`truto sync-job-triggers`)

Cron-based triggers for sync jobs. **Full CRUD.** API path: `sync-job-cron-trigger`.

```bash
truto sync-job-triggers list --integrated_account_id <id>
truto sync-job-triggers get <id>
truto sync-job-triggers create -b '{"sync_job_id":"...","cron_expression":"0 */6 * * *"}'
truto sync-job-triggers update <id> -b '{"cron_expression":"0 0 * * *"}'
truto sync-job-triggers update <id> -b '{"args":{...}}' --merge-args   # keeps the other live args
truto sync-job-triggers schedule <id>   # manually trigger
truto sync-job-triggers delete <id>
```

**Filters:** `--integrated_account_id`

**Create fields:** `sync_job_id` (required), `cron_expression` (required)

### Sync Job Templates (`truto sync-job-templates`)

Reusable pipeline blueprints. **Full CRUD.**

```bash
truto sync-job-templates list
truto sync-job-templates get <id>
truto sync-job-templates create -b '{"label":"CRM Sync","resources":[...],"default_runtime_version":4,"integration_name":"hubspot"}'
truto sync-job-templates update <id> -b '{"label":"Updated Template"}'
truto sync-job-templates delete <id>
```

**Create fields:** `label` (required), `resources` (JSON, required), `default_runtime_version` (required), `integration_name`, `description`

### Workflows (`truto workflows`)

Event-triggered automation with conditional steps. **Full CRUD.**

```bash
truto workflows list
truto workflows get <id>
truto workflows create -b '{"trigger_name":"on_new_contact","config":{...}}'
truto workflows update <id> -b '{"trigger_name":"on_update","config":{...}}' --merge-config   # or --replace-config; config is stored as sent
truto workflows delete <id>
```

**Create fields:** `trigger_name` (required), `config` (JSON, required)

### Workflow Runs (`truto workflow-runs`)

Execution records for workflows. **List, get, delete only** (runs are triggered automatically).

```bash
truto workflow-runs list --workflow_id <id>
truto workflow-runs list --status completed
truto workflow-runs get <id>
truto workflow-runs delete <id>
```

**Filters:** `--workflow_id`, `--status`

---

## Webhooks & Alerts

### Webhooks (`truto webhooks`)

Outbound event delivery to your URLs. **Full CRUD.** From 1 January 2027, 00:00 UTC, an event about a changed record (`record:*`, `unified_webhook:*`) is one billed call when delivered, or free when Truto already made a counted request to fetch the record. Every other event is free. Inbound webhooks from apps are always accepted and never billed. See [What a webhook costs](../../truto/references/plans-and-billing.md#what-a-webhook-costs). A plan can cap daily webhook deliveries (`max_webhook_deliveries_per_day`); at that cap deliveries are never dropped, and new sync runs are refused with 429 `plan_daily_limit`. A Free team that isn't verified gets at most 10,000 webhook deliveries in 24 hours: later events are kept as `failed`, and you resend them when the 24 hours end. A sync job's file is not kept: the run fails, and you run the job again.

```bash
truto webhooks list
truto webhooks get <id>
truto webhooks create -b '{"target_url":"https://example.com/hook"}'
truto webhooks update <id> -b '{"target_url":"https://new-url.com/hook","is_active":false}'
truto webhooks test --id <id>
truto webhooks delete <id>
```

**Create fields:** `target_url` (required)

**Update fields:** `target_url`, `is_active` (boolean)

### Notification Destinations (`truto notification-destinations`)

Slack and email alert targets. **Full CRUD.**

```bash
truto notification-destinations list
truto notification-destinations get <id>
truto notification-destinations create -b '{"type":"slack","config":{...},"label":"Eng Alerts"}'
truto notification-destinations update <id> -b '{"label":"Renamed","is_active":false}'
truto notification-destinations test --id <id>
truto notification-destinations delete <id>
```

**Create fields:** `type` (required — `slack` or `email`), `config` (JSON, required), `label`

**Update fields:** `label`, `is_active` (boolean), `config` (JSON)

---

## Unified Model Customization

Four commands work together to customize unified APIs:


| Command                            | API resource                                | What it scopes                                                                                                                           |
| ---------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `truto unified-models`             | `unified-model`                             | Base unified model definitions (resources, scopes, docs, webhooks). Team-private.                                                        |
| `truto unified-model-mappings`     | `unified-model-resource-method`             | Base per-(integration, resource, method) mapping rows (`response_mapping`, `query_mapping`, `request_body_mapping`, `error_mapping`, …). **Aliases:** `unified-model-resource-methods`, `unified-model-resource-method`. |
| `truto env-unified-models`         | `environment-unified-model`                 | Per-environment install of a unified model + environment-scoped overrides on the model itself. **Aliases:** `environment-unified-models`, `environment-unified-model`.                                           |
| `truto env-unified-model-mappings` | `environment-unified-model-resource-method` | Per-environment overrides for individual mapping rows. The platform deep-merges these on top of the base mapping at request time. **Aliases:** `environment-unified-model-mappings`, `environment-unified-model-resource-methods`.        |


For workflows that string these together (when to override at base vs. environment vs. account scope, how to iterate locally with `unified test-mapping`), see the [Unified API Customization](../../truto/references/unified-api-customization.md) reference in the `truto` skill.

### Unified Models (`truto unified-models`)

Your own unified model definitions (Pro add-on; without it, 402 `add_on_required`). The 29 pre-built unified APIs need no setup. **Full CRUD.**

```bash
truto unified-models list
truto unified-models get <id>
truto unified-models create -b '{"name":"crm","category":"crm","description":"CRM model","resources":{...}}'
truto unified-models update <id> -b '{"description":"Updated"}' --lock-version 1
truto unified-models update <id> -b '{"resources":{"contacts":{...}}}' --lock-version 1 --merge-resources   # keeps the other resources
truto unified-models delete <id>
```

**Create fields:** `name` (required), `category` (required), `description` (required), `resources` (JSON, required)

**Update requires:** `version` (optimistic locking — fetch current version with `get` first)

`resources`, `docs`, `scopes` and `webhooks` are stored as sent: a body that drops part of one is refused (CLI 1.0.55 and later) unless `--merge-<column>` or `--replace-<column>`.

### Unified Model Mappings (`truto unified-model-mappings`)

Base mapping rows that translate between a unified resource/method and an integration's native API. **Full CRUD.** API path: `unified-model-resource-method`.

```bash
truto unified-model-mappings list --integration_name salesforce --resource_name contacts
truto unified-model-mappings list --unified_model_id <id> --method_name list
truto unified-model-mappings get <id>
truto unified-model-mappings create -b '{
  "unified_model_id":"...","integration_name":"salesforce",
  "resource_name":"contacts","method_name":"list",
  "config":{"response_mapping":"$.records ~> |$|{...}|", "...": "..."}
}'
truto unified-model-mappings get <id> --select version -o json
truto unified-model-mappings update <id> -b '{"config":{...}}' --lock-version 2 --merge-config
truto unified-model-mappings delete <id>
```

**Filters:** `--unified_model_id`, `--integration_name`, `--resource_name`, `--method_name`, `--lock-version` (the `version` field; `--version` prints the CLI version)

**Create fields:** `unified_model_id` (required), `integration_name` (required), `resource_name` (required), `method_name` (required), `config` (JSON — typically holds `response_mapping`, `query_mapping`, `request_body_mapping`, `error_mapping`)

**Update requires:** `version` (optimistic locking): `--lock-version <version>` or `"version"` in the body. CLI 1.0.55 and later refuse an update without it.

**`config` is stored as sent:** a body that drops a mapping key (`query_mapping`, `request_body_mapping`, ...) is refused (CLI 1.0.55 and later) unless `--merge-config` (keeps the live keys your body leaves out) or `--replace-config` (drops them on purpose). `--dry-run` shows the decision and sends nothing.

### Environment Unified Models (`truto env-unified-models`)

Install a unified model into an environment with optional model-level overrides (resources, scopes, webhooks, docs). **Full CRUD.** API path: `environment-unified-model`.

```bash
truto env-unified-models list --environment_id <id>
truto env-unified-models list --unified_model.name crm
truto env-unified-models get <id>
truto env-unified-models create -b '{"environment_id":"...","unified_model_id":"...","override":{"resources":{...}}}'
truto env-unified-models update <id> -b '{"override":{"scopes":{...}}}' --merge-override   # keeps the other override keys
truto env-unified-models delete <id>
```

**Filters:** `--environment_id`, `--unified_model_id`, `--unified_model.name`

**Create fields:** `environment_id` (required), `unified_model_id` (required), `override` (JSON)

The ID returned by this command (the `environment_unified_model_id`) is what you reference when creating per-environment mapping overrides below.

### Environment Unified Model Mappings (`truto env-unified-model-mappings`)

Per-environment overrides for individual mapping rows. The platform deep-merges these on top of the corresponding base `unified-model-mappings` row at request time. **Full CRUD.** API path: `environment-unified-model-resource-method`.

```bash
truto env-unified-model-mappings list --environment_unified_model_id <id>
truto env-unified-model-mappings list --integration_name hubspot --resource_name contacts
truto env-unified-model-mappings get <id>
truto env-unified-model-mappings create -b '{
  "environment_unified_model_id":"...","integration_name":"hubspot",
  "resource_name":"contacts","method_name":"list",
  "config":{"response_mapping":"$.results ~> |$|{...}|"}
}'
truto env-unified-model-mappings update <id> -b '{"config":{...}}' --lock-version 1 --merge-config
truto env-unified-model-mappings delete <id>
```

**Filters:** `--environment_unified_model_id`, `--integration_name`, `--resource_name`, `--method_name`, `--lock-version`

**Create fields:** `environment_unified_model_id` (required), `integration_name` (required), `resource_name` (required), `method_name` (required), `config` (JSON)

**Update requires:** `version` (`--lock-version <version>`; CLI 1.0.55 and later refuse an update without it). `config` is stored as sent: `--merge-config` or `--replace-config` when your body leaves out a live key.

---

## Platform Resources

### MCP Tokens (`truto mcp-tokens`)

Scoped to an integrated account. Unlike other resources, the account ID is a **positional argument**. Each token is one MCP server for that connected account, scoped by method and tag and with an optional expiry, usable from Claude, ChatGPT and Cursor. MCP works on every plan. Every tool call the agent makes is billed like a proxy call (one call per successful request to the app; Truto stores no data). Give the agent the narrowest scope: `"methods":["read"]` for read-only agents.

```bash
truto mcp-tokens list <account-id>
truto mcp-tokens get <account-id> <token-id>
truto mcp-tokens create <account-id> --name "my-mcp-token"
truto mcp-tokens create <account-id> --name "discovery" --tool-exposure discovery
truto mcp-tokens create <account-id> --name custom -b '{"name":"custom","config":{"methods":["read"],"tags":["crm"],"tool_exposure":"all"}}'
truto mcp-tokens update <account-id> <token-id> --tool-exposure all
truto mcp-tokens update <account-id> <token-id> -b '{"name":"renamed"}'
truto mcp-tokens delete <account-id> <token-id> [-f]
```

`--name` is always required when creating. `--tool-exposure` accepts `all` (default — full tool schemas) or `discovery` (only `search_tools` / `get_tool_schema` / `call_tool`). See the **truto** skill [MCP Tokens](../../truto/references/mcp-tokens.md) reference for config details and method-level `tool_tags`.

### Datastores (`truto datastores`)

External storage connections: S3, GCS, Azure Blob Storage, Postgres, BigQuery, Snowflake, Pinecone. Sync jobs write to them. Datastores need the Pro add-on (402 `add_on_required` without it). **Full CRUD.**

```bash
truto datastores list
truto datastores get <id>
truto datastores create -b '{"label":"my-bucket","type":"s3","config":{...}}'
truto datastores update <id> -b '{"label":"Renamed Store","config":{...}}'
truto datastores test <id>    # object stores only (see below)
truto datastores delete <id>
```

**Create fields:** `label` (required), `type` (required), `config` (JSON, required)

`datastores test` calls `POST /datastore/:id/test/listObjects`, which only object stores have. For Postgres, BigQuery, Snowflake and Pinecone, call `POST /datastore/:id/test/testConnection` instead.

### Daemons (`truto daemons`)

Long-running background worker identities. **Full CRUD.**

```bash
truto daemons list
truto daemons get <id>
truto daemons create -b '{"label":"My Daemon"}'
truto daemons update <id> -b '{"label":"Renamed","status":"active"}'
truto daemons delete <id>
```

### Daemon Jobs (`truto daemon-jobs`)

Job definitions for daemon workers. **Full CRUD.**

```bash
truto daemon-jobs list
truto daemon-jobs get <id>
truto daemon-jobs create -b '{"label":"Job 1"}'
truto daemon-jobs update <id> -b '{"label":"Updated Job"}'
truto daemon-jobs delete <id>
```

### Daemon Job Runs (`truto daemon-job-runs`)

Execution records for daemon jobs. **List, get, create, delete** (no update).

```bash
truto daemon-job-runs list --daemon_job_id <id>
truto daemon-job-runs list --status running
truto daemon-job-runs get <id>
truto daemon-job-runs create -b '{"daemon_job_id":"...","daemon_id":"..."}'
truto daemon-job-runs delete <id>
```

**Filters:** `--daemon_job_id`, `--status`

### Daemon Job Triggers (`truto daemon-job-triggers`)

Cron-based triggers for daemon jobs. **Full CRUD.** API path: `daemon-job-cron-trigger`.

```bash
truto daemon-job-triggers list --daemon_job_id <id>
truto daemon-job-triggers get <id>
truto daemon-job-triggers create -b '{"daemon_job_id":"...","daemon_id":"...","cron_expression":"*/5 * * * *"}'
truto daemon-job-triggers update <id> -b '{"cron_expression":"0 * * * *"}'
truto daemon-job-triggers schedule <id>   # manually trigger
truto daemon-job-triggers delete <id>
```

**Create fields:** `daemon_job_id` (required), `daemon_id` (required), `cron_expression` (required)

### Gates (`truto gates`)

Static IP egress proxies, for apps that allowlist IP addresses. **Full CRUD.** Creating a gate needs the Pro add-on after the 30-day trial (402 `add_on_required`, feature `static_gates`; see [Plans and Billing](../../truto/references/plans-and-billing.md)). A gate is your own proxy host. Truto's own static IPs (on Pay as you go) are a separate thing: ask support@truto.one to add them.

> CLI command is `gates`, not `static-gates`. API path is `static-gate`.

```bash
truto gates list
truto gates get <id>
truto gates create -b '{"name":"us-west-proxy","domain":"api.example.com"}'
truto gates update <id> -b '{"name":"renamed","domain":"api2.example.com"}'
truto gates delete <id>
```

**Create fields:** `name` (required), `domain` (required)

### Documentation (`truto docs`)

User-authored guides attached to integrations and models. **Full CRUD.**

> `truto docs list` requires at least one filter — a bare list without any filter will error.

```bash
truto docs list --integration_id <id>
truto docs list --unified_model_id <id>
truto docs get <id>
truto docs create -b '{"content":"...","type":"readme","integration_id":"..."}'
truto docs update <id> -b '{"content":"Updated content."}'
truto docs delete <id>
```

**Filters:** `--integration_id`, `--environment_integration_id`, `--unified_model_id`, `--environment_unified_model_id`

**Create fields:** `content` (required), `type` (required), plus at least one of the filter ID fields

### Link Tokens (`truto link-tokens`)

Short-lived tokens for Truto Link connect flows (the Connect UI where customers link their accounts). **Create only.** `POST /link-token` is exempt from the per-token rate limit. Connection limits are not checked at mint; they show when the end user finishes connecting. Until the team is verified (a team admin adds a card in Settings > Billing), end users see "Test connection" on the connect screen of a Free team in place of its name, or "Truto has not verified <team>" on any other plan.

```bash
truto link-tokens create -b '{"tenant_id":"..."}'
truto link-tokens create --tenant-id <tid>
truto link-tokens create --tenant-id <tid> --integrated-account-id <id>
```

`create --integrated-account-id <id>` is refused (`400`, `truto_error_code: app_credentials_not_configured`) when the account's integration has no usable authentication method left: every method it has is a bring-your-own-app one with no app credentials configured in the environment. Reconnecting may switch method, so an integration that still has a working method is not refused, and a `--tenant-id`-only token never is. Fix is in the integration's **Configuration** tab (**Use your own OAuth settings**; **Use your own signing credentials** for AWS STS), not a retry.

### Users (`truto users`)

List and view team members. **List and get only.**

```bash
truto users list
truto users get <id>
```

### Team (`truto team`)

View and update team settings. **Get and update only.** `truto team get -o json` shows `is_verified`; `truto whoami -o json` shows `team_verified` (CLI 1.0.50+). Until a team is verified, end users see "Test connection" on a Free team, or "Truto has not verified <team>" on any other plan. An unverified team cannot remove Truto branding, even with Pro. Verify by adding a card in the dashboard (Settings > Billing), or ask support@truto.one. The CLI cannot add a card.

```bash
truto team get
truto team update <id> -b '{"name":"New Team Name"}'
```

### Files (`truto files`)

Upload files to Truto-hosted public URLs. **Upload only.**

```bash
truto files upload /path/to/file.csv
```

