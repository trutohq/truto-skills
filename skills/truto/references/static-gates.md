# Static Gates

Use a static gate when a customer's app only accepts requests from IP addresses you control or allowlist. A static gate is a static-IP egress proxy. Pass a gate's id as `truto_static_gate_id` on a link token, and that connected account's OAuth and API calls leave Truto through the gate, so the app sees the gate's fixed IP.

The gate runs on a host you name in `domain`. Truto calls `https://<domain>` and sends the gate's token in the `Truto-StaticGate-Token` header. Truto's own static IPs for allowlisting are different: they are on Pay as you go (https://truto.one/pricing), and only Truto support adds them to an environment. Your own gate (above) needs Pro.

CLI: `truto gates list|get|create|update|delete`. `truto gates create` asks questions in the terminal; for scripts, call `POST /static-gate`.

## Plan and limits

- `POST /static-gate` needs the Pro add-on after the 30-day trial ([Plans and Billing](./plans-and-billing.md)). Without it the call returns `402` `add_on_required` (`feature: static_gates`) and creates nothing. Fix: a team admin turns Pro on in Settings > Billing. An API token cannot change billing. Pay as you go also lists static IPs for allowlisting on https://truto.one/pricing; check there if the customer only needs Truto's own IPs, and ask support@truto.one to add them.
- An environment can hold only as many gates as its plan allows; the next create is a `400`.
- Calls through a gate count like any API call: each successful request to the app is one call ([what counts](./plans-and-billing.md#what-counts-as-a-call)).

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/static-gate` | List static gates |
| `GET` | `/static-gate/:id` | Get a static gate |
| `POST` | `/static-gate` | Create a static gate |
| `PATCH` | `/static-gate/:id` | Update a static gate |
| `DELETE` | `/static-gate/:id` | Delete a static gate |

## Create a Static Gate

```bash
curl -X POST https://api.truto.one/static-gate \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Partner Portal",
    "domain": "partner.example.com",
    "environment_id": "<env_uuid>"
  }'
```

### Create Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | Yes | Gate name |
| `domain` | string | Yes | Host name with an optional port, such as `partner.example.com` or `partner.example.com:8443`. No scheme, path or credentials. Write a non-ASCII name in punycode. Must be a public host: `localhost` and private or reserved IPs are a `400` |
| `environment_id` | uuid | Yes | Parent environment |
| `api_token` | string | No | The token Truto sends in `Truto-StaticGate-Token`. Generated if you omit it |

### Fields

| Field | Type | Description |
|-------|------|-------------|
| `id` | uuid | Gate identifier |
| `name` | string | Display name |
| `domain` | string | Host the gate proxies to |
| `api_token` | string | The gate token (shown on create only) |
| `environment_id` | uuid | Parent environment |
| `created_at` | datetime | Creation timestamp |
| `updated_at` | datetime | Last update timestamp |

## Response

`GET /static-gate/:id` returns the gate directly (without `api_token`):

```json
{
  "id": "sg01...",
  "name": "Partner Portal",
  "domain": "partner.example.com",
  "created_by": "21a8...",
  "environment_id": "9c2e...",
  "created_at": "2024-09-01 10:00:00",
  "updated_at": "2024-09-01 10:00:00"
}
```

`POST /static-gate` returns the same shape **plus** `api_token`. Store it at once. It is never returned again. Configure your gate host to accept it.

`GET /static-gate` uses the [standard list envelope](./unified-api.md#list-envelope).

## Use a gate on a connection

Set `truto_static_gate_id` on the link token ([Connection Flow](./connection-flow.md)). It is the only way to set the gate for a connection. Truto ignores the value if it arrives from the end user's browser. A link token that names a gate you cannot use returns `409`. A connection only uses a gate of its own team.

## Gotchas

- `api_token` is in the create response only. Later reads strip it.
- `PATCH` updates `name`, `domain` and `api_token`. If `domain` changes, you must send a new `api_token` in the same request, because Truto never sends the stored token to a new domain (`400` otherwise). To rotate a token, send the current `domain` with the new `api_token`. `api_token` without `domain` is a `400`.
- Letter-case changes in `domain` count as a change and need an `api_token`.
