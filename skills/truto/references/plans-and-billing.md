# Plans, Billing and Team Verification

Read this when the person asks what Truto costs, which plan a feature needs, or how to go to production, and when a call fails with a plan-limit `402` or `429`. https://truto.one/pricing is the source of truth for prices, and [Plan limits](https://truto.one/docs/api-reference/overview/plan-limits) lists every limit value per plan; this page can lag them.

## What Truto is

Truto is integration infrastructure that connects SaaS products and AI agents to any app. It has 1,500+ integrations and 29 pre-built unified APIs. Your customers connect their accounts once, and Truto runs each account's auth, token refresh, pagination, rate limits, webhooks and API changes.

- Your product calls each app through the Proxy API (the app's own API, any app) or a unified API (one schema per category).
- Your agents get one MCP server per connected account.
- Truto is pass-through by default: it reads each app live and keeps no copy of customer records. Sync jobs can copy data to your own datastore.
- A missing integration can be built from its API docs with `truto integrations build` (free on every plan), or Truto builds it in 48 hours on request.
- Compliance: SOC 2 Type II, ISO 27001, GDPR, HIPAA (https://trust.truto.one).

## Sign up

Self-serve and free: https://app.truto.one/signup, with a work email (personal and disposable domains are refused), no card and no sales call. The person signs up; an agent cannot solve the captcha. The data region (US or EU) is picked at sign-up.

For an agent working for a person with no account: the person runs `truto signup` in a terminal (CLI 1.0.49 and later), or follow https://truto.one/auth.md (agent registration by email, where the person approves a 6-digit code). For a person with an account, `truto login -p <profile>`.

## Plans

| Plan | Price | What it gives |
|---|---|---|
| Free | $0, no card, no time limit | 25,000 API calls a month, up to 25 connections (accounts on Truto's own Google and QuickBooks apps included), every integration, Proxy API, MCP servers, sync jobs, webhooks, custom integrations with the CLI, your own OAuth apps, branded Connect UI (logo, colors, fonts, CSS), 3 environments, 7-day logs, US or EU data residency, community support. A 30-day trial of Pro and unified APIs. |
| Pay as you go | 25,000 calls free every month, then $5 per 100,000 | No cap on calls, unlimited connections at $0, $50 prepaid top-ups (buys 1M calls) that never expire, 30-day logs, static IPs for allowlisting, email support, usage alerts and spend limits, Truto's Google and QuickBooks apps with no cap. No contract. |
| Pro add-on | +$499 a month on any paid plan, billed only for months it is on | No Truto branding (white-label Connect UI), your own OAuth redirect domain, all 29 unified APIs, your own unified models (mapping editor, version history), sync to your own datastore, connection secrets in your own key store (for example AWS KMS), SAML SSO, SCIM, HIPAA BAA, log streaming (Datadog, Splunk, OTLP), 90-day logs, more environments on request, a shared Slack channel with Truto engineers, prioritized builds and feature requests, app-review and migration help. |
| Enterprise | From $30,000 a year (usage counts toward it) | Everything in Pro. $5 per 100,000 calls up to 10M a month, $3.50 from 10M to 100M, $2.50 above 100M (not on Google or QuickBooks app calls). Dedicated engineer, single-tenant multi-region deployment, self-hosting, source-available code, security reviews, uptime SLA, custom log retention, unlimited environments, annual invoicing. |
| Truto for Startups | $10,000 credits and Pro for 6 months | For AI agent and B2B SaaS startups in an accelerator: https://truto.one/startups/ |

### Which plan does a feature need

| Feature | Plan | Error without it |
|---|---|---|
| Proxy API, MCP servers, sync jobs, webhooks, custom integrations (CLI), own OAuth apps | Every plan | None |
| Unified APIs from the catalog | Pro (Free: 30-day trial) | 402 `unified_add_on_required` |
| Custom unified models, datastores, log streaming, SSO, static gates, own key store, custom OAuth callback domain | Pro (Free: 30-day trial) | 402 `add_on_required` |
| White-label Connect UI (no Truto branding) | Pro (or the 30-day trial), a verified team and a Terms link | 402 `add_on_required`, 403 `team_not_verified`, 400 `tos_link_required` |
| More than 25,000 calls a month, more than 25 connections | Pay as you go (add a card) | 429 `free_plan_call_limit`, 402 `free_plan_connection_limit` |
| More than the [limits of a Free team that isn't verified](#free-teams-that-arent-verified) | A verified team (add a card) | 429 `plan_api_rate_limit`, 429 `people_limit_reached`, 402 `free_plan_batch_limit` ([When a batch stops](#when-a-batch-stops)), 402 `test_connection_limit` |

Unified installs stop on day 31 of the trial; calls and syncs on what is installed keep working 7 more days (to day 38). After that, call the app through the Proxy API or turn on Pro. Webhooks about changes in a connected app, such as new mail, never stop for this: they keep coming after day 38, also without Pro. On Free, calls through Truto's Google app stop after 30 days, or sooner when the free calls are used: to go on reading the mail itself, add a card (Pay as you go).

The Proxy API is on every plan, so default to it when the person has no Pro. Suggest Pro when they want one schema across apps in a category.

## How Pay as you go bills

- A team admin adds a card in the dashboard: **Settings > Billing** (https://app.truto.one/settings/billing). That moves the team from Free to Pay as you go and verifies the team.
- Adding a card charges nothing by itself. When the team first owes money, Truto charges $50 of credit, then tops up when the balance runs low. The balance never expires.
- A spend limit sends alerts at 80% and 100%; a hard stop is optional: Truto then refuses API calls, and new sync job and workflow runs do not start. Inbound webhooks are always accepted, and webhooks to your endpoint keep arriving and keep counting.
- Team admins get emails at 80% and 100% of the Free limits.

### Billing steps to give the person

Billing changes are made by a team admin in the dashboard. An agent never makes them through the API: give the person the link and the steps.

| The person needs to | Steps |
|---|---|
| Go to Pay as you go, or verify the team | Open https://app.truto.one/settings/billing. Click **Add card** and save the card. Adding a card charges nothing by itself. |
| Turn on Pro (unified APIs, no Truto branding and the other Pro features) | Open https://app.truto.one/settings/billing. Add a card first if there is none. In **Add-ons**, turn on **Pro** ($499 a month, billed only for the months it is on). |
| Set or raise a spend limit | Open https://app.truto.one/settings/billing. In **Spend limit**, set the **Monthly limit** (at least $5; leave it empty for no limit), choose whether to **Stop API calls at the limit**, then click **Save limit**. |
| Fix a failed top-up or an unpaid balance | Open https://app.truto.one/settings/billing and update the card. |

After a change, retry the call that failed. A new add-on can take up to a minute to apply.

## What counts as a call

- Each request Truto sends to an app for you that the app answers with a 2xx. A failed request is free.
- A unified call, MCP tool call or sync job that sends 3 requests is 3 calls. Every successful page counts; a retry counts only if it succeeds.
- From 1 January 2027, 00:00 UTC, a webhook about a changed record (`record:*`, `unified_webhook:*`) is 1 call when delivered, or free when Truto already made a counted request to fetch the record. Every other webhook is free. See [What a webhook costs](#what-a-webhook-costs).
- Token refreshes, connecting an account, inbound webhooks and requests Truto refuses before sending never count.
- A connection is one third-party account linked in any environment. Connections are free.

### What a webhook costs

This rule starts on 1 January 2027 at 00:00 UTC, on every plan billed by calls. Yearly connector plans do not change.

| Webhook Truto delivers to your endpoint | What counts |
|---|---|
| A changed record (`record:*`, `unified_webhook:*`), and Truto made no counted request to fetch it | 1 call when your endpoint accepts it |
| A changed record that Truto fetched with a counted request | The request, at its usual weight. The webhook is free |
| Truto's own objects (`integrated_account:*`, sync job run status events) | Nothing |
| Sync job data (`sync_job_run:record`, `sync_job_run:record_error`) | Nothing for the webhook. Each request the sync job sends counts as usual |

- A request counts when the app answers it with a 2xx. If the app refused the only request, the delivered webhook is 1 call.
- One request can lead to several webhooks: the request counts and the webhooks are free.
- Each endpoint counts. An event that needed no request and goes to 2 endpoints is 2 calls. If a request counted, both deliveries are free.
- Failed attempts and test events are free. An event Truto retries counts once, also when your endpoint receives it twice: its two log rows have the same `id`.
- A `record:meta` event is 1 call too. When it says that Truto couldn't send a change (`raw_event_type` `record_unavailable`), it is free if a request for that change counted, or if Truto already tried to deliver the change.
- A webhook that counts is 1 call at the normal price for every app. It is never weighted, even for accounts on Truto's own Google app.
- After Free's 25,000 calls, or past a spend limit with hard stop on, Truto refuses API calls, and new sync job and workflow runs do not start. Webhooks still arrive and still count; past a spend limit you are still charged for them.
- A Free team that isn't verified gets at most 10,000 webhook deliveries in 24 hours, counted from the first one. Later events are kept as `failed` for up to 48 hours, and are free. `last_error` on `GET /webhook-event?status=failed` gives the limit and when deliveries start again. Resend them then with `POST /webhook-event/resend`. A sync job's file over the limit is not kept: the run fails, and you run the job again when the 24 hours end. Adding a card lifts the limit.
- To see what counted, read `webhook_billable` on a successful delivery's log row (`GET /log?log_type=webhook`): `true` when the webhook counted as a call, `false` when it was free. On rows from before 1 January 2027, `true` marks an event about Truto's own objects.

Example, one month on Pay as you go with 205,000 webhooks delivered to one endpoint:

| What Truto delivered | Calls |
|---|---|
| 100,000 webhooks about changed records that needed no request | 100,000 |
| 100,000 webhooks about changed records that Truto fetched with 25,000 requests, 4 records in each | 25,000 |
| 5,000 webhooks about accounts and sync job runs | 0 |
| **Total** | **125,000** |

The first 25,000 calls each month are free. The other 100,000 cost $5.

## Truto's own (managed) OAuth apps

Customers can connect Google, Microsoft and QuickBooks through Truto's OAuth apps, with no app or security review of your own. Truto's Google OAuth app is CASA Tier 2. The [Google on Truto guide](https://truto.one/docs/guides/integrations/google) has the full weight per Google API method, worked examples per use case, and answers to common Google questions.

| App | Price |
|---|---|
| Google (Gmail, Calendar, Drive, Docs, Contacts, Forms, Meet, Admin Directory) | $35 per 100,000 weighted calls. Most calls weigh 1. Calls Google prices higher weigh 2 (full Gmail thread, mailbox watch, bulk message changes, Drive exports). A search through the Gmail API weighs 1 plus 1 per message read. Tool calls through Google's own MCP servers weigh 1 until 31 March 2027. From 1 April 2027 each tool has [its own weight](https://truto.one/docs/guides/integrations/google-mcp-tool-weights) |
| QuickBooks | Reads (list, get, download) $500 per 100,000. Writes are normal $5 calls |
| Microsoft (Outlook, OneDrive, Teams) | Normal $5 calls |

- Every team gets 2,500 Google weighted calls and 2,500 QuickBooks reads free in its first 30 days. On Free, after that (or once those are used), calls through that app get 429 `truto_app_call_limit`. On a paid plan they are billed with no cap.
- On your own OAuth app, every call is a normal call. Use your own app to avoid the Google and QuickBooks prices and caps.
- No volume discount on Google or QuickBooks, not even on Enterprise.

## Verify your team

Until the team is verified, the connect screen says so, and the team cannot remove Truto branding, even with Pro. What people see depends on the plan:

- **Free team, anybody outside the team:** "Test connection" in place of the team's name, logo and colours, and a notice that Truto has not checked who made the page.
- **Free team, its own members signed in to Truto:** the team's brand, with no warning.
- **Any other plan, everybody:** the team's name and "Truto has not verified <team>", on the intro screen and each integration screen.

A team admin verifies the team by adding a card in **Settings > Billing**. support@truto.one can also verify a team. A card dispute unverifies it. Check with `truto whoami -o json` (`team_verified`, CLI 1.0.50 and later) or `GET /team` (`is_verified`).

### Remove Truto branding

A team admin turns on **Remove Truto branding** in **Settings > Branding**. It needs a verified team, the Pro add-on (or the 30-day trial) and at least one environment with a Terms link (`tos_link`); an environment with no Terms link of its own still shows Truto. Refusals: `402 add_on_required` (no Pro, trial over), `403 team_not_verified`, `400 tos_link_required`. When Pro or the trial ends, Truto's name comes back on the next connect; the switch stays set. Until the team is verified, Truto saves custom CSS but does not send it to the Connect UI or the connections widget. Branding is changed in the dashboard only: `PATCH /link-ui/:id` refuses API tokens (403); `GET /link-ui/:id` works with an API token.

## Free teams that aren't verified

A Free team that isn't verified has these limits on top of the Free plan's. Adding a card in **Settings > Billing** verifies the team and lifts them all. Adding a card charges nothing by itself. If a card is saved and `is_verified` is still `false`, the person emails support@truto.one.

| What | Limit | At the limit |
|---|---|---|
| API requests, whole team | 300 per 60 s | 429 `plan_api_rate_limit`, `Retry-After: 60` |
| Calls through all of Truto's own OAuth apps together | 30 per 60 s | 429 `plan_api_rate_limit`, `Retry-After: 60`. Not on your own OAuth app |
| Test calls: validate an account, refresh its credentials, run its post-install step, subscribe or unsubscribe its webhook, send a test webhook event, resend an event, test a notification or observability destination or a datastore | 30 an hour, together | 429 `plan_api_rate_limit`, `Retry-After` until the hour ends |
| People your calls reach by email, chat message, invite and the like (Unified, Proxy, Custom API, MCP tools, sync jobs, workflows) | 10 in an hour and 20 in 24 hours | 429 `people_limit_reached`, and the call is not sent |
| One `POST /batch-request` | 100 requests to the app and 60 s | 402 `free_plan_batch_limit`. See [When a batch stops](#when-a-batch-stops) |
| Connects and reconnects | 20 in 24 hours | 402 `test_connection_limit` in the connect UI |
| Active connections | 25, with no 7-day grace | 402 `free_plan_connection_limit` |
| Webhook deliveries | 10,000 in 24 hours | The event is kept as `failed`. A sync job's file is not kept and the run fails: run the job again |
| Events from one incoming webhook | 100 (100 for each item when the body is a list) | The rest is not sent |
| Team invites | 5 in 24 hours (100 for every other team), only to addresses on the inviter's own work email domain | 429, or 400 for another address |
| Addresses that notification emails go to | 100 in 24 hours. Only the first admin's company domain, and people who joined through an invite and signed in | The email is not sent; 400 for an address that can't get emails |

- Some connect forms open only for members of the team, signed in to Truto in that browser: the form of an app the team added or changed, and of a link that sets a static gate or a `context` value that Truto or the app uses. Anybody else gets 403 `test_connection_members_only`.
- A webhook's `target_url` must not point to Truto's own API. A Slack destination's `webhook_url` must start with `https://hooks.slack.com/`. SCIM adds only people on a domain verified on the SSO connection.
- A workflow's `run_sync_job` step at a sync run or schedule limit is skipped, and its `error` names the limit.

Full list: https://truto.one/docs/api-reference/overview/plan-limits.

## What an agent can and cannot do here

- Check this team's limits and usage before bulk work: `truto limits` (CLI 1.0.50+), or `GET /team/{id}/limits` with an API token (any team member). Each row has `key` (the `limit_key` errors return), `limit` (null means no cap), `used`, `resets_at` and `counted_at`; the top level has `plan`, `pro`, the month and day reset times and the team API rate. Usage is counted hourly (connections live). A `503 team_limits_unavailable` means retry after 60 s.
- Check plan gates before a call: `GET /team/{id}` (any team member, API tokens too) returns `entitlements` with `has_plan`, `trial_ends_at`, `trial_grace_ends_at` and `features.<feature>` (for example `unified_crm`, `datastores`). Use it to pick the Proxy API or a unified API before you get a `402`. A missing field or feature means allowed.

- Billing is dashboard work for a team admin. `/billing/*` endpoints answer `403` to an API token, so do not try to add a card, read the bill or change a spend limit with the CLI or API. Give the person the link and the [billing steps](#billing-steps-to-give-the-person).
- Before a big export, sync or load test on Free, warn the person that it spends the 25,000 monthly calls.
- Never retry a `402`. Tell the person the fix from the table below. For a plan-limit `429`, see the table below: some clear after `Retry-After` or `resets_at`, some need a fix.
- Do not loop a failing call. Fix the cause first.

## Rate limits

These are Truto's own limits (https://truto.one/docs/api-reference/overview/rate-limits/). Each answers `429` with `Retry-After`. Wait that long, then retry; slow down for the next requests.

| Scope | Limit |
|---|---|
| Per API token | 100 requests per 1 s and 500 per 10 s |
| Per dashboard session | 500 per 10 s |
| Per integrated account (Unified, Proxy, Custom API) | 50 per 10 s |
| Per source IP | 2,000 per 10 s |
| Per team, on a plan (`plan_api_rate_limit`) | 250 per 10 s across the team on Free, 1,000 on Pay as you go. `429 plan_api_rate_limit`, `Retry-After: 10`. A Free team that isn't verified: 300 per 60 s, `Retry-After: 60` |
| Calls through all of Truto's own OAuth apps together (`plan_api_rate_limit`) | A [Free team that isn't verified](#free-teams-that-arent-verified): 30 per 60 s, `Retry-After: 60` |

- `POST /link-token` and incoming provider webhooks are exempt from the per-token and per-session limits.
- A 429 with `truto_is_remote_error: true` is the app's own rate limit. A 429 with no `truto_error_code` and no `truto_is_remote_error` is a Truto rate limit (wait `Retry-After`).
- When the integration reads them, the app's rate-limit state comes back in `ratelimit-limit`, `ratelimit-remaining` and `ratelimit-reset`.
- An "overloaded" 429 has `Retry-After` of 30 to 90 s.

## Limit errors

Each error body has `truto_error_code` and a message with the fix. Most 429s carry `Retry-After` or `resets_at`; `truto_app_call_limit` has neither, and `people_limit_reached` has neither when one call reaches too many people.

| Status, `truto_error_code` | Meaning | Fix |
|---|---|---|
| 429 `free_plan_call_limit` | Free's 25,000 monthly calls are used. Counted hourly, so a team can go over for up to an hour. `resets_at` is the start of the next UTC month. New sync job and workflow runs do not start. Webhooks still arrive and still count | Add a card (Pay as you go), or wait for `resets_at` |
| 402 `free_plan_connection_limit` | Over 25 active connections on Free, after a 7-day grace. A Free team that isn't verified gets it as soon as it has 25 | Delete a connection, or add a card |
| 400 `truto_app_connection_limit` | Your team's plan sets a limit on connections through Truto's own OAuth app for this integration, and it is reached. No standard plan sets one | Add a card, or connect with your own OAuth app |
| 429 `truto_app_call_limit` | The free calls on Truto's Google or QuickBooks app are used | Add a card, or connect with your own OAuth app |
| 402 `unified_add_on_required` | A catalog unified API after the 30-day trial, without Pro | Turn on Pro in Settings > Billing, or call the app through the Proxy API |
| 402 `add_on_required` | Another Pro feature (datastores, log streaming, SSO, static gates, own key store, custom unified models, custom OAuth callback domain) without Pro | Turn on Pro in Settings > Billing |
| 429 `spend_limit_reached` | The team's own spend limit, with hard stop on. New sync job and workflow runs do not start. Webhooks still arrive and are still charged | Raise or remove the limit in Settings > Billing |
| 402 `truto_app_balance_empty` | A top-up failed and the balance is empty. After 3 US business days, Google and QuickBooks calls on Truto's apps stop; other calls keep running | Update the card in Settings > Billing |
| 402 `billing_restricted` | The balance has been unpaid for 14 days. New connections are paused; existing ones keep working | Pay or update the card in Settings > Billing |
| 429 `plan_api_rate_limit` | More than 250 API requests in 10 s across the team on Free (1,000 on Pay as you go). `Retry-After: 10`. A [Free team that isn't verified](#free-teams-that-arent-verified): 300 in 60 s, 30 in 60 s through Truto's own OAuth apps, or 30 test calls in an hour | Wait `Retry-After`, then retry. Adding a card raises the limits of a team that isn't verified |
| 429 `people_limit_reached` | Free team that isn't verified: the call would reach more than 10 people in an hour or 20 in 24 hours, so it was not sent. `people_limit` has `scope`, `window`, `limit`, `people` and `resets_at` | With `Retry-After`, wait for it. Without, this one call is too big: send it to fewer people. Or add a card |
| 503 `people_limit_unavailable` | Truto could not count the people the call reaches, so it was not sent | Retry after 5 s |
| 402 `free_plan_batch_limit` | Free team that isn't verified: the batch stopped after 100 requests, after 60 s, or at the rate of Truto's own OAuth apps (`reason`). `result` and `errors` hold the answers so far, but can leave out a write that went through | Never send the whole batch again. Follow [When a batch stops](#when-a-batch-stops). Or add a card |
| 402 `test_connection_limit` | Free team that isn't verified: 20 connects and reconnects in 24 hours. The connect UI gets it, not your API call | Connect again at `resets_at`, or add a card |
| 403 `test_connection_members_only` | Free team that isn't verified: somebody outside the team opened a connect form only its members can open | Sign in to Truto in that browser, or add a card |
| 503 `team_limits_unavailable` | Truto could not read the limits, or could not count a test call of a Free team that isn't verified | Retry after 60 s |
| 429 `plan_daily_limit` | The plan's daily cap on sync runs (`max_sync_runs_per_day`), workflow runs (`max_workflow_runs_per_day`), daemon job runs (`max_daemon_job_runs_per_day`) or webhook deliveries (`max_webhook_deliveries_per_day`), when the plan sets one. Counts are of the UTC day, taken once an hour. At the webhook-delivery cap, deliveries are never dropped: new sync, workflow and daemon job runs are refused, and scheduled runs and workflows are skipped (not retried) | Wait for `resets_at` (00:00 UTC), or ask support@truto.one |
| 429 `plan_concurrent_sync_runs` | Too many sync runs at once for the plan. `Retry-After: 60` | Wait `Retry-After` or for running syncs to finish |
| 400 `plan_count_limit` | A create when the environment or team is at a `max_*` limit (for example `max_sync_jobs`). The body has `limit_key`, `limit` and `used`. It does not reset | Delete one, or contact support@truto.one to raise the limit |
| 503 `free_plan_limits_unavailable` | Truto cannot check the limits right now (Free team) | Retry after 60 s |

### When a batch stops

A batch of a Free team that isn't verified can stop before its end with `402` `free_plan_batch_limit`. Never send the same batch again, because that repeats its writes. A proxy write without `persist: true` is missing from the answer, also when it went through:

- `result` holds a proxy resource's answer only when the resource has `persist: true`. An empty answer is never in it. `result` and `errors` are grouped by resource.
- `requests_made` counts retries too, and `requests_waiting` is a minimum. Don't use them to decide where to go on.

Find what is left:

1. Compare `result` and `errors` with the requests in the batch.
2. Look in the app (a `list` or `get`) for each write that is in neither, and for each write whose error has `truto_write_result: unclear`. If its record is there, the write is done.
3. Send only what is left in a new batch. Fix a request that failed before you send it again.

Before you send a batch: set `persist: true` on every write, and keep the batch well under 100 requests, because retries count.

### Which limit errors to retry

- A `402` is never retried.
- `429` `free_plan_call_limit` and `spend_limit_reached`: wait for `resets_at`, or fix it (add a card, raise the limit).
- `429` `truto_app_call_limit`: never resets. Add a card, or use your own OAuth app.
- `429` `plan_api_rate_limit` and `plan_concurrent_sync_runs`: clear after `Retry-After`.
- `429` `people_limit_reached`: clears after `Retry-After`. With no `Retry-After`, waiting never helps: send the call to fewer people.
- `402` `free_plan_batch_limit`: never send the same batch again. Follow [When a batch stops](#when-a-batch-stops).
- `429` `plan_daily_limit`: clears at `resets_at` (00:00 UTC).
- A `429` with `truto_is_remote_error: true` is the app's. One with no `truto_error_code` and no `truto_is_remote_error` is a Truto rate limit (wait `Retry-After`).
