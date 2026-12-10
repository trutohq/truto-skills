# Plans, Billing and Team Verification

Read this when the person asks what Truto costs, which plan they need, or how to go to production, and when a call fails with a plan-limit `402` or `429`. https://truto.one/pricing is the source of truth for prices; this page can lag it.

## What Truto is

Truto is integration infrastructure that connects SaaS products and AI agents to any app. It has 1,500+ integrations. Your customers connect their accounts once, and Truto runs each account's auth, token refresh, pagination, rate limits, webhooks and API changes. Your product calls each app through the Proxy API (the app's own API) or unified APIs, and your agents get an MCP server per connected account. A missing integration can be built from its API docs with `truto integrations build`, free on every plan.

## Sign up

Self-serve and free: https://app.truto.one/signup, with a work email, no card and no sales call. The person signs up; an agent cannot finish the sign-up form. For an agent working for a person with no account, follow https://truto.one/auth.md (agent registration by email), or the person runs `truto signup` in a terminal (CLI 1.0.49 and later). The data region (US or EU) is picked at sign-up.

## Plans

| Plan | Price | What it gives |
|---|---|---|
| Free | $0, no card, no time limit | 25,000 API calls a month, up to 25 connections, every integration, Proxy API, MCP servers, sync jobs and webhooks, 3 environments, 7-day logs. Pro and unified APIs are a 30-day trial. |
| Pay as you go | 25,000 calls free every month, then $5 per 100,000 | No cap on calls, unlimited connections at $0 each, 30-day logs, static IPs, email support, usage alerts and spend limits. |
| Pro add-on | +$499 a month | All pre-built unified APIs, no Truto branding on the connect screen, your own OAuth redirect domain, sync to your own datastore, your own key store, SSO and SCIM, 90-day logs, a shared Slack channel with Truto engineers. |
| Enterprise | From $30,000 a year | Volume pricing ($3.50 per 100,000 above 10M calls a month, $2.50 above 100M), single-tenant or self-hosted deployment, uptime SLA. |

Unified APIs are part of Pro, not of Pay as you go. The Proxy API is on every plan, so default to it when the person has no Pro, and suggest Pro when they want one schema across apps in a category.

## How Pay as you go bills

- A team admin adds a card in the dashboard: **Settings > Billing** (https://app.truto.one/settings/billing). That moves the team from Free to Pay as you go.
- Adding a card charges nothing by itself. Calls come from a prepaid balance: Truto charges a $50 top-up ($50 buys 1 million calls) only when the team first owes money, and tops up when the balance runs low. The balance never expires. There is no contract.
- A spend limit sends alerts at 80% and 100%; a hard stop is optional.

## What counts as a call

- Each request Truto sends to an app for you that the app answers with a 2xx. A failed request is free.
- A unified call, MCP tool call or sync run that sends 3 requests is 3 calls. Every successful page counts; a retry counts only if it succeeds.
- A webhook event about Truto's own objects (accounts, sync runs) is 1 call when delivered. Record and unified webhook events are free.
- Token refreshes, connecting an account, inbound webhooks and requests Truto refuses before sending never count.

## Truto's own OAuth apps

Customers can connect Google, Microsoft and QuickBooks through Truto's OAuth apps, with no app or security review of your own.

- Google (Truto's CASA Tier 2 app): $35 per 100,000 weighted calls. QuickBooks reads: $500 per 100,000. QuickBooks writes and Microsoft calls are normal $5 calls.
- Every team gets 2,500 Google calls and 2,500 QuickBooks reads free in its first 30 days. On Free, calls through that app then get a `429`; on a paid plan they are billed with no cap.
- On your own OAuth app, every call is a normal API call.

## Verify your team

Until the team is verified, the end user sees "Truto has not verified <team>" on the connect screen, and the team cannot turn off Truto branding (even with Pro). A team admin verifies the team by adding a card in **Settings > Billing**; support@truto.one can also verify a team. `truto whoami -o json` shows `team_verified` (CLI 1.0.50 and later), and `GET /team` returns `is_verified`.

## What an agent can and cannot do here

- Billing is dashboard work for a team admin. `/billing/*` endpoints answer `403` to an API token, so do not try to add a card, read the bill or change a spend limit with the CLI or API. Send the person to https://app.truto.one/settings/billing.
- Before an agent runs a big export, sync or load test on Free, warn the person that it spends the 25,000 monthly calls.

## Limit errors

Each error body has `truto_error_code` and a message with the fix.

| Status, `truto_error_code` | Meaning | Fix |
|---|---|---|
| 429 `free_plan_call_limit` | Free's monthly calls are used; `resets_at` says when they reset | Add a card (Pay as you go), or wait for `resets_at` |
| 402 `free_plan_connection_limit` | Over 25 active connections on Free | Delete a connection, or add a card |
| 429 `truto_app_call_limit` | The free calls on Truto's Google or QuickBooks app are used | Add a card, or connect with your own OAuth app |
| 402 `unified_add_on_required` | A unified API after the 30-day trial, without Pro | Turn on Pro in Settings > Billing, or call the app through the Proxy API |
| 402 `add_on_required` | Another Pro feature (no branding, custom unified models, datastores and the like) without Pro | Turn on Pro in Settings > Billing |
| 429 `spend_limit_reached` | The team's own spend limit, hard stop on | Raise or remove the limit in Settings > Billing |
| 402 `truto_app_balance_empty` | A top-up failed and the balance is empty; Google and QuickBooks calls on Truto's apps are paused | Update the card in Settings > Billing |
| 402 `billing_restricted` | The balance is 14 days unpaid; new connections are paused, existing ones keep working | Pay or update the card in Settings > Billing |
