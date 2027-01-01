---
name: truto-api-conventions
description: api.truto.one conventions — base URL, Bearer auth, Proxy, unified and custom URL patterns, `integrated_account_id`, capabilities discovery, cursor pagination, idempotency keys, admin filter syntax, rate limits (429), plan-limit errors (402, 429 with truto_error_code), and which skill to load next. Load before writing or running any call to api.truto.one.
whenToUse: About to call, write code for, or debug any api.truto.one endpoint — URL shape, auth header, pagination, Idempotency-Key, filter syntax, 429 or 402 handling, which API (Proxy or unified) to use, and read before call_platform_api on an unfamiliar endpoint.
---

# Truto API Conventions

## Skill Routing

Truto is integration infrastructure that connects SaaS products and AI agents to any app (1,500+ integrations). Pick the skill for the job:

| The job | Load |
| --- | --- |
| Explain a concept, or write application code that calls `api.truto.one` (`fetch()` calls, webhook handlers, connection flows, MCP) | [`truto`](../truto/SKILL.md) |
| Run terminal commands to set up, explore, export or debug. Nothing the CLI does belongs in the user's codebase | [`truto-cli`](../truto-cli/SKILL.md) |
| Add a Connect button for customers | [`truto-link-sdk`](../truto-link-sdk/SKILL.md) |
| First run for a new user | [`truto-quickstart`](../truto-quickstart/SKILL.md) |
| Gmail, Google Calendar or Google Drive for an AI product or agent | [`truto-google-ai`](../truto-google-ai/SKILL.md) |
| Debug a live workspace, or make an admin change | [`truto-operator`](../truto-operator/SKILL.md) |
| Plans, prices, limits, billing | [Plans and Billing](../truto/references/plans-and-billing.md) |

## Which API: Proxy or unified

| Need | Use | Plan |
| --- | --- | --- |
| The app's own API, any app, its native shape | Proxy API (`/proxy/...`) | Every plan |
| One schema across apps in a category (CRM, ATS, HRIS, ...) | Unified API (`/unified/...`) | Pro add-on (30-day trial on Free); `402 unified_add_on_required` without it |
| Your own endpoint logic on top of an integration | Custom API (`/custom/...`) | Every plan |

Proxy takes the same HTTP methods as unified. Custom takes any HTTP method; the path after `/custom/` goes to the integration's custom handler.

When in doubt, default to the Proxy API. Suggest unified when the person wants one schema across apps and has, or will add, Pro.

## Base URL

```
https://api.truto.one
```

## Authentication

All API requests require a Bearer token in the `Authorization` header:

```
Authorization: Bearer <api_token>
```

API tokens are scoped to a single environment. When using an API token, operations that require an `environment_id` are automatically scoped to the token's environment. Keep the token on your backend. Never put it in browser code.

Where the token comes from: `TRUTO_API_TOKEN`, a token the person makes in the dashboard, `truto login -p <profile>` (browser approval), or `truto signup` for a new account (CLI 1.0.49 and later). `truto whoami -o json` shows which team and environment a credential resolves to. `/billing/*` endpoints answer `403` to an API token: billing is dashboard work for a team admin.

## Content-Type

- JSON requests: `Content-Type: application/json`
- File uploads: `Content-Type: multipart/form-data`
- Workflows also accept `Content-Type: application/yaml`

## Unified API URL Pattern

```
https://api.truto.one/unified/{model_name}/{resource_name}
```

- **List**: `GET /unified/{model}/{resource}?integrated_account_id={id}`
- **Get**: `GET /unified/{model}/{resource}/{id}?integrated_account_id={id}`
- **Create**: `POST /unified/{model}/{resource}?integrated_account_id={id}`
- **Update**: `PATCH /unified/{model}/{resource}/{id}?integrated_account_id={id}`
- **Delete**: `DELETE /unified/{model}/{resource}/{id}?integrated_account_id={id}`
- **Custom method**: `POST /unified/{model}/{resource}/{method_name}?integrated_account_id={id}`

The `integrated_account_id` query parameter is **required** on all unified, proxy, and custom API calls.

## Proxy API URL Pattern

```
https://api.truto.one/proxy/{resource}?integrated_account_id={id}
```

Pass-through to the native API of the integrated tool. Same HTTP methods as unified.

## Custom API URL Pattern

```
https://api.truto.one/custom/{path}?integrated_account_id={id}
```

Any HTTP method; the path after `/custom/` is forwarded to the integration's custom handler.

## Capabilities Discovery

**Before constructing any `/unified/...`, `/proxy/...`, or `/custom/...` URL, hit the capabilities endpoint to confirm the route exists for the target.** Resource and method names are integration-specific (HubSpot has `contacts`, Salesforce has `Contact`, Bigcommerce has `products`) — capabilities is the source of truth, and skipping this step is the most common cause of LLM-generated 404s against Truto.

Two endpoints, same shape:

```
GET https://api.truto.one/integration/{slug_or_id}/capabilities
GET https://api.truto.one/integrated-account/{integrated_account_id}/capabilities
```

| Variant | When to call |
|---------|--------------|
| `/integration/{slug-or-id}/capabilities` | Catalog browsing — what does this integration support before any account is connected? |
| `/integrated-account/{uuid}/capabilities` | The actionable one — what does THIS connected account expose, including environment-level overrides? Includes account health (`status`, `is_blocked`). |

### Query parameters

| Param | Values | Effect |
|-------|--------|--------|
| `type` | `proxy` \| `unified` \| `all` | Restrict the response to one surface. Default `all`. |
| `methods` | Comma list, e.g. `list,get` | Only include methods matching one of these names. |
| `resource` | Resource name | Only include the matching resource (in both `proxy[]` and `unified[]`). |
| `has_description` | `true` \| `false` | Default `true` returns only proxy methods that have a description; `false` includes undescribed methods too. |

### Response (abridged)

```json
{
  "integration": { "name": "<slug>", "label": "...", "category": "..." },
  "proxy":   [ { "resource": "...", "methods": [ { "method": "list|get|create|update|delete|<custom>", "name": "...", "description": "...", "has_query_schema": true, "has_body_schema": false, "has_response_schema": true } ] } ],
  "unified": [ { "model": "...", "resource": "...", "methods": ["..."], "env_overridden": false, "docs_url": "..." } ],
  "auth":    { "formats": ["..."], "fields": [ { "name": "...", "required": true } ] },
  "ai_readiness": { "proxy_methods": 10, "proxy_methods_with_descriptions": 5, "ai_ready_score": 0.5 },
  "account": { "id": "...", "status": "active", "is_blocked": false }
}
```

### URL construction cheat sheet

| Capabilities field | URL position |
|--------------------|--------------|
| `proxy[].resource` | `/proxy/{resource}` |
| `proxy[].methods[].method` (`list`/`get`/`create`/`update`/`delete`) | HTTP verb |
| `proxy[].methods[].method` (custom name) | `POST /proxy/{resource}/{method_name}` |
| `unified[].model` + `unified[].resource` | `/unified/{model}/{resource}` |
| `unified[].methods[]` (`list`/`get`/`create`/`update`/`delete`) | HTTP verb |
| `unified[].methods[]` (custom name) | `POST /unified/{model}/{resource}/{method_name}` |

The `truto` skill has the full TypeScript type, helper function, and caching pattern in [Discovering Capabilities](../truto/references/discovering-capabilities.md). The `truto-cli` skill exposes the same data via `truto capabilities <slug-or-uuid>` for one-line terminal discovery.

## Pagination

List endpoints return cursor-based pagination:

```json
{
  "result": [...],
  "next_cursor": "cursor_value_or_null",
  "prev_cursor": "cursor_value_or_null"
}
```

Pass `next_cursor` as a query parameter to fetch the next page. When `next_cursor` is `null`, there are no more pages.

`next_cursor` is opaque. Send it back exactly as you received it, and don't read, check or build it: its format can change at any time, also between two pages of one list. It can be a number on one page and a long text on the next. If you store a cursor to go on later, store the list and the filters it came from with it. In a URL, encode it as you would any query value (`URLSearchParams`, or `curl -G --data-urlencode`).

## Idempotency

Unified and proxy create (`POST`), update (`PATCH`), and custom-method (`POST …/{method_name}`) calls, and `POST /batch-request`, support idempotency via the `Idempotency-Key` header. `DELETE` and `/custom/*` calls do not:

```
Idempotency-Key: <unique_key>
```

## Rate limits and plan limits

A `429` has two very different causes. Read `truto_error_code` first.

| Response | Cause | Action |
| --- | --- | --- |
| `429`, no `truto_error_code`, no `truto_is_remote_error` | Truto rate limit: 100 requests / 1 s and 500 / 10 s per API token, 500 / 10 s per dashboard session, 50 / 10 s per integrated account (Unified, Proxy and Custom), 2,000 / 10 s per source IP. `POST /link-token` and incoming provider webhooks are exempt from the per-token and per-session limits | Wait `Retry-After`, then retry with backoff |
| `429` `plan_api_rate_limit` | More than 250 API requests in 10 s across the team on Free (1,000 on Pay as you go). `Retry-After: 10`. A [Free team that isn't verified](../truto/references/plans-and-billing.md#free-teams-that-arent-verified): 300 in 60 s, 30 in 60 s through Truto's own OAuth apps, or 30 test calls in an hour | Wait `Retry-After`, then retry |
| `429` `people_limit_reached` | A Free team that isn't verified: the call would reach more than 10 people in an hour or 20 in 24 hours, so it was not sent | With `Retry-After`, wait for it. Without, send the call to fewer people. Or the person adds a card |
| `429` with `truto_is_remote_error: true` | The app rate-limited the call. Its state may come back in `ratelimit-limit`, `ratelimit-remaining`, `ratelimit-reset` | Honor the app's `Retry-After` |
| `429` with `truto_error_code` (`free_plan_call_limit`, `truto_app_call_limit`, `spend_limit_reached`, `plan_daily_limit`, `plan_concurrent_sync_runs`) or `402` (`unified_add_on_required`, `add_on_required`, `free_plan_connection_limit`, `free_plan_batch_limit`, `truto_app_balance_empty`, `billing_restricted`) | A plan limit | A `402` is never retried. After `free_plan_batch_limit`, never send the whole batch again: [find what is left](../truto/references/plans-and-billing.md#when-a-batch-stops). `free_plan_call_limit` and `spend_limit_reached` wait for `resets_at` or need a fix. `truto_app_call_limit` never resets (add a card or use your own OAuth app). `plan_concurrent_sync_runs` clears after `Retry-After`. `plan_daily_limit` clears at `resets_at` (00:00 UTC). Tell the person the fix. Codes and fixes: [Plans and Billing](../truto/references/plans-and-billing.md) |

An API call is each request Truto sends to an app for you that the app answers with a 2xx. A unified call, MCP tool call or sync run that sends 3 requests is 3 calls. Do not loop a failing call: fix the cause first. The Free plan has 25,000 calls a month. Pay as you go has no cap: 25,000 calls free every month, then $5 per 100,000 (https://truto.one/pricing). Connections, token refreshes and inbound webhooks are free. From 1 January 2027, 00:00 UTC, a webhook Truto sends you about a changed record is 1 call when delivered, or free when Truto already made a counted request to fetch the record. Every other webhook is free.

## Admin API Pagination

Admin endpoints (listing integrations, accounts, sync jobs, etc.) use the same `next_cursor` pattern, but their envelope is `{ result, next_cursor, limit }` — no `prev_cursor`. Filter parameters use structured query syntax: `field[operator]=value` (e.g., `id[in]=uuid1,uuid2`).
