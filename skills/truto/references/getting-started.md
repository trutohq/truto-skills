# Getting Started with Truto (Day-1 Tutorial)

Truto is integration infrastructure that connects SaaS products and AI agents to any app (1,500+ integrations). This is the fastest path from a new account to your backend making real calls against a real connected account. It uses the **Truto CLI** to set up and explore, and the **Truto API** for the code that ships in your product. It takes about 15 minutes.

Everything up to Step 3 runs on the Free plan (25,000 API calls a month, up to 25 connections, no card). Unified APIs in Step 4 are a 30-day trial on Free, then need the Pro add-on; the Proxy API works on every plan. See [Plans and Billing](./plans-and-billing.md). Fresh machine with nothing set up? Start from https://truto.one/setup.md and the `truto-quickstart` skill.

## What you'll build

By the end of this tutorial you'll have:

1. The Truto CLI installed and authenticated.
2. A test integrated account connected through a link token and Truto's connect page.
3. A backend route that mints link tokens for your end-users.
4. A backend webhook handler that knows when an account is ready.
5. A first unified-API call against the connected test account — the same call your app will make in production.

## Prerequisites

- A Truto account. Sign-up is free and self-serve at https://app.truto.one/signup (work email, no card, no sales call; pick US or EU data region). A person must finish the form, because of a captcha. Or the person runs `truto signup` (CLI 1.0.49 and later).
- A team and an environment. Sign-up creates them. The API does not create environments.
- An API token for that environment, created in the dashboard. Store it as `TRUTO_API_TOKEN` in your shell. (`truto login` in Step 1 saves a token for you after browser approval, so you can skip this for local work.)
- Node.js 18+ (for the link-token route examples) or any backend that can speak HTTP.

> Why the dashboard? Environments and team membership are intentionally not API-creatable (a token also comes from `truto login`, `truto signup` or agent registration) — they're the **bootstrap** that everything else hangs off. Once you have a token, the CLI and API can do everything else.

---

## Step 1 — Install and authenticate the CLI

**Linux / macOS:**

```bash
curl -fsSL https://cli.truto.one/install.sh | bash
```

This drops the `truto` binary in `~/.truto/bin`. Add it to your `PATH` if your shell didn't pick it up.

**Windows (PowerShell):**

```powershell
irm https://cli.truto.one/install.ps1 | iex
```

Installs to `%USERPROFILE%\.truto\bin\truto.exe`. Open a new terminal after install.

Check what is already set up, then sign in:

```bash
truto whoami -o json          # already signed in? you are done
truto login                   # opens the browser; approve there
truto login --token "$TRUTO_API_TOKEN"   # or: non-interactive, with a dashboard API token
```

On Windows PowerShell, use `$env:TRUTO_API_TOKEN` instead of `"$TRUTO_API_TOKEN"`. Add `-p <profile>` to use a named profile.

`truto whoami` prints your profile, API URL, user, and team (and `team_verified` from CLI 1.0.50). If you see your team name, you're in.

> **Tip.** Skip `truto login` entirely by setting `TRUTO_API_TOKEN` and passing `--token "$TRUTO_API_TOKEN"` on every command. Useful for CI; `login` is the easier path for local development.

---

## Step 2 — Discover what's available

Before you write any code, spend 60 seconds exploring what your environment already has.

```bash
truto environments list -o json
truto environment-integrations list -o json
truto integrations list -o json
```

The first command shows the environment your token belongs to. The second shows integrations already enabled in that environment (these are the ones your customers can connect via Truto Link). The third shows every integration the platform supports — the catalog you can install from.

If your environment doesn't have anything installed yet, the dashboard's "Integrations" page lets you install one in a click. Or, from the CLI:

```bash
truto environment-integrations create -b '{"integration_id":"<integration-id>"}'
```

Use `truto integrations list --name <name> -o json` to find the `integration_id` by slug (e.g. `hubspot`, `salesforce`).

---

## Step 3 — Connect a test account

For the rest of this tutorial we'll use a **test account**: sign in to the third-party app with the vendor's test or developer account, not a customer's live one.

Mint a link token from the CLI and open the connect page with it:

```bash
truto link-tokens create --tenant-id "test-tenant-123" -o json
# → {"link_token":"..."}
```

Open `https://app.truto.one/connect-account?link_token=<link_token>` in a browser, pick the integration and sign in with the test account. Steps 5 and 6 build the same flow into your app.

Two things to know. Connections are free, but Free allows up to 25 of them (a `402 free_plan_connection_limit` means delete one or add a card). Until a team admin adds a card in Settings > Billing, the connect screen says "Test connection" in place of the team's name, logo and colours to everybody outside the team. That is fine for testing, but the team can connect and reconnect only 20 times in 24 hours (`402 test_connection_limit`) and has [a few more limits](./plans-and-billing.md#free-teams-that-arent-verified). See [Verify your team](./plans-and-billing.md#verify-your-team).

To grab the account from the CLI:

```bash
truto accounts list --tenant-id "test-tenant-123" -o json
```

Save the `id` field as `$ACCOUNT_ID`. We'll use it everywhere below.

---

## Step 4 — Make your first unified-API call from the CLI

Before writing any application code, prove the data flow works end-to-end with the CLI:

```bash
truto unified crm contacts -a "$ACCOUNT_ID" -o json
```

You should see a paginated list of contacts in Truto's unified shape (`id`, `first_name`, `last_name`, `email`, etc.) — regardless of which CRM the account is connected to. That's the point of the unified API: one shape across providers. Each successful page is one API call against your monthly total.

Unified APIs are part of the Pro add-on, with a 30-day trial on Free. After the trial, without Pro, this call gets `402 unified_add_on_required`. Then either call the app's own API through the Proxy API (`truto proxy contacts -a "$ACCOUNT_ID" -o json`; take resource names from `truto capabilities "$ACCOUNT_ID" -o json`), or ask the person to turn on Pro in the dashboard. Do not retry the `402`. See [Plans and Billing](./plans-and-billing.md#which-plan-does-a-feature-need).

Other things to try:

```bash
# Get a single record by ID
truto unified crm contacts <contact-id> -m get -a "$ACCOUNT_ID" -o json

# Discover what resources/methods this account actually supports
truto accounts tools "$ACCOUNT_ID" -o json | jq '.[].name'

# Look at the raw provider response (no unification)
truto proxy contacts -a "$ACCOUNT_ID" -o json
```

`truto accounts tools` is the single most useful discovery command — it tells you exactly what the account can do, derived from the integration's mapping table. Use it whenever you're not sure whether a (resource, method) combination exists.

---

## Step 5 — Write the link-token route in your app

Now move from the terminal into your application code. Your backend needs **one** route that mints link tokens for your end-users — the Truto Link SDK in your frontend will call it before opening the connection UI.

The route handles **both** new connections (pass `tenant_id`) and reconnections (pass `integrated_account_id` instead). Wiring both from the start prevents users from creating duplicate accounts when an existing connection fails.

`tenant_id` refers to a [tenant](./core-resources.md#tenants) — the environment-scoped identity that owns integrated accounts. If a tenant with that ID doesn't exist yet, Truto auto-creates one when the account connects (any 1–255 character ID works except control characters, leading or trailing whitespace, and `.` or `..`). Pre-create via `POST /tenant` or `truto tenants create` first when you need `metadata` (tier, region, billing plan) attached before the customer's first connection.

### Express

```typescript
app.post("/api/truto/link-token", async (req, res) => {
  const { tenantId, integratedAccountId } = req.body;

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

  if (!response.ok) {
    // Pass the refusal through as-is (see below).
    return res.status(response.status).json(await response.json());
  }

  const { link_token } = await response.json();
  res.json({ linkToken: link_token });
});
```

### Next.js Route Handler (App Router)

```typescript
export async function POST(req: Request) {
  const { tenantId, integratedAccountId } = await req.json();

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

  if (!response.ok) {
    // Pass the refusal through as-is (see below).
    return Response.json(await response.json(), { status: response.status });
  }

  const { link_token } = await response.json();
  return Response.json({ linkToken: link_token });
}
```

### Hono / Cloudflare Workers

```typescript
app.post("/api/truto/link-token", async (c) => {
  const { tenantId, integratedAccountId } = await c.req.json();

  const body = integratedAccountId
    ? { integrated_account_id: integratedAccountId, persist_previous_context: true }
    : { tenant_id: tenantId };

  const response = await fetch("https://api.truto.one/link-token", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${c.env.TRUTO_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    // Pass the refusal through as-is: the body carries `message` and, for the
    // one case below, a `truto_error_code` the frontend can branch on.
    return new Response(response.body, {
      status: response.status,
      headers: { "Content-Type": "application/json" },
    });
  }

  const { link_token } = await response.json();
  return c.json({ linkToken: link_token });
});
```

The shape is the same in every framework — a server-side `fetch` to `POST /link-token` carrying the API token. Pick the variant that matches your stack.

Pass `status` and body through on any refusal. Plan limits do not refuse the mint. They refuse the new connection when the end user finishes connecting (`402 free_plan_connection_limit`, `402 billing_restricted`, `400 truto_app_connection_limit`). Those need the team admin, not the end user ([Limit errors](./plans-and-billing.md#limit-errors)). The `app_credentials_not_configured` refusal needs its own handling, on the reconnect branch: when `integrated_account_id` names an account whose integration has no usable sign-in method left — every method it has is a bring-your-own-app one (OAuth 2.0 client id, AWS STS access key) with no app credentials configured in the environment — the API answers `400` with `truto_error_code: "app_credentials_not_configured"` and no token. Reconnecting may switch method, so an integration that still has a working method is not refused. That is an admin's job (add the credentials in the integration's Configuration tab — **Use your own OAuth settings**, or **Use your own signing credentials** for AWS STS), not the end user's; return the message to whoever operates the environment rather than showing the end user a reconnect button that cannot work. A body with only `tenant_id` is never refused for this reason.

> **`TRUTO_API_TOKEN` must stay on the server.** Never expose it to the browser, and never hardcode it in client bundles. The whole point of link tokens is that they're short-lived, single-use credentials safe for the frontend; the API token isn't.

You can verify the route works without a frontend by minting a token from the CLI:

```bash
truto link-tokens create --tenant-id "test-tenant-123"
```

The CLI command hits the same endpoint your backend calls.

---

## Step 6 — Embed Truto Link in your frontend

Install the SDK:

```bash
npm install @truto/truto-link-sdk
```

Then wire it up. The same `authenticate()` call works for both new connections and reconnections — the difference is in the link token your backend generates:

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

const linkToken = await getLinkToken({ tenantId: "tenant-123" });
await openTrutoLink(linkToken);
```

See the **Truto Link SDK** skill for popup mode, same-window redirects, RapidForm, file pickers, and full error handling.

---

## Step 7 — Listen for the account to become active

A new account isn't immediately usable — Truto runs post-install and validation steps first. Your backend should listen for the `integrated_account:active` webhook event and only enable features for that tenant once you receive it.

Set up an outbound webhook from the CLI:

```bash
truto webhooks create -b '{"target_url":"https://your-app.com/webhooks/truto"}'
```

(Or via the dashboard's Webhooks page.)

Then handle it in your app:

```typescript
app.post("/webhooks/truto", async (req, res) => {
  const event = req.body;

  switch (event.event) {
    case "integrated_account:active":
      await onAccountReady(event.payload);
      break;

    case "integrated_account:post_install_error":
    case "integrated_account:validation_error":
      await onAccountError(event.payload);
      break;
  }

  res.sendStatus(200);
});
```

See [Connection Flow](./connection-flow.md) for the full lifecycle and every event Truto emits.

---

## Step 8 — Make the same unified call from your app

Now port the CLI call from Step 4 into your application code. Same endpoint, same auth header, same response shape:

```typescript
const accountId = "<integrated_account_id>";

const response = await fetch(
  `https://api.truto.one/unified/crm/contacts?integrated_account_id=${accountId}`,
  {
    headers: {
      "Authorization": `Bearer ${process.env.TRUTO_API_TOKEN}`,
    },
  }
);

const { result, next_cursor } = await response.json();
```

That's it — `result` is the array of unified contacts, `next_cursor` is the pagination cursor. Pass it back as `?next_cursor=...` to walk subsequent pages.

`next_cursor` is opaque. Send it back exactly as you received it, and don't read, check or build it: its format can change at any time, also between two pages of one list. It can be a number on one page and a long text on the next. If you store a cursor to go on later, store the list and the filters it came from with it. In a URL, encode it as you would any query value (`URLSearchParams`, or `curl -G --data-urlencode`).

To write data back:

```typescript
await fetch(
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

---

## Where to go from here

You now have the loop closed end-to-end: **CLI for exploration, code for the live path, webhooks for state changes**. Common next steps:

| You want to… | Go to |
|---|---|
| Pick which API to use for a given use case (unified vs proxy vs custom) | [Unified API](./unified-api.md) and [Proxy & Custom API](./proxy-and-custom-api.md) |
| Customize how a unified field maps for one of your environments | [Unified API Customization](./unified-api-customization.md) |
| Override an integration's auth header, pagination, rate-limit, or webhook handling | [Customizing Integrations](./customizing-integrations.md) |
| Schedule a recurring data sync into your database / object store | [Sync Jobs](./sync-jobs.md) |
| React to third-party events with serverless automations | [Workflows](./workflows.md) |
| Reconnect an expired-token account without losing the `integrated_account_id` | [Connection Flow → Reconnecting Accounts](./connection-flow.md) |
| Expose your customer's connected tools to their AI agent via MCP | [MCP Tokens](./mcp-tokens.md) |

And for the CLI itself:

| You want to… | Go to |
|---|---|
| Reference every CLI command and its flags | [Truto CLI skill](../../truto-cli/SKILL.md) |
| Bulk-export a resource with auto-pagination | [Power Features → Export](../../truto-cli/references/power-features.md) |
| Pipe `truto` output into other tools | [Common Patterns → Output Piping](../../truto-cli/references/common-patterns.md#output-piping) |

---

## Troubleshooting

**`truto whoami` returns 401.** The token is wrong or expired — re-create it from the dashboard and `truto login --token <new>` again.

**Unified call returns 404 / `resource not found`.** The account's integration doesn't have a base mapping for `(model, resource, method)`. Run `truto accounts tools "$ACCOUNT_ID" -o json` to see what *is* mapped.

**Unified call returns data but missing fields.** The base mapping doesn't surface them. Either drop down to `truto proxy <resource>` for the raw provider shape, or add an [environment override](./unified-api-customization.md#workflow-1--modify-an-existing-unified-api-mapping-per-environment) that includes the field.

**Webhook handler isn't being called.** Verify the subscription with `truto webhooks list -o json` and trigger a test with `truto webhooks test --id <webhook-id>`. If your URL is local, expose it with [ngrok](https://ngrok.com) or similar.

**`429`.** With `truto_error_code: free_plan_call_limit`, the 25,000 free calls are used: add a card or wait for `resets_at`. Without a code, it is a rate limit: wait `Retry-After` seconds (50 requests per 10 s per integrated account). With `truto_is_remote_error: true`, the app itself is rate limiting.

**`402` with `truto_error_code`.** A plan gate, not a bug. Read the code in [Limit errors](./plans-and-billing.md#limit-errors) and send the person to the dashboard (Settings > Billing). An API token cannot change billing.

For deeper debugging, every CLI command supports `-v` to print request/response details to stderr — `truto unified crm contacts -a "$ACCOUNT_ID" -v -o json` shows exactly what URL was called, what headers were attached, and what came back.
