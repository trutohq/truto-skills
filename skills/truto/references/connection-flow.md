# Connection Flow

Read this to connect a customer's app account (a connection, or integrated account) through Truto's Connect UI, to know when the account is ready, and to reconnect it when its credentials fail. It covers each stage, the webhook events, and post-connection automation.

| You need to | Do this |
|---|---|
| Connect a new account | `POST /link-token` with `tenant_id`, then `authenticate(linkToken)` in the frontend |
| Know the account is ready | Wait for the `integrated_account:active` webhook event |
| Connect from the vendor's own app store, such as a public Shopify app | Redirect to `/connect/<integration>` from your server: [Start from the app's own store](#start-from-the-apps-own-store-shopify) |
| Fix an expired or revoked account | `POST /link-token` with `integrated_account_id` (reconnect), never a new account |
| Connect many accounts | Connections are free; Free allows up to 25 (see [Plans and Billing](./plans-and-billing.md)) |

## Overview

The connection flow has four stages:

1. **Your backend** generates a link token via the Truto API
2. **Your frontend** uses the Truto Link SDK to open the connection UI
3. **Truto** runs post-install and validation steps on the new account
4. **Your backend** receives a webhook when the account is active and ready

The link token carries a `tenant_id`. If a [tenant](./core-resources.md#tenants) with that ID doesn't already exist in the environment, Truto auto-materialises one when the integrated account is created after a successful connection (as long as the ID has no control characters, no leading or trailing whitespace, is not `.` or `..`, and is at most 255 characters). Minting the link token alone does not create the tenant. You can pre-create the tenant with `POST /tenant` if you want `metadata` (tier, region, plan) attached before the customer connects.

Truto signs in to the customer's app for you (OAuth 2.0, OAuth 2.0 client credentials, API keys, JWT, OAuth 1.0, AWS STS), on Truto's OAuth apps or your own. Tokens refresh 1 to 3 minutes before expiry. If credentials become invalid, Truto sends `integrated_account:authentication_error`: reconnect the account.

Limits that can stop a connection (checked when the end user finishes connecting and on `POST /integrated-account`, never at `POST /link-token`): Free allows up to 25 active connections (`402 free_plan_connection_limit`, after a 7-day grace, or as soon as it has 25 when the team isn't verified); a Free team that isn't verified can connect and reconnect 20 times in 24 hours (`402 test_connection_limit`), and some of its forms open only for its own members (`403 test_connection_members_only`, see [Free teams that aren't verified](./plans-and-billing.md#free-teams-that-arent-verified)); 14 days unpaid pauses new connections (`402 billing_restricted`; existing ones keep working). Connecting itself never counts as an API call. Until the team is verified (a card in Settings > Billing), people outside a Free team see "Test connection" on the connect screen in place of its name, logo and colours, and its own signed-in members see its brand. On any other plan, everybody sees "Truto has not verified <team>" ([Verify your team](./plans-and-billing.md#verify-your-team)).

For the frontend SDK reference (display modes, options, error handling, RapidForm, file pickers), see the **Truto Link SDK** skill.

## Connection Lifecycle

When a user connects an account through Truto Link, the following steps happen in order:

### 1. Account Created

The integrated account is created with the user's credentials. Truto sends an `integrated_account:created` webhook event.

### 2. Post-Install Steps Run

Truto runs integration-specific setup steps (API calls, transformations) needed to make unified and proxy APIs work. If any step fails, Truto sends an `integrated_account:post_install_error` event, the user is notified on the connection screen, and the Truto Link SDK throws an error. Not all integrations have post-install steps.

### 3. Connection Validation Runs

Truto runs validation requests to verify the connection has the necessary permissions. If validation fails, Truto sends an `integrated_account:validation_error` event. You can configure custom validation steps in the installed integration settings.

### 4. Account Activated

The account is now ready for API calls. Truto sends an `integrated_account:active` event. **This is the event you should listen for** to know when to start using the account.

### 5. RapidForm Submitted (Optional)

If a post-connect form is configured, Truto sends an `integrated_account:post_connect_form_submitted` event after the user submits it.

> If post-install or validation steps fail, the integrated account is **not automatically deleted**. You need to handle cleanup yourself if needed.

## Webhook Events Summary

| Event | When |
|-------|------|
| `integrated_account:created` | Account credentials saved |
| `integrated_account:post_install_error` | Post-install setup failed |
| `integrated_account:validation_error` | Connection validation failed |
| `integrated_account:active` | Account is ready for API calls |
| `integrated_account:post_connect_form_submitted` | User submitted the RapidForm |
| `integrated_account:updated` | Existing account updated (also fires on reconnect instead of `:created`) |
| `integrated_account:reactivated` | A previously failed account moved back to `active` |
| `integrated_account:authentication_error` | Credentials became invalid (expired/revoked). Reconnect the account |
| `integrated_account:deleted` | Account was deleted |

## Webhook Payload Shape

All `integrated_account:*` events deliver a payload with this shape (credentials redacted, `integration` trimmed to identity fields):

```json
{
  "id": "evt_...",
  "event": "integrated_account:active",
  "environment_id": "9c2e...",
  "webhook_id": "ww01...",
  "created_at": "2024-09-10 12:00:00",
  "payload": {
    "id": "abcd...",
    "tenant_id": "my-customer-123",
    "environment_id": "9c2e...",
    "environment_integration_id": "ee11...",
    "status": "active",
    "authentication_method": "oauth2",
    "region": "wnam",
    "context": {
      "subdomain": "acme",
      "oauth": { "scope": ["read", "write"] }
    },
    "object_store_context_fields": [],
    "integration": {
      "id": "a1b2...",
      "name": "salesforce",
      "config": { "label": "Salesforce" }
    },
    "environment_integration": {
      "id": "ee11...",
      "is_enabled": true
    },
    "created_at": "2024-09-10 11:59:50",
    "updated_at": "2024-09-10 12:00:00"
  }
}
```

For `integrated_account:post_install_error`, `integrated_account:validation_error`, and `integrated_account:authentication_error`, the same payload is sent but `payload.status` reflects the failure state and `payload.last_error` contains the error message.

For `integrated_account:deleted`, `payload` contains only `{ "id": "<deleted_account_id>" }`.

For details on which `context` fields are stripped before delivery, see [Integrated Account Context — Context in Webhook Payloads](./integrated-account-context.md#context-in-webhook-payloads).

## Handling Connection Events

Set up a webhook to listen for these events on your backend:

```typescript
app.post("/webhooks/truto", async (req, res) => {
  const event = req.body;

  switch (event.event) {
    case "integrated_account:active":
      // Account is ready — store the integrated_account_id,
      // start syncing data, enable features for this tenant
      await onAccountReady(event.payload);
      break;

    case "integrated_account:post_install_error":
    case "integrated_account:validation_error":
      // Connection failed — notify the user or retry
      await onAccountError(event.payload);
      break;
  }

  res.sendStatus(200);
});
```

## Reconnecting an Existing Account

When an account's credentials become invalid (expired OAuth token, rotated API key, revoked access), the account should be **reconnected** rather than replaced with a new one. Reconnecting preserves the same `integrated_account_id`, so all sync jobs, webhooks, workflows, and references in your application continue to work.

### Why Reconnect Instead of Creating a New Account

Creating a new account gives a new `integrated_account_id`. This means:

- All sync jobs tied to the old account stop working
- Webhook filters referencing the old account ID become stale
- Your application's stored references to the account ID break
- You end up with orphaned accounts cluttering the environment

Reconnecting avoids all of this by updating the credentials in place on the same account.

### When to Trigger a Reconnect

Detect failed accounts and prompt the user to reconnect. Common signals:

1. **API call failures** — Unified/proxy API calls return authentication errors (401/403). Your application should catch these and surface a "reconnect" action to the user.
2. **Account status change** — The integrated account's `status` field changes from `active` to an error state. You can check this via `GET /integrated-account/:id`.
3. **Sync job failures** — Sync job runs fail with credential errors. Listen for `sync_job_run:failed` webhook events.
4. **`integrated_account:authentication_error` webhook event** — the push signal. Prefer it to polling.

Do not treat a `429` or a plan-limit `402` as a credential failure: those need a wait or a plan change, not a reconnect. If the account has `is_blocked: true` (calls return `503`), Truto blocked it: contact support@truto.one; a reconnect will not clear it.

### How to Reconnect

Create a link token with `integrated_account_id` instead of `tenant_id`:

```typescript
const response = await fetch("https://api.truto.one/link-token", {
  method: "POST",
  headers: {
    "Authorization": `Bearer ${process.env.TRUTO_API_TOKEN}`,
    "Content-Type": "application/json",
  },
  body: JSON.stringify({
    integrated_account_id: existingAccountId,
    persist_previous_context: true,
  }),
});

if (!response.ok) {
  // A refusal (see below) comes back as 400 with a `truto_error_code`; pass
  // it to whoever operates the environment, not to the end user.
  throw new Error(`link token refused: ${JSON.stringify(await response.json())}`);
}

const { link_token: linkToken } = await response.json();
// Pass linkToken to authenticate() in the frontend — same as a new connection
```

**`persist_previous_context: true`** merges the existing account's context with any new context from the reconnection. Without this, the previous context is replaced.

### When the mint is refused

Reconnecting may switch sign-in method: the connect UI offers whatever methods the integration still has, and the account's `authentication_method` follows the one the end user picks. So `POST /link-token` with `integrated_account_id` is refused only when *nothing* on the integration can connect — every method it has is a bring-your-own-app one (OAuth 2.0, AWS STS) whose app credentials are not configured in that environment. It answers `400` with `truto_error_code: "app_credentials_not_configured"`; the body also carries `integration`, `environment_integration_id` and `authentication_methods`. This is not something the end user can fix and not a retry case: the customer's admin adds the credentials in the integration's **Configuration** tab (**Use your own OAuth settings**; **Use your own signing credentials** for AWS STS) or enables another method. Branch on the code, surface it to an admin, and do not show the end user a reconnect prompt for it. A token minted with `tenant_id` alone is never refused for this reason; the connect UI leaves such integrations out of its list instead.

### When a phone is linked

For an integration with `linked_device` (only Truto can set it, and no catalog integration uses it yet), the connect UI shows a QR code or an 8-character code for the person's phone, and handles these refusals itself: `truto_device_not_linked` (`400`, start again), `truto_device_other_number` (`409`, the account was connected with another number: link that phone, or connect the new number as a new account) and `truto_device_login_limit` (`429`: a team can have 4 people linking a phone at once, so wait for `Retry-After`). When the person removes the linked device on the phone, the next API call gets a `401`, the account moves to `needs_reauth`, and `integrated_account:authentication_error` is sent. Reconnect it as described above, with the same number.

### Reconnection Lifecycle

The lifecycle is the same as a new connection:

1. User re-authenticates through Truto Link (same `authenticate()` call in the frontend)
2. Credentials are updated on the existing integrated account
3. Post-install steps run (if defined)
4. Connection validation runs (if defined)
5. `integrated_account:active` event fires — the account is ready again

The key difference: no `integrated_account:created` event is sent on reconnect. Instead, Truto sends `integrated_account:updated` followed by `integrated_account:active`.

### Building Reconnect into Your Application

Always build both connect and reconnect flows from the start. Your backend link token route should accept an optional `integrated_account_id`:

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

  if (!response.ok) return res.status(response.status).json(await response.json());

  const { link_token } = await response.json();
  res.json({ linkToken: link_token });
});
```

Your frontend should show a "Reconnect" button when an account is in a failed state, calling the same `authenticate()` flow with the existing account's ID passed to the backend. No `tenant_id` is needed for reconnection — the account already knows its tenant.

---

## Start From the App's Own Store (Shopify)

Use this when the install starts at the vendor: the end user clicks **Install** in the vendor's app store, and the vendor opens an address on your server. Shopify requires it for every public app. Nobody may type the store's address, and the sign-in must come before any screen, so never send those users to a Truto connection link or `authenticate()`.

Your server redirects the browser straight to the sign-in:

```http
https://api.truto.one/connect/<integration name>?link_token=<link_token>&environment_integration_id=<environment_integration_id>&<field>=<value>
```

1. Check the vendor's signature, the age of the request and the form of the account name. Refuse anything else before you call Truto.
2. Find the account: `GET /integrated-account?tenant_id=<shop>&environment_integration_id=<id>`. Look up accounts that were connected earlier under another `tenant_id` by their ID first. On Shopify a second account for the same app and store makes the first one stop working.
3. Choose by what you find:
   - No account: `POST /link-token` with `tenant_id`.
   - `needs_reauth`, or a small test call answers `401`: `POST /link-token` with `integrated_account_id` and `persist_previous_context: true`.
   - `connecting`: wait.
   - `402`, `403`, `429`, `5xx` or a timeout: show a page to try again. Do not start a sign-in.
4. In both link tokens, set `redirect_uri` to your app's page, and `context` to the connect form's fields, such as `{ "subdomain": "acme" }`.
5. Put the same fields in the address too, for a reconnect as well. `context` alone answers `400`, because Truto fills the sign-in host from the address.
6. On the `redirect_uri` page, take the store from a signed cookie of yours (`HttpOnly; Secure; SameSite=Lax`; `Strict` is not sent on the way back from Truto). Do not trust the query parameters. Read the account from Truto.

A Free team that isn't verified can't use this: Truto opens the Connect UI, which asks for the fields.

For a public Shopify app, your server also answers the webhooks `customers/data_request`, `customers/redact` and `shop/redact`: `401` for a wrong `X-Shopify-Hmac-Sha256` over the raw body, `200` otherwise. Do not point them at a Truto webhook URL, which answers `400`. Shopify sends `shop/redact` 48 hours after an uninstall, so check that the store did not install again before you delete its account.

Before you build for Shopify, tell the user two rules that can make Shopify refuse the app: charges must go through Shopify's billing, and requirements 2.2.2 and 2.2.3 ask for an app inside the Shopify admin, while this sign-in is for an app outside it. Only Shopify decides.

The [Shopify guide](https://truto.one/docs/integration-guides/shopify#publish-a-public-app-on-the-shopify-app-store) has the whole server in one file, the whole `shopify.app.toml`, the test on a development store and the steps to submit. Copy the server from there.

---

## Post-Connection Automation with Workflows

You can use Truto **Workflows** to automatically trigger actions when an account becomes active — for example, starting a sync job to pull data immediately after connection.

Workflows are event-driven automations configured in the Truto dashboard or API. They can listen for `integrated_account:active` and run a series of steps (create sync job runs, send notifications, etc.) without any code changes in your application.

See [Workflows](./workflows.md) for the workflow API, or use the Truto CLI: `truto workflows create`. Each successful request that a workflow-started sync run sends to the app is an API call. Plans can cap daily workflow and sync runs (`429 plan_daily_limit`, `429 plan_concurrent_sync_runs`): see [Limit errors](./plans-and-billing.md#limit-errors).
