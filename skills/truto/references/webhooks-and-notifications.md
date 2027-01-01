# Webhooks & Notifications

Three things share this page. Pick by what you need:

| You need | Use | Section |
|---|---|---|
| Truto to call your backend when something happens (account connected, sync finished, record changed) | Outbound webhook | [Webhooks](#webhooks) |
| A person alerted in Slack or email when something fails | Notification destination | [Notification Destinations](#notification-destinations) |
| Truto to receive events from a customer's app (HubSpot, Slack, ...) and pass them to you | Inbound webhook, then outbound `record:*` events | [Inbound Webhooks](#inbound-webhooks) |
| Request logs in your Datadog, Splunk or OTLP backend | Log streaming (Pro), not a webhook | [Files & Logs](./files-and-logs.md#log-streaming) |

## Plan and limits

- Webhooks, notification destinations and inbound webhooks are on every plan, Free included.
- Inbound webhooks from a customer's app are always accepted, even when the team is over a call or spend limit. They never count as API calls.
- An outbound event about a changed record (`record:*`, `unified_webhook:*`) is 1 API call when delivered. It is free when Truto already made a counted request to fetch the record: that request counts instead. Events about Truto's own objects (`integrated_account:*`) and all `sync_job_run:*` events are free. This rule starts on 1 January 2027 at 00:00 UTC ([full rule and example](./plans-and-billing.md#what-a-webhook-costs)).
- Some plans cap webhook deliveries per UTC day. At that cap Truto never drops a delivery. It refuses new sync, workflow and daemon job runs instead, with `429` `plan_daily_limit`. Wait for `resets_at` or email support@truto.one ([limit errors](./plans-and-billing.md#limit-errors)).
- A Free team that isn't verified gets at most 10,000 webhook deliveries in 24 hours, and at most 100 events from one incoming webhook. Events over the 10,000 are not sent and are kept as `failed`: resend them when the 24 hours end. A sync job's file over it is not kept: the run fails, and you run the job again. Its notification emails go to at most 100 addresses in 24 hours (2,000 for every other team). Adding a card lifts these limits ([full list](./plans-and-billing.md#free-teams-that-arent-verified)).
- Creating more webhooks than the environment allows returns `400` with `limit_key`, `limit` and `used` (`plan_count_limit`). It does not reset by itself.

## Webhooks

Webhooks deliver real-time HTTP callbacks when events occur in your Truto environment. CLI: `truto webhooks list|get|create|update|delete|test`.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/webhook` | List webhooks |
| `GET` | `/webhook/:id` | Get a webhook |
| `POST` | `/webhook` | Create a webhook |
| `PATCH` | `/webhook/:id` | Update a webhook |
| `DELETE` | `/webhook/:id` | Delete a webhook |
| `POST` | `/webhook/test` | Send a test event |

### Create a Webhook

```bash
curl -X POST https://api.truto.one/webhook \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "target_url": "https://example.com/webhooks/truto",
    "event_types": ["sync_job_run:completed", "sync_job_run:failed"]
  }'
```

> With an API token, `environment_id` is auto-set.

#### Create Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `target_url` | string | Yes | URL to receive webhook events |
| `environment_id` | uuid | Auto | Auto-set from API token |
| `is_active` | boolean | No | Whether the webhook is active (default: `true`) |
| `event_types` | string[] | No | Filter to specific event types |

> A `secret` is auto-generated on creation for verifying webhook signatures. It is included in the creation response only.

#### Query Parameters (List)

| Parameter | Type | Description |
|-----------|------|-------------|
| `is_active` | boolean | Filter by active status |
| `environment_id` | uuid | Filter by environment |

### Webhook Fields

| Field | Type | Description |
|-------|------|-------------|
| `id` | uuid | Webhook identifier |
| `target_url` | string | Delivery URL |
| `is_active` | boolean | Whether active |
| `event_types` | string[] | Subscribed event types |
| `environment_id` | uuid | Parent environment |
| `secret` | string | Signing secret (only on create response) |
| `created_at` | datetime | Creation timestamp |
| `updated_at` | datetime | Last update timestamp |

### Test a Webhook

```bash
curl -X POST https://api.truto.one/webhook/test \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"id": "<webhook_uuid>"}'
```

Sends a test event to the target URL: `integrated_account:created` with a mock payload by default. Optional body fields: `event_type` (any supported event type), `integrated_account_id` (build the payload from a real account in the same environment), and `payload` (deep-merged into the mock). Returns `{ success, event_type, payload }`.

CLI: `truto webhooks test --id <webhook_uuid> --event-type sync_job_run:completed [--integrated-account-id <id>] [--payload '<json>']`. Run it first, before you wait for a real event.

### Webhook API Response

`GET /webhook/:id` returns the webhook directly:

```json
{
  "id": "ww01...",
  "target_url": "https://example.com/webhooks/truto",
  "is_active": true,
  "event_types": ["sync_job_run:completed", "sync_job_run:failed"],
  "environment_id": "9c2e...",
  "created_at": "2024-09-01 10:00:00",
  "updated_at": "2024-09-01 10:00:00"
}
```

> The `secret` field is only included in the **create** response. List and get responses strip it.

`GET /webhook` uses the standard list envelope. `POST /webhook/test` returns `{ "success": true }` (or an error envelope if the target URL fails).

### Webhook Delivery Payload

When an event fires, Truto sends a `POST` to your `target_url` with this JSON body:

```json
{
  "id": "evt_...",
  "event": "integrated_account:active",
  "payload": { /* event-specific data, see Connection Flow */ },
  "environment_id": "9c2e...",
  "webhook_id": "ww01...",
  "created_at": "2024-09-10 12:00:00"
}
```

Each delivery includes these headers:

| Header | Value |
|--------|-------|
| `Content-Type` | `application/json` (or `multipart/form-data` for `formdata` deliveries) |
| `User-Agent` | `truto` |
| `X-Truto-Signature` | `format=sha256,v=<signature>` — `<signature>` is the HMAC-SHA256 of the exact request body bytes, keyed with the webhook's `secret`, encoded as URL-safe base64 with no `=` padding (base64url). For `formdata` deliveries it covers the multipart body bytes as sent. |

Verify a delivery by recomputing the HMAC-SHA256 over the raw request body bytes (before parsing JSON or multipart), keyed with the stored `secret` string as-is (its UTF-8 bytes; don't decode it), encoding the result as base64url, and comparing it in constant time with the value after `v=` in `X-Truto-Signature`. It is not a hex digest: comparing against one rejects every genuine delivery.

### Event Types

Common webhook event types:

| Event | Description |
|-------|-------------|
| `sync_job_run:created` | Sync job run created |
| `sync_job_run:started` | Sync job run started executing |
| `sync_job_run:rate_limited` | Run is backing off an app's rate limit; it resumes on its own |
| `sync_job_run:record` / `sync_job_run:record_error` | Per-record delivery and per-record errors |
| `sync_job_run:updated` | A caller changed a run's `meta`, `error_handling`, `delay_between_requests_ms` or `resource_stats` (`PATCH /sync-job-run/:id`), or stopped it with `status: "stopped"`; not sent for other status changes |
| `sync_job_run:completed` | Sync job run finished successfully |
| `sync_job_run:failed` | Sync job run failed |
| `sync_job_run:deleted` | Sync job run deleted |
| `integrated_account:created` | Account credentials saved (not yet ready for API calls) |
| `integrated_account:active` | Account is fully connected and ready for API calls |
| `integrated_account:post_install_error` | Post-install setup steps failed |
| `integrated_account:validation_error` | Connection validation failed |
| `integrated_account:post_connect_form_submitted` | User submitted the post-connect form (RapidForm) |
| `integrated_account:updated` | Account updated |
| `integrated_account:deleted` | Account deleted |
| `environment_integration:created` | Integration installed |
| `environment_integration:updated` | Integration config changed |
| `environment_integration:deleted` | Integration uninstalled |
| `api_token:created` | API token created |
| `api_token:deleted` | API token deleted |
| `record:*` | Data change events from inbound webhooks |

### Verify and respond

1. Verify `X-Truto-Signature` on the raw body before you parse it.
2. Return a `2xx` quickly. A non-`2xx` shows as `webhook_endpoint_status` in the `webhook` logs ([Files & Logs](./files-and-logs.md)).
3. De-duplicate on the event `id`.

---

## Notification Destinations

Notification destinations deliver operational alerts (errors, status changes) to Slack or email. They tell a person that something needs a look. They are not for your backend: use a webhook for that. CLI: `truto notification-destinations list|get|create|update|delete|test` (`test --id <id>`).

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/notification-destination` | List destinations |
| `GET` | `/notification-destination/:id` | Get a destination |
| `POST` | `/notification-destination` | Create a destination |
| `PATCH` | `/notification-destination/:id` | Update a destination |
| `DELETE` | `/notification-destination/:id` | Delete a destination |
| `POST` | `/notification-destination/test` | Send a test notification |

### Create a Slack Destination

```bash
curl -X POST https://api.truto.one/notification-destination \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "slack",
    "label": "Engineering Alerts",
    "config": {
      "webhook_url": "https://hooks.slack.com/services/..."
    }
  }'
```

### Create an Email Destination

```bash
curl -X POST https://api.truto.one/notification-destination \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "type": "email",
    "label": "Ops Team",
    "config": {
      "to": ["ops@example.com"],
      "cc": ["eng@example.com"],
      "subject_prefix": "[Truto Alert]"
    }
  }'
```

#### Create Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `type` | string | Yes | `slack` or `email` |
| `label` | string | No | Display name |
| `environment_id` | uuid | Auto | Auto-set from API token |
| `is_active` | boolean | No | Whether active (default: `true`) |
| `event_types` | string[] | No | Filter to specific events |
| `config` | object | Yes | Type-specific configuration (see below) |

#### Slack Config

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `webhook_url` | string | Yes | Slack incoming webhook URL |
| `ignored_status_codes` | number[] | No | HTTP status codes to suppress |

#### Email Config

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `to` | string[] | Yes | Recipient email addresses |
| `cc` | string[] | No | CC recipients |
| `bcc` | string[] | No | BCC recipients |
| `subject_prefix` | string | No | Email subject prefix |

### Test a Notification Destination

```bash
curl -X POST https://api.truto.one/notification-destination/test \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"id": "<destination_uuid>"}'
```

`POST /notification-destination/test` returns `{ "success": true }` on success.

### Response

`GET /notification-destination/:id` returns the destination directly:

```json
{
  "id": "nd01...",
  "type": "slack",
  "label": "Engineering Alerts",
  "is_active": true,
  "config": {
    "webhook_url": "https://hooks.slack.com/services/..."
  },
  "event_types": ["sync_job_run:failed"],
  "environment_id": "9c2e...",
  "created_at": "2024-09-01 10:00:00",
  "updated_at": "2024-09-01 10:00:00"
}
```

`GET /notification-destination` uses the standard list envelope. Sensitive `config` fields (e.g. webhook URLs) are returned but should be treated as secret.

---

## Inbound Webhooks

Truto can receive webhooks from integrated third-party tools and route them to your application. Your customers' apps send to Truto; Truto verifies, reshapes and forwards `record:*` events to your outbound webhook. Inbound webhooks need no plan add-on and never count as API calls. The `record:*` event Truto then delivers to you can count ([what a webhook costs](./plans-and-billing.md#what-a-webhook-costs)).

### How It Works

1. Each integrated account has a unique inbound webhook URL:
   ```
   https://api.truto.one/integrated-account-webhook/{integrated_account_id}
   ```
2. Configure the third-party tool to send webhooks to this URL
3. Truto verifies the webhook signature (HMAC, JWT, Basic, or Bearer)
4. Truto transforms the payload and emits `record:*` events to your webhooks

### Environment-Level Inbound Webhooks

For webhooks that apply to all accounts of an integration:

```
https://api.truto.one/environment-integration-webhook/{environment_integration_id}
```

These are verified and routed similarly, but scoped to the environment integration rather than a specific account.

### Verification Methods

Inbound webhooks support multiple signature verification methods:
- **HMAC** — Hash-based message authentication
- **JWT** — JSON Web Token verification
- **Basic** — Basic authentication
- **Bearer** — Bearer token verification

The verification method is configured on the integration's webhook settings. If you author an integration, see [Authoring an Integration: Webhooks (inbound)](./authoring-integrations.md#webhooks-inbound).

### If events do not arrive

| Symptom | Check | Next action |
|---|---|---|
| Nothing reaches your URL | `truto logs --log-type webhook --webhook-id <id>` | Read `webhook_endpoint_status`; fix your endpoint |
| Webhook is `is_active: false` | `GET /webhook/:id` | `PATCH` it to `is_active: true` |
| Event type missing | `event_types` filter on the webhook | Add the type, or leave `event_types` out |
| Inbound event from the app never shows | The app's own delivery log | Confirm the app posts to the account's inbound URL (`/integrated-account-webhook/{id}`) and that the signature secret is stored on the account |
