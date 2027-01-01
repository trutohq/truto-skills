# Unified API

Use the unified API when your code must read or write one category of apps (CRM, ticketing, HRIS, ATS, accounting and more) with one schema, whichever app the customer connected. Truto ships 29 pre-built unified APIs over its 1,500+ integrations. Each request goes live to the customer's app; Truto keeps no copy of the records.

| You want | Use |
|---|---|
| One schema across many apps in a category | Unified API (this file) |
| A field or feature that the unified schema does not cover, or an app with no unified model | [Proxy API](./proxy-and-custom-api.md): the app's own API, on every plan |
| A different shape from the pre-built one | [Unified API Customization](./unified-api-customization.md) |

**Plan gate.** The catalog unified APIs are part of the Pro add-on (every team gets a 30-day trial). After the trial, without Pro, a unified call fails with `402` `unified_add_on_required`. Fix: turn on Pro in the dashboard (Settings > Billing), or call the same app through the Proxy API. See [Plans and Billing](./plans-and-billing.md).

**What counts as a call.** Each request Truto sends to the app that the app answers with 2xx. One unified list call that follows 3 pages is 3 calls. Do not loop a failing call: fix the cause first. Free plan: 25,000 calls a month (`429` `free_plan_call_limit` when used up).

## Discovering supported resources/methods

**Before constructing any unified URL, hit the capabilities endpoint to confirm the route exists for the target account.** Different integrations expose different unified models — HubSpot supports `crm`, Bigcommerce supports `ecommerce`, Greenhouse supports `ats`. Hard-coding routes from memory is the most common LLM-introduced bug here.

```bash
GET https://api.truto.one/integrated-account/{account_id}/capabilities?type=unified
```

The response contains `unified[]`, an array of `{ model, resource, methods, env_overridden, docs_url, ... }`. Pick the `(model, resource)` pair you want and confirm `methods[]` includes the verb you're about to call. See [Discovering Capabilities](./discovering-capabilities.md) for the full reference, response TypeScript type, caching guidance, and route-guard helper functions.

## Base Pattern

```
https://api.truto.one/unified/{model_name}/{resource_name}
```

- `{model_name}` — The unified model (e.g., `crm`, `ticketing`, `hris`) — from `capabilities.unified[].model`
- `{resource_name}` — The resource within the model (e.g., `contacts`, `tickets`, `employees`) — from `capabilities.unified[].resource`

## Required Parameter

Every unified API call requires `integrated_account_id` (the customer's connected account, also called a connection) as a query parameter. With an integrated account token it is inferred:

```
?integrated_account_id=<uuid>
```

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/unified/{model}/{resource}?integrated_account_id={id}` | List resources |
| `GET` | `/unified/{model}/{resource}/{id}?integrated_account_id={id}` | Get a resource by ID |
| `POST` | `/unified/{model}/{resource}?integrated_account_id={id}` | Create a resource |
| `PATCH` | `/unified/{model}/{resource}/{id}?integrated_account_id={id}` | Update a resource |
| `DELETE` | `/unified/{model}/{resource}/{id}?integrated_account_id={id}` | Delete a resource |
| `POST` | `/unified/{model}/{resource}/{method}?integrated_account_id={id}` | Custom method |

## Examples

### List Resources

```bash
curl "https://api.truto.one/unified/crm/contacts?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

```javascript
const response = await fetch(
  `https://api.truto.one/unified/crm/contacts?integrated_account_id=${accountId}`,
  { headers: { Authorization: `Bearer ${apiToken}` } }
);
const data = await response.json();
// data.result — array of contacts
// data.next_cursor — pagination cursor (null if no more pages)
// data.prev_cursor, data.result_count, data.is_partial_response — see Standard Response Envelopes
```

### Get a Resource

```bash
curl "https://api.truto.one/unified/crm/contacts/$CONTACT_ID?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

> **Note:** Get returns the resource object directly (not wrapped in `{ result }`).

### Create a Resource

```bash
curl -X POST "https://api.truto.one/unified/crm/contacts?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "first_name": "Jane",
    "last_name": "Doe",
    "email": "jane@example.com"
  }'
```

### Update a Resource

```bash
curl -X PATCH "https://api.truto.one/unified/crm/contacts/$CONTACT_ID?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"email": "jane.doe@example.com"}'
```

### Delete a Resource

```bash
curl -X DELETE "https://api.truto.one/unified/crm/contacts/$CONTACT_ID?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

### Custom Method

```bash
curl -X POST "https://api.truto.one/unified/crm/contacts/search?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"query": "jane"}'
```

Custom method responses are wrapped in `{ result: ... }`.

## Standard Response Envelopes

These envelopes are used by the unified API and most other Truto endpoints. Where a different module diverges, that module's reference doc calls it out explicitly.

### List Envelope

List responses are wrapped in a paginated envelope:

```json
{
  "result": [ /* array of resources */ ],
  "next_cursor": "NEXT_CURSOR",
  "prev_cursor": null,
  "result_count": 50,
  "is_partial_response": false
}
```

| Field | Type | Description |
|-------|------|-------------|
| `result` | array | Page of resources. |
| `next_cursor` | string \| number \| null | Opaque cursor for the next page. `null` when there are no more pages. |
| `prev_cursor` | string \| null | Cursor for the previous page (unified API and proxy API only). |
| `result_count` | number | Number of items in `result` (unified API and proxy API only). |
| `is_partial_response` | boolean | Optional. `true` if the upstream provider returned incomplete data. |

To fetch the next page, pass `next_cursor` as a query parameter:

```bash
curl -G "https://api.truto.one/unified/crm/contacts" \
  --data-urlencode "integrated_account_id=$ACCOUNT_ID" \
  --data-urlencode "next_cursor=NEXT_CURSOR_FROM_LAST_PAGE" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

`next_cursor` is opaque. Send it back exactly as you received it, and don't read, check or build it: its format can change at any time, also between two pages of one list. It can be a number on one page and a long text on the next. If you store a cursor to go on later, store the list and the filters it came from with it. In a URL, encode it as you would any query value (`URLSearchParams`, or `curl -G --data-urlencode`).

> **Platform list endpoints** (e.g. `/integrated-account`, `/sync-job`, `/webhook`) use the same envelope but only include `result`, `next_cursor`, and `limit`. They omit `prev_cursor`, `result_count`, and `is_partial_response`.

### Single-Resource Envelope

`GET`, `POST`, and `PATCH` on a single resource return the resource object directly — they are **not** wrapped in `{ result }`.

```json
{
  "id": "5f9f7e25-...",
  "first_name": "Jane",
  /* ...other fields... */
}
```

The exception is unified custom methods (`POST /unified/{model}/{resource}/{method}`), which wrap the response in `{ "result": ... }`.

### Delete Envelope

`DELETE` responses contain only the deleted resource's identifier:

```json
{ "id": "5f9f7e25-..." }
```

### Error Envelope

All error responses share the same JSON shape:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "Validation failed",
  "details": { /* optional, validation errors or extra context */ }
}
```

| Field | Type | Description |
|-------|------|-------------|
| `statusCode` | number | HTTP status code (matches the response status). |
| `error` | string | Short error name (e.g. `"Bad Request"`, `"Not Found"`, `"Unauthorized"`). |
| `message` | string | Human-readable error message. |
| `details` | object | Optional. Extra context — for validation errors, this contains a `failures` array describing each invalid field. |

Stack traces are never returned in production. Common status codes:

| Status | Meaning | Next action |
|--------|---------|---|
| 400 | Bad request (validation failed, malformed body) | Read `details.failures`; fix the body or query |
| 401 | Missing or invalid authentication | Check the token and its environment |
| 402 | A plan gate. `truto_error_code` says which: `unified_add_on_required`, `add_on_required`, `free_plan_connection_limit`, `free_plan_batch_limit`, `truto_app_balance_empty`, `billing_restricted` | See [Plans and Billing](./plans-and-billing.md#limit-errors). After `free_plan_batch_limit`, [find what is left](./plans-and-billing.md#when-a-batch-stops) before you send anything again. For `unified_add_on_required`, turn on Pro or use the Proxy API |
| 403 | Authenticated but not allowed (e.g. integrated-account token hitting a disallowed endpoint) | Use an API token, or a different endpoint |
| 404 | Resource not found | Check the route against capabilities |
| 405 | Method not allowed | Check `methods[]` in capabilities |
| 409 | Conflict (e.g. duplicate resource) | Read before you write |
| 429 | Rate limited, or a plan limit. See below | Rate limit: wait for `Retry-After`, then retry. Plan limit: see below |
| 500 | Internal server error | Retry once; then report |

### Rate limits and 429

A rate-limit `429` carries `Retry-After` (seconds): wait, then retry. Do not retry in a tight loop. A plan-limit `429` has a `truto_error_code`. `free_plan_call_limit` and `spend_limit_reached` wait for `resets_at`. `truto_app_call_limit` never resets (add a card or use your own OAuth app). `plan_api_rate_limit` and `plan_concurrent_sync_runs` clear after `Retry-After`. So does `people_limit_reached`, but with no `Retry-After` waiting never helps: send the call to fewer people. `plan_daily_limit` clears at `resets_at` (00:00 UTC). A `402` is never retried.

| Scope | Limit |
|---|---|
| Per API token | 100 requests per 1 s and 500 per 10 s |
| Per integrated account (unified, proxy, custom) | 50 per 10 s |
| Per source IP | 2,000 per 10 s |
| Per team, on a plan (`plan_api_rate_limit`) | 250 per 10 s across the team on Free, 1,000 on Pay as you go. `Retry-After: 10`. A [Free team that isn't verified](./plans-and-billing.md#free-teams-that-arent-verified): 300 per 60 s, and 30 per 60 s through Truto's own OAuth apps. `Retry-After: 60` |

How to read a 429:

- `truto_is_remote_error: true`: the app itself rate-limited the call. Back off by `Retry-After`; if there is none, back off exponentially. The app's own limit state may come back in `ratelimit-limit`, `ratelimit-remaining` and `ratelimit-reset` headers.
- No `truto_is_remote_error`: it is Truto's own limit. If `truto_error_code` is present, it is a plan limit (`free_plan_call_limit`, `truto_app_call_limit`, `spend_limit_reached`, `plan_daily_limit`): see [Plans and Billing](./plans-and-billing.md#limit-errors) for the fix. If not, you hit a limit in the table above: slow down.
- A `429` that says "overloaded" has `Retry-After` of 30 to 90 s.

## Meta Endpoints

Meta endpoints describe available methods, schemas, and documentation for a model/resource combination.

### Integration Documentation

```bash
# Get docs for all CRM resources on Salesforce
curl "https://api.truto.one/unified/meta/crm/salesforce" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

Query parameters:
- `format` — Response format: `json` (default), `md`, `html`
- `environment_id` — Required if the API token doesn't have an environment

> **Note:** This endpoint does not accept integrated account tokens.

### Method Metadata

```bash
# Get metadata for the "list" method on CRM contacts
curl "https://api.truto.one/unified/crm/contacts/meta/list?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

Returns:

| Field | Description |
|-------|-------------|
| `method` | Method name |
| `schema` | Response field schema |
| `documentation_link` | Link to provider docs |
| `response_mapping` | How fields are mapped |
| `query_schema` | Available query parameters |
| `request_body_schema` | Expected request body fields |
| `default_query` | Default query values |
| `default_body` | Default request body |

### Integration-Specific Method Metadata

```bash
# Get metadata for "list" on CRM contacts specifically for Salesforce
curl "https://api.truto.one/unified/crm/contacts/salesforce/meta/list" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

Returns additional fields:
- `response_schema` — Field-level property definitions
- Structured `query_schema` and `request_body_schema`

## Special Query Parameters

| Parameter | Description |
|-----------|-------------|
| `truto_ignore_remote_data` | If `true`, strips `remote_data` from responses |
| `truto_exclude_fields` | Comma-separated fields to exclude from results |
| `truto_response_format` | Set to `normalized` for normalized response format |
| `truto_key_by` | Re-key array results by this field |
| `truto_body_passthrough` | Pass raw request body (e.g., for binary uploads) |
| `truto_super_query` | Set to `apac` or `wnam` to read from SuperQuery (synced data) instead of live API |

## SuperQuery

By default Truto reads the app live and keeps no copy. When `truto_super_query` is set, the list endpoint reads from data that a [sync job](./sync-jobs.md) already copied, instead of making a live API call. Use it for:
- Faster reads on large datasets
- Querying data that was synced via sync jobs
- Reducing calls to rate-limited providers (a SuperQuery read sends no request to the app, so it is not an app call)

SuperQuery supports structured filtering with operators (`eq`, `in`, `gt`, `lt`, etc.), `sort_by`, `limit`, and `next_cursor`.

## Idempotency

Mutating operations (POST, PATCH) support idempotency via the `Idempotency-Key` header:

```bash
curl -X POST "https://api.truto.one/unified/crm/contacts?integrated_account_id=$ACCOUNT_ID" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -H "Idempotency-Key: unique-request-id-123" \
  -d '{"first_name": "Jane", "last_name": "Doe"}'
```

If the same `Idempotency-Key` is sent again, the cached response is returned without re-executing the operation.

## Gotchas

- Do not guess routes. Hard-coded model and resource names are the most common cause of `404`. Run capabilities first.
- On `402` `unified_add_on_required`, the Proxy API still works for the same account. Use `GET /integrated-account/{id}/capabilities?type=proxy`.
- The `id` path parameter in update/delete is optional — some integrations pass the ID in the request body instead.
- Binary/blob responses (e.g., file downloads) are returned with the appropriate `Content-Type` header, not as JSON.
