# Error & Evidence Model

Read this first when a call fails and you must name the cause. The surface playbooks ([P2](./debug-proxy-api.md), [P3](./debug-unified-api.md), [P4](./debug-sync-jobs.md), [P6](./diagnose-integrated-account.md)) lean on it. It covers: how to read a Truto error, what each status code means, the Truto rate limits, the plan-limit errors (`402` and `429` with a `truto_error_code`), the retry rules, what counts as a billed call, and how to pull the right logs with your meta-tools. It is the error contract in one place, so it is reachable at runtime.

You don't need a special tool for any of this. **The error body is just the body of the failing `call_platform_api` response** — read it directly. Logs come from `GET /log`. When a filter key or param shape is uncertain, `describe_api_operation` the endpoint rather than guessing.

---

## The error envelope

Every Truto error — Truto-side or provider-side — carries three guaranteed fields:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": "name is required"
}
```

- `statusCode` — mirrors the HTTP status.
- `error` — the canonical status name (`Bad Request`, `Unauthorized`, `Not Found`, `Too Many Requests`, `Internal Server Error`, …).
- `message` — human-readable. For provider-originated errors it's extracted from the provider's body; it can be **empty**, in which case fall back to `raw_response` (below).

Truto's own validation / auth / routing errors stop here — three fields, nothing more.

## The one split that matters: `truto_is_remote_error`

This flag is the fastest way to assign blame, and most branches in the surface playbooks hinge on it.

| | `truto_is_remote_error` absent | `truto_is_remote_error: true` |
| --- | --- | --- |
| **Origin** | Truto itself | The third-party provider |
| **Typical cause** | A 4xx for input you sent, or a 5xx meaning Truto couldn't reach the provider at all | The provider returned a non-2xx through `/unified/*` or `/proxy/*` |
| **Extra fields** | none | `raw_response` (the provider's body, JSON if parseable else raw text) + the provider's response headers forwarded back (rate-limit, `Retry-After`, …) |
| **What to do** | Fix the request, or retry on a Truto 5xx | Treat as a flaky/failing upstream — read `raw_response`; don't "fix" it as a Truto bug |

When `message` is empty on a remote error, read `raw_response` for the actual provider message.

## `truto_error_insight` (unified API)

Unified API errors add a `truto_error_insight` block. Each key is independent — you may see one, several, or none — and each carries `{ description, value }`. Use it to skip straight to the cause instead of spelunking logs.

| Key | `value` shape | Means | Branch |
| --- | --- | --- | --- |
| `missing_required_query_parameters` | array of param names | You omitted query params the unified model requires | Fix the **request**, not the mapping |
| `missing_required_body_fields` | array of field names | You omitted required body fields | Fix the request body |
| `conditionally_required_query_parameters` | object: param → its requirement rule | **Informational, not a violation.** Lists params that *carry* a conditional-requirement rule; Truto attaches it to Truto-side (non-remote) errors whenever such a rule exists — so it can ride along on an unrelated validation error. It never appears on a remote error | Read the rule; act only if your request actually breaks it |
| `conditionally_required_body_fields` | object: field → rule | Same — informational | Don't treat its presence as the cause |
| `rate_limit_error` | — | A 429 from the provider | See [Rate limits](#rate-limits); honor `Retry-After` |
| `forbidden_error` | `value.missing_scopes`: array of scopes | A 403 — the connection lacks these OAuth scopes for the resource/method | Re-consent with the added scopes → [P6](./diagnose-integrated-account.md) |
| `remote_error` | — (intentionally short) | Present whenever `truto_is_remote_error` is true | Read `raw_response` + `message` for the real content |

> **Only `missing_required_*` is violation-based** — it checks your actual request and means you genuinely omitted something. On a remote error, `missing_required_query_parameters` is the one schema insight Truto still adds: an omitted query param often reaches the provider unfilled, so it is usually the real cause. The `conditionally_required_*` keys are **schema-existence hints** on Truto-side errors only: Truto adds them whenever the endpoint *has* a conditional rule, even when that rule is not the cause. Read them as "here's a rule that exists, check it," not "you broke this." `rate_limit_error` and `remote_error` carry only a `description`, no `value`.

**Proxy is different.** The proxy API has no unified schema to compare your request against, so proxy errors carry **only** `truto_is_remote_error`, `raw_response`, forwarded headers, and — on 403s — `truto_error_insight.forbidden_error`. The missing-parameter, conditional, `rate_limit_error`, and `remote_error` insights are **unified-only**. Don't go looking for them on a proxy failure.

## Status-code semantics

| Code | Meaning | Retryable? | Operator read |
| --- | --- | --- | --- |
| `400` | Truto rejected the request before it left the edge. On unified, missing-required-field errors land here too — check `truto_error_insight`. | No | Fix the request |
| `401` | **No `truto_is_remote_error`:** your token is missing/expired/wrong. **With `truto_is_remote_error: true`:** the provider rejected the connection's credentials — Truto flips the account to `needs_reauth`, sets `last_error`, fires `integrated_account:authentication_error`, and keeps returning 401 **until the end user reconnects**. | No | Remote 401 → [P6](./diagnose-integrated-account.md) |
| `403` | Authenticated but not allowed. Check `truto_error_insight.forbidden_error.value.missing_scopes` — if non-empty it's an OAuth scope gap a reconnect-with-scopes fixes. | No | Missing scopes → [P6](./diagnose-integrated-account.md) |
| `402` | A **plan gate**, not a bug: the plan needs a Pro add-on, or billing is restricted. Read `truto_error_code` in [Plan-limit errors](#plan-limit-errors). | Never | Tell the person the fix (Pro, or a card in Settings > Billing); do not retry |
| `404` | The resource doesn't exist, **or** the account/environment isn't visible to your token. | No | Check casing / target / token scope |
| `405` | Method not allowed on that route. | No | Use a method the route accepts |
| `409` | On unified/proxy: the provider rejected a create/update on a uniqueness constraint (`truto_is_remote_error: true`; check `raw_response` for the field). Admin routes (tenants, link tokens) also return Truto-side 409s. | No | Resolve the conflict in the request |
| `422` | Payload well-formed but the provider's own validation rejected it. | No | Fix per `raw_response` |
| `429` | Rate limited, or a plan limit. Check `truto_error_code` first: no code is a rate limit ([Rate limits](#rate-limits)); a code is a plan limit ([Plan-limit errors](#plan-limit-errors)). | Rate limit, `plan_api_rate_limit`, `plan_concurrent_sync_runs`: **yes**, after `Retry-After`. `plan_daily_limit`, `free_plan_call_limit`, `spend_limit_reached`: only after `resets_at` or a fix. `people_limit_reached`: after `Retry-After`; with none, only to fewer people. `truto_app_call_limit`: never resets | Back off, or fix the plan limit |
| `500` | Truto failed to process the request. | **Yes**, backoff | If it persists, capture the response, escalate |
| `502` / `504` | Truto reached the provider but got no clean response. | **Yes** | Safe to retry |
| `503` | The integrated account has been **blocked** (contact `support@truto.one`), or, with `truto_error_code: free_plan_limits_unavailable`, Truto cannot read a Free team's limits right now. `team_limits_unavailable` and `people_limit_unavailable` say the same of a test call and of the people a call reaches. | Blocked: no. `free_plan_limits_unavailable`, `team_limits_unavailable`: **yes**, after 60 s. `people_limit_unavailable`: **yes**, after 5 s | Blocked: contact support. Otherwise retry after `Retry-After` |

A `5xx` **with** `truto_is_remote_error: true` is the provider failing, not Truto — treat it like any flaky upstream (exponential backoff, capped attempts).

## Rate limits

Each Truto limit returns `429` with a `Retry-After` header. Only the team-wide limits change by plan. Full list: https://truto.one/docs/api-reference/overview/rate-limits/

| Scope | Limit | Keyed on | `Retry-After` |
| --- | --- | --- | --- |
| Per API token (burst) | **100 requests / 1s** | The bearer token | `1` |
| Per API token | **500 requests / 10s** | The bearer token | `10` |
| Per dashboard session | **500 requests / 10s** | The session | `10` |
| Per integrated account | **50 requests / 10s** | The `integrated_account_id` query param (unified, proxy, and custom) | `10` |
| Per source IP | **2,000 requests / 10s** | The caller IP | `10` |
| Per team, on a plan (`plan_api_rate_limit`) | **250 requests / 10s on Free, 1,000 on Pay as you go** | The team | `10` |
| The same, for a [Free team that isn't verified](../../truto/references/plans-and-billing.md#free-teams-that-arent-verified) | **300 requests / 60s**, and **30 requests / 60s** through Truto's own OAuth apps | The team | `60` |

`POST /link-token` and incoming provider webhooks are exempt from the per-token and per-session limits. The team-wide limits answer `429 plan_api_rate_limit` (wait `Retry-After`, then retry). Apart from those, the limits above have no `truto_error_code`; the other plan limits do.

How to tell who sent a `429`:

- **Truto's own:** no `truto_is_remote_error` (a `429` with no `truto_error_code` is a Truto rate limit). Wait the `Retry-After` and slow the caller. If the scope is one account, spread calls across accounts or batch them.
- **The provider's:** `truto_is_remote_error: true`, with the provider's own `Retry-After` in the forwarded headers and, on unified routes, `truto_error_insight.rate_limit_error`. The provider's rate-limit state may come back in `ratelimit-limit`, `ratelimit-remaining` and `ratelimit-reset` when the integration reads them.
- **"Overloaded":** a `429` with `Retry-After` of 30 to 90 seconds. Wait it out.

Honor whichever `Retry-After` is present.

## Plan-limit errors

These errors come from the team's plan, not from the provider and not from a bad request. The body has `truto_error_code` and a message that states the fix. Plan facts, prices and the full table: [Plans and Billing](../../truto/references/plans-and-billing.md). Prices: https://truto.one/pricing

| Status, `truto_error_code` | Meaning | What to do |
| --- | --- | --- |
| `429` `free_plan_call_limit` | The Free plan's 25,000 monthly calls are used (counted hourly, so a team can pass it for up to an hour). `resets_at` is the next UTC month. New sync job and workflow runs do not start. Webhooks still arrive and still count. | Tell the person: add a card (Pay as you go), or wait for `resets_at`. Stop bulk work. |
| `402` `free_plan_connection_limit` | More than 25 active connections on Free, after a 7-day grace. A Free team that isn't verified gets it as soon as it has 25. | Delete a connection, or add a card. |
| `429` `truto_app_call_limit` / `400` `truto_app_connection_limit` | Free calls on Truto's own Google or QuickBooks OAuth app are used, or the connections your team's plan allows on Truto's own app (no standard plan sets that limit). | Add a card, or use your own OAuth app. |
| `402` `unified_add_on_required` | A catalog unified API after the 30-day trial, with no Pro. | Turn on Pro, or use the Proxy API for the same data. |
| `402` `add_on_required` | Another Pro feature (datastores, log streaming, SSO, static gates, your own key store, custom unified models, custom OAuth callback domain) without Pro. | Turn on Pro. |
| `429` `spend_limit_reached` | The team's own spend limit with hard stop is reached. New sync job and workflow runs do not start. Webhooks still arrive and are still charged. | Raise or remove it in Settings > Billing. |
| `402` `truto_app_balance_empty` | A top-up failed and the balance is empty. Truto's Google and QuickBooks app calls stop; other calls keep running. | Update the card. |
| `402` `billing_restricted` | 14 days unpaid. New connections pause; existing ones keep working. | Pay or update the card. |
| `429` `plan_api_rate_limit` | More than 250 API requests in 10 seconds across the team on Free (1,000 on Pay as you go). `Retry-After: 10`. A Free team that isn't verified: 300 in 60 seconds, 30 in 60 seconds through Truto's own OAuth apps, or 30 test calls in an hour. | Wait `Retry-After`. A card raises the limits of a team that isn't verified. |
| `429` `people_limit_reached` | A Free team that isn't verified: the call would reach more than 10 people in an hour or 20 in 24 hours, so it was not sent. | With `Retry-After`, wait for it. Without, send the call to fewer people. Or the person adds a card. |
| `402` `free_plan_batch_limit` | A Free team that isn't verified: the batch stopped after 100 requests or 60 seconds. The body has the results so far, but can leave out a write that went through. | Never send the whole batch again: [find what is left](../../truto/references/plans-and-billing.md#when-a-batch-stops). Or the person adds a card. |
| `402` `test_connection_limit` | A Free team that isn't verified: 20 connects and reconnects in 24 hours. | Connect again at `resets_at`, or the person adds a card. |
| `403` `test_connection_members_only` | A Free team that isn't verified: somebody outside the team opened a connect form only its members can open. | Sign in to Truto in that browser, or the person adds a card. |
| `429` `plan_daily_limit` | The plan's daily cap on sync runs (`max_sync_runs_per_day`), workflow runs (`max_workflow_runs_per_day`), daemon job runs (`max_daemon_job_runs_per_day`) or webhook deliveries (`max_webhook_deliveries_per_day`). At the webhook-delivery cap, deliveries are never dropped: new sync runs are refused, and scheduled runs and workflows are skipped, not retried. `resets_at` is the next 00:00 UTC. | Wait for `resets_at`, or ask `support@truto.one` to raise it. |
| `429` `plan_concurrent_sync_runs` | Too many sync runs at once for the plan. `Retry-After: 60`. | Wait for running syncs to finish. |
| `400` `plan_count_limit` | A create is over a plan `max_*` count (for example `max_sync_jobs`). `limit_key`, `limit` and `used` name it. It does not reset. | Delete one, or ask `support@truto.one` to raise it. |
| `503` `free_plan_limits_unavailable` | Truto cannot check a Free team's limits now. | Retry after 60 s. |

Billing is dashboard work for a team admin. You call as the person's dashboard session, so `/billing/*` is reachable. Never call a `/billing/*` write (add-ons such as Pro, spend limit, top-up, portal sessions): it moves money, and the approval card shows only the method and path. Instead give the person the link https://app.truto.one/settings/billing and the exact steps from [Billing steps](../../truto/references/plans-and-billing.md#billing-steps-to-give-the-person) (for example: Add card; Add-ons > Pro; Spend limit > Save limit). A team admin's `GET /billing/summary` and `GET /billing/usage` are safe reads when you diagnose. An API token gets `403` on every `/billing/*` route. Do not try to work around a plan limit with a retry loop or a second token: calls are counted per team.

### What counts as a call

- A call is one request Truto sends to an app for you that the app answers with a 2xx. Do not loop a failing call: fix the cause first.
- A unified call, an MCP tool call or a sync run that sends 3 requests is 3 calls. Each successful page counts.
- From 1 January 2027, 00:00 UTC, a webhook about a changed record (`record:*`, `unified_webhook:*`) is 1 call when delivered, or free when Truto already made a counted request to fetch the record. One request can lead to several free webhooks. Every other webhook is free. Full rule: [What a webhook costs](../../truto/references/plans-and-billing.md#what-a-webhook-costs).
- Token refreshes, connecting an account, inbound webhooks and requests Truto refuses before sending never count.
- Truto's own Google OAuth app uses weighted calls (most weigh 1, some weigh 2). QuickBooks reads on Truto's app are priced higher. On your own OAuth app, every call is a normal call.

## Retry rule

- **Retry:** a rate-limit `429` (no `truto_error_code`, or `plan_api_rate_limit` / `plan_concurrent_sync_runs`, or `people_limit_reached` with a `Retry-After`) after `Retry-After`, `502`, `504`, `503` only if you didn't trigger it via a blocked account (or it is `free_plan_limits_unavailable`, `team_limits_unavailable` or `people_limit_unavailable`, after `Retry-After`), and any `5xx` that does **not** carry `truto_is_remote_error`. Back off with a cap on attempts.
- **Don't retry — fix first:** `400`, `401`, any `402` (never retried), `403`, `404`, `409`, `422`, and `free_plan_call_limit` and `spend_limit_reached` `429`s before `resets_at`, `truto_app_call_limit` (it never resets: add a card or use your own OAuth app), `people_limit_reached` with no `Retry-After` (the one call reaches too many people), and `plan_daily_limit` before `resets_at` (00:00 UTC). `plan_api_rate_limit` and `plan_concurrent_sync_runs` clear after `Retry-After`. Retrying these just repeats the failure; fix the request, the token, the connection, or the plan.

---

## The `/log` quick-map

Truto's operational logs are read through one endpoint, `GET /log`, selected by `log_type`. Use it to confirm *what actually happened* over a time window — the failing call alone tells you about one request. For the full query mechanics, time-window params (`created_at[gt]`/`created_at[lt]`, max one-month range), `limit` (≤100), `next_cursor`, and the per-type entry shapes, read [Files & Logs](../../truto/references/files-and-logs.md); this map adds the operator-relevant detail.

### The five log types

| `log_type` | What it captures | Filter keys you can pass | Read these fields off the entries |
| --- | --- | --- | --- |
| `unified_proxy_api` | Unified + proxy API requests | `request_type` (`proxy`\|`unified`), `integrated_account_id`, `environment_id`, `integration` | `http_status_code`, `http_status_category`, `request_type`, `resource`, `method`, `integrated_account_needs_reauth`, `result_count`, `logs[]`, `message` |
| `rapid_bridge` | Sync job run logs | `sync_job_run_id`, `sync_job_id`, `sync_job_run_event`, `integrated_account_id`, `webhook_id`, `environment_id`, `integration` | `status`, `num_records`, `resource`, `retry_after`, `retry_count`, `webhook_status`, `webhook_successful`, `logs[]` |
| `webhook` | Outbound webhook delivery | `webhook_id`, `event`, `environment_id` | `event`, `webhook_id`, `webhook_endpoint_status`, `status`, `resource`, `method` |
| `sync_job_cron_trigger` | Sync cron fires | `environment_id` *(only)* | `alarm_type`, `entity_id`, `duration`, `integrated_account_id`, `integration`, `integrated_account_needs_reauth` |
| `mcp` | MCP server requests | `mcp_server_id`, `tool_name`, `mcp_method`, `resource`, `method`, `client_name`, `client_version`, `request_id` (→ `http_request_id`), `integrated_account_id`, `environment_id`, `integration` | `http_status_code`, `tool_name`, `mcp_method`, `resource`, `method`, `logs[]` |

**Filters vs fields — don't confuse them.** The middle column is the *only* set of keys each type accepts as filters (passed as `log_type_filter[key]=value`); everything else, including `http_status_code`, is a **field on the returned entry** that you read, not a filter you send. So to find a failed call you filter by `integrated_account_id` (+ `request_type`, + time window), then scan entries for the `http_status_code` you care about — you can't filter on the status directly. For `sync_job_cron_trigger`, `environment_id` is the only filter; `entity_id` (the sync-job id) is an entry field, so fetch the env's cron logs and match `entity_id` yourself. When in doubt about exact filter syntax, `describe_api_operation { method: "GET", path: "/log" }`.

### A workable evidence order

1. **Read the failing response first.** Status code + `truto_is_remote_error` + `truto_error_insight` usually classify the problem with zero log reads.
2. **Scope a `/log` read only if you still need history** — a time window, an `integrated_account_id`, the right `request_type`/`log_type`. Keep `limit` small; you're sampling, not exporting.
3. **Branch and stop.** Once status + Truto-vs-provider + cause class are known, you're done gathering — go to the matching surface playbook or hand a concluded fix to [P1](./safe-admin-changes.md).
