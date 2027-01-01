---
name: truto-link-sdk
description: "@truto/truto-link-sdk — add a Connect button so your customers link their own app accounts (authenticate, link token, RapidForm post-connect form, cloud file pickers, iframe/popup/same-window modes, connect error types, branding and team verification). Frontend (React, Vue, Svelte, vanilla JS); the backend mints the link token."
whenToUse: Building the customer-facing connect flow for a SaaS product — Connect button, @truto/truto-link-sdk, link token route, authenticate(), rapidForm(), showFilePicker(), connect errors (closed, blocked, app_credentials_not_configured), "Truto has not verified" banner, "Test connection" notice, white-label Connect UI.
---

# Truto Link SDK

Use this skill when your product needs a Connect button: your customer clicks it, signs in to their own app (HubSpot, Salesforce, Google, and the rest of the 1,500+ integrations), and Truto stores the connection (an integrated account). This covers `@truto/truto-link-sdk`, the browser package that opens the Truto connection UI.

| You want | Use |
| --- | --- |
| A Connect button in your web app | This skill (`authenticate`) |
| To connect a test account from the terminal | `truto link-tokens create`, see [truto-quickstart](../truto-quickstart/SKILL.md) |
| To call the connected account from your backend | The [`truto`](../truto/SKILL.md) skill (Proxy API, unified APIs) |
| To give an AI agent tools in the connected account | An MCP token per account, see the [`truto`](../truto/SKILL.md) skill |

Connecting an account does not count as an API call, and connections are free on Pay as you go. Free allows up to 25 connections. Plan facts: [Plans and Billing](../truto/references/plans-and-billing.md).

## What is Truto Link SDK?

The [`@truto/truto-link-sdk`](https://www.npmjs.com/package/@truto/truto-link-sdk) is a **browser-only** JavaScript library that opens the Truto connection UI. It works with any frontend framework (React, Vue, Svelte, vanilla JS) — it's a plain ES module, not framework-specific.

It provides three capabilities:

- **`authenticate`** — Open the connection flow so end-users can link their third-party accounts
- **`rapidForm`** — Open post-connect forms for additional configuration after connection
- **`showFilePicker`** — Open native cloud file pickers (Google Drive, SharePoint, OneDrive, Box, Dropbox)

## Installation

```bash
npm install @truto/truto-link-sdk
```

## Prerequisites

Before using the SDK in the frontend, your **backend** must generate a link token. The Truto API token is secret and must never be exposed to the browser.

```typescript
// Backend route
app.post("/api/truto/link-token", async (req, res) => {
  const response = await fetch("https://api.truto.one/link-token", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${process.env.TRUTO_API_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ tenant_id: req.body.tenantId }),
  });
  const { link_token } = await response.json();
  res.json({ linkToken: link_token });
});
```

Keep this route on your backend. `POST /link-token` is exempt from the per-token and per-session rate limits. Mint one link token per customer click, not one per page load.

`tenant_id` identifies the [tenant](../truto/references/core-resources.md#tenants) — the customer / workspace this account will belong to. Any URL-path-safe string works (`user_1a2b3c`, `acme-corp`, etc.). Truto auto-creates the tenant when the account connects, or you can pre-create it via `POST /tenant` when you want `metadata` attached before the connection.

## Quick Start

```typescript
import authenticate from "@truto/truto-link-sdk";

async function connectAccount(tenantId: string) {
  const res = await fetch("/api/truto/link-token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ tenantId }),
  });
  const { linkToken } = await res.json();

  try {
    const result = await authenticate(linkToken);
    console.log("Connected:", result.integrated_account_id);
  } catch (err) {
    if (err === "closed") {
      console.log("User closed the dialog");
    } else {
      console.error("Connection failed:", err);
    }
  }
}
```

## API Reference

### authenticate(linkToken, options?)

Opens the Truto Link UI so the end-user can select an integration and authenticate.

**Returns:** `Promise<{ integrated_account_id: string; integration: string }>` — or `undefined` if `sameWindow` is true.

#### Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `integration` | string | — | Pre-select a specific integration (skips the picker) |
| `integrations` | string[] | — | Restrict the picker to these integrations only |
| `iframe` | boolean | `true` | Use a full-screen iframe overlay. Set `false` for a popup window. |
| `sameWindow` | boolean | `false` | Navigate the current page instead of iframe/popup. Use with `redirect_uri` on the link token. No Promise is returned. |
| `noBack` | boolean | `false` | Hide the back button on the integration auth screen |
| `authFormat` | string | — | Force a specific auth flow: `api_key`, `oauth2`, `oauth2_client_credentials`, `keka_oauth` |
| `skipRapidForm` | boolean | `false` | Skip the post-connect form (RapidForm) even if one is configured |
| `baseUrl` | string | `https://app.truto.one` | Override the Truto app URL |
| `width` | number | 700 | Popup window width (only when `iframe: false`) |
| `height` | number | 800 | Popup window height (only when `iframe: false`) |

#### Display Modes

| Mode | Option | Behavior |
|------|--------|----------|
| **Iframe** (default) | `iframe: true` | Full-screen overlay on `document.body`. User connects inline. |
| **Popup** | `iframe: false` | New browser window. Useful when iframes are restricted. |
| **Same-window** | `sameWindow: true` | Navigates the current page. No Promise returned. Set `redirect_uri` on the link token. |

#### Error Handling

| Rejection Value | Type | Meaning |
|----------------|------|---------|
| `"closed"` | string | User closed the dialog without connecting |
| `"blocked"` | string | Browser blocked the popup window |
| Error with `error_type` | Error | Connection error from Truto (see error types below) |

**Error types** (on `err.error_type`): `invalid_token`, `invalid_integration`, `connection_error`, `app_credentials_not_configured`, `post_install_error`, `validation_error`, `rapid_form_error`

`app_credentials_not_configured` means the integration cannot be connected yet — its app credentials (your own OAuth app, or AWS STS signing credentials) are not configured in the environment. Nothing the end user does fixes it: in full-page mode Truto shows them who to contact, but in iframe and popup modes the dialog closes, so show your own message and route the problem to whoever administers the environment. `err.error` carries the same string.

Additional properties on the Error object: `err.integration` (integration name), `err.integrated_account_id` (if the account was created before the error).

### Branding, verification and plan limits on the connect screen

- **Verification banner.** Until a team admin verifies a Free team, your customers see "Test connection" on the connect screen in place of the team's name, logo and colours. The team's own members, signed in to Truto, see its brand. On any other plan, everybody sees "Truto has not verified <team>". The team cannot remove Truto branding, even with Pro. Adding a card in Settings > Billing (https://app.truto.one/settings/billing) verifies the team. `truto whoami -o json` shows `team_verified`.
- **Branding.** Every plan can set a logo, colors, fonts and CSS on the Connect UI. Removing Truto branding (white-label) and using your own OAuth redirect domain need the Pro add-on. A team admin turns on **Remove Truto branding** in Settings > Branding (dashboard only; `PATCH /link-ui/:id` refuses API tokens). It needs a verified team, Pro (or the 30-day trial) and a Terms link on the environment. Refusals: `402 add_on_required`, `403 team_not_verified`, `400 tos_link_required`. See [Plans and Billing](../truto/references/plans-and-billing.md).
- **Connection limits.** Checked when the end user finishes connecting, never when the link token is minted. A new connection can be refused with `402 free_plan_connection_limit` (over 25 active connections on Free after a 7-day grace, or 25 already on a team that isn't verified), `402 test_connection_limit` (a Free team that isn't verified can connect and reconnect 20 times in 24 hours), `402 billing_restricted` (14 days unpaid), or `400 truto_app_connection_limit` (a limit your team's plan sets on Truto's own OAuth app; no standard plan does). These are plan limits, not SDK bugs: the fix is a card in Settings > Billing, a deleted connection, or your own OAuth app. Do not retry in a loop.
- **Forms only your team can open.** On a Free team that isn't verified, `403 test_connection_members_only` means somebody outside the team opened the form of an app the team added or changed, or of a link that sets a static gate or a `context` value that Truto or the app uses. Sign in to Truto in that browser, or add a card. See [Free teams that aren't verified](../truto/references/plans-and-billing.md#free-teams-that-arent-verified).
- **Your own OAuth app.** Use it when you want no Truto-app caps or your own consent screen. Every call on it is a normal API call. Customers still connect through the same SDK call.

### Pre-selecting Integrations

```typescript
// Skip the picker — go directly to HubSpot auth
const result = await authenticate(linkToken, { integration: "hubspot" });

// Restrict the picker to specific integrations
const result = await authenticate(linkToken, {
  integrations: ["hubspot", "salesforce", "pipedrive"],
});
```

## Framework Recipes

The SDK is a plain ES module — these are thin wrappers, not separate packages. Pick the one that matches your stack.

### React — `useTrutoLink` hook

```typescript
import { useState, useCallback } from "react";
import authenticate from "@truto/truto-link-sdk";

type ConnectArgs = { tenantId?: string; integratedAccountId?: string };

export function useTrutoLink() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);

  const connect = useCallback(async (args: ConnectArgs) => {
    setPending(true); setError(null);
    try {
      const res = await fetch("/api/truto/link-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      const { linkToken } = await res.json();
      return await authenticate(linkToken);
    } catch (err) {
      if (err !== "closed") setError(err);
      throw err;
    } finally {
      setPending(false);
    }
  }, []);

  return { connect, pending, error };
}
```

Usage:

```tsx
function ConnectButton({ tenantId }: { tenantId: string }) {
  const { connect, pending } = useTrutoLink();
  return (
    <button onClick={() => connect({ tenantId })} disabled={pending}>
      {pending ? "Connecting…" : "Connect an account"}
    </button>
  );
}
```

### Vue 3 — composable

```typescript
import { ref } from "vue";
import authenticate from "@truto/truto-link-sdk";

type ConnectArgs = { tenantId?: string; integratedAccountId?: string };

export function useTrutoLink() {
  const pending = ref(false);
  const error = ref<unknown>(null);

  async function connect(args: ConnectArgs) {
    pending.value = true; error.value = null;
    try {
      const res = await fetch("/api/truto/link-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(args),
      });
      const { linkToken } = await res.json();
      return await authenticate(linkToken);
    } catch (err) {
      if (err !== "closed") error.value = err;
      throw err;
    } finally {
      pending.value = false;
    }
  }

  return { connect, pending, error };
}
```

### Svelte — action

```typescript
import authenticate from "@truto/truto-link-sdk";

type Args = { tenantId?: string; integratedAccountId?: string };

export function trutoLink(node: HTMLElement, args: Args) {
  const handler = async () => {
    const res = await fetch("/api/truto/link-token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(args),
    });
    const { linkToken } = await res.json();
    try {
      const result = await authenticate(linkToken);
      node.dispatchEvent(new CustomEvent("trutoConnected", { detail: result }));
    } catch (err) {
      if (err !== "closed") {
        node.dispatchEvent(new CustomEvent("trutoError", { detail: err }));
      }
    }
  };
  node.addEventListener("click", handler);
  return { destroy: () => node.removeEventListener("click", handler) };
}
```

Usage:

```svelte
<button
  use:trutoLink={{ tenantId }}
  on:trutoConnected={(e) => console.log(e.detail.integrated_account_id)}
>
  Connect an account
</button>
```

### Backend link-token routes

The frontend recipes above all call the same backend route. For Express, Next.js Route Handlers, and Hono / Cloudflare Workers variants of that route, see [Getting Started — Step 5](../truto/references/getting-started.md#step-5--write-the-link-token-route-in-your-app) in the Truto skill.

## References

| Reference | Content |
|-----------|---------|
| [RapidForm & File Pickers](references/rapidform-and-file-pickers.md) | Post-connect forms, native cloud file pickers, advanced options |

## Related Skills

- **[truto](../truto/SKILL.md)** — backend API calls (Proxy and unified), webhooks, MCP tokens, plans and billing
- **[truto-cli](../truto-cli/SKILL.md)** — admin setup and debugging in the terminal (`truto link-tokens create`, `truto accounts list`)
- **[truto-quickstart](../truto-quickstart/SKILL.md)** — first-run path for a new Truto user
