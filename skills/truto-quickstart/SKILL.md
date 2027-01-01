---
name: truto-quickstart
description: Truto first run — new user, just ran `truto login` or `truto signup` and `truto skills install`. Pick 1-3 apps from the codebase, install them, connect one test account, make a first Proxy, unified or MCP call, then build the integration into the product or agent. Do every step yourself; the person only signs in to the third-party app. Covers the free plan limits that affect a first run.
whenToUse: Read right after `truto login` / `truto signup` and `truto skills install`, when the person says they are starting with Truto, "set up Truto", "connect an app", "add an integration to our product", or "give our agent tools in customer accounts". Not for an existing integration that is already running; use `truto`, `truto-cli` or `truto-operator`.
---

# Truto quickstart

Truto is integration infrastructure that connects SaaS products and AI agents to any app (1,500+ integrations). You were sent here right after `truto login` and `truto skills install`. The person said what they are building:

- **Product**: "a product our customers connect their apps to". Customers connect their own accounts; the product reads and writes their data.
- **Agent**: "an AI agent that works in our customers' apps". The agent calls tools in each customer's account.

They also gave a dashboard URL (`<dashboard URL>`). Use `https://app.truto.one` if none.

Not signed in yet, or no Truto account? Check `truto whoami -o json` first. If it fails, follow https://truto.one/setup.md first (it gets access, then sends you back here). Sign-up is free and self-serve at https://app.truto.one/signup (work email, no card, no sales call). A person must finish the sign-up form and its captcha: you cannot create the account.

The account starts on the Free plan: 25,000 API calls a month, up to 25 connections, every integration, the Proxy API, MCP servers and sync jobs. This first run uses a few dozen calls. Unified APIs are a 30-day trial on Free, then need the Pro add-on. Facts: [Plans and Billing](../truto/references/plans-and-billing.md). Prices: https://truto.one/pricing

Do every step below yourself. Do not ask questions. The only thing the person does is sign in to the third-party app (step 4). Pass `-o json` on every CLI call (the default output is a table). Details live in the `truto`, `truto-cli` and `truto-link-sdk` skills.

## 1. Pick the apps

Read the codebase (README, package manifest, existing integrations, docs, env vars). Pick 1-3 apps.

- Product: the apps their customers will most want to connect.
- Agent: the apps the agent needs inside each customer's account.
- Gmail, Google Calendar or Google Drive read or used by AI: follow the [truto-google-ai](../truto-google-ai/SKILL.md) skill for that app in place of steps 2 to 6. AI uses a sign-in of its own there.

Tell the person which and why, one line each. Then go on.

## 2. Install each app

```bash
truto environment-integrations list --integration-name <app> -o json
```

If the app is listed, use its `id`. Otherwise:

```bash
truto integrations list --name <app> -o json         # get the integration id
truto environment-integrations create --integration-id <id> -o json   # the new row's id is the environment integration id
```

If no integration matches, drop that app and say so. A missing integration can be built free on every plan with `truto integrations build` (see the `truto-integrations-build` skill), or the person can request it and Truto builds it in 48 hours.

## 3. Find or make a test account

```bash
truto accounts list --environment-integration-id <environment-integration-id> -o json
```

If an account with `status` `active` exists, use its `id` and go to step 5. Otherwise go to step 4 with the first app.

## 4. Connect one test account

```bash
truto link-tokens create -b '{"tenant_id":"get-started","environment_integration_id":"<environment-integration-id>"}' -o json
```

The reply is `{"link_token":"..."}`. Truto sets `environment_id` to the signed-in environment; do not add it. Failure table:

| Error | Meaning | Do |
| --- | --- | --- |
| `400` `app_credentials_not_configured` | Your own OAuth app (bring-your-own-app) or AWS STS keys are not set up in this environment for this app | Use the next app and repeat from step 3. If every app fails, stop and say which apps need credentials in the dashboard. |

Connecting an account never counts as an API call.

Open the connect page in the person's browser (`open`, `xdg-open` or `start`):

```
<dashboard URL>/connect-account?link_token=<link_token>
```

Tell them: "Sign in to <app> in the page that opened, then come back." Until the team is verified, the page says "Test connection" in place of the team's name to anybody who is not signed in to Truto as its member. That is expected on a Free team and does not block the test. Adding a card in Settings > Billing verifies the team. If the connect page shows a connection-limit error (`402` `free_plan_connection_limit` or `400` `truto_app_connection_limit`: Free cap of 25 connections, or the cap on Truto's own Google or QuickBooks app; `402` `billing_restricted`: 14 days unpaid; `402` `test_connection_limit`: 20 connects in 24 hours on a Free team that isn't verified), the link token is fine. The person deletes a test connection or adds a card in Settings > Billing, or you use another app. At `test_connection_limit`, they add a card, or connect again at `resets_at`. Poll every 10 seconds, up to 10 minutes:

```bash
truto accounts list --environment-integration-id <environment-integration-id> -o json
```

Stop when an account has `status` `active`. Its `id` is the account id. On timeout, say the link is still valid (7 days) and print it.

## 5. First call

**Product**

```bash
truto capabilities <account-id> -o json
```

Under `unified.resources`, each entry has `api_name` and `name`. If one fits the app, call it, then show 3 records:

```bash
truto unified <api_name> <resource> -a <account-id> -q limit=3 -o json
```

If `unified` is empty, or the call fails with `402 unified_add_on_required` (the catalog unified APIs need the Pro add-on after the 30-day trial), pick a `proxy.resources` name and call it. The Proxy API is on every plan and is the default choice when the person has no Pro:

```bash
truto proxy <resource> -a <account-id> -o json
```

**Agent**

```bash
truto mcp-tokens create <account-id> -n first-agent -o json
```

The reply has a `url`. It is the MCP endpoint; the token in it is the credential. Keep it secret. The endpoint is stateless: no `initialize` needed.

```bash
curl -s -X POST "<url>" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
curl -s -X POST "<url>" -H 'content-type: application/json' \
  -d '{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"<read-only tool>","arguments":{}}}'
```

Pick a read-only tool (a list or get tool, never create, update or delete). Show the result. Each request the tool sends to the app that the app answers with a 2xx is 1 API call. `--tool-exposure discovery` (instead of the default `all`) exposes fewer tools to the model; see `truto mcp-tokens create --help`. If a call returns `429` with a `truto_error_code`, it is a plan limit (see [Plans and Billing](../truto/references/plans-and-billing.md)); with no code, it is a rate limit: wait `Retry-After`.

## 6. Build it in

- **Product**: default to the Proxy API (`GET https://api.truto.one/proxy/<resource>?integrated_account_id=<id>`; every plan). Use a unified API (`GET https://api.truto.one/unified/<api>/<resource>?integrated_account_id=<id>`) when the product needs one schema across many apps in a category and the team has, or will add, the Pro add-on. Keep the API token on the backend. Add a Connect button with `@truto/truto-link-sdk`: the backend mints a link token per customer (`tenant_id` = your customer id), the browser calls `authenticate`. See the `truto` and `truto-link-sdk` skills.
- **Agent**: give the agent MCP tools per customer account. When a customer connects, create an MCP token for their account (`POST /integrated-account/<id>/mcp`, or `truto mcp-tokens create`) and load that `url` as an MCP server for that customer's runs only. See the `truto` and `truto-cli` skills.

Before production, tell the person: the Free plan stops at 25,000 calls a month (`429 free_plan_call_limit`). Adding a card in Settings > Billing (https://app.truto.one/settings/billing) moves the team to Pay as you go (25,000 calls free every month, then $5 per 100,000, connections free), removes the "Test connection" notice, lifts the [limits of a Free team that isn't verified](../truto/references/plans-and-billing.md#free-teams-that-arent-verified) (for example 300 requests in 60 s, and 10,000 webhook deliveries in 24 hours) and gives 30-day logs. You cannot add the card: `/billing/*` answers `403` to an API token.

Make the change in the codebase, run its checks, and tell the person what you built and how to try it.
