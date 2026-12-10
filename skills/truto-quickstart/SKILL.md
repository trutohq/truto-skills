---
name: truto-quickstart
description: First-run setup for a new Truto user. After `truto login` and `truto skills install`, pick 1-3 apps from the codebase, install them, connect one test account, make a first API or MCP call, then build the integration into the product or agent. Do every step yourself; the person only signs in to the third-party app.
whenToUse: A new Truto user just ran truto login and truto skills install and told you to read this skill - pick apps from the codebase, install them, connect a test account, make a first call, then build the integration into their product or agent.
---

# Truto quickstart

You were sent here right after `truto login` and `truto skills install`. The person said what they are building:

- **Product**: "a product our customers connect their apps to". Customers connect their own accounts; the product reads and writes their data.
- **Agent**: "an AI agent that works in our customers' apps". The agent calls tools in each customer's account.

They also gave a dashboard URL (`<dashboard URL>`). Use `https://app.truto.one` if none.

Not signed in yet, or no Truto account? Follow https://truto.one/setup.md first. It asks the person a few questions, gets access, then sends you back here.

Do every step below yourself. Do not ask questions. The only thing the person does is sign in to the third-party app (step 4). Pass `-o json` on every CLI call (the default output is a table). Details live in the `truto`, `truto-cli` and `truto-link-sdk` skills.

## 1. Pick the apps

Read the codebase (README, package manifest, existing integrations, docs, env vars). Pick 1-3 apps.

- Product: the apps their customers will most want to connect.
- Agent: the apps the agent needs inside each customer's account.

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

If no integration matches, drop that app and say so.

## 3. Find or make a test account

```bash
truto accounts list --environment-integration-id <environment-integration-id> -o json
```

If an account with `status` `active` exists, use its `id` and go to step 5. Otherwise go to step 4 with the first app.

## 4. Connect one test account

```bash
truto link-tokens create -b '{"tenant_id":"get-started","environment_integration_id":"<environment-integration-id>"}' -o json
```

The reply is `{"link_token":"..."}`. Truto sets `environment_id` to the signed-in environment; do not add it. If the call fails with `app_credentials_not_configured`, the app has no app credentials set up: use the next app and repeat from step 3. If every app fails, stop and say which apps need credentials in the dashboard.

Open the connect page in the person's browser (`open`, `xdg-open` or `start`):

```
<dashboard URL>/connect-account?link_token=<link_token>
```

Tell them: "Sign in to <app> in the page that opened, then come back." Poll every 10 seconds, up to 10 minutes:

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

If `unified` is empty, or the call fails with `402 unified_add_on_required` (unified APIs are part of the Pro add-on, with a 30-day trial on Free), pick a `proxy.resources` name and call it:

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

Pick a read-only tool (a list or get tool, never create, update or delete). Show the result.

## 6. Build it in

- **Product**: add the apps through the unified API (`GET https://api.truto.one/unified/<api>/<resource>?integrated_account_id=<id>`), and the proxy API where an app has no unified API. Keep the API token on the backend. Add a Connect button with `@truto/truto-link-sdk`: the backend mints a link token per customer (`tenant_id` = your customer id), the browser calls `authenticate`. See the `truto` and `truto-link-sdk` skills.
- **Agent**: give the agent MCP tools per customer account. When a customer connects, create an MCP token for their account (`POST /integrated-account/<id>/mcp`, or `truto mcp-tokens create`) and load that `url` as an MCP server for that customer's runs only. See the `truto` and `truto-cli` skills.

Make the change in the codebase, run its checks, and tell the person what you built and how to try it.
