# Core Resources

The objects behind Truto, in order of ownership: team, environment, integration (installed as an environment integration), tenant, integrated account. Calls to apps (unified, proxy, custom, MCP, sync jobs) always run against one integrated account. List and get calls on these resources go to Truto, not to an app, so they do not count as API calls. See [Plans and Billing](./plans-and-billing.md) for what counts.

## Environments

An environment is an isolated workspace that scopes all resources — integrations, accounts, sync jobs, webhooks, etc. API tokens are tied to a single environment. Use separate environments for development, staging and production (Free and Pay as you go have 3; more on request with the Pro add-on; Enterprise is unlimited).

### Endpoints


| Method  | Path               | Description           |
| ------- | ------------------ | --------------------- |
| `GET`   | `/environment`     | List environments     |
| `GET`   | `/environment/:id` | Get an environment    |
| `PATCH` | `/environment/:id` | Update an environment |


> **Note:** Environments are created through the Truto Dashboard, not via API. Sign-up creates the first one.

### Fields


| Field        | Type     | Description            |
| ------------ | -------- | ---------------------- |
| `id`         | uuid     | Environment identifier |
| `name`       | string   | Display name           |
| `team_id`    | uuid     | Parent team            |
| `sync_job_hold_runs` | integer or null | 1 to 100: how many runs in a row the environment's version 4 sync jobs keep their old saved time after a run that missed records. `null` (default) is off. See [Hold the saved time](./sync-jobs.md#hold-the-saved-time-when-a-run-misses-records) |
| `created_at` | datetime | Creation timestamp     |
| `updated_at` | datetime | Last update timestamp  |


### Update an Environment

```bash
curl -X PATCH https://api.truto.one/environment/$ENV_ID \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name": "Production"}'
```

### Response

`GET /environment/:id` and `PATCH /environment/:id` return the environment directly:

```json
{
  "id": "9c2e...",
  "name": "Production",
  "team_id": "21a8...",
  "sync_job_hold_runs": null,
  "created_at": "2024-01-15 10:00:00",
  "updated_at": "2024-09-01 14:32:00"
}
```

`GET /environment` returns a paginated list:

```json
{
  "result": [ /* environments */ ],
  "next_cursor": null,
  "limit": 5000
}
```

See [Standard Response Envelopes](./unified-api.md#standard-response-envelopes) for envelope details.

---

## Teams

A team is the top-level organizational unit. Each team has one or more environments and users. Plan, billing and verification belong to the team. Teams are primarily managed through the Truto Dashboard or CLI.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/team` | List teams |
| `GET` | `/team/:id` | Get a team |
| `PATCH` | `/team/:id` | Update a team |
| `POST` | `/team/:id/invite` | Invite a user (admin only) |

`GET /team` and `GET /team/:id` return `is_verified`. Until a team is verified, end users see "Test connection" on the connect screen of a Free team in place of its name, or "Truto has not verified <team>" on any other plan, and the team cannot remove Truto branding, even with Pro. A team admin verifies the team by adding a card in the dashboard (Settings > Billing). `truto whoami -o json` shows `team_verified` (CLI 1.0.50 and later). See [Verify your team](./plans-and-billing.md#verify-your-team). `/billing/*` endpoints refuse API tokens (`403`): billing is dashboard-only.

---

## Integrations

An integration represents a third-party tool (e.g., Salesforce, Jira, Slack). Integrations define the authentication method, API configuration, and available resources. The catalog has 1,500+ integrations, all available on every plan. To find one by name, use `GET /integration?name=<name>` or `truto integrations list --name <name> -o json`. If an integration is missing, build it from the app's API docs with `truto integrations build` (free on every plan; see [Authoring Integrations](./authoring-integrations.md)), or ask Truto to build it (48 hours).

### Endpoints


| Method   | Path                            | Description             |
| -------- | ------------------------------- | ----------------------- |
| `GET`    | `/integration`                  | List integrations       |
| `GET`    | `/integration/:id`              | Get an integration      |
| `GET`    | `/integration/:id/tools`        | List available tools    |
| `GET`    | `/integration/:id/unified-apis` | List unified API models |
| `POST`   | `/integration`                  | Create an integration   |
| `PATCH`  | `/integration/:id`              | Update an integration   |
| `DELETE` | `/integration/:id`              | Delete an integration   |


### List Integrations

```bash
curl https://api.truto.one/integration \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

#### Query Parameters


| Parameter | Type   | Description                |
| --------- | ------ | -------------------------- |
| `name`    | string | Filter by integration name |
| `sharing` | string | Filter by sharing mode     |


### Integration Fields


| Field         | Type     | Description                                     |
| ------------- | -------- | ----------------------------------------------- |
| `id`          | uuid     | Integration identifier                          |
| `name`        | string   | Integration name (e.g., `salesforce`)           |
| `category`    | string   | Category (e.g., `crm`, `ticketing`)             |
| `is_beta`     | boolean  | Whether the integration is in beta              |
| `sharing`     | string   | Sharing mode: `deny`, `ask`, or `allow`         |
| `can_install` | boolean  | Whether it can be installed in your environment |
| `created_at`  | datetime | Creation timestamp                              |
| `updated_at`  | datetime | Last update timestamp                           |


> **Note:** Integration credentials and internal configuration are stripped from API responses.

### Response

`GET /integration/:id` returns:

```json
{
  "id": "a1b2...",
  "name": "salesforce",
  "category": "crm",
  "is_beta": false,
  "sharing": "allow",
  "can_install": true,
  "created_at": "2024-01-01 00:00:00",
  "updated_at": "2024-08-15 12:00:00"
}
```

`GET /integration` uses the standard list envelope (`{ result, next_cursor, limit }`).

`GET /integration/:id/tools` and `GET /integration/:id/unified-apis` return arrays describing the integration's exposed methods and unified models.

---

## Environment Integrations

An environment integration represents an integration installed into a specific environment, optionally with configuration overrides. Installation and configuration are typically done via the Truto Dashboard or CLI.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/environment-integration` | List environment integrations |
| `GET` | `/environment-integration/:id` | Get an environment integration |
| `POST` | `/environment-integration` | Install an integration into an environment |
| `PATCH` | `/environment-integration/:id` | Update configuration |
| `DELETE` | `/environment-integration/:id` | Uninstall (revokes connected accounts) |

POST is idempotent — if the integration is already installed, the existing record is returned. Deleting an environment integration revokes all connected integrated accounts for that integration.

### Response

`GET /environment-integration/:id` returns:

```json
{
  "id": "ee11...",
  "integration_id": "a1b2...",
  "environment_id": "9c2e...",
  "override": { /* optional config overrides */ },
  "is_enabled": true,
  "show_in_catalog": true,
  "created_at": "2024-02-01 09:00:00",
  "updated_at": "2024-02-01 09:00:00"
}
```

`GET /environment-integration` uses the standard list envelope. `DELETE` returns `{ "id": "<env_integration_uuid>" }`.

---

## Integrated Accounts

An integrated account (also called a connection) is a connected instance of an integration for a specific tenant (your end-user). It holds credentials, configuration, and connection status.

- Connections are free. Free allows up to 25 active connections (accounts on Truto's own Google and QuickBooks apps included); Pay as you go has no limit. Over the limit, a new connection gets `402 free_plan_connection_limit` (after a 7-day grace; a Free team that isn't verified gets it as soon as it has 25). `402 billing_restricted` pauses new connections after 14 days unpaid; existing accounts keep working.
- Every call to an app for the account (unified, proxy, custom, MCP, sync job) is one API call per successful request. Rate limit: 50 requests per 10 s per integrated account, `429` with `Retry-After` above it.
- Truto refreshes OAuth tokens 1 to 3 minutes before expiry, one refresh per account under a lock. You do not need to refresh them. An account with bad credentials goes to an error status: reconnect it ([Connection Flow](./connection-flow.md#reconnecting-an-existing-account)).
- Credentials are AES-256 encrypted, or kept in your own key store (Pro).

### Endpoints


| Method   | Path                                      | Description                        |
| -------- | ----------------------------------------- | ---------------------------------- |
| `GET`    | `/integrated-account`                     | List integrated accounts           |
| `GET`    | `/integrated-account/:id`                 | Get an integrated account          |
| `POST`   | `/integrated-account`                     | Create an integrated account       |
| `PATCH`  | `/integrated-account/:id`                 | Update an integrated account       |
| `PATCH`  | `/integrated-account/:id/credentials`     | Update credentials only            |
| `DELETE` | `/integrated-account/:id`                 | Delete an integrated account       |
| `POST`   | `/integrated-account/token`               | Create an integrated account token |
| `POST`   | `/integrated-account/refresh-credentials` | Refresh OAuth credentials          |
| `POST`   | `/integrated-account/bulk-delete`         | Bulk delete accounts               |


### List Integrated Accounts

```bash
curl https://api.truto.one/integrated-account \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

#### Query Parameters


| Parameter        | Type    | Description             |
| ---------------- | ------- | ----------------------- |
| `tenant_id`      | string  | Filter by tenant        |
| `environment_id` | uuid    | Filter by environment   |
| `is_sandbox`     | boolean | Legacy filter, kept for older callers. New accounts are never sandbox accounts |


### Create an Integrated Account

```bash
curl -X POST https://api.truto.one/integrated-account \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "tenant_id": "my-customer-123",
    "environment_integration_id": "<env_integration_uuid>",
    "context": {},
    "authentication_method": "oauth2"
  }'
```

#### Create Fields


| Field                        | Type   | Required | Description                                      |
| ---------------------------- | ------ | -------- | ------------------------------------------------ |
| `tenant_id`                  | string | Yes      | References a [Tenant](#tenants) row; auto-created when the integrated account is created, or pre-create via `POST /tenant` |
| `environment_integration_id` | uuid   | Yes      | Environment integration to connect               |
| `context`                    | object | Yes      | Integration-specific configuration               |
| `authentication_method`      | string | No       | Auth method (e.g., `oauth2`, `api_key`, `oauth2_client_credentials`) |
| `region`                     | string | No       | Data region (`wnam`, `enam`, `apac`, or `eu`; default `wnam`) |


### Account Fields


| Field            | Type     | Description                       |
| ---------------- | -------- | --------------------------------- |
| `id`             | uuid     | Account identifier                |
| `tenant_id`      | string   | Soft reference to the [Tenant](#tenants) that owns this account (no DB foreign key) |
| `environment_id` | uuid     | Parent environment                |
| `status`         | string   | Connection status                 |
| `integration`    | object   | Associated integration details    |
| `context`        | object   | Account context (credentials redacted — see [Integrated Account Context](./integrated-account-context.md)) |
| `created_at`     | datetime | Creation timestamp                |
| `updated_at`     | datetime | Last update timestamp             |


### Response

`GET /integrated-account/:id` returns the account directly (with credentials stripped):

```json
{
  "id": "abcd...",
  "tenant_id": "my-customer-123",
  "environment_id": "9c2e...",
  "environment_integration_id": "ee11...",
  "status": "active",
  "authentication_method": "oauth2",
  "region": "wnam",
  "context": {
    "subdomain": "acme",
    "oauth": { "scope": ["read", "write"] }
  },
  "object_store_context_fields": [],
  "integration": {
    "id": "a1b2...",
    "name": "salesforce",
    "category": "crm"
  },
  "created_at": "2024-09-01 10:00:00",
  "updated_at": "2024-09-01 10:05:00"
}
```

`GET /integrated-account` uses the standard list envelope. `POST /integrated-account/bulk-delete` returns `{ "matched_count": N, "deleted_count": N }` — supply exactly one of `{"ids":[...]}` (max 99 UUIDs per request) or `{"tenant_id":"..."}` (max 1000 accounts per request) in the body. `POST /integrated-account/refresh-credentials` returns `{ "success": true }`.


### MCP Server Tokens

MCP tokens are scoped to a single integrated account and provide MCP protocol access for AI agents. See [MCP Tokens](./mcp-tokens.md) for full CRUD endpoints, configuration, and usage.

### Gotchas

- Credentials are stripped from list/get responses for security.
- The `region` field cannot be changed after creation.
- On PATCH, a stored `context.oauth` is kept; an incoming `context.oauth` is ignored.
- `tenant_id` references a [Tenant](#tenants) row (soft link — no FK). If the value doesn't match an existing tenant and is a valid tenant ID (1–255 characters, no control characters, no leading or trailing whitespace, not `.` or `..`), Truto auto-creates the tenant when the integrated account is created. Values that fail those rules still work as strings on the account but skip tenant materialization.

---

## Tenants

A tenant is an environment-scoped external identity (your end-user, workspace, or customer) that owns one or more integrated accounts. The composite primary key is `(id, environment_id)` — the same tenant ID can exist independently in `development`, `staging`, and `production`.

### Endpoints


| Method   | Path            | Description                          |
| -------- | --------------- | ------------------------------------ |
| `GET`    | `/tenant`       | List tenants                         |
| `GET`    | `/tenant/:id`   | Get a tenant                         |
| `POST`   | `/tenant`       | Create a tenant                      |
| `POST`   | `/tenant/bulk`  | Bulk create/upsert up to 1000 tenants |
| `PATCH`  | `/tenant/:id`   | Update `name` / `metadata`           |
| `DELETE` | `/tenant/:id`   | Delete (blocked if accounts exist)   |


> **Session auth on `/:id` requires `?environment_id=<uuid>`.** Because tenants are keyed on `(id, environment_id)`, `GET /tenant/:id`, `PATCH /tenant/:id`, and `DELETE /tenant/:id` refuse to guess which environment you meant when called with a session cookie — they return `400 Bad Request` if the query string is missing. API tokens are already scoped to a single environment, so they don't need the parameter (fallback stays deterministic).

### Fields


| Field            | Type     | Description                                                                    |
| ---------------- | -------- | ------------------------------------------------------------------------------ |
| `id`             | string   | Caller-chosen. 1–255 characters; no control characters, no leading or trailing whitespace, not `.` or `..`. Immutable after creation. |
| `environment_id` | uuid     | Parent environment                                                             |
| `name`           | string   | Display name. Defaults to `id` if omitted on create.                           |
| `metadata`       | object   | Free-form JSON; stored and returned verbatim.                                  |
| `created_at`     | datetime | Creation timestamp                                                             |
| `updated_at`     | datetime | Last update timestamp                                                          |


### Create a Tenant

```bash
curl -X POST https://api.truto.one/tenant \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "id": "acme-corp",
    "name": "Acme Corp",
    "metadata": { "tier": "gold" }
  }'
```

Returns the created row (`201 Created`). `id` must be unique within the environment — duplicate returns `409 Conflict`.

### Bulk Create / Upsert

Body: `{ "tenants": [...], "mode": "insert" | "upsert" }`. `mode` defaults to `insert`. Each row may only include `id` (required), `name`, and `metadata` — unknown fields are rejected.

**Insert** (`mode: "insert"`, default) — `INSERT ... ON CONFLICT DO NOTHING`. Existing ids are skipped; response is `{ "created": [...], "updated": [], "skipped": [{ "id": "...", "reason": "already_exists" }] }`.

**Upsert** (`mode: "upsert"`) — `INSERT ... ON CONFLICT DO UPDATE` for `name` / `metadata` / `updated_at`. Omitted fields keep existing values. Response is `{ "created": [...], "updated": [...], "skipped": [] }`.

```bash
# Insert (default) — skips existing ids
curl -X POST https://api.truto.one/tenant/bulk \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "tenants": [
      { "id": "acme-corp", "name": "Acme Corp", "metadata": {"tier":"gold"} },
      { "id": "globex-inc" },
      { "id": "initech" }
    ]
  }'

# Upsert — creates missing ids, updates name/metadata on existing ones
curl -X POST https://api.truto.one/tenant/bulk \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "mode": "upsert",
    "tenants": [
      { "id": "acme-corp", "name": "Acme Corp", "metadata": {"tier":"platinum"} }
    ]
  }'
```

Cap: 1000 tenants per request.
### Delete a Tenant

```bash
curl -X DELETE "https://api.truto.one/tenant/acme-corp?environment_id=$ENV_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

Returns the deleted row on success. If the tenant still has integrated accounts:

```json
{ "statusCode": 409, "error": "Conflict", "message": "Can't delete tenant with connected accounts." }
```

Delete the accounts first — either individually via `DELETE /integrated-account/:id`, or via `POST /integrated-account/bulk-delete` with `{"tenant_id":"acme-corp"}` (capped at 1000 accounts per request; repeat until `matched_count < 1000`).

### Response

`GET /tenant/:id` returns the row directly:

```json
{
  "id": "acme-corp",
  "environment_id": "9c2e...",
  "name": "Acme Corp",
  "metadata": { "tier": "gold" },
  "created_at": "2026-07-02 09:14:03",
  "updated_at": "2026-07-02 09:14:03"
}
```

`GET /tenant` uses the standard list envelope.

### Gotchas

- **Environment scope:** tenants are keyed on `(id, environment_id)`. The same `acme-corp` in dev / staging / prod is three separate rows with three separate sets of accounts.
- **Immutable ID:** you can `PATCH` `name` and `metadata`, but not `id`. To rename, create a new tenant and migrate accounts to it.
- **`metadata` on PATCH is a full replace**, not a merge — read the current value first if you want partial updates. CLI 1.0.55 and later refuses a `tenants update` that would drop a live `metadata` key until you add `--merge-metadata` (keeps the keys you leave out) or `--replace-metadata` (stores exactly your body).
- **Auto-materialization:** creating an integrated account (via successful connect after `POST /link-token`, OAuth connect, or direct `POST /integrated-account`) with a `tenant_id` that doesn't exist yet materializes a tenant row automatically, as long as the ID matches the allowed pattern. Minting a link token alone does **not** create the tenant. Legacy IDs outside that pattern still work as account references but skip materialization.
- **Delete blocked when accounts exist** — the API enforces this even for root-team users. There is no override.
- Session callers must supply `environment_id` explicitly on `GET / PATCH / DELETE /tenant/:id` (as `?environment_id=<uuid>`). For `POST /tenant` and `POST /tenant/bulk`, session callers may pass `environment_id` in the **body or** query string. API-token callers can omit it (single-env token, deterministic fallback).

---

## Environment Unified Models

Environment unified models control which unified API models (e.g., `crm`, `ticketing`, `hris`) are available in a specific environment. Installation and configuration are typically done via the Truto Dashboard or CLI.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/environment-unified-model` | List |
| `GET` | `/environment-unified-model/:id` | Get |
| `POST` | `/environment-unified-model` | Install a unified model |
| `PATCH` | `/environment-unified-model/:id` | Update |
| `DELETE` | `/environment-unified-model/:id` | Remove |

POST is idempotent — if the model is already installed, the existing record is returned.

