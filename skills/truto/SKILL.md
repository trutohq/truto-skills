---
name: truto
description: Truto integration infrastructure for SaaS products and AI agents (1,500+ integrations). Use for unified, proxy and custom API calls, integrated accounts (connections), tenants, environments, Truto Link connection flows, webhooks, MCP servers, sync jobs, plans, pricing, API call limits, team verification and plan-limit 402/429 errors, and for writing application code against api.truto.one.
whenToUse: Truto, api.truto.one, unified API, proxy API, custom API, integrated account, connection, tenant, environment, link token, Truto Link, connection flow, webhook, MCP server, sync job, capabilities, plans, pricing, free plan, Pay as you go, Pro add-on, billing, team verified, rate limit, plan limit, 402 add_on_required, 402 unified_add_on_required, 429 free_plan_call_limit. Use to explain how a Truto concept works, to write backend code that calls Truto, and to answer which plan a feature needs.
---

# Truto: Integration Infrastructure for SaaS Products and AI Agents

Truto is integration infrastructure that connects SaaS products and AI agents to any app. It has 1,500+ integrations (also called connectors) and 29 pre-built unified APIs.

Building one integration is easy now. Running it for every customer is the hard part: each customer's auth and token refresh, rate limits, pagination, webhooks, and the app changing its API. Truto runs that part.

- **SaaS products**: customers connect their accounts in Truto's Connect UI (Truto Link). Your backend calls each app through the **Proxy API** (the app's own API, any app) or a **unified API** (one schema per category).
- **AI agents**: each connected account gets its own MCP server, scoped by method and tag, with an expiry. It works in Claude, ChatGPT and Cursor. See [MCP Tokens](./references/mcp-tokens.md). For Gmail, Google Calendar or Google Drive, follow the [truto-google-ai](../truto-google-ai/SKILL.md) skill: AI uses a sign-in of its own there.
- **Pass-through by default**: Truto reads each app live and keeps no copy of customer records. Sync jobs can copy data to your own datastore.
- **Missing integration**: build it from the app's API docs with `truto integrations build` (free on every plan), or ask Truto to build it (48 hours).

Use this skill to **explain** a Truto concept and to **build** with it: API calls, webhook handlers, connection UIs, and data-access code that runs in the person's product. Answer from this skill and its [references](#references), not from memory.

There is nothing to install to use the unified, proxy or custom API. You call them over HTTPS against a connected integrated account (`GET /unified/{model}/{resource}?integrated_account_id=...`). Setup means connecting an account. For terminal admin and debugging, use the [Truto CLI skill](../truto-cli/SKILL.md). For a first run from nothing, use the `truto-quickstart` skill. For a live workspace that misbehaves, use the `truto-operator` skill.

**Important:** the Truto API token (`TRUTO_API_TOKEN`) is for the backend only. Never put it in browser or client-side code.

## Which plan does this need

[Plans and Billing](./references/plans-and-billing.md) holds all plan facts. https://truto.one/pricing is the source of truth for prices, and [Plan limits](https://truto.one/docs/api-reference/overview/plan-limits) lists every limit value; `truto limits` (or `GET /team/{id}/limits`) shows this team's limits and what it used. For Gmail, Calendar, Drive and other Google apps (weights per call, Truto's app vs your own), read the [Google on Truto guide](https://truto.one/docs/guides/integrations/google). The short version:

| You want | Plan |
|---|---|
| Proxy API, MCP servers, sync jobs, webhooks, custom integrations (CLI), your own OAuth apps, branded Connect UI | Every plan, Free included (Free: 25,000 API calls a month, up to 25 connections) |
| More than 25,000 calls a month or more than 25 connections | Pay as you go: add a card in the dashboard, Settings > Billing |
| Unified APIs, custom unified models, datastores, white-label Connect UI, own OAuth redirect domain, SSO/SCIM, log streaming, own key store | Pro add-on (+$499 a month on a paid plan). Free has a 30-day trial |

**Default to the Proxy API** when the person has no Pro. Suggest unified when they want one schema across apps in a category and have or will add Pro.

An agent cannot read or change billing: `/billing/*` answers `403` to an API token. Send the person to https://app.truto.one/settings/billing.

### What counts as an API call

Each request Truto sends to an app for you that the app answers with a 2xx. A failed request is free, but do not loop a failing call: fix the cause first. A unified call, MCP tool call or sync job that sends 3 requests is 3 calls. Every successful page counts. Token refreshes, connecting an account and inbound webhooks never count. From 1 January 2027, 00:00 UTC, a webhook about a changed record is 1 call when delivered, or free when Truto already made a counted request to fetch the record; every other webhook is free. Full rules: [Plans and Billing](./references/plans-and-billing.md#what-counts-as-a-call). Before a big export, sync or load test on Free, warn the person that it spends the 25,000 monthly calls.

### Errors to handle in every integration

Truto's own errors carry `truto_error_code`. Branch on it, not on the message.

| Status, `truto_error_code` | Do this |
|---|---|
| 429, no `truto_error_code`, no `truto_is_remote_error` | Truto's rate limit. Wait `Retry-After` seconds, then retry. Limits: 50 requests per 10 s per integrated account, 100 per 1 s and 500 per 10 s per API token |
| 429 with `truto_is_remote_error: true` | The app's own limit. Back off by `Retry-After` (if there is none, back off exponentially) and slow that account down |
| 429 `free_plan_call_limit` | The 25,000 free calls are used. Tell the person to add a card, or wait for `resets_at` |
| 429 `plan_api_rate_limit` | More than 250 API requests in 10 s across the team on Free (1,000 on Pay as you go). A Free team that isn't verified: 300 in 60 s, 30 in 60 s through Truto's own OAuth apps, or 30 test calls in an hour. Wait `Retry-After`, then retry |
| 429 `people_limit_reached` | A Free team that isn't verified: the call would reach more than 10 people in an hour or 20 in 24 hours, so it was not sent. With `Retry-After`, wait for it. Without, send the call to fewer people. Or ask the person to add a card |
| 402 `free_plan_batch_limit` | A Free team that isn't verified: a batch stops after 100 requests or 60 s. Never send the whole batch again: [find what is left](./references/plans-and-billing.md#when-a-batch-stops) |
| 402 `unified_add_on_required` | Unified API without Pro, after the trial. Use the Proxy API, or ask the person to turn on Pro |
| 402 `add_on_required` | Another Pro feature without Pro. Ask the person to turn on Pro |
| 402 `free_plan_connection_limit`, 402 `billing_restricted`, 400 `truto_app_connection_limit` | Over 25 connections on Free (25 already on a team that isn't verified), 14 days unpaid, or a limit your team's plan sets on Truto's own OAuth app (no standard plan does). Shown when the end user finishes connecting. Needs a card or payment in the dashboard; for `truto_app_connection_limit`, the developer can also connect with their own OAuth app |
| 401 with `truto_is_remote_error: true` | The app rejected the account's credentials (`needs_reauth`). Reconnect it (see [Connection Flow](./references/connection-flow.md#reconnecting-an-existing-account)) |
| 401 without `truto_is_remote_error` | The caller's Truto API token is wrong. Check `TRUTO_API_TOKEN` and its environment |
| 403 with `truto_error_insight.forbidden_error.value.missing_scopes` | Reconnect the account with the added scopes |

The full list is in [Plans and Billing](./references/plans-and-billing.md#limit-errors). Never retry a `402`. `free_plan_call_limit` and `spend_limit_reached` wait for `resets_at` or need a fix. `truto_app_call_limit` never resets (add a card or use your own OAuth app). `plan_api_rate_limit` and `plan_concurrent_sync_runs` clear after `Retry-After`. So does `people_limit_reached`, but with no `Retry-After` waiting never helps. `plan_daily_limit` clears at `resets_at` (00:00 UTC). A `429` with no `truto_error_code` and no `truto_is_remote_error` is a Truto rate limit (wait `Retry-After`); one with `truto_is_remote_error: true` is the app's.

## When to Use

- Explaining what a Truto concept is (unified/proxy/custom API, integrated account, tenant, environment, sync job, webhook, workflow, MCP token)
- Writing API calls to read or write data through Truto (unified, proxy or custom)
- Building a connection flow for end users with Truto Link
- Adding webhook handlers for Truto events
- Pagination, error handling and retry logic for Truto calls
- Choosing between unified, proxy and custom APIs
- Plans, pricing, going to production, verifying a team, or a plan-limit `402`/`429`

## Get access and install the CLI

Check what is already set up, in this order: `truto whoami -o json`, `TRUTO_API_TOKEN`, or a Platform MCP at `https://api.truto.one/platform/mcp`. If none works:

1. The person has no account. Sign-up is free and self-serve at https://app.truto.one/signup (work email, no card, no sales call; US or EU data region). A person must finish the form: an agent cannot solve the captcha. Or the person runs `truto signup` (CLI 1.0.49 and later).
2. The person has an account. Run `truto login -p <profile>`; the person approves in the browser.
3. For other routes (agent registration by email, Platform MCP with OAuth, a dashboard-made API token), follow https://truto.one/auth.md.

Install the CLI to explore and test from a terminal before porting a call into code:

```bash
# Linux / macOS
curl -fsSL https://cli.truto.one/install.sh | bash
truto login            # opens the browser; or: truto login --token "$TRUTO_API_TOKEN"
truto whoami -o json
```

```powershell
# Windows (PowerShell)
irm https://cli.truto.one/install.ps1 | iex
truto login
truto whoami -o json
```

Get an API token with `truto login`, `truto signup` or agent registration ([auth.md](https://truto.one/auth.md)), or make one in the dashboard. `truto api-tokens` can only list and get tokens. For the full command surface and admin workflows, see the [Truto CLI skill](../truto-cli/SKILL.md). For a guided Day-1 walkthrough, see [Getting Started](./references/getting-started.md).

## Core Concepts

| Concept                     | Description                                                                          | Reference                                                              |
| --------------------------- | ------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| **Environment**             | Isolated workspace that scopes all resources. An API token is tied to one environment. | [Core Resources](./references/core-resources.md)                       |
| **Integration**             | A third-party app definition (Salesforce, Jira, Slack). 1,500+ in the catalog.       | [Core Resources](./references/core-resources.md)                       |
| **Environment Integration** | An integration installed in one environment, with optional config overrides.         | [Core Resources](./references/core-resources.md)                       |
| **Integrated Account**      | A connected instance of an integration for one tenant (your customer). Also called a connection; connections are free and count toward Free's limit of 25. | [Core Resources](./references/core-resources.md)                       |
| **Tenant**                  | An environment-scoped external identity (your customer) that owns integrated accounts. Managed via `/tenant`; created explicitly or auto-created on first connection. | [Core Resources](./references/core-resources.md#tenants)               |
| **Unified API**             | One schema for CRUD across the apps in a category (29 pre-built). Needs Pro (30-day trial on Free). | [Unified API](./references/unified-api.md)                             |
| **Proxy API**               | Pass-through to the app's own API. On every plan.                                    | [Proxy & Custom API](./references/proxy-and-custom-api.md)             |
| **Custom API**              | Your own endpoints with custom routing logic.                                        | [Proxy & Custom API](./references/proxy-and-custom-api.md)             |
| **MCP server**              | One per connected account, scoped by method and tag, with an expiry, for AI agents.  | [MCP Tokens](./references/mcp-tokens.md)                               |
| **Sync Job**                | Scheduled or on-demand data sync from integrated accounts. Every successful request counts as a call. | [Sync Jobs](./references/sync-jobs.md)                                 |
| **Webhook**                 | HTTP callbacks for events.                                                           | [Webhooks & Notifications](./references/webhooks-and-notifications.md) |
| **Datastore**               | Your own storage (S3, GCS, Azure Blob Storage, Postgres, BigQuery, Snowflake, Pinecone) for sync job output. Needs Pro. | [Datastores](./references/datastores.md)                               |
| **Workflow**                | Event-driven automation triggered by Truto events.                                   | [Workflows](./references/workflows.md)                                 |

## When to Use Unified vs Proxy vs Custom API

| Use Case                                         | API               | Why                                                             |
| ------------------------------------------------ | ----------------- | --------------------------------------------------------------- |
| One CRUD schema across apps in a category        | **Unified**       | Same request and response shape for every app. Pro add-on (30-day trial on Free); without it: `402 unified_add_on_required` |
| Native API features not in the unified schema    | **Proxy**         | Full access to the app's own endpoints. On every plan           |
| Custom business logic or transformations         | **Custom**        | Your own endpoints with custom routing                          |
| Bulk operations with dependencies                | **Batch Request** | Many API calls with a dependency graph in one request. Each successful sub-request is a call |

## Discover Capabilities Before Calling

**Whenever you're about to write a `fetch()` to `/unified/...`, `/proxy/...`, or `/custom/...`, hit the capabilities endpoint first.** Resource and method names are integration-specific (HubSpot has `contacts`/`companies`/`deals`, Bigcommerce has `products`/`orders`/`customers`, etc.). Hard-coding them from memory is the most common LLM-introduced bug in Truto integration code. Capabilities is the single source of truth. If the route is not in `unified`, use `proxy`.

Two equivalent endpoints, both returning the same shape:

```
GET https://api.truto.one/integrated-account/{integrated_account_id}/capabilities[?type=proxy|unified|all]
GET https://api.truto.one/integration/{integration_slug_or_id}/capabilities[?type=proxy|unified|all]
```

- Use the **integrated-account** variant when you have a connected account UUID and want to know what *that* account can do (factoring in env-level overrides).
- Use the **integration** variant before any account is connected (catalog browsing, deciding which integrations to support).

```typescript
type CapabilitiesResponse = {
  integration: { id: string; name: string; label: string; category: string };
  environment_id?: string;
  proxy: Array<{
    resource: string;
    methods: Array<{
      method: "list" | "get" | "create" | "update" | "delete" | string;
      name: string;
      description: string | null;
      has_description: boolean;
      has_query_schema: boolean;
      has_body_schema: boolean;
      has_response_schema: boolean;
      api_documentation_url: string | null;
    }>;
  }>;
  unified: Array<{
    model: string;
    model_label: string;
    resource: string;
    description: string | null;
    docs_url: string | null;
    methods: string[];
    env_overridden: boolean;
  }>;
  auth: {
    formats: string[];
    fields: Array<{ name: string; label: string; type: string; required: boolean }>;
    documentation_link?: string;
  };
  ai_readiness: { proxy_methods: number; proxy_methods_with_descriptions: number; ai_ready_score: number };
  account?: { id: string; status: string; authentication_method: string; is_blocked: boolean };
};

async function getCapabilities(accountId: string): Promise<CapabilitiesResponse> {
  const res = await fetch(
    `https://api.truto.one/integrated-account/${accountId}/capabilities?type=all`,
    { headers: { Authorization: `Bearer ${process.env.TRUTO_API_TOKEN}` } }
  );
  if (!res.ok) throw new Error(`Capabilities failed: ${res.status}`);
  return res.json();
}

const caps = await getCapabilities(accountId);
const proxyResources = caps.proxy.map(r => r.resource);
const unifiedRoutes = caps.unified.map(u => `${u.model}/${u.resource}`);

// Build calls only for routes the account actually exposes:
if (caps.unified.some(u => u.model === "crm" && u.resource === "contacts" && u.methods.includes("list"))) {
  const r = await fetch(
    `https://api.truto.one/unified/crm/contacts?integrated_account_id=${accountId}`,
    { headers: { Authorization: `Bearer ${process.env.TRUTO_API_TOKEN}` } }
  );
}
```

Capabilities responses are cheap and stable per integration version. **Cache them per `integration_id` server-side** (see [Discovering Capabilities](./references/discovering-capabilities.md) for the full reference, query-param filters, caching guidance, and patterns for both endpoints). The companion CLI command is `truto capabilities <slug-or-uuid>` — same shape, instant to try in a terminal before porting into code.

## Getting Started

> **Trying it first?** Try each call with the CLI (see [Get access and install the CLI](#get-access-and-install-the-cli)), then port it to code. The full walkthrough is [Getting Started](./references/getting-started.md).

### 1. Get an API token

Make it in the [Truto Dashboard](https://app.truto.one) (Settings > API tokens), or get one with `truto login`, `truto signup` or agent registration ([auth.md](https://truto.one/auth.md)). Store it as `TRUTO_API_TOKEN` on the backend only.

### 2. Create a backend route for link tokens

The route must handle **both** new connections and reconnections from the start. This stops users from creating duplicate accounts when a connection fails.

```typescript
app.post("/api/truto/link-token", async (req, res) => {
  const { tenantId, integratedAccountId } = req.body;

  // Reconnect an existing account, or create a new one
  const body = integratedAccountId
    ? { integrated_account_id: integratedAccountId, persist_previous_context: true }
    : { tenant_id: tenantId };

  const response = await fetch("https://api.truto.one/link-token", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.TRUTO_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) return res.status(response.status).json(await response.json());

  const { link_token } = await response.json();
  res.json({ linkToken: link_token });
});
```

[Getting Started](./references/getting-started.md#step-5--write-the-link-token-route-in-your-app) has this route for Next.js and Hono / Cloudflare Workers. Handle these refusals and show them to whoever runs the environment, not to the end user: `400 app_credentials_not_configured` (reconnect branch only; an admin must add app credentials). Connection limits (`402 free_plan_connection_limit`, `402 billing_restricted`, `400 truto_app_connection_limit`) are checked when the end user finishes connecting, not when the link token is minted. They show in the Connect UI and on `POST /integrated-account`. Surface them to whoever runs the environment.

When reconnecting, pass `integrated_account_id` instead of `tenant_id`. The same `integrated_account_id` stays, so sync jobs, webhooks and references keep working. `persist_previous_context: true` keeps the previous custom context. Link tokens are single-use and expire after 7 days.

### 3. Embed Truto Link in your frontend

```bash
npm install @truto/truto-link-sdk
```

```typescript
import authenticate from "@truto/truto-link-sdk";

async function getLinkToken(body: Record<string, string>) {
  const res = await fetch("/api/truto/link-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const { linkToken } = await res.json();
  return linkToken;
}

async function openTrutoLink(linkToken: string) {
  try {
    const result = await authenticate(linkToken);
    console.log("Connected:", result.integrated_account_id);
    return result;
  } catch (err) {
    if (err === "closed") {
      console.log("User closed the connection dialog");
    } else {
      console.error("Connection failed:", err);
    }
    throw err;
  }
}

// New connection
await openTrutoLink(await getLinkToken({ tenantId: "tenant-123" }));

// Reconnect an existing account (for example, an expired OAuth token)
await openTrutoLink(await getLinkToken({ integratedAccountId: "existing-account-id" }));
```

Until a team admin adds a card in Settings > Billing, people outside a Free team see "Test connection" on the connect screen in place of the team's name, logo and colours, and the team can connect and reconnect 20 times in 24 hours (`402 test_connection_limit`). White-label branding needs Pro and a verified team. See [Plans and Billing](./references/plans-and-billing.md#verify-your-team). For popup mode, same-window redirects, RapidForm, file pickers and errors, see the **Truto Link SDK** skill.

### 4. Wait for the account to become active

After connect, Truto runs post-install and validation steps. Listen for the `integrated_account:active` webhook event before you call the account. Lifecycle and all events: [Connection Flow](./references/connection-flow.md).

```typescript
app.post("/webhooks/truto", async (req, res) => {
  const event = req.body;

  switch (event.event) {
    case "integrated_account:active":
      // Ready: store the integrated_account_id, start syncing, enable features
      await onAccountReady(event.payload);
      break;

    case "integrated_account:post_install_error":
    case "integrated_account:validation_error":
      // Connection failed: notify the user or retry
      await onAccountError(event.payload);
      break;
  }

  res.sendStatus(200);
});
```

You can also use [Workflows](./references/workflows.md) to start a sync job when an account becomes active.

> **Tip.** To get a working `integrated_account_id` before the webhook exists, run `truto accounts list -o json` and copy one.

### 5. Read data (unified API, needs Pro or the trial)

```typescript
const accountId = "<integrated_account_id>";

const response = await fetch(
  `https://api.truto.one/unified/crm/contacts?integrated_account_id=${accountId}`,
  { headers: { "Authorization": `Bearer ${process.env.TRUTO_API_TOKEN}` } }
);

const { result, next_cursor } = await response.json();
```

Pass `next_cursor` back as `?next_cursor=...` for the next page. `next_cursor` is opaque. Send it back exactly as you received it, and don't read, check or build it: its format can change at any time, also between two pages of one list. It can be a number on one page and a long text on the next. If you store a cursor to go on later, store the list and the filters it came from with it. In a URL, encode it as you would any query value (`URLSearchParams`, or `curl -G --data-urlencode`).

Each successful page is one call. A `402 unified_add_on_required` means no Pro: use the Proxy API (step 7).

### 6. Write data

```typescript
const response = await fetch(
  `https://api.truto.one/unified/crm/contacts?integrated_account_id=${accountId}`,
  {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.TRUTO_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      first_name: "Jane",
      last_name: "Doe",
      email: "jane@example.com",
    }),
  }
);
```

### 7. Use the Proxy API (every plan)

Use it for the app's native fields and when the person has no Pro. Take the resource name from capabilities, not from memory.

```typescript
const response = await fetch(
  `https://api.truto.one/proxy/contacts?integrated_account_id=${accountId}`,
  { headers: { "Authorization": `Bearer ${process.env.TRUTO_API_TOKEN}` } }
);
```

## Authentication

All API requests use Bearer token authentication. The API token is server-side only. See [Authentication](./references/authentication.md) for API tokens, link tokens, integrated account tokens and MCP tokens.

## References

### Start here

| Document                                                                 | Topics                                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [Plans and Billing](./references/plans-and-billing.md)                   | Sign-up, Free vs Pay as you go vs Pro, what counts as a call, Truto's own OAuth apps, verifying a team (a card in Settings > Billing), plan-limit `402`/`429` errors |
| [Getting Started](./references/getting-started.md)                       | Day-1 tutorial: CLI install → login → connect a test account → write the link-token route → first unified API call → port the same call into code |

### Customization (the most-used "extend the platform" surfaces)

| Document                                                                 | Topics                                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [Authoring Integrations](./references/authoring-integrations.md)         | Author a brand-new integration definition from scratch: full `integration.config` schema, all five credential formats, resources/methods, pagination, rate-limit, inbound webhook receiver, lifecycle actions, plus `truto integrations init/validate/create` workflow and an Acme CRM worked example |
| [Customizing Integrations](./references/customizing-integrations.md)     | Per-environment HTTP-layer overrides: auth, pagination, rate-limit, webhook, and `override.resources`. The API stores `override` as sent — send the complete object over HTTP; CLI 1.0.55+ `update` needs `--merge-override` or `--replace-override` when a body would drop part of it; `override-*` helpers fetch+merge one slot for you |
| [Unified API Customization](./references/unified-api-customization.md)   | Modifying existing unified API mappings per environment, per-account overrides, creating your own custom unified models |

### Core API surface

| Document                                                                 | Topics                                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [Discovering Capabilities](./references/discovering-capabilities.md)     | **Read first when writing data-access code.** `/integration/<slug>/capabilities` and `/integrated-account/<id>/capabilities` endpoints, response TypeScript type, query-param filters, caching guidance, common patterns (route guards, dynamic UI, "what can this account do?") |
| [Unified API](./references/unified-api.md)                               | Unified CRUD, meta endpoints, pagination, SuperQuery                                    |
| [Proxy & Custom API](./references/proxy-and-custom-api.md)               | Proxy pass-through, custom endpoints, **authoring custom-API handlers**, batch requests |
| [Authentication](./references/authentication.md)                         | API tokens, link tokens, integrated account tokens, auth patterns                       |
| [MCP Tokens](./references/mcp-tokens.md)                                 | MCP protocol tokens; method/tag filters; `tool_exposure: discovery`; method-level `tool_tags`; array bodies under `body` |
| [Connection Flow](./references/connection-flow.md)                       | Connection lifecycle, reconnecting accounts, webhook events, post-connection automation |
| [Core Resources](./references/core-resources.md)                         | Environments, integrations, integrated accounts, tenants, teams                          |
| [Integrated Account Context](./references/integrated-account-context.md) | Context field lifecycle, credentials, instance config, usage in APIs/sync/workflows     |

### Automation & data movement

| Document                                                                 | Topics                                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [Sync Jobs](./references/sync-jobs.md)                                   | Sync jobs, runs, cron triggers, templates, run state; runs that say `completed` but missed records, and how to hold the saved time |
| [Webhooks & Notifications](./references/webhooks-and-notifications.md)   | Webhooks, notification destinations, inbound webhooks                                   |
| [Datastores](./references/datastores.md)                                 | External storage destinations (S3, GCS, Azure Blob Storage, Postgres, BigQuery, Snowflake, Pinecone) for sync job output |
| [Workflows](./references/workflows.md)                                   | Event-driven automations triggered by Truto events                                      |
| [Daemon Jobs](./references/daemon-jobs.md)                               | Background processing tasks and runs                                                    |

### Operational

| Document                                                                 | Topics                                                                                  |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| [Files & Logs](./references/files-and-logs.md)                           | File uploads and API/operation log queries                                              |
| [Static Gates](./references/static-gates.md)                             | Static-IP egress proxies for an account's outbound API calls                            |


## Companion Skills

- **Truto CLI** — for setup tasks (creating integrations, connecting test accounts, exploring resources, debugging API calls). The CLI is an admin and debugging tool you run in the terminal; this skill is for the integration code that lives in your application.
- **Truto Link SDK** — for embedding the Truto connection UI in a frontend application using `@truto/truto-link-sdk` (popup mode, RapidForm, file pickers, error handling).
- **[truto-google-ai](../truto-google-ai/SKILL.md)** — for Gmail, Google Calendar and Google Drive in an AI product or agent, from the sign-in for AI agents to new-mail push and approvals.
- **truto-jsonata** — for writing JSONata expressions inside Truto config: unified API mapping overrides (`response_mapping`, `query_mapping`, `request_body_mapping`, `error_mapping`, etc.), custom unified model definitions, per-account overrides, environment integration overrides (auth/pagination/rate-limit/webhooks), sync job templates, workflows, daemon jobs, and scheduled actions. Documents the custom `$` functions added by `@truto/truto-jsonata` on top of standard JSONata. Pair with [Unified API Customization](./references/unified-api-customization.md) when modifying unified mappings — use **`truto jsonata eval`** to test any expression locally (see [Iterate locally](./references/unified-api-customization.md#3-iterate-locally)).

