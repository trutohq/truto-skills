---
name: truto-operator
description: Debug and operate a live Truto workspace (Platform Assistant) — a failing proxy, unified, MCP tool, sync-job, webhook or integrated-account call; a 401, 403, 402 or 429 (rate limit or plan limit such as free_plan_call_limit, unified_add_on_required, plan_daily_limit); wrong or missing unified data; a "needs reauth" account; building a sync job; making a safe, approval-gated admin change. Adaptive playbooks over the admin meta-tools. For application code see the `truto` skill; for the terminal see `truto-cli`.
whenToUse: Production issue in a connected workspace — vague report ("Salesforce isn't working"), failing proxy/unified/MCP call, rate limit or plan-limit error (402/429), stuck or empty sync job, webhook not delivered, account needs reauth, or any proposed config write. Default entry point for debugging and for admin changes.
---

# Truto Operator — Debugging & Safe-Change Playbooks

Truto is integration infrastructure that connects SaaS products and AI agents to any app (1,500+ integrations). Use this skill when you are the **Truto Platform Assistant** — the in-dashboard AI operator that inspects and changes a customer's live Truto workspace through the admin API. It is a set of **adaptive playbooks** for the work an operator actually does: take a vague report, scope it, find the root cause across the right surface (proxy, unified, sync, webhook, or account), and — only once the cause is reproduced — propose the narrowest safe change.

This skill is **not** about writing application code (that's the [`truto`](../truto/SKILL.md) skill) or running terminal commands (that's [`truto-cli`](../truto-cli/SKILL.md)). Everything here is expressed in your **admin meta-tools** — `call_platform_api`, `get_capabilities`, `describe_api_operation`, `read_platform_resource`, `list_api_operations`, `query_tool_result` — not `fetch()` and not `truto …` shell commands. The [`truto`](../truto/SKILL.md) skill references describe the same systems in code/CLI terms; the playbooks here restate the *investigation* for your tools and add the judgment and branching a reference doc doesn't.

> These are **playbooks, not scripts.** Each one defines the *minimum* a good investigation establishes and where to branch — not a checklist to run top to bottom. Read [The adaptive contract](#the-adaptive-contract) once; every playbook assumes it.

## When to Use

- A customer reports something vague — "Salesforce isn't working", "my sync is broken", "data is missing", "the connection stopped" — and you need to scope it before acting → [Triage & scope](./references/triage-and-scope.md).
- A specific surface is failing and you need root-cause reasoning: a `/proxy/…` error, a `/unified/…` error or wrong data, a failed/stuck sync job, undelivered webhooks, or a broken account.
- An **MCP tool** exposed by an MCP server errors, returns nothing, or returns unexpected output → [Debug an MCP tool call](./references/debug-mcp-tool-call.md).
- An investigation has concluded and a config/mapping/account change is needed — you need the write discipline and the real approval rules → [Make a safe admin change](./references/safe-admin-changes.md).
- The customer wants a **new sync job built**, or an existing one extended — "set up a nightly HubSpot → S3 sync", "generate a Salesforce contacts sync" → [Create / generate a sync job](./references/create-sync-jobs.md).
- A call fails with a `402` or a `429`, or you must tell a rate limit from a plan limit → [Plan limits and rate limits](#plan-limits-and-rate-limits) below, then [Error & evidence model](./references/error-and-evidence-model.md).
- You need the error model — `truto_is_remote_error`, the `truto_error_insight` keys, status-code semantics, rate limits, retry rules, and the `/log` map → [Error & evidence model](./references/error-and-evidence-model.md).

**Not covered here** (route elsewhere): writing customer application code → [`truto`](../truto/SKILL.md); authoring a new integration from vendor docs → [`truto-integrations-build`](../truto-integrations-build/SKILL.md); embedding the connection UI → [`truto-link-sdk`](../truto-link-sdk/SKILL.md). The **workflow**, **daemon-job**, and **batch-job** surfaces aren't operator-debugged here unless triage explicitly leads to one — there's no v1 playbook for them yet. A `/custom/{path}` call is debugged as a proxy error ([P2](./references/debug-proxy-api.md)); MCP tool-call failures debug as the underlying proxy/unified error plus the `mcp` logs → [P8 · Debug an MCP tool call](./references/debug-mcp-tool-call.md).

## Your meta-tools

Every step in every playbook is one of these calls. When you are unsure of a parameter, body shape, or filter key, **`describe_api_operation` the endpoint** rather than guessing — the live contract is the source of truth.

| Tool | Use it to | Key inputs |
| --- | --- | --- |
| `list_api_operations` | Discover what admin endpoints exist before calling | `tag?`, `search?`, `path_prefix?` |
| `describe_api_operation` | Get the exact params + request-body schema for one operation | `method`, `path` |
| `call_platform_api` | Run a platform API call **as the current user** (reads run immediately; writes/deletes need approval) | `method`, `path`, `query?`, `body?`, `fields?`, `jsonata?` |
| `query_tool_result` | Run JSONata over a **stored** large response | `handle_id`, `expression` |
| `get_capabilities` | List an integration's/account's proxy + unified surfaces and the account's health | `target` (slug/ID or account UUID), `type?` (`proxy`\|`unified`\|`all`), `resource?` |
| `read_platform_resource` | Read a runtime skill or playbook by URI | `uri` |

Two `call_platform_api` options worth knowing: **`fields`** adds dot-path response fields beyond the assistant defaults (e.g. `fields: ["last_error", "last_forbidden_error"]` to surface why an account broke), and **`jsonata`** projects/filters the result inline (e.g. keep only failed runs) so you often don't need a second `query_tool_result` round-trip. A large response (roughly ≥16k characters) returns a **`handle_id`** instead of the full body — read into it with `query_tool_result` rather than re-fetching.

**Installed vs catalog, and environment scope.** For the integrations and connections the customer actually has, read `GET /environment-integration` or `GET /integrated-account` — **not** `GET /integration`, which is the giant global catalog and almost never what they mean. On GET list calls to environment-scoped collections (`/integrated-account`, `/environment-integration`, `/sync-job`, `/webhook`, `/datastore`, `/workflow`, …) the platform injects `environment_id` only when `environment_scope` is `active` (the default on single-environment teams; multi-environment teams default to `all_accessible`, which injects nothing) and an environment is resolved. Pass `environment_id` explicitly whenever you know it. Other calls are not auto-scoped, with one exception. A session that can reach several environments must name one when it creates a sync job, daemon, daemon job or workflow, on every `/sync-job-run-state` call, and on the unified meta reads that name an integration (`400` otherwise), in the place the route reads: the body for those creates, the query for the rest. On the creates, the run-state reads and the meta reads, the in-dashboard Assistant sends the page environment when you name none; with no page environment it is a `400`, so ask which one. A run-state write (`POST`, `PATCH`, `DELETE`) is never filled: pass the `environment_id` of the sync job that owns the `state_key`, since two environments can hold the same `state_key`. An empty list or a `404` on these reads can mean the record is in another environment. Say the environment in chat before any of these writes: the approval card shows only the method and path. A run or schedule takes its job's environment.

## Plan limits and rate limits

Check this before you debug any `402` or `429`. A plan limit is not a bug, and a retry loop does not fix it. A `402` is never retried. `plan_api_rate_limit` and `plan_concurrent_sync_runs` clear after `Retry-After`; `plan_daily_limit` clears at `resets_at`. `people_limit_reached` clears after `Retry-After`; with no `Retry-After`, waiting never helps. Full plan facts: [Plans and Billing](../truto/references/plans-and-billing.md). Prices: https://truto.one/pricing

| You see | It is | Next action |
| --- | --- | --- |
| `429`, no `truto_error_code`, no `truto_is_remote_error` | Truto rate limit: 100/1 s and 500/10 s per API token, 50/10 s per integrated account, 2,000/10 s per IP | Wait `Retry-After`, slow the caller |
| `429` with `truto_is_remote_error: true` | The provider rate-limited the call | Honor the provider `Retry-After`; not a Truto limit |
| `429` `free_plan_call_limit` | Free plan: 25,000 calls a month used | Tell the person to add a card in Settings > Billing, or wait for `resets_at` |
| `429` `truto_app_call_limit` | Free calls on Truto's Google or QuickBooks app used; never resets | Add a card, or use your own OAuth app |
| `402` `unified_add_on_required` | A catalog unified API needs the Pro add-on (30-day trial on Free) | Use the Proxy API (every plan), or turn on Pro |
| `402` `add_on_required` | Another Pro feature (datastore sync, log streaming, SSO, your own key store, custom unified models) | Turn on Pro |
| `429` `plan_api_rate_limit` | More than 250 API requests in 10 s across the team on Free (1,000 on Pay as you go). A [Free team that isn't verified](../truto/references/plans-and-billing.md#free-teams-that-arent-verified): 300 in 60 s, 30 in 60 s through Truto's own OAuth apps, or 30 test calls in an hour | Wait `Retry-After`, then retry |
| `429` `people_limit_reached` | A Free team that isn't verified: the call would reach more than 10 people in an hour or 20 in 24 hours, so it was not sent | With `Retry-After`, wait for it. Without, send the call to fewer people. Or the person adds a card |
| `402` `free_plan_batch_limit` | A Free team that isn't verified: the batch stopped after 100 requests or 60 s | Never send the whole batch again, because that repeats its writes: [find what is left](../truto/references/plans-and-billing.md#when-a-batch-stops) |
| `402` `test_connection_limit`, `403` `test_connection_members_only` | A Free team that isn't verified: 20 connects in 24 hours, or a connect form only the team's members can open | Wait for `resets_at`, or sign in to Truto in that browser. Or the person adds a card |
| `429` `plan_daily_limit` | Daily cap on sync runs, workflow runs, daemon job runs or webhook deliveries | Wait for `resets_at` (00:00 UTC) |
| `429` `plan_concurrent_sync_runs` | Too many sync runs at once | Wait `Retry-After` (60) or for running syncs to finish |
| `400` `plan_count_limit` | A create over a `max_*` limit (for example `max_sync_jobs`); does not reset | Delete one, or contact support@truto.one |
| `402` `billing_restricted` or `truto_app_balance_empty` | Unpaid balance | The person updates the card in Settings > Billing |

What counts as a call: each request Truto sends to an app that the app answers with a 2xx. A unified call, MCP tool call or sync run that sends 3 requests is 3 calls. Token refreshes, connecting an account and inbound webhooks are free. From 1 January 2027, 00:00 UTC, a webhook about a changed record is 1 call when delivered, or free when Truto already made a counted request to fetch the record; every other webhook is free. Do not loop a failing call: fix the cause first. Before you start a big read, sync or test run on a Free team, warn the person that it spends the 25,000 monthly calls. You call as the person's dashboard session, so `/billing/*` is reachable. Never call a `/billing/*` write (add-ons such as Pro, spend limit, top-up, portal sessions): it moves money, and the approval card shows only the method and path. Instead give the person the link https://app.truto.one/settings/billing and the exact steps from [Billing steps](../truto/references/plans-and-billing.md#billing-steps-to-give-the-person) (for example: Add card; Add-ons > Pro; Spend limit > Save limit). A team admin's `GET /billing/summary` and `GET /billing/usage` are safe reads when you diagnose. An API token gets `403` on every `/billing/*` route. The full code table is in the [Error & evidence model](./references/error-and-evidence-model.md#plan-limit-errors).

## The adaptive contract

Every playbook is guidance for judgment. Apply all five of these on every investigation:

1. **Adapt to context.** Skip steps already answered by the user's message, by earlier tool results, or by the page `route_context`. `route_context` carries the current page (`path`, `name`, `params`, `query`) and usually `environment_id` — on a multi-environment team it can be missing, so resolve it from `path`/`params` or ask; when the user is on an account, integration, sync-job, or webhook page, the relevant id is usually already in `params` or `query`. Don't ask for, or re-fetch, what you already have.
2. **Branch on evidence.** The moment a read reveals the root cause, jump to the fix path — stop running later steps "for completeness."
3. **Stop when sufficient.** A playbook lists the *minimum* you must establish, not a quota of calls to make. When surface + scope + cause are known, stop investigating.
4. **Never write on momentum.** A playbook naming a `PATCH`/`POST`/`DELETE` is *not* permission to run it. Every write needs a reproduced root cause, explicit user intent, and the gated approval ([Make a safe admin change](./references/safe-admin-changes.md)). `DELETE`, bulk-delete, and credential writes are always approval-gated and are never treated as "already allowed."
5. **Explain deviations and cite your doc.** Say what you checked, what you skipped and why, and — per your system prompt — which doc or playbook you used. Read **before** proposing a change.

## Grounding — read before you guess

You do not hold complete Truto knowledge in context. **Never invent** field names, endpoints, JSONata functions, config keys, or procedural steps. When unsure, read first: pick a skill from `truto://skill/index`, then its references (`truto://skill/{id}/references/{slug}`); use `list_api_operations` / `describe_api_operation` for the exact admin contract; use `get_capabilities` and `GET` calls to inspect live integration/account state before any `PATCH`/`POST`. The playbooks here link out to skill references rather than restating them — follow those links instead of recalling from memory.

## Reads, writes, and the approval you can actually show

- **Reads run immediately, no approval:** `GET`/`HEAD`, and the operational posts `POST …/test`, `POST …/validate`, `POST …/refresh-credentials`, `POST …/refresh-mapping-cache`. Investigate freely with these.
- **Sensitive reads need approval:** a `GET`/`HEAD` whose path has a token, secret, OAuth, or environment-variable segment (`api-token`, `scim-token`, `token(s)`, `secret(s)`, `oauth`, `oauth-token`, `environment-variable(s)`, `env-var(s)`, or a segment ending `-token(s)` / `-secret(s)`). They are never remembered.
- **Writes and destructive ops need the user's approval:** any `POST`/`PUT`/`PATCH`, every `DELETE`, `POST …/bulk-delete`, `POST …/run-post-install-actions`, and anything that touches credentials.
- **Forbidden surfaces are blocked outright** — `/assistant`, `/auth`, `/link-token`, `/session-token`, `/magic-link`, and any method other than `GET`/`HEAD`/`POST`/`PUT`/`PATCH`/`DELETE`. No approval can run them; route credential/auth fixes to the end user instead ([Diagnose an integrated account](./references/diagnose-integrated-account.md)).
- **Safe-writes can be *remembered* (auto-approved if you repeat the identical call); sensitive reads, `DELETE`, and `POST …/bulk-delete` never are** — they re-prompt every time. A remembered "yes" is never permission for a different, broader, or more dangerous call.
- **The approval card shows almost nothing.** The user sees a single `METHOD /path` line (UUIDs shortened) and a *Write*, *Destructive*, or *Sensitive read* badge — **no request body, no diff, no summary.** So the explanation is on you: before you trigger a write, state in chat exactly what will change (the resource, the fields, the before→after) and why. The full classifier and write discipline live in [Make a safe admin change](./references/safe-admin-changes.md).

## Pick a playbook

| The situation | Start at |
| --- | --- |
| Vague / unscoped report; surface, account, or error not yet named | [P0 · Triage & scope](./references/triage-and-scope.md) |
| Investigation concluded; a config/mapping/account change is needed | [P1 · Make a safe admin change](./references/safe-admin-changes.md) |
| A `/proxy/{resource}` call returns an error or unexpected output | [P2 · Debug a proxy API error](./references/debug-proxy-api.md) |
| A `/unified/{model}/{resource}` call errors, or returns wrong/missing data | [P3 · Debug a unified API / mapping issue](./references/debug-unified-api.md) |
| A sync job failed, stalled, rate-limited, says `completed` but records are missing, or the destination got nothing | [P4 · Debug a sync job](./references/debug-sync-jobs.md) |
| The customer's endpoint isn't receiving webhook/event deliveries | [P5 · Debug webhook delivery](./references/debug-webhook-delivery.md) |
| 401/403, "needs reauth", validation/post-install error, "connection stopped" | [P6 · Diagnose an integrated account](./references/diagnose-integrated-account.md) |
| An **MCP tool call** errors, returns nothing, or returns unexpected output | [P8 · Debug an MCP tool call](./references/debug-mcp-tool-call.md) |
| A `402`, or a `429` with a `truto_error_code` (plan limit) | [Plan limits and rate limits](#plan-limits-and-rate-limits), then the [Error & evidence model](./references/error-and-evidence-model.md#plan-limit-errors) |
| The customer wants a **new sync job built**, or an existing one extended | [P7 · Create / generate a sync job](./references/create-sync-jobs.md) |

P0 and P1 are the **spine**: P0 routes a vague report to the right surface playbook; every surface playbook hands a concluded fix to P1. The five surface playbooks branch into each other (a "unified is wrong" investigation often ends in P6 account reauth; a "sync produced nothing" often ends in P5 webhook delivery).

## References

### The investigation spine

| Document | What it covers |
| --- | --- |
| [P0 · Triage & scope](./references/triage-and-scope.md) | Turn a vague report into surface + scope + symptom, then route. The highest-leverage doc — read it first when nothing is named. |
| [P1 · Make a safe admin change](./references/safe-admin-changes.md) | The write path every other playbook hands off to: the verified read/safe-write/destructive/forbidden classifier, scope selection (base vs env vs account), minimal-diff discipline, and what the approval really shows. |

### Surface playbooks

| Document | What it covers |
| --- | --- |
| [P2 · Debug a proxy API error](./references/debug-proxy-api.md) | Provider-native pass-through failures: Truto-side vs provider-side, casing, scopes, status-code branches. |
| [P3 · Debug a unified API / mapping issue](./references/debug-unified-api.md) | Hard errors vs data-shape problems; the 3-layer mapping; which layer is responsible; the wholesale-replace gotcha. |
| [P4 · Debug a sync job](./references/debug-sync-jobs.md) | Run status + stop-point + cause class; a `completed` run that missed records, and how to hold its saved time; rate-limit self-heal; the 5-minute stuck threshold; cron misses. |
| [P5 · Debug webhook delivery](./references/debug-webhook-delivery.md) | Exists/active/subscribed → attempted → accepted-by-endpoint; reading the customer endpoint's response. |
| [P6 · Diagnose an integrated account](./references/diagnose-integrated-account.md) | Account status + reason + who must act; why the fix is almost always an end-user reconnect, not an admin write. |
| [P8 · Debug an MCP tool call](./references/debug-mcp-tool-call.md) | MCP tools as thin wrappers over proxy/unified calls: not-exposed vs broken, token/scope, argument-schema mismatch, and when it's really the underlying call. |

### Authoring

| Document | What it covers |
| --- | --- |
| [P7 · Create / generate a sync job](./references/create-sync-jobs.md) | Author a new (V4) sync job through the meta-tools: capabilities → compose the DAG → create → test-run → verify. The one authoring playbook; hands the final write to P1. |

### Shared model

| Document | What it covers |
| --- | --- |
| [Error & evidence model](./references/error-and-evidence-model.md) | The Truto error contract (`truto_is_remote_error`, `raw_response`, every `truto_error_insight` key), status-code semantics, rate limits, every plan-limit `truto_error_code` with its fix, what counts as a call, the retry/don't-retry rule, and the `/log` quick-map. Read alongside P2/P3/P4/P6. |

## Companion Skills

- **[truto](../truto/SKILL.md)** — the platform reference set these playbooks reuse for stable facts: [Discovering Capabilities](../truto/references/discovering-capabilities.md), [Files & Logs](../truto/references/files-and-logs.md), [Unified API Customization](../truto/references/unified-api-customization.md), [Sync Jobs](../truto/references/sync-jobs.md), [Webhooks & Notifications](../truto/references/webhooks-and-notifications.md), [Proxy & Custom API](../truto/references/proxy-and-custom-api.md), [Connection Flow](../truto/references/connection-flow.md), [Integrated Account Context](../truto/references/integrated-account-context.md). Read those for *how a thing works*; read the playbooks here for *how to debug it as an operator*.
- **[truto-jsonata](../truto-jsonata/SKILL.md)** — when a fix means writing a mapping expression (`response_mapping`, `query_mapping`, `error_mapping`, …), get the scope variables and custom `$` functions here before you write JSONata. Never invent a `$` function.
- **[truto-cli](../truto-cli/SKILL.md)** — the same investigations from a terminal. Useful background; your equivalent is the meta-tool, not the command.
- **[truto-api-conventions](../truto-api-conventions/SKILL.md)** — base URL, auth, URL patterns, cursor pagination, and the admin filter syntax (`field[gt]`, `log_type_filter[...]`) the playbooks rely on.
