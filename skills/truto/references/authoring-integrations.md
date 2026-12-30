# Authoring an Integration

An **integration** is a versioned definition of how Truto talks to one third-party app: how a customer authenticates, which HTTP endpoints expose which resources, how pagination works, how inbound webhooks are verified and reshaped, and what runs after a successful connection. Truto ships 1,500+ integrations. If the app you need is not in the catalog, you do not wait: author it yourself, or ask Truto to build it. Your own integrations sit beside the built-ins and work through the same Connect UI (Link), Proxy API, unified APIs and sync jobs. Truto then runs each customer's auth, token refresh, rate limits, pagination and webhooks for it, as it does for any integration.

## Pick the fastest route

| Situation | Do this | Cost |
|---|---|---|
| The app has API docs (OpenAPI, Postman, docs site, GraphQL) and you work with a coding agent | `truto integrations build <docs-url> [slug]`, then `lint`, `apply`. See the [truto-integrations-build skill](../../truto-integrations-build/SKILL.md) | Free on every plan. The build uses your own Anthropic or Fireworks API key |
| You know the endpoints and want a hand-written config | `truto integrations init`, `validate`, push (this page) | Free on every plan |
| You change one endpoint or add one method on an existing integration | `truto integrations add-method <slug-or-id> <resource> <method-name>` | Free |
| You want Truto to build it | Request it at https://truto.one; Truto builds it in 48 hours | Free; Pro gets prioritized builds |
| The integration exists but you need other auth, pagination or rate-limit behavior | [Customizing Integrations](./customizing-integrations.md), not a new integration | |

## Plan and limits

- Authoring and running your own integrations is on every plan, Free included. You need a Truto account and an API token first ([Plans and Billing](./plans-and-billing.md); setup: https://truto.one/setup.md).
- A test call to the app through Truto is a normal API call when the app answers `2xx`. Do not loop a failing call: fix the cause first. On Free, the 25,000 monthly calls cover testing too ([what counts](./plans-and-billing.md#what-counts-as-a-call)). A person connecting a test account is one connection (free).
- Your own OAuth callback (`redirect_uri`) or custom OAuth redirect domain on an integration needs the Pro add-on after the 30-day trial. `POST /integration` and `PATCH /integration/{id}` that add or change one return `402` `add_on_required` (`feature: oauth_callback_domain`). Callbacks saved earlier keep working. Fix: a team admin turns Pro on in Settings > Billing, or you use Truto's shared OAuth app.
- A new integration made by `integrations apply` is private beta (`sharing: deny`, `is_beta: true`). Only your team uses it.
- Unified mappings over your integration need the unified APIs, which are Pro after the trial. Without Pro, call the integration through the Proxy API: `402` `unified_add_on_required` means switch to Proxy or turn on Pro. Your own unified models also need Pro (`custom_unified_models`).
- Rate limits: each connected account takes up to 50 requests per 10 seconds through Truto (`429` with `Retry-After`). A `429` with `truto_is_remote_error: true` came from the app, so set `rate_limit` below. See [limit errors](./plans-and-billing.md#limit-errors).

This reference documents the full `integration.config` schema, the five supported credential formats, the recommended scaffold + validate + push workflow, and a worked end-to-end example. For per-environment HTTP-layer **overrides** of an existing integration (override the auth header for one environment, swap pagination, customize rate-limit detection), see [Customizing Integrations](./customizing-integrations.md) instead. That is the layer above this one.

> **Mental model.** An `integration` is the *definition*. An `environment-integration` is one environment's *install* of that definition (with optional overrides). An `integrated-account` is one customer's *connected instance* under that environment-integration. You author at the integration layer; the install + connection layers are managed via the dashboard or `truto environment-integrations` and Truto Link.

> **JSONata.** Several `integration.config` fields are JSONata expressions (auth header expressions, dynamic pagination, rate-limit detection, inbound webhook handling, error detection, custom action steps). For per-field scope variables and the function reference, see [truto-jsonata: Usage in Truto](../../truto-jsonata/references/usage-in-truto.md).

> **Spec source of truth.** Every shape below is typed in Truto's public OpenAPI spec, [`openapi.yml`](https://api.truto.one/schema/openapi.yml) (search for the `IntegrationConfig`, `IntegrationCredential`, `IntegrationResourceMethod`, `IntegrationPagination`, `IntegrationAuthorization`, `IntegrationWebhookConfig`, `IntegrationRateLimit`, and `IntegrationAction` components) and validated server-side on every `POST /integration` and `PATCH /integration/{id}`. The CLI's `truto integrations validate` consumes the same OpenAPI spec, so anything that passes locally will pass on create/update.

---

## When to author a new integration

Use this workflow when the integration you need **is not in** Truto's catalog (search first: `truto integrations list --name <app> -o yaml`). Two common cases:

1. **Customer-private integration** — an internal tool (your own product's API, a private partner API, an ERP that no one else needs) that should appear in your own Link UI alongside the built-ins.
2. **Pre-shipping a new public integration** — you want to ship support for a third-party service before Truto adds it to the catalog. You can author it now and Truto can later promote it to a built-in without breaking your config.

If the integration *exists* but you need to tweak its HTTP behavior (custom auth header, different pagination, different rate-limit signal, custom inbound webhook handling), don't fork it — use the per-environment override surface in [Customizing Integrations](./customizing-integrations.md). If the integration exists and you only need to surface extra fields or tweak the unified-API mapping, see [Unified API Customization](./unified-api-customization.md).

---

## Recommended workflow — `init`, `validate`, push

The CLI exposes the full manual author loop in three commands. Run them in order. (To generate the config from API docs instead, use `truto integrations build` and the [truto-integrations-build skill](../../truto-integrations-build/SKILL.md); then jump to [Validate](#2-validate-locally).)

### 1. Scaffold a starter config

```bash
truto integrations init acme-crm
```

This drops you into an interactive prompt that collects the slug, label, category, base URL, auth format, resources, and an optional webhook block. The prompt is **schema-aware** — the auth-format picker is built from the `IntegrationCredential` `oneOf` discriminator in `openapi.yml`, so it always reflects what the platform accepts.

Skip the prompt with flags when you know what you want:

```bash
truto integrations init acme-crm \
  --label "Acme CRM" \
  --category crm \
  --auth api_key \
  --base-url https://api.acme.com/v1 \
  --resources contacts,deals \
  --webhook
```

To inspect the scaffold without creating the integration, pass `--print` (stdout) or `--out path` (file):

```bash
truto integrations init acme-crm \
  --auth api_key --base-url https://api.acme.com/v1 \
  --resources contacts,deals --webhook \
  --out acme-crm.json
```

The output is a valid `integration.config` blob you can hand-edit before pushing. The scaffold seeds `credentials`, `authorization`, a CRUD method skeleton per resource, and (optionally) a webhook receiver block — see [What `init` produces](#what-init-produces) below for the full shape.

### 2. Validate locally

Once you've edited the scaffold, lint it before sending it to the platform:

```bash
# Local file
truto integrations validate --file acme-crm.json

# Stdin
cat acme-crm.json | truto integrations validate --stdin

# Already-pushed integration (re-checks the stored config)
truto integrations validate <integration-id>
```

`validate` checks the config against the same `IntegrationConfig` component the backend validates against — it catches unknown enum values, missing required nested fields, type mismatches, and the recommended-but-technically-optional `label` and `credentials` keys. Errors are printed with a JSON path (e.g. `credentials.config.auth.tokenHost: Required string is missing`) so you can fix and re-run.

### 3. Push to the platform

If you scaffolded with neither `--print` nor `--out`, `init` already pushed the integration and printed its `id`. If you scaffolded to a file (`--out`) and edited it, push manually:

```bash
truto integrations create -b "$(cat acme-crm.json | jq -c '{name:"acme-crm", config:.}')"
```

…or update an existing integration in place (note the required `version` for optimistic locking):

```bash
CURRENT_VERSION=$(truto integrations get <id> -o json | jq -r .version)
truto integrations update <id> -b "$(jq -c \
  --argjson v "$CURRENT_VERSION" \
  '{config:., version:$v}' acme-crm.json)"
```

After this, install the integration into one of your environments and connect a test account — see [What's next after authoring](#whats-next-after-authoring) below.

---

## The `integration.config` schema

`integration.config` is a single JSON object stored on the `integration` row. The full typed shape is `IntegrationConfig` in [`openapi.yml`](https://api.truto.one/schema/openapi.yml). What follows is the field-by-field reference.

### Top-level fields

| Field | Type | Required | Purpose |
|---|---|---|---|
| `label` | string | Yes | Human-readable name shown in the Truto Dashboard and Link UI. Without this, the integration appears under its slug. |
| `base_url` | string | Recommended | Default URL prepended to every resource method's `path`. Per-method `base_url` overrides this. |
| `logo` | string \| null | No | URL to a square (256×256 recommended) catalog logo. |
| `icon` | string \| null | No | URL to a smaller monochrome icon used in Link list views. |
| `headers` | `{ [key]: string \| null }` | No | Default headers merged into every outbound request. Values may use `{{...}}` placeholders resolved against the account's `context` (e.g. `{{api_key}}`). Setting a value to `null` removes the header even if a per-method config sets it. |
| `query` | `{ [key]: string }` \| null | No | Default query-string params merged into every outbound request. |
| `query_array_format` | `comma \| brackets \| indices \| repeat` \| null | No | How array query values are serialized (e.g. `?ids=1,2` vs `?ids[]=1&ids[]=2`). Per-method `query_array_format` overrides this. |
| `credentials` | `IntegrationCredential` \| `{ [format]: IntegrationCredential }` | Recommended | How customers authenticate. A single object when there's one supported format; a map keyed by format name when there are several. See [Credentials](#credentials). |
| `authorization` | `IntegrationAuthorization` | Recommended | How the credential is attached to outbound HTTP requests. See [Authorization](#authorization). |
| `pagination` | `IntegrationPagination` \| null | No | Default pagination strategy for every resource method. Per-method `pagination` overrides this. See [Pagination](#pagination). |
| `rate_limit` | `IntegrationRateLimit` \| null | No | How Truto detects and reacts to upstream rate-limiting. Set it when the app signals throttling in a non-standard way. See [Rate limit](#rate-limit). |
| `resources` | `{ [resource]: { [method]: IntegrationResourceMethod } }` | Recommended | The HTTP endpoints. Outer key is the resource name (e.g. `contacts`), inner key is the method name (e.g. `list`, `get`, or a custom name like `merge`). See [Resources & methods](#resources--methods). |
| `webhook` | `IntegrationWebhookConfig` \| null | No | Inbound webhook receiver: signature verification, verification handshake, payload reshape. See [Webhooks (inbound)](#webhooks-inbound). |
| `actions` | `{ [action]: IntegrationAction }` | No | Lifecycle hooks (`post_install`, `validation`, `refresh_token`, `post_connect_user_form`) and arbitrary named actions. See [Actions (lifecycle hooks)](#actions-lifecycle-hooks). |
| `error_expression` | string \| null | No | Integration-wide JSONata expression that detects errors. Per-method `error_expression` overrides this. |
| `linked_device` | object | No | **Only Truto can set it; no catalog integration uses it yet.** An account connects by linking the app on the person's phone (a QR code or an 8-character code), for messaging apps with no API for a person's own account. Truto refuses it on your own integration and in an environment `override`. Don't put it in a config you write. See the [configuration reference](https://truto.one/docs/guides/integrations/configuration-reference#linked-device). |
| `tool_tags` | `{ [resource \| resource.method]: string[] }` | No | Optional tags for MCP filtering. Resource keys (e.g. `"contacts"`) apply to all methods; method keys (e.g. `"contacts.delete"`) are **unioned** onto that method only. See [MCP Tokens](./mcp-tokens.md#tool-tags-resource--method). |

`label` is required by the schema. `credentials`, `authorization`, and `resources` are optional in the schema, but the integration is unusable in the dashboard / Link UI without them, so `truto integrations validate` flags missing `credentials` as an issue.

---

## Credentials

The `credentials` field describes what the customer enters or grants in the Link UI when connecting. Seven credential formats are typed as `IntegrationCredential`, discriminated by the `format` key. The five common ones are below; `jwt_bearer` and `aws_sts` also exist:

| `format` | Component | What the customer sees | When to use |
|---|---|---|---|
| `api_key` | `IntegrationApiKeyCredential` | A form of one or more text/password fields. | Static API keys, personal access tokens, app secrets. Also the underlying shape for **HTTP Basic** (collect `username` + `password` as fields). |
| `oauth2` | `IntegrationOAuth2Credential` | An "Authorize with X" button that opens the vendor's OAuth 2.0 authorize page. | OAuth 2.0 authorization-code flow (most modern SaaS APIs). Optional PKCE, BYOA-ready. |
| `oauth2_client_credentials` | `IntegrationOAuth2ClientCredential` | Two fields (`client_id` + `client_secret`); Truto fetches a token via the client-credentials grant. | Service-to-service integrations with no end-user (data warehouses, internal APIs). |
| `oauth` | `IntegrationOAuthCredential` | A 3-legged OAuth 1.0a redirect flow. | Legacy APIs (older Twitter, Trello, some bookkeeping tools). Rare. |
| `keka_oauth` | `IntegrationKekaOAuthCredential` | A combined `client_id` + `client_secret` + `api_key` form. | Vendor-specific shape used by the Keka HRMS connector. |

> **What Truto does with the credential.** It stores credentials AES-256 encrypted (or in your own key store, Pro). It refreshes OAuth tokens 1 to 3 minutes before they expire, once per account under a lock, so concurrent calls never race. Token refreshes and connecting an account are never counted as API calls. The formats cover OAuth 2.0, OAuth 2.0 client credentials, API keys, JWT, OAuth 1.0 and AWS STS.

> **Single vs. multi-format.** When an integration only supports one auth format, `credentials` is a single `IntegrationCredential` object. When it supports several (e.g. an integration that accepts either OAuth or a personal API key), `credentials` is a map keyed by format name: `{ "api_key": { ... }, "oauth2": { ... } }`. The customer picks one in the Link UI.

For the per-format `config` shape (which fields go where), see the typed `Integration*Credential` components in [`openapi.yml`](https://api.truto.one/schema/openapi.yml).

### `api_key` (and `basic`)

```json
{
  "credentials": {
    "format": "api_key",
    "config": {
      "documentation_link": "https://docs.acme.com/api-keys",
      "permissions_text": "Needs read access to contacts and deals.",
      "fields": [
        {
          "name": "api_key",
          "label": "API Key",
          "type": "password",
          "required": true,
          "help_text": "Find this under Settings → Developer."
        }
      ]
    }
  }
}
```

The customer sees a Link form with one password field; the value lands in `context.api_key` on the integrated account, addressable as `{{api_key}}` from `authorization` and `headers` templates.

For **HTTP Basic Auth**, use `format: "api_key"` with two fields (`username` + `password`):

```json
{
  "credentials": {
    "format": "api_key",
    "config": {
      "fields": [
        { "name": "username", "label": "Username", "type": "text",     "required": true },
        { "name": "password", "label": "Password", "type": "password", "required": true }
      ]
    }
  }
}
```

…then set `authorization.format` to `basic` (see below). `truto integrations init --auth basic` produces this shape.

### `oauth2`

```json
{
  "credentials": {
    "format": "oauth2",
    "config": {
      "client": { "id": "<truto-managed-client-id>", "secret": "<truto-managed-secret>" },
      "auth": {
        "tokenHost":     "https://auth.acme.com",
        "tokenPath":     "/oauth/token",
        "authorizeHost": "https://auth.acme.com",
        "authorizePath": "/oauth/authorize",
        "refreshPath":   "/oauth/token"
      },
      "scope": ["read:contacts", "read:deals"],
      "documentation_link": "https://docs.acme.com/oauth"
    }
  }
}
```

Truto runs the authorization-code flow, exchanges the code for an access token, and stores it on the account's context. The token is automatically used by `authorization.format: "bearer"`. For PKCE, BYOA (Bring Your Own App), refresh-token semantics, and customer-collected pre-OAuth fields (e.g. a `subdomain`), see the full `IntegrationOAuth2Credential` component in `openapi.yml`.

> **BYOA — Bring Your Own App.** When a customer wants to use *their own* OAuth client (their app's branded consent screen, their app's rate-limit allowance) instead of Truto's, they install the integration with an `environment-integration.override.credentials` blob that supplies their `client.id` and `client.secret`. The base integration ships with a "dummy" or shared client; the env-integration override replaces it. Your own OAuth apps work on every plan, Free included. Only a custom OAuth redirect domain needs Pro. See [Customizing Integrations § Override authorization](./customizing-integrations.md#1-override-authorization) and the `EnvironmentIntegrationCredentialOverride` component in `openapi.yml`.

### `oauth2_client_credentials`

```json
{
  "credentials": {
    "format": "oauth2_client_credentials",
    "config": {
      "auth": {
        "tokenHost": "https://auth.acme.com",
        "tokenPath": "/oauth/token"
      },
      "fields": [
        { "name": "client_id",     "label": "Client ID",     "type": "text",     "required": true },
        { "name": "client_secret", "label": "Client Secret", "type": "password", "required": true }
      ]
    }
  }
}
```

The customer enters their `client_id` + `client_secret` in Link; Truto exchanges them via the client-credentials grant and stores the token on the account.

### `oauth` (1.0a)

Three-legged OAuth 1.0a — `requestTokenUrl` → `authorizeUrl` → `tokenUrl`. See [`IntegrationOAuthCredential`](https://api.truto.one/schema/openapi.yml) for the full shape. Rare.

### `keka_oauth`

Vendor-specific composite of an OAuth client + an API key. See [`IntegrationKekaOAuthCredential`](https://api.truto.one/schema/openapi.yml). Used by the Keka integration; you'd only define one if you're authoring a Keka-shaped vendor connector.

### Field shape — `IntegrationField`

Every credential's `config.fields` array holds `IntegrationField` objects, also typed in `openapi.yml`:

| Field | Type | Purpose |
|---|---|---|
| `name` | string | Key the value is stored under on the account's `context` (e.g. `api_key` → `context.api_key`, referenced as `{{api_key}}` in templates). |
| `label` | string | Display label in the Link UI. |
| `type` | `text \| password \| single_select` | How the field is rendered. |
| `required` | boolean | Whether the user must supply a value. |
| `default` | string | Pre-filled value. |
| `format` | `email \| number \| uuid \| url` \| custom regex name | Optional client-side validation hint. |
| `transform` | `lowercase \| uppercase \| sha256` \| null | Server-side transform applied before storing. |
| `placeholder`, `help_text`, `pattern` | string | UI hints. |
| `options` | `[{ label, value }]` | Required when `type` is `single_select`. |

---

## Authorization

`authorization` describes how the credential is attached to outbound HTTP requests, after credentials are collected. Three formats, typed as `IntegrationAuthorization` in `openapi.yml`:

| `format` | What it does | Typical `config` |
|---|---|---|
| `bearer` | Adds `Authorization: Bearer <value>`. `value` is a placeholder template resolved against `context`. Required. | `{ "value": "{{oauth.token.access_token}}" }` |
| `header` | Sets one or more headers from placeholder templates, or builds the request with a JSONata expression. | `{ "headers": { "X-Api-Key": "{{api_key}}" } }` or `{ "expression": "<jsonata>" }` |
| `basic` | HTTP Basic with `username` + `password` (typically `{{username}}` / `{{password}}`). | `{ "username": "...", "password": "..." }` |

The default for OAuth-family credential formats (`oauth2`, `oauth2_client_credentials`, `oauth`) is `bearer` with `{{oauth.token.access_token}}`. The default for `api_key` is `bearer` with `{{api_key}}` — switch to `header` if your vendor uses a different header (e.g. `X-Api-Key`).

Example — vendor that wants the API key in a custom header:

```json
{
  "authorization": {
    "format": "header",
    "config": {
      "headers": { "X-Api-Key": "{{api_key}}" }
    }
  }
}
```

Example — JSONata expression that builds multiple headers from the account's context:

```json
{
  "authorization": {
    "format": "header",
    "config": {
      "expression": "{ 'url': url, 'requestOptions': $merge([requestOptions, { 'headers': $merge([requestOptions.headers, { 'Authorization': 'Bearer ' & context.oauth.token.access_token, 'X-Org-Id': context.org_id }]) }]) }"
    }
  }
}
```

The expression must return `{ url, requestOptions }` — the request to send. For the JSONata scope (`url`, `requestOptions`, `context`, `bodyText`), and `$hmac` for APIs that sign each request, see [truto-jsonata: Usage in Truto §4 — Environment integration overrides](../../truto-jsonata/references/usage-in-truto.md#4-environment-integration-overrides--auth-pagination-rate-limit-webhooks) — the same scope applies whether the expression is on the base integration or on a per-environment override.

---

## Resources & methods

`resources` is a two-level map: outer key is the resource name (`contacts`, `deals`, `tickets`), inner key is the method name (`list`, `get`, `create`, `update`, `delete`, plus any custom method like `merge`, `archive`, `bulk_create`). Each leaf is an `IntegrationResourceMethod` — typed in [`openapi.yml`](https://api.truto.one/schema/openapi.yml) (~30 fields).

The full per-method field set:

| Field | Type | Purpose |
|---|---|---|
| `path` | string (required) | URL path appended to `base_url`. Supports `{{placeholder}}` substitution from `id`, `body`, `query`, and `context`. |
| `method` | `get \| post \| put \| patch \| delete` (default `get`) | HTTP verb. |
| `base_url` | string | Override the integration's `base_url` for this single method. |
| `headers` | object | Static or templated request headers merged with integration-level `headers`. |
| `query` | object | Static or templated query-string params merged with caller-supplied `query`. |
| `query_array_format` | `comma \| brackets \| indices \| repeat` | How array values are serialized (overrides integration-level). |
| `body` | object | Static or templated request body for `post`/`put`/`patch` methods. |
| `body_format` | `json \| form \| multipart \| raw \| xml` | How the request body is serialized. Defaults to `json`. |
| `body_format_config` | object | Extra options for the chosen `body_format` (e.g. multipart boundary). |
| `query_schema` / `body_schema` / `response_schema` (legacy inline) | JSON-schema-like declaration | **Prefer documentation rows** (`type`: `query_schema`, `body_schema`, `response_schema`) — Capabilities and MCP read from the `documentation` table. Inline config fields are legacy fallbacks only. |
| `response_path` | string | JSONata path into the response that contains the canonical resource. Defaults to root. |
| `pagination_path` | string | Optional alternate path for subsequent pagination pages (rare). |
| `pagination` | `IntegrationPagination` \| null | Override the integration-level pagination for this method. Set to `null` to disable on a method that would otherwise inherit. |
| `authorization` | `IntegrationAuthorization` | Override the integration-level authorization for this method. |
| `add_query_to_body` | boolean | For `post`/`put`/`patch`, copy caller's query params into the body. |
| `ignore_body_in_pagination` | boolean | Don't re-send the body when fetching subsequent pagination pages. |
| `ignore_body` / `set_body_to_null` | boolean | Drop the body entirely / send a literal JSON `null`. |
| `no_auth` | boolean | Skip applying the integration's authorization to this method (e.g. a public health check). |
| `ignore_credentials_on_redirect` | boolean | Strip `Authorization` when the upstream issues a cross-host redirect. |
| `api_response_format` | string | Override the response parser (e.g. `xml`, `text`). |
| `throw_error_on_parse_error` | boolean \| null | Fail loudly on unparseable responses vs. return a structured error. |
| `error_expression` | string \| null | JSONata expression run on every response of this method. It returns nothing for a success and `{ "status": <400-599>, "message": <text> }` for an error, a 2xx that carries an error included. Overrides the integration-wide one. |
| `description` | string | Human-readable description used in MCP tool listings. |
| `api_documentation_url` | string | URL to the upstream vendor's docs for this method. |
| `scopes` | string[] | OAuth scopes required to call this method. |
| `examples` | `{ response, query, body }` | Sample payloads stored as strings, used by docs and the MCP tool descriptions. |

### Standard methods — `list`, `get`, `create`, `update`, `delete`

The five canonical methods power Truto's [proxy API](./proxy-and-custom-api.md#proxy-api) and (when mapped) the [unified API](./unified-api.md). Use them when the upstream endpoint matches CRUD semantics. Example:

```json
{
  "resources": {
    "contacts": {
      "list":   { "method": "get",    "path": "/v1/contacts",        "response_path": "data" },
      "get":    { "method": "get",    "path": "/v1/contacts/{{id}}" },
      "create": { "method": "post",   "path": "/v1/contacts",        "body_format": "json" },
      "update": { "method": "patch",  "path": "/v1/contacts/{{id}}" },
      "delete": { "method": "delete", "path": "/v1/contacts/{{id}}" }
    }
  }
}
```

The `{{id}}` placeholder is filled from the path arg in `GET /proxy/contacts/{id}` calls; `{{body.<field>}}` and `{{query.<field>}}` are filled from the request payload.

### Custom methods

Any inner key that isn't one of the five canonical names is a **custom method** — an extra named endpoint on the resource, callable via `POST /proxy/{resource}/{methodName}`. Use this for vendor-specific actions (`contacts.merge`, `deals.bulk_update`, `files.download`). The shape is identical to standard methods.

```json
{
  "resources": {
    "contacts": {
      "merge": {
        "method": "post",
        "path":   "/v1/contacts/merge",
        "body":   { "primary_id": "{{body.primary_id}}", "duplicate_ids": "{{body.duplicate_ids}}" },
        "description": "Merge duplicate contacts into a single canonical record."
      }
    }
  }
}
```

For the full pattern (including the alternative `/custom/{path}` per-call shape), see [Proxy & Custom API → Authoring Custom-API Handlers](./proxy-and-custom-api.md#authoring-custom-api-handlers).

### Path placeholders vs. JSONata

Method `path`, `body`, `query`, and `headers` use the **`{{placeholder}}`** templating syntax (powered by [`@truto/replace-placeholders`](https://www.npmjs.com/package/@truto/replace-placeholders)). Available placeholder roots:

| Root | What it is |
|---|---|
| `{{id}}` | Path arg from `GET /proxy/{resource}/{id}` style routes. |
| `{{body.<field>}}` | Caller's request body. |
| `{{query.<field>}}` | Caller's query string. |
| `{{<field>}}` | A credential field stored on the account's `context` (e.g. `{{api_key}}`). |
| `{{context.<field>}}` | Anything else on the integrated account's `context` object. |

Placeholders are **not** JSONata — they're a separate templating language. Use `expression` blocks (in `authorization.config.expression`, dynamic pagination, rate-limit, webhook handling, action steps) when you need to compute a value via JSONata. See the [Sync Jobs reference §"Templating placeholders vs JSONata"](./sync-jobs.md#templating-placeholders-vs-jsonata) for the full distinction.

---

## Pagination

`pagination` is shared by every resource method unless a per-method `pagination` overrides it (or sets it to `null` to disable). Six strategies, typed as `IntegrationPagination` in `openapi.yml`:

| `format` | When to use | Typical `config` |
|---|---|---|
| `page` | Numbered pages: `?page=2&per_page=50`. | `{ "page_param": "page", "limit_param": "per_page" }` |
| `cursor` | Opaque cursor in the response body. | `{ "cursor_path": "next_cursor", "limit_param": "limit" }` |
| `link_header` | RFC 5988 `Link: <next-url>; rel="next"`. | (often none) |
| `offset` | Numeric offset and limit. | `{ "offset_param": "offset", "limit_param": "limit" }` |
| `range` | HTTP `Range` header. | `{ "range_unit": "items" }` (varies) |
| `dynamic` | Anything else. JSONata expressions drive the loop. | See below. |

Example — most APIs:

```json
{
  "pagination": {
    "format": "cursor",
    "config": { "cursor_path": "meta.next_cursor", "limit_param": "page_size" }
  }
}
```

For the **`dynamic`** strategy (full JSONata-driven loop with `get_initial_pagination_values_expression`, `get_pagination_values_expression`, `get_cursor_from_response_expression`), see [Customizing Integrations § Dynamic pagination](./customizing-integrations.md#dynamic-pagination) — the shape is identical whether you're authoring it on the base integration or overriding it per environment.

---

## Rate limit

`rate_limit` tells Truto how to detect upstream throttling and how long to back off. When your expressions match the app's throttling, Truto pauses and reschedules the request, and can return the app's `ratelimit-*` state to the caller. An app's rate-limit response is not a `2xx`, so it is not a counted call. All three fields are JSONata expressions evaluated against the response (scope: `headers`, `status`):

```json
{
  "rate_limit": {
    "is_rate_limited":               "status = 429",
    "retry_after_header_expression": "$number(headers.`retry-after`)",
    "rate_limit_header_expression":  "{ \"limit\": headers.`x-ratelimit-limit`, \"remaining\": headers.`x-ratelimit-remaining`, \"reset\": headers.`x-ratelimit-reset` }"
  }
}
```

| Field | Returns | Meaning |
|---|---|---|
| `is_rate_limited` | boolean | When truthy, Truto pauses the request and reschedules. |
| `retry_after_header_expression` | number | Seconds to wait before retrying. |
| `rate_limit_header_expression` | object `{ limit, remaining, reset }` | Rate-limit state Truto passes back to the caller as `ratelimit-limit`, `ratelimit-remaining`, and `ratelimit-reset` response headers. It does not change the back-off. |

Backtick-quote header names with hyphens in JSONata: `` headers.`retry-after` ``.

---

## Webhooks (inbound)

`webhook` configures how Truto **receives** webhooks *from* the third-party service. (Truto's outbound webhooks *to your URL* are a separate resource — see [Webhooks & Notifications](./webhooks-and-notifications.md).) Three sub-fields, typed as `IntegrationWebhookConfig`:

| Field | Type | Purpose |
|---|---|---|
| `signature_verification` | `{ format, config }` | HMAC / JWT / basic-auth verification of the inbound request. Declarative, no JSONata. |
| `payload_transform` | string (JSONata) | Runs first. Reshapes the inbound payload (`body`, `raw_body`, `headers`, `query_params`); returns the same shape. |
| `handle_verification` | string (JSONata) | Runs second. Returns `{ type: "verify" \| "payload" \| "meta", verification_response? }` — echo a one-time challenge (Slack `url_verification`, HubSpot URL-verify, Meta's `GET` `hub.challenge`) with `verify`, or continue with `payload`. |

### Signature verification

```json
{
  "webhook": {
    "signature_verification": {
      "format": "hmac",
      "config": {
        "algorithm":            "SHA-256",
        "verification_content": ["{{raw_body}}"],
        "secret":               "{{context.webhook_secret}}",
        "compare_with":         "{{headers.x-acme-signature}}",
        "string_type":          "hex"
      }
    }
  }
}
```

Common `format` values: `hmac`, `basic`, `jwt`, `clerk`, plus a handful of vendor-specific ones. The shape is `IntegrationWebhookSignatureVerification` — the typed `config` fields cover the union of every strategy:

| Field | Used by |
|---|---|
| `algorithm`, `secret`, `compare_with`, `string_type` | HMAC-style strategies. `compare_with` resolves against the inbound payload; `secret` may read only the stored context (`{{context.webhook_secret}}`). |
| `username`, `password` | HTTP-basic verification. Both may read only the stored context. |
| `verification_content` | List of placeholder strings joined to form the signed content (e.g. `["{{raw_body}}"]`). |
| `parts` | Payload keys (e.g. `"raw_body"`) — used only when `verification_content` is absent. |
| `context_lookup_field_name`, `context_lookup_field_value` | Routing the webhook to the correct integrated account when the webhook URL itself doesn't carry an account token. |

### `handle_verification` — handshake echo

Runs after `payload_transform`. Vendors like Slack send a one-time POST with a `challenge` string and expect the value echoed back:

```json
{
  "webhook": {
    "handle_verification": "$exists(body.challenge) ? { \"type\": \"verify\", \"verification_response\": { \"status_code\": 200, \"body\": body.challenge } } : { \"type\": \"payload\" }"
  }
}
```

Scope: the (transformed) inbound payload as the JSONata root (`body`, `raw_body`, `headers`, `query_params`, `context`). Return `{ "type": "verify", "verification_response": { status_code, body, headers } }` to answer and stop, or `{ "type": "payload" }` to continue to signature verification. On a `POST`, `null` or nothing fails the request, and an object with no `type` (or another one) is acknowledged without being processed on the per-account webhook URL but signature-checked and processed on the installed-integration URL, so always return an object with a `type`.

Some vendors check the URL with a `GET` instead. Meta sends `?hub.mode=subscribe&hub.challenge=…&hub.verify_token=…` and expects the challenge back; Acrobat Sign sends an `X-AdobeSign-ClientId` header and expects it back in a header or the body. `handle_verification` runs on a `GET` to any webhook URL too. On a `GET` the body is empty, so read `query_params` or `headers`, and compare a verify token with a value from the stored context. `context` is the account's on the per-account webhook URL, the install's override on the installed-integration URL, and absent on the shared-app URL, so the example below works on the per-account URL. A `verify` answer is sent back, and anything else gets an empty `200`, including a result that isn't an object or an expression that fails. A `GET` is never stored or signature-checked, and an installed-integration or shared-app URL whose integration can't take webhooks there answers it with the `400` a `POST` gets. It can't change the account either: a `verify` answer with `update_context` or `confirm` is a `400`.

```json
{
  "webhook": {
    "handle_verification": "($challenge := $lookup(query_params, \"hub.challenge\"); $lookup(query_params, \"hub.mode\") = \"subscribe\" and $lookup(query_params, \"hub.verify_token\") = context.webhook_password ? { \"type\": \"verify\", \"verification_response\": { \"status_code\": 200, \"body\": $challenge } } : { \"type\": \"payload\" })"
  }
}
```

Read a key that contains a dot with `$lookup`: `query_params.hub.challenge` reads a nested path that isn't there.

### `payload_transform` — reshape the inbound payload

Runs **first**, before `handle_verification` and signature verification. Input and output are the inbound payload (`body`, `raw_body`, `headers`, `query_params`, …); return the same shape. A common form adds or rewrites fields with `$merge`:

```json
{
  "webhook": {
    "payload_transform": "$merge([$, { \"body\": $merge([body, { \"event_type\": body.type }]) }])"
  }
}
```

For full per-field JSONata scope tables and worked examples (Slack URL-verify + event reshape, HubSpot signature verification, etc.), see [truto-jsonata: Usage in Truto §4](../../truto-jsonata/references/usage-in-truto.md#4-environment-integration-overrides--auth-pagination-rate-limit-webhooks). Authoring on the base integration uses the same shape that overrides use; the difference is just **where** it sits in the config tree.

---

## Actions (lifecycle hooks)

`actions` is a map of named hooks that run at specific points in the integrated-account lifecycle, plus arbitrary custom flows. Each value is an `IntegrationAction` with a `steps: IntegrationActionStep[]` array.

Reserved action names:

| Action | When it runs |
|---|---|
| `post_install` | After successful credential collection / OAuth dance, before the account becomes `active`. Typical use: fetch the user's company info, create a webhook subscription on the upstream, store derived context. |
| `validation` | Periodically (and on reconnect) to confirm the credential is still valid. Returns truthy on success. |
| `post_connect_user_form` | Renders an in-Link form after the OAuth dance to collect extra fields the customer needs to pick (e.g. "which workspace?"). Used with the [Truto Link RapidForm](../../truto-link-sdk/references/rapidform-and-file-pickers.md). |
| `refresh_token` | Custom token-refresh logic when the vendor's OAuth flow doesn't follow the standard refresh-token grant. |

Custom action names (anything else) are callable from the proxy/sync runtime as `POST /proxy/_/{action_name}`. Useful for one-shot vendor-specific operations (`run_sync`, `import_users`).

### Step types

Each step in `steps` is an `IntegrationActionStep` with a `type` and a `config`. Step types (typed as the enum in `IntegrationActionStep` in `openapi.yml`):

| `type` | What it does |
|---|---|
| `request` | Perform an HTTP call. `config` matches `IntegrationResourceMethod` (path, method, body, response_path, etc.). The response is exposed to subsequent steps. |
| `transform` | Apply a JSONata expression over the running step context. `config` is the expression string. |
| `update_context` / `set_context` | Write into the integrated account's `context` object. |
| `get_context` | Read from the running step context. |
| `form` | Pause and ask the connected user to fill a form (the `post_connect_user_form` hook). `config` is a fields array. |

Steps run sequentially with a shared context; a `transform` step's output becomes available to the next `request`'s body / query templating. The per-type `config` is described on `IntegrationActionStep` in [`openapi.yml`](https://api.truto.one/schema/openapi.yml).

### Example — `post_install` that fetches company info

```json
{
  "actions": {
    "post_install": {
      "steps": [
        {
          "type": "request",
          "config": {
            "method": "get",
            "path":   "/v1/account",
            "response_path": "data"
          }
        },
        {
          "type": "update_context",
          "config": {
            "expression": "{ 'org_id': $previous.id, 'plan': $previous.subscription.plan }"
          }
        }
      ]
    }
  }
}
```

After install, this calls `GET /v1/account`, takes `data` from the response, then writes `{ org_id, plan }` onto the account's context (where it's reachable as `{{context.org_id}}` from any subsequent request).

---

## Worked example — Acme CRM

Build an integration for a fictional **Acme CRM** with API-key auth, two resources (`contacts` CRUD + `deals` list/get), and an inbound webhook receiver. Acme's API:

- Base URL: `https://api.acme.com/v1`
- Auth: `Authorization: Bearer <api_key>` (the customer pastes a personal API key)
- Pagination: cursor-based, `next_cursor` in the response body
- Webhooks: HMAC-SHA256 signature in `X-Acme-Signature`, payload looks like `{ "events": [{ "type": "...", "object_id": "..." }] }`

### Step 1 — Scaffold

```bash
truto integrations init acme-crm \
  --label "Acme CRM" \
  --category crm \
  --auth api_key \
  --base-url https://api.acme.com/v1 \
  --resources contacts,deals \
  --webhook \
  --out acme-crm.json
```

`init` writes a starter config to `acme-crm.json` and exits without creating the integration (because `--out` was supplied). The starter looks like:

```json
{
  "base_url": "https://api.acme.com/v1",
  "label":    "Acme CRM",
  "credentials": {
    "format": "api_key",
    "config": {
      "documentation_link": "",
      "permissions_text":   "",
      "fields": [
        { "name": "api_key", "label": "API Key", "type": "password", "required": true,
          "help_text": "Find this in your account settings." }
      ]
    }
  },
  "authorization": {
    "format": "bearer",
    "config": { "value": "{{api_key}}" }
  },
  "resources": {
    "contacts": {
      "list":   { "method": "get",    "path": "/contacts",
                  "pagination": { "format": "cursor", "config": { "cursor_path": "next_cursor" } },
                  "response_path": "results" },
      "get":    { "method": "get",    "path": "/contacts/{{id}}" },
      "create": { "method": "post",   "path": "/contacts" },
      "update": { "method": "patch",  "path": "/contacts/{{id}}" },
      "delete": { "method": "delete", "path": "/contacts/{{id}}" }
    },
    "deals": {
      "list":   { "method": "get",    "path": "/deals",
                  "pagination": { "format": "cursor", "config": { "cursor_path": "next_cursor" } },
                  "response_path": "results" },
      "get":    { "method": "get",    "path": "/deals/{{id}}" },
      "create": { "method": "post",   "path": "/deals" },
      "update": { "method": "patch",  "path": "/deals/{{id}}" },
      "delete": { "method": "delete", "path": "/deals/{{id}}" }
    }
  },
  "webhook": {
    "signature_verification": {
      "format": "hmac",
      "config": {
        "algorithm":    "sha256",
        "parts":        ["$body"],
        "secret":       "{{context.webhook_secret}}",
        "compare_with": "$header.x-signature"
      }
    },
    "payload_transform": "{ \"event_type\": $event.type, \"data\": $event.data }"
  }
}
```

### Step 2 — Edit the scaffold to match Acme's actual shape

Three changes:

1. Acme's base path is `/v1` (already in `base_url`), but the resource paths shouldn't repeat `/v1`. Already correct.
2. `deals` is read-only (no create/update/delete). Drop those methods.
3. Acme's webhook signature is `X-Acme-Signature`, not `x-signature`. Acme also uses an `X-Acme-Webhook-Secret` field that the customer pastes in (separate from the API key) — add a second credential field for it. Replace the scaffold's webhook stub with the forms the runtime reads (`verification_content`, `{{headers.…}}`, `{{context.…}}`), and have `handle_verification` return `{ "type": "payload" }` so the signature check runs.

The edited file:

```json
{
  "base_url": "https://api.acme.com/v1",
  "label":    "Acme CRM",
  "credentials": {
    "format": "api_key",
    "config": {
      "documentation_link": "https://docs.acme.com/api/api-keys",
      "permissions_text":   "Needs read access to contacts and deals, and a webhook signing secret if you plan to use webhooks.",
      "fields": [
        { "name": "api_key",        "label": "API Key",        "type": "password", "required": true,
          "help_text": "Settings → Developer → API Keys." },
        { "name": "webhook_secret", "label": "Webhook Secret", "type": "password", "required": false,
          "help_text": "Settings → Developer → Webhooks → Signing Secret. Optional unless you're using webhooks." }
      ]
    }
  },
  "authorization": {
    "format": "header",
    "config": {
      "headers": { "Authorization": "Bearer {{api_key}}" }
    }
  },
  "pagination": {
    "format": "cursor",
    "config": { "cursor_path": "next_cursor", "limit_param": "limit" }
  },
  "rate_limit": {
    "is_rate_limited":               "status = 429",
    "retry_after_header_expression": "$number(headers.`retry-after`)"
  },
  "resources": {
    "contacts": {
      "list":   { "method": "get",    "path": "/contacts",        "response_path": "results",
                  "description": "List CRM contacts." },
      "get":    { "method": "get",    "path": "/contacts/{{id}}",
                  "description": "Get a single contact by ID." },
      "create": { "method": "post",   "path": "/contacts",
                  "description": "Create a new contact." },
      "update": { "method": "patch",  "path": "/contacts/{{id}}",
                  "description": "Update fields on an existing contact." },
      "delete": { "method": "delete", "path": "/contacts/{{id}}",
                  "description": "Delete a contact." }
    },
    "deals": {
      "list":   { "method": "get",    "path": "/deals",           "response_path": "results",
                  "description": "List deals (read-only)." },
      "get":    { "method": "get",    "path": "/deals/{{id}}",
                  "description": "Get a single deal by ID." }
    }
  },
  "webhook": {
    "signature_verification": {
      "format": "hmac",
      "config": {
        "algorithm":            "SHA-256",
        "verification_content": ["{{raw_body}}"],
        "secret":               "{{context.webhook_secret}}",
        "compare_with":         "{{headers.x-acme-signature}}",
        "string_type":          "hex"
      }
    },
    "handle_verification": "{ \"type\": \"payload\" }"
  }
}
```

Notable choices:

- **Promoted `pagination` to the integration level** — both resources use the same scheme, so set it once and drop the per-method `pagination` blocks the scaffold generated.
- **Added `rate_limit`** — Acme returns standard `Retry-After` on 429s. JSONata is required because `is_rate_limited` etc. are evaluated against the response.
- **Dropped `deals.create/update/delete`** — Acme exposes deals as read-only via the API.
- **Added `description` strings** — these surface in `truto integrations tools <id>` and the Truto MCP tool listings, which is what an LLM agent reads to decide which method to call.
- **Replaced the webhook stub** — `verification_content: ["{{raw_body}}"]` and `{{headers.x-acme-signature}}` resolve against the inbound payload, and `secret` reads the account's stored `{{context.webhook_secret}}`, the only place a `secret` may read; `handle_verification` returns `{ "type": "payload" }` so signature verification is not skipped.

### Step 3 — Validate

```bash
truto integrations validate --file acme-crm.json
```

If the config is clean, you'll see:

```
✓ No issues found in file acme-crm.json (validated against IntegrationConfig in openapi.yml)
```

If not, fix the reported issues (each one carries a JSON path) and re-run.

### Step 4 — Push

```bash
truto integrations create -b "$(jq -c '{name:"acme-crm", category:"crm", config:.}' acme-crm.json)"
```

The response includes the integration's `id`. Save it as `$INTEGRATION_ID`.

### Step 5 — Install in your environment + connect a test account

```bash
truto environment-integrations create -b "{\"integration_id\":\"$INTEGRATION_ID\",\"is_enabled\":true,\"show_in_catalog\":true}"
```

The new integration now appears in your environment's Link UI. Generate a link token, open Link with `truto link-tokens create --tenant-id acme-test` (the `tenant_id` auto-creates a [tenant](./core-resources.md#tenants) when the account connects, or pre-create one with `truto tenants create --id acme-test` if you want metadata attached first), paste your test API key, and the connection should land. Confirm with:

```bash
truto accounts list -o json | jq '.[0].id'
truto proxy contacts -a "$ACCOUNT_ID" -v -o json
```

`-v` prints the outbound request and inbound response — verify the `Authorization` header is attached correctly and pagination walks. If something's off, iterate on the config and `truto integrations update <id>` (don't forget the `version` for optimistic locking).

### Step 6 — (Optional) Map to a unified model

If Acme's `contacts` should appear under `unified/crm/contacts`, write a unified-model mapping row — see [Unified API Customization](./unified-api-customization.md) for the workflow.

---

## What `init` produces

The scaffold generated by `truto integrations init` is **structurally valid** but intentionally minimal. It seeds:

- `label`, optionally `base_url`
- A `credentials` block matching the `--auth` choice (one of `api_key`, `oauth2`, `oauth2_client_credentials`, `basic`, `keka_oauth`, `oauth`), with placeholder OAuth endpoints (`https://example.com/...`) for OAuth flows that you must replace.
- An `authorization` block keyed off the auth choice (`bearer` with `{{oauth.token.access_token}}` for OAuth-family, `bearer` with `{{api_key}}` for `api_key`, `basic` with `{{username}}`/`{{password}}` for `basic`).
- A `resources` block with all five CRUD methods per resource you list under `--resources`, each with cursor pagination and a placeholder `response_path`.
- (Optional) A `webhook` block with HMAC signature verification and a stub `payload_transform`, when `--webhook` is set. The stub's `parts: ["$body"]`, `$header.…`, and `$event.…` forms are not read by the runtime — replace them with the shapes in [Webhooks (inbound)](#webhooks-inbound).

Things `init` does **not** seed — fill these in by hand when you need them:

- Per-method documentation rows (`description`, `query_schema`, `body_schema`, `response_schema`) and `examples` — generated by `truto integrations build` docs phase or edited in the dashboard; consumed by MCP tool listings.
- `rate_limit`.
- `actions.*` (post_install, validation, refresh_token, post_connect_user_form, custom flows).
- Pre-OAuth `fields` for OAuth flows that need a `subdomain` or similar.
- Custom (non-CRUD) resource methods.
- Vendor-specific OAuth `params`, `tokenParams`, `refreshParams`, PKCE, scope semantics.

Everything in the schema is editable post-init — the scaffold is a starting point.

---

## What's next after authoring

Once your integration is live in your environment, the related references cover the layers above and around it:

| You want to… | Reference |
|---|---|
| Connect a test account end-to-end and make your first unified API call | [Getting Started](./getting-started.md) |
| Override the integration's HTTP behavior for one of your environments (different auth header, different pagination, etc.) | [Customizing Integrations](./customizing-integrations.md) |
| Map the integration into an existing or new unified API model | [Unified API Customization](./unified-api-customization.md) |
| Add custom (non-CRUD) methods callable through the proxy API, or use ad-hoc `/custom/{path}` calls | [Proxy & Custom API → Authoring Custom-API Handlers](./proxy-and-custom-api.md#authoring-custom-api-handlers) |
| Set up sync jobs to pull data from connected accounts on a schedule | [Sync Jobs](./sync-jobs.md) |
| Receive Truto's outbound webhook events to your URL when records change | [Webhooks & Notifications](./webhooks-and-notifications.md) |
| Understand the connection lifecycle and the events your app gets | [Connection Flow](./connection-flow.md) |
| Embed the Link UI for end users | [Truto Link SDK](../../truto-link-sdk/SKILL.md) |

---

## Common gotchas

- **`update` requires `version`.** The `integration` resource uses optimistic locking. Fetch the row with `truto integrations get <id> -o json | jq -r .version` and include the value in your update body. The CLI's `truto integrations update` enforces this.
- **`update` replaces `config`.** The `config` you send is validated whole and stored as-is (only stored OAuth/JWT/AWS client secrets are carried over). Sending `{ "config": { "label": "New" } }` drops `credentials`, `resources`, and everything else — fetch the current config, edit it, and send the complete object.
- **Validate locally before pushing.** `truto integrations validate --file acme.json` runs the same `IntegrationConfig` schema check the backend runs at create/update time. Cheaper than waiting for the round-trip and produces JSON-path errors that point to the broken field.
- **Backtick-quote keys with hyphens or special characters in JSONata.** `` headers.`x-rate-limit` ``, `` $.body.`event-type` ``. JSONata's dot syntax doesn't accept hyphens.
- **`{{...}}` is placeholder syntax, not JSONata.** Inside `authorization.config`, `body`, and `headers`, Truto resolves placeholders such as `{{api_key}}` against the integrated account's `context` before sending; in webhook `signature_verification.config` they resolve against the inbound payload (`{{raw_body}}`, `{{headers.x-signature}}`), except `secret`, a basic `username` and `password`, and a JWT's `jwks_uri`, `issuer`, `email` and `subject`, which may read only the stored context (`{{context.webhook_secret}}`). JSONata `$` functions don't run in those fields. See [Sync Jobs § Templating placeholders vs JSONata](./sync-jobs.md#templating-placeholders-vs-jsonata) for the full distinction.
- **Multi-format credentials use a map, not an array.** When an integration supports both `api_key` and `oauth2`, write `credentials: { "api_key": { ... }, "oauth2": { ... } }`. The Link UI shows the customer a tab per format. Single-format integrations use the credential object directly.
- **OAuth `client.id`/`client.secret` are part of the *base* integration.** A "shared" or "dummy" client at the integration layer is fine for getting started; customers who want their own (BYOA) supply it via `environment-integration.override.credentials` — see [Customizing Integrations § Override authorization](./customizing-integrations.md#1-override-authorization).
- **Updating a live integration affects every connected account.** Adding a new optional resource is safe. Renaming a resource, removing a method, or changing the `format` of a credential will break existing connections. Roll forward by adding new methods/resources and deprecating old ones; only delete after every account has migrated.
- **Custom (non-CRUD) methods are reachable by both the proxy API and any unified mapping you write against them.** Pick consistent naming — Truto's MCP tool listings will surface the method name verbatim.
- **`error_expression` is integration-wide.** Per-method `error_expression` overrides the integration-wide one entirely (no merging). Same field-replacing semantics as the unified-API mapping override layer.
- **Set `tool_tags` if you care about MCP tool discoverability.** Resource-level: `tool_tags.contacts: ["sales", "outbound"]`. Method-level (unioned, never overrides): `tool_tags["contacts.delete"]: ["destructive"]` so an MCP token with `tags: ["destructive"]` can expose only that method. Filter via MCP token `config.tags` or `truto accounts tools <id> --tags sales`.

---

## Direct HTTP API

The CLI commands above all map 1:1 to a small handful of HTTP endpoints. Use these when you can't run the CLI (CI scripts, edge functions, non-Node environments). Auth: `Authorization: Bearer <api_token>` (see [Authentication](./authentication.md)).

| Method | Path | CLI equivalent |
|---|---|---|
| `POST` | `/integration` | `truto integrations create -b '{...}'` |
| `GET` | `/integration` | `truto integrations list` |
| `GET` | `/integration/{id}` | `truto integrations get <id>` |
| `PATCH` | `/integration/{id}` | `truto integrations update <id> -b '{..., "version": N}'` |
| `DELETE` | `/integration/{id}` | `truto integrations delete <id>` |
| `GET` | `/integration/{id}/tools` | `truto integrations tools <id>` |
| `GET` | `/integration/{id}/unified-apis` | `truto integrations unified-apis <id>` |

Example — create an integration via raw HTTP:

```bash
curl -X POST "https://api.truto.one/integration" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d "$(jq -c '{name:"acme-crm", category:"crm", config:.}' acme-crm.json)"
```

The request body's `config` object must satisfy the `IntegrationConfig` component in [`openapi.yml`](https://api.truto.one/schema/openapi.yml) — anything `truto integrations validate` accepts will round-trip cleanly.

---

## Related references

- **[Customizing Integrations](./customizing-integrations.md)** — per-environment HTTP-layer overrides on top of an integration definition (the layer above this one).
- **[Unified API Customization](./unified-api-customization.md)** — mapping integration responses into unified API shapes.
- **[Proxy & Custom API](./proxy-and-custom-api.md)** — calling integration resources through `/proxy/*` and `/custom/*`, plus the full Authoring Custom-API Handlers section.
- **[Connection Flow](./connection-flow.md)** — what happens between Link auth and `integrated_account:active`, including where `post_install` and `validation` actions run.
- **[Webhooks & Notifications](./webhooks-and-notifications.md)** — Truto's *outbound* webhooks (your URL receives `record:*` events). Distinct from the *inbound* webhook receiver authored above.
- **[Integrated Account Context](./integrated-account-context.md)** — what's in the `context` object that `{{context.*}}` and JSONata expressions can read.
- **[truto-jsonata: Usage in Truto](../../truto-jsonata/references/usage-in-truto.md)** — per-field JSONata scope tables for every field in this reference that takes a JSONata expression.
- **[Truto CLI: Admin Commands → Integrations](../../truto-cli/references/admin-commands.md#integrations-truto-integrations)** — the complete `truto integrations` command surface, including `init` / `validate` / `tools` / `unified-apis`.
- **OpenAPI components** in [`openapi.yml`](https://api.truto.one/schema/openapi.yml): `IntegrationConfig`, `IntegrationCredential`, `IntegrationApiKeyCredential`, `IntegrationOAuth2Credential`, `IntegrationOAuth2ClientCredential`, `IntegrationKekaOAuthCredential`, `IntegrationOAuthCredential`, `IntegrationField`, `IntegrationAuthorization`, `IntegrationResourceMethod`, `IntegrationResourceMethodExample`, `IntegrationPagination`, `IntegrationRateLimit`, `IntegrationWebhookConfig`, `IntegrationWebhookSignatureVerification`, `IntegrationAction`, `IntegrationActionStep`.
