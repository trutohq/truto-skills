# Proxy & Custom API

Pick the surface by what you need:

| You want | Use | Plan |
|---|---|---|
| Any app's own API, with Truto handling each customer's auth, token refresh, pagination and rate limits | [Proxy API](#proxy-api) (`/proxy/{resource}`) | Every plan |
| An endpoint that has no proxy resource, or a one-off path | [Custom API](#custom-api) (`/custom/{path}`) | Every plan |
| Several calls in one request, with dependencies | [Batch Requests](#batch-requests) (`/batch-request`) | Every plan; unified resources inside need Pro |
| One schema across apps in a category | [Unified API](./unified-api.md) | Pro add-on (30-day trial) |

The Proxy API is the default for agents. It works on every plan and for all 1,500+ integrations. Truto reads the app live and keeps no copy of the response.

**What counts as a call (all three surfaces).** Each request Truto sends to the app that the app answers with 2xx. Do not loop a failing call: fix the cause first. A list call that follows 3 pages is 3 calls. Free plan: 25,000 calls a month. See [Plans and Billing](./plans-and-billing.md).

**Errors to expect, and the next action.**

| Status, `truto_error_code` | Next action |
|---|---|
| 429 with `truto_is_remote_error: true` | The app rate-limited you. Wait `Retry-After` seconds (if there is none, back off exponentially), then retry |
| 429 without `truto_is_remote_error`, no code | Truto's limit: 50 requests per 10 s per integrated account, 100 per 1 s and 500 per 10 s per API token. Wait `Retry-After` |
| 429 `free_plan_call_limit` | Free calls used. Add a card in Settings > Billing, or wait for `resets_at` |
| 429 `truto_app_call_limit` | Free calls on Truto's Google or QuickBooks app used. Add a card, or use your own OAuth app |
| 402 `free_plan_connection_limit`, `billing_restricted`, `truto_app_balance_empty` | A billing problem. Send the person to Settings > Billing. See [limit errors](./plans-and-billing.md#limit-errors) |
| 401 or 4xx with `truto_is_remote_error: true` | The app refused. Check the connection status (the account may need to reconnect) and the app's own docs |

## Proxy API

The proxy API passes requests through to the native API of the underlying integrated tool. Use it when you need provider-specific features the unified API does not cover, when the integration has no unified model, or when you have no Pro add-on.

### Discovering supported resources/methods

**Before constructing any proxy URL, hit the capabilities endpoint to confirm the resource and method exist for the target account.** Proxy resource names are integration-native — HubSpot exposes `contacts`/`companies`/`deals`, Salesforce exposes `Contact`/`Account`/`Opportunity` (note the casing), ServiceNow exposes `incident`/`change_request`. Don't guess.

```bash
GET https://api.truto.one/integrated-account/{account_id}/capabilities?type=proxy
```

The response contains `proxy[]`, an array of `{ resource, methods: [{ method, name, description, has_query_schema, has_body_schema, has_response_schema }] }`. Pick the resource and method, then construct the URL using the mapping below. See [Discovering Capabilities](./discovering-capabilities.md) for the full reference, response TypeScript type, caching guidance, and route-guard helper functions.

> The companion CLI command `truto proxy <resource>` has a built-in 404 → "Did you mean: <near-matches>?" hint that auto-runs capabilities. The HTTP API itself doesn't auto-suggest, so call capabilities yourself before retrying on a 404.

### Base Pattern

```
https://api.truto.one/proxy/{resource}?integrated_account_id={id}
```

- `{resource}` — from `capabilities.proxy[].resource`

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/proxy/{resource}?integrated_account_id={id}` | List |
| `GET` | `/proxy/{resource}/{id}?integrated_account_id={id}` | Get |
| `POST` | `/proxy/{resource}?integrated_account_id={id}` | Create |
| `PATCH` | `/proxy/{resource}/{id}?integrated_account_id={id}` | Update |
| `DELETE` | `/proxy/{resource}/{id}?integrated_account_id={id}` | Delete |
| `POST` | `/proxy/{resource}/{method}?integrated_account_id={id}` | Custom method |

### Examples

```bash
# List using native resource name
curl "https://api.truto.one/proxy/Contact?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"

# Create using native API format
curl -X POST "https://api.truto.one/proxy/Contact?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"FirstName": "Jane", "LastName": "Doe"}'
```

```javascript
const response = await fetch(
  `https://api.truto.one/proxy/Contact?integrated_account_id=${accountId}`,
  { headers: { Authorization: `Bearer ${apiToken}` } }
);
const data = await response.json();
// data.result — array from the native API
// data.next_cursor — opaque pagination cursor (null if no more pages)
```

### Response Format

List responses use the [standard list envelope](./unified-api.md#list-envelope):

```json
{
  "result": [...],
  "next_cursor": "...",
  "prev_cursor": "...",
  "result_count": 50,
  "is_partial_response": false
}
```

`result` contains the array returned by the upstream provider, normalized into a JSON array.

`next_cursor` is opaque. Send it back exactly as you received it, and don't read, check or build it: its format can change at any time, also between two pages of one list. It can be a number on one page and a long text on the next. If you store a cursor to go on later, store the list and the filters it came from with it. In a URL, encode it as you would any query value (`URLSearchParams`, or `curl -G --data-urlencode`). It is not always the provider's own cursor: on many lists Truto makes it or wraps the provider's.

**Single-resource calls** (`GET /proxy/{resource}/{id}`) return the upstream provider's response body verbatim — same shape, same field names. There is no wrapping envelope.

**Errors** from the upstream provider are surfaced through Truto's standard [error envelope](./unified-api.md#error-envelope), with the upstream status code preserved in `statusCode`, `truto_is_remote_error: true`, and the provider's original body in `raw_response`.

### Binary Passthrough

For binary request bodies, use the `truto_body_passthrough` query parameter:

```bash
curl -X POST "https://api.truto.one/proxy/files?integrated_account_id=$ACCOUNT_ID&truto_body_passthrough=true" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/octet-stream" \
  --data-binary @file.pdf
```

### Gotchas

- Query parameters are forwarded to the native API, including `integrated_account_id` — the provider may ignore unknown params.
- A `404` usually means a wrong resource name. Run capabilities, or `truto proxy <resource>` for near-match suggestions.
- The `resource` name must match the native API's resource naming (case-sensitive for some providers).
- No `/meta` endpoints for proxy API — refer to the provider's documentation.

---

## Custom API

Custom APIs let you define your own endpoints with custom routing logic. The path after `/custom/` is forwarded to the integration's custom handler.

### When to use it (after capabilities)

Reach for the custom API when [capabilities](./discovering-capabilities.md) doesn't list a `proxy[]` resource for the operation you need but you know the underlying integration exposes the path. Custom paths are not enumerated in the capabilities response — they're defined by the integration's custom-API handler config and you (or whoever authored the integration) need to know they exist. If you're authoring a new custom-API handler, see [Authoring Custom-API Handlers](#authoring-custom-api-handlers) below.

### Base Pattern

```
https://api.truto.one/custom/{path}?integrated_account_id={id}
```

### Usage

```bash
# Any HTTP method, any path
curl "https://api.truto.one/custom/v1/reports/monthly?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"

curl -X POST "https://api.truto.one/custom/v1/sync?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"since": "2024-01-01"}'
```

### Behavior

- **Any HTTP method** is accepted (GET, POST, PATCH, PUT, DELETE, etc.)
- The path `/custom/v1/reports/monthly` is forwarded as `/v1/reports/monthly` to the handler
- The `integrated_account_id` query parameter is **removed** before forwarding to the handler
- Response format follows the same `{ result, next_cursor, prev_cursor }` pattern when the result is JSON
- Errors use the [standard error envelope](./unified-api.md#error-envelope)

---

## Authoring Custom-API Handlers

There are two ways to extend an integration with non-CRUD endpoints. Pick whichever matches your use case.

| Pattern | Defined in | Called via | When to use |
|---|---|---|---|
| **Registered custom method on a proxy resource** | `integration.config.resources.{resource}.{methodName}` (an `IntegrationResourceMethod`) | `POST /proxy/{resource}/{methodName}?integrated_account_id=…` | The endpoint is part of an existing resource family (e.g. `contacts.merge`, `deals.bulk_update`) and you want a stable, named, callable surface that's the same for every integrated account. |
| **Ad-hoc custom path** | Nothing — the integration's base URL + auth are reused | `ANY /custom/{path}?integrated_account_id=…` (optionally with `methodConfig` in the body) | The endpoint is one-off, experimental, or fully driven by the caller (e.g. hitting an arbitrary REST path the integration exposes, or running a JSONata-shaped request decided at call time). |

Both share the same plumbing: the integration's authorization (bearer/basic/header), `base_url`, integration-level `headers` and `query`, rate limiting, and credential refresh are all applied automatically. You're only describing the *call*, not the auth.

### Pattern 1 — Register a Custom Method on a Proxy Resource

Add a new key under the resource's method record. The key can be any string that's not one of `list`, `get`, `create`, `update`, `delete`. The value is the same `IntegrationResourceMethod` used for standard CRUD methods.

Minimal example — a `merge` method on `contacts`:

```json
{
  "resources": {
    "contacts": {
      "list":   { "method": "get",  "path": "/v1/contacts", "...": "..." },
      "get":    { "method": "get",  "path": "/v1/contacts/{{id}}" },
      "merge":  {
        "method": "post",
        "path": "/v1/contacts/{{body.primary_id}}/merge",
        "body": {
          "merge_with_ids": "{{body.merge_with_ids}}"
        }
      }
    }
  }
}
```

Callable as:

```bash
curl -X POST "https://api.truto.one/proxy/contacts/merge?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"primary_id": "123", "merge_with_ids": ["456", "789"]}'
```

Useful `IntegrationResourceMethod` fields when authoring custom methods (full set is the `IntegrationResourceMethod` component in [`openapi.yml`](https://api.truto.one/schema/openapi.yml)):

| Field | Purpose |
|---|---|
| `method` | HTTP verb — `get` \| `post` \| `put` \| `patch` \| `delete`. Defaults to `get`. |
| `path` | URL path appended to `base_url`. Supports `{{placeholder}}` substitution from `id`, `body`, `query`, and `context`. |
| `base_url` | Override the integration's base URL just for this method (rare — useful when one method lives on a different host). |
| `headers` / `query` | Extra request-scoped headers/query params. JSONata-aware; merged on top of integration-level config. |
| `body` | Static or templated request body shape. Use `{{body.field}}` to project from the caller's payload, or a JSONata expression for full transforms. |
| `body_format` | `json` (default), `form`, `multipart`, `raw`, or `xml`. |
| `query_array_format` | How array query params are serialized: `comma`, `brackets`, `indices`, `repeat`. |
| `pagination` | Per-method pagination strategy. Set to `null` to disable on this method even when the integration has a default. |
| `pagination_path` | Where to read pagination metadata from inside the response. |
| `response_path` | JSON path of the actual data inside the response (e.g. `data.results`). |
| `authorization` | Override the integration-level auth scheme just for this method (rare). |
| `error_expression` | JSONata expression for per-method error mapping; falls back to integration-level. |
| `api_documentation_url` | Link to the upstream provider's docs for this endpoint — surfaced in tooling. |
| `description` | One-liner; appears in MCP/discovery output. |
| `examples.body`, `examples.query`, `examples.response` | Strings used by the docs generator and MCP tool descriptions. |

Authoring tips:

- **Idempotency.** `POST /proxy/{resource}/{method}` honors the `Idempotency-Key` header (keyed by `integrated_account_id` + path + key), so you can safely retry mutating custom methods.
- **Use `tool_tags` to surface the method.** Resource-level (e.g. `"contacts": ["write", "bulk"]`) tags every method on that resource. Method-level (e.g. `"contacts.merge": ["bulk"]`) is unioned onto that method only — useful when one action is destructive or special-cased for MCP `config.tags` filters.
- **Store nothing.** Like CRUD methods, custom methods are stateless — they're a description of *how to call* the upstream, nothing more.

### Pattern 2 — Ad-hoc `/custom/{path}` with `methodConfig`

The `/custom/{path}` route forwards `{path}` to the integration's base URL using its credentials, with no need to register anything in `integration.config.resources`. For one-off calls or when the path is decided at call time, this is the simplest option.

For more control, the **request body** can include a top-level `methodConfig` field shaped like an `IntegrationResourceMethod`. When present, it is used as the resource-method config for that single call — so callers can override the verb, path, body shape, query params, headers, response path, error expression, etc., per request:

```bash
curl -X POST "https://api.truto.one/custom/v1/reports/run?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "report_id": "monthly_revenue",
    "since": "2026-01-01",
    "methodConfig": {
      "method": "post",
      "path": "/v1/reports/{{body.report_id}}/run",
      "body": { "from": "{{body.since}}", "to": "$now()" },
      "response_path": "data.report"
    }
  }'
```

Behavior to know:

- The `methodConfig` field is **stripped from the body** before the request is forwarded — it's metadata for Truto, never sent upstream.
- If `methodConfig` is omitted, the path is forwarded as-is and the body is sent as-is. This is the "raw passthrough" mode.
- `integrated_account_id` is removed from the query string before forwarding.
- The response is wrapped in `{ result, next_cursor, prev_cursor }` when JSON; binary responses pass through unchanged.
- A restricted integrated-account token (the browser-held kind, without full credentials) gets a `403` for `methodConfig.error_expression`, `methodConfig.query` or a non-null `methodConfig.pagination`. The integration's own error expression, query and pagination still apply, and the request's own query parameters still go on the URL. The same token gets a `403` for `truto_response_format=debug`, and a `400` on `/proxy`, `/custom` and `/unified` for:
  - a placeholder that reads a stored credential;
  - a placeholder that reads the request itself (`{{query.…}}`, `{{body.…}}`, `{{id}}`, `{{headers.…}}`) or a unified request's `before` step output (`{{before.…}}`). Its placeholders may read only the account's saved settings, such as a connect form's `{{xero_tenant_id.value}}`;
  - a `{{` or `}}` outside a whole placeholder (a nested placeholder, for example; single braces are fine), including one that the saved values make once the placeholders are filled in;
  - a `$'` or `` $` `` in a value that also holds a brace;
  - a saved `context` value that holds a placeholder (or pieces that one fill joins into one) reading a stored credential or the request's `query`, `body`, `headers` or `before` step output, or, outside the credential fields, a `$'` or `` $` `` together with a brace. A saved `{{id}}` or `{{first_name}}`, as in a file name, is fine.

When to prefer Pattern 2 over Pattern 1:

- The endpoint is genuinely one-off — registering a method just for this call would be noise.
- The exact path or shape is computed at call time (e.g. by an LLM agent or by a workflow step) and you don't want to redeploy the integration spec for each variant.
- You're prototyping. Once the call stabilizes, promote it to Pattern 1 so the rest of the team gets a stable, named surface and MCP discoverability.

### Where Custom Methods Run

Custom methods (both patterns) execute through the same pipeline as standard CRUD: `headers`/`query` merging, placeholder substitution, JSONata transforms, pagination, error mapping, and credential refresh all apply. There's no separate "custom handler" runtime — they're regular method configs invoked by a different route.

---

## Batch Requests

Batch requests execute multiple unified or proxy API calls in a single request, with support for dependency graphs between calls.

Billing and gates: each request Truto sends to the app counts as one call, and the batch follows every page of a list, so one batch can be many calls. A batch with a `model/resource` (unified) path needs the unified API gate: without Pro after the trial it fails with `402` `unified_add_on_required`. A proxy resource (one segment) has no such gate. Warn the person before a big batch on Free (25,000 calls a month). See [Plans and Billing](./plans-and-billing.md#what-counts-as-a-call).

On a Free team that isn't verified, a batch stops after 100 requests to the app or 60 s with `402` `free_plan_batch_limit`. The body has `reason`, `requests_made`, `requests_waiting`, and the `result` and `errors` so far. A proxy write without `persist: true` is not in `result`, also when it went through. Never send the same batch again, because that repeats its writes: [find what is left](./plans-and-billing.md#when-a-batch-stops). Adding a card lifts the limit.

### Endpoint

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/batch-request` | Execute a batch of API calls |

> **Note:** Batch requests require a session or API token — integrated account tokens are not supported.

### Request Body

```json
{
  "integrated_account_id": "<uuid>",
  "resources": [
    {
      "resource": "crm/contacts",
      "method": "list",
      "query": {"limit": 10}
    },
    {
      "resource": "crm/companies",
      "method": "list",
      "depends_on": "crm/contacts"
    }
  ],
  "args": {}
}
```

#### Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `integrated_account_id` | uuid | Yes | Account to execute against |
| `resources` | array | Yes | Array of resource requests (non-empty) |
| `args` | object | No | Additional context for the batch |

#### Resource Request Fields

| Field | Type | Description |
|-------|------|-------------|
| `resource` | string | Resource path — `model/resource` for unified, single segment for proxy |
| `method` | string | HTTP method or named method |
| `id` | string | Resource ID for get/update/delete |
| `query` | object | Query parameters |
| `body` | object | Request body |
| `depends_on` | string | The one resource that must complete first |
| `loop_on` | string | Iterate over results from another resource |
| `persist` | boolean | A proxy resource's records are in the answer only with `true`. A unified resource's are, unless `false` |
| `response_format` | string | How to format the response |

### Response Format

```json
{
  "result": {
    "crm/contacts": [...],
    "crm/companies": [...]
  },
  "errors": {
    "crm/contacts": [],
    "crm/companies": []
  }
}
```

Results are keyed by resource name. The batch engine automatically follows pagination (using `next_cursor`) for list operations. Set a `limit` in `query` and keep lists narrow: every page is a call, and the per-account limit is 50 requests per 10 s.

### Examples

```bash
curl -X POST https://api.truto.one/batch-request \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "integrated_account_id": "'$ACCOUNT_ID'",
    "resources": [
      {
        "resource": "crm/contacts",
        "method": "list",
        "query": {"limit": 100}
      }
    ]
  }'
```

### Idempotency

Batch requests support idempotency via the `Idempotency-Key` header, keyed by `integrated_account_id` + request path + key.
