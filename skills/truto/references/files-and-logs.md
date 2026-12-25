# Files & Logs

Use this page to debug what Truto sent to a customer's app and what came back (logs), and to host a public file such as a logo (files). Start with logs whenever a call, sync run, webhook or MCP tool fails. Logs are on every plan; how far back you can read depends on the plan.

## Plan and limits

| Plan | Log retention |
|---|---|
| Free | 7 days |
| Pay as you go | 30 days |
| Pro add-on | 90 days |
| Enterprise | Custom |

- Reading logs is not a call to a customer's app, so it does not use your monthly API calls. Plan details: [Plans and Billing](./plans-and-billing.md).
- Entries older than the plan retention are gone. One query covers at most 1 month (90 days for `audit`); split longer ranges.
- Streaming logs to your own Datadog, Splunk or OTLP backend, and keeping them longer, is a Pro feature: see [Log streaming](#log-streaming).
- Dashboard sessions and API tokens have rate limits. A `429` carries `Retry-After`; wait that long. See [Rate limits](https://truto.one/docs/api-reference/overview/rate-limits/).

## Which log type for which problem

| Symptom | `log_type` | Filter by | Read |
|---|---|---|---|
| A unified or Proxy call fails or returns wrong data | `unified_proxy_api` | `integrated_account_id`, `integration`, `request_type` | `http_status_code`, `logs`, `message` |
| An MCP tool call fails | `mcp` | `mcp_server_id`, `tool_name`, `integrated_account_id` | `tool_name`, `http_status_code`, `logs` |
| A sync run fails or returns no records | `rapid_bridge` | `sync_job_run_id`, `sync_job_id` | `status`, `num_records`, `logs` |
| A cron sync did not start | `sync_job_cron_trigger` | `environment_id` | `entity_id`, `logs` |
| Your webhook endpoint got nothing | `webhook` | `webhook_id`, `event` | `webhook_endpoint_status` |
| Who changed a setting, or a sign-in failed | `audit` | `team_id` (required) | `audit_action`, `audit_actor_name` |

CLI for all but `audit`:

```bash
truto logs --log-type unified_proxy_api --integrated-account-id <id> --start 2026-01-01T00:00:00Z --limit 50 -o json
truto logs --log-type rapid_bridge --sync-job-run-id <id> --all -o json
```

`--all` follows `next_cursor` through up to 100 pages and prints one array. Other flags: `--end`, `--integration`, `--webhook-id`, `--mcp-server-id`, `--event`, `--sync-job-id`, `--next-cursor`. For `audit`, call `GET /log` directly.

A provider `429` shows as `http_status_code: 429` in `unified_proxy_api`. A provider rate limit is not Truto's own limit: check `truto_is_remote_error` on the response ([Plans and Billing](./plans-and-billing.md#limit-errors)).

## Files

Upload files to Truto's public file storage. Use it for assets you need at a public URL, such as a logo for a custom integration or a branded Connect UI. CLI: `truto files upload <path>`.

Anything you upload is public to anyone with the URL. Do not upload customer data or secrets.

### Endpoint

| Method | Path | Description |
|--------|------|-------------|
| `POST` | `/file` | Upload a file |

### Upload a File

```bash
curl -X POST https://api.truto.one/file \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -F "file=@logo.png"
```

**Request:** `multipart/form-data` with a `file` field.

**Response:**
```json
{
  "url": "https://files-public.truto.one/<key>"
}
```

The file is stored at a stable public URL. There are no list, get, or delete endpoints — upload only.

---

## Logs

Query API and operation logs. CLI: `truto logs`.

### Endpoint

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/log` | Query logs |

### Query Logs

```bash
curl "https://api.truto.one/log?log_type=unified_proxy_api&created_at[gt]=2024-01-01T00:00:00Z&created_at[lt]=2024-01-31T23:59:59Z&limit=50" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

### Query Parameters

| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `log_type` | string | Yes | Type of log to query (see below) |
| `created_at[gt]` | datetime | No | Start of time range |
| `created_at[lt]` | datetime | Conditional | Required if `gt` is set; max 1 month range (90 days for `audit`) |
| `limit` | number | No | Max results (default: 100, max: 100) |
| `next_cursor` | string | No | Opaque pagination cursor: the last page's `next_cursor`, exactly as you received it |
| `log_type_filter` | object | No | Additional filters (e.g., `environment_id`, `integrated_account_id`) |

### Log Types

| `log_type` | What it queries | Common filters |
|------------|----------------|----------------|
| `unified_proxy_api` | Unified and proxy API request logs | `request_type`, `integrated_account_id`, `environment_id`, `integration` |
| `rapid_bridge` | Sync job run logs | `integrated_account_id`, `sync_job_run_id`, `sync_job_id`, `environment_id` |
| `webhook` | Webhook delivery logs | `environment_id`, `webhook_id`, `event` |
| `sync_job_cron_trigger` | Sync job cron trigger logs | `environment_id` |
| `mcp` | MCP server request logs | `integrated_account_id`, `mcp_server_id`, `tool_name`, `resource`, `method` |
| `audit` | The team's audit log: who changed what through the dashboard or API, sign-ins and refused sign-ins, password resets, billing portal changes, Truto staff impersonation | `team_id` (required), `environment_id`, `audit_action`, `audit_action_kind`, `audit_actor_type`, `user_id`, `audit_target_type`, `audit_target_id`, `request_id`, `search` |

### Response

`GET /log` returns a paginated envelope. The shape of each entry depends on the `log_type` queried:

```json
{
  "result": [ /* log entries — see per-type fields below */ ],
  "next_cursor": "<cursor>"
}
```

#### `unified_proxy_api` and `mcp` entries

API request logs include HTTP metadata and Truto request context:

```json
{
  "timestamp": "2024-09-10T12:00:00.000Z",
  "service": "truto-api",
  "environment_id": "9c2e...",
  "integrated_account_id": "abcd...",
  "tenant_id": "my-customer-123",
  "integration": "salesforce",
  "request_type": "unified",
  "resource": "crm/contacts",
  "method": "list",
  "http_method": "GET",
  "http_url": "https://api.truto.one/unified/crm/contacts",
  "http_status_code": 200,
  "http_status_category": "2xx",
  "duration": 412,
  "fetch_duration": 280,
  "result_count": 50,
  "logs": [ /* string log lines or serialized errors */ ],
  "message": "..."
}
```

`mcp` entries add `mcp_server_id`, `mcp_server_name`, `mcp_method`, `tool_name`, `client_name`, `client_version`.

#### `rapid_bridge` entries

Sync job run logs:

```json
{
  "timestamp": "2024-09-10T12:00:00.000Z",
  "service": "truto-api",
  "environment_id": "9c2e...",
  "integrated_account_id": "abcd...",
  "sync_job_id": "11aa...",
  "sync_job_run_id": "22bb...",
  "sync_job_request_type": "request",
  "resource": "contacts",
  "status": "completed",
  "num_records": 1234,
  "fetch_duration": 1820,
  "logs": []
}
```

#### `webhook` entries

Webhook delivery logs:

```json
{
  "timestamp": "2024-09-10T12:00:00.000Z",
  "service": "truto-api",
  "environment_id": "9c2e...",
  "queue": "webhooks",
  "event": "sync_job_run:completed",
  "webhook_id": "ww01...",
  "webhook_endpoint_status": 200,
  "id": "evt_..."
}
```

#### `sync_job_cron_trigger` entries

Cron trigger logs:

```json
{
  "timestamp": "2024-09-10T12:00:00.000Z",
  "service": "truto-api",
  "environment_id": "9c2e...",
  "alarm_type": "sync_job_cron_trigger",
  "entity_id": "33cc...",
  "duration": 120,
  "logs": []
}
```

#### `audit` entries

The team's audit log. Unlike the other log types it is scoped to a **team**, not an environment: send `log_type_filter[team_id]`, and the caller must be an admin of that team (or use an API token issued for it). For an admin it covers every environment of the team; an API token gets only its own environment's entries, so team-level entries (sign-ins, members, billing) are admin-only. Entries are metadata only (never request or response bodies) and are kept for 90 days. Dashboard: **Settings → Audit log** (admins only).

```bash
curl -G https://api.truto.one/log \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  --data-urlencode "log_type=audit" \
  --data-urlencode "log_type_filter[team_id]=<team_id>" \
  --data-urlencode "log_type_filter[audit_action_kind]=deleted" \
  --data-urlencode "created_at[gt]=2026-11-01T00:00:00Z" \
  --data-urlencode "created_at[lt]=2026-11-18T00:00:00Z"
```

```json
{
  "timestamp": "2026-11-17T09:41:07.220Z",
  "log_type": "audit",
  "team_id": "5b0f...",
  "environment_id": "ac15...",
  "audit_action": "webhook.deleted",
  "audit_actor_type": "api_token",
  "audit_actor_name": "Priya via API token \"Production CLI\"",
  "audit_target_type": "webhook",
  "audit_target_id": "0b6c...",
  "audit_target_name": "https://example.com/truto-events",
  "api_token_id": "7e1d...",
  "http_method": "DELETE",
  "http_url": "https://api.truto.one/webhook/0b6c...",
  "http_status_code": 200,
  "http_request_id": "8d2f9b1c4e7a1234",
  "http_ip": "203.0.113.7",
  "http_useragent": "truto-cli/1.0.45",
  "http_country": "IN"
}
```

An entry has **only** these fields (an allowlist, the same in `GET /log`, the dashboard, its CSV and log forwarding): `timestamp`, `log_type`, `team_id`, `environment_id`, the `audit_*` fields, `user_id`, `api_token_id`, `http_method`, `http_url` (credentials such as an OAuth `code` replaced by `REDACTED`), `http_status_code`, `http_request_id`, `http_ip`, `http_useragent`, `http_country`. No response headers, handler log lines or `message`. Fields with no value are left out.

- `audit_action` is `<object>.<verb>`, e.g. `webhook.updated`, `integration.installed`, `integrated_account.connected`, `integrated_account.disconnected`, `integrated_account.post_install_failed`, `user.signed_in`, `user.sign_in_failed` (`audit_detail` = method: `password`, `mfa`, `mfa_backup_code`, `mfa_setup`, `passkey`, `magic_link`, `saml`, `oidc`, or the social provider), `user.password_reset_requested`, `user.password_reset`, `user.password_reset_failed`, `mfa.enabled`, `billing.details_updated`, `billing.payment_method_added`, `billing.payment_method_removed`, `billing.default_payment_method_changed`, `billing.tax_id_added|updated|removed` (`audit_detail` = the kind, e.g. `eu vat`, never the value), `impersonation.link_created` (staff created the link), `impersonation.started`, and `truto_staff.<object>.<verb>` for changes Truto staff make to the team from Truto's admin tools without impersonating (e.g. `truto_staff.integrated_account.refresh_credentials`). An `_failed` action is a failure even when `http_status_code` is a 302 (SSO answers with a redirect). Filter on it, not on the dashboard label, which can be reworded.
- `audit_actor_type`: `user`, `api_token`, `truto_staff`, `end_user`, `integrated_account`, `scim`, `system`. Any other value is a `400`. `audit_actor_name` names the actor; Truto staff are shown as `Truto staff`, a refused SAML/OIDC sign-in as `Unknown user` (target: the `sso_connection`), and a billing change made in Stripe (portal or Stripe dashboard) as `Stripe`. A member's own account events (sign-ins, resets, MFA, passkeys) are filed under every team they belong to; a Truto staff account's own sign-ins under none. A webhook target is named by its URL's host only.
- `audit_action_kind`: `created`, `updated`, `deleted`, `failed` or `other`, read from the end of `audit_action`. `failed` is any refused or failed attempt (`http_status_code` ≥ 400, or an action ending `_failed`); `created`/`updated`/`deleted` count only successes. Any other value is a `400`. `user_id` matches what Truto staff did while impersonating that member, never a staff member's own actions. Refused SAML/OIDC responses are capped at 10 rows per connection per 15 minutes, then one row saying the rest of the window isn't recorded. A sign-in, magic link or reset request refused because the organization enforces SSO is recorded for the account it names.
- `audit_target_type` accepts an array to match any of several (`log_type_filter[audit_target_type][]=webhook&log_type_filter[audit_target_type][]=datastore`).
- `search`: case-insensitive, every word (up to 5) must appear in the action, actor name, or target name or id.
- `environment_id` is absent on team-level events (sign-ins, member changes, SCIM).
- Optional fields: `audit_detail` (a short qualifier such as the sign-in method or the start of a post-install error), `audit_target_version`, `audit_via` (`assistant` or `platform_mcp`), `audit_staff_name`, `user_id` and `api_token_id` (absent on a Truto staff member's own rows; on an impersonation row `user_id` is the member staff acted as).
- Reads, Unified/Proxy/Custom API calls, per-account MCP calls and inbound integration webhooks are **not** in the audit log, nor is a sign-in attempt for an email with no account.
- To keep entries past 90 days, add `audit` to an observability destination's `config.log_types`. A destination with no `log_types` does not receive `audit`. Only a team admin with a dashboard session can create, edit or delete a destination that lists `audit` (`403` for members and API tokens). Audit fields go only to `audit` destinations. A destination taking `api` gets an API-token (or end-user / Platform MCP OAuth) request as its ordinary API row with no `audit_*` field, as before the audit log; dashboard-session changes never reach it.

### Log streaming

Use an observability destination to send logs to your own system (Datadog, Splunk HEC, Sentinel, OTLP, Elasticsearch or S3) and keep them past the plan retention. It is part of the Pro add-on: `POST /observability-destination` without Pro, after the 30-day trial, returns `402` `add_on_required` (`feature: observability_destinations`). Fix: a team admin turns Pro on in Settings > Billing ([Plans and Billing](./plans-and-billing.md)). Until then, poll `GET /log` and store what you need.

CLI: `truto observability-destinations list|get|create|update|delete` (`create --type <type> --name <name> --config '<json>' --secrets '<json>'`).

> Most fields on log entries are optional. Empty fields are stripped before storage, so any field documented above may be missing for a given entry.
