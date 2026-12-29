# Sync Jobs

Use a sync job when you need a customer's data copied out of their app on a schedule or on demand: to your webhook, to a datastore you own (S3, GCS, Azure Blob Storage, Postgres, BigQuery, Snowflake, Pinecone) or to a SuperQuery table. Truto is pass-through by default and keeps no copy of customer records, so a sync job is how you opt in to moving data. It pulls from one or more connected accounts (integrated accounts), through the same unified and Proxy APIs you call yourself, and handles pagination, retries, rate-limit back-off, large payloads and durable state. A sync job is defined once and executed many times. Each execution is a **sync job run**.

> **This reference covers V4 (`default_runtime_version: 4`), the current runtime. Every new sync job must use it.** Older jobs may still run on V1 to V3, which use a different, weaker resource model (a flat request/transform list, not the typed DAG below). Before you **debug or edit an existing** job, `GET /sync-job/{id}` and check its `default_runtime_version`: the config shape and node types differ by version. To operate or debug an existing job as the in-dashboard assistant, see the operator playbooks [Debug a sync job](../../truto-operator/references/debug-sync-jobs.md) and [Create / generate a sync job](../../truto-operator/references/create-sync-jobs.md).

CLI: `truto sync-jobs`, `truto sync-job-runs`, `truto sync-job-triggers` (cron), `truto sync-job-run-states`, `truto sync-job-templates`.

## Plan, limits and cost

| Topic | What to know | If it fails |
|---|---|---|
| Plan | Sync jobs, runs, cron triggers and webhook destinations are on every plan, Free included. Datastore destinations need the Pro add-on ([Datastores](./datastores.md)); the 30-day trial counts. | `402` `add_on_required` on `POST /datastore`: turn Pro on in Settings > Billing, or send to a webhook destination. |
| What counts as a call | Each request the sync sends to the customer's app that the app answers with `2xx` is one API call. A sync that lists 40 pages of contacts is 40 calls. A `loop_on` over 1,000 parents that fetches one child each is 1,000 calls. Failed requests and retries that fail are free. Writes to your webhook or datastore are not API calls. See [what counts](./plans-and-billing.md#what-counts-as-a-call). | Estimate calls before a big first sync. |
| Free plan | 25,000 calls a month ([Plans and Billing](./plans-and-billing.md)). One big first sync can use all of it. Warn the person first. | `429` `free_plan_call_limit`: add a card in Settings > Billing (a team admin; an API token cannot), or wait for `resets_at`. |
| Truto's Google or QuickBooks app | Weighted calls (Google) or reads (QuickBooks) are priced higher than normal calls. Free teams get 2,500 each in the first 30 days. | `429` `truto_app_call_limit`: add a card, or connect with your own OAuth app. |
| Daily and concurrent caps | Some plans cap sync runs per UTC day and runs at the same time. | `429` `plan_daily_limit`: wait for `resets_at`, or email support@truto.one. `429` `plan_concurrent_sync_runs`: wait for running syncs to finish. A scheduled run that hits a cap is skipped, not retried; the schedule fires again next time. |
| Same-key overlap | A second run with the same `mutex_key` while one is active. | `400` `sync_job_run_not_completed`. Not a plan limit. Wait or stop the first run. |
| Provider rate limits | The app's own limit. The run goes to `rate_limited`, backs off and resumes on its own. | Do nothing. Do not restart it. |
| Spend limit | A hard stop set by the team. | `429` `spend_limit_reached`: raise it in Settings > Billing. |

Full list of limit errors: [Plans and Billing](./plans-and-billing.md#limit-errors).

---

## When to Use a Sync Job

| Use case | Use a sync job? | Notes |
|----------|-----------------|-------|
| One-off API call from your backend | No | Call `/unified/...` or `/proxy/...` directly |
| React to a change as it happens | No | Use an inbound webhook and `record:*` events ([Webhooks & Notifications](./webhooks-and-notifications.md)) |
| Start a sync when a customer connects | Yes, with a workflow | `integrated_account:active` trigger ([Workflows](./workflows.md)) |
| Stream many records to your webhook or warehouse on a schedule | **Yes** | Handles pagination, retries, large payloads, durable state |
| Incremental sync (only what changed since the last run) | **Yes** | `state_key` with `get_state` / `update_state` |
| A deeply nested resource (all messages in all channels) | **Yes** | `loop_on` and dependency edges |
| Fan the same data out to several destinations (webhook and S3) | **Yes** | Several `destination` nodes with shared `resources_to_persist` |
| Heavy transformation (parquet, embeddings, joins) | **Yes** | `transform` nodes run JSONata with rich helpers |

---

## Sync Jobs CRUD

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/sync-job` | List sync jobs |
| `GET` | `/sync-job/:id` | Get a sync job |
| `POST` | `/sync-job` | Create a sync job |
| `PATCH` | `/sync-job/:id` | Update a sync job. `resources` is stored as sent: send the whole list, or the steps you leave out are gone |
| `DELETE` | `/sync-job/:id` | Delete a sync job |

### Create a Sync Job

```bash
curl -X POST https://api.truto.one/sync-job \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "label": "Sync GitHub Repos",
    "integration_name": "github",
    "default_runtime_version": 4,
    "args_schema": {
      "integrated_account_id": { "type": "string", "format": "integrated_account_id", "required": true },
      "webhook_id":            { "type": "string", "format": "webhook_id", "required": true }
    },
    "mutex_key": "{{args.integrated_account_id}}",
    "state_key": "{{args.integrated_account_id}}",
    "resources": [ /* DAG of nodes — see below */ ]
  }'
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `label` | string | No | Human-readable label (default: `"Untitled"`) |
| `integration_name` | string | No | Integration this sync job is associated with. Leave empty (`""`) for multi-integration jobs that take the integrated account from `args` |
| `default_runtime_version` | number | No | **Set to `4` explicitly.** If you omit it, `POST /sync-job` stamps a legacy default (currently `3`; the create schema's own default is `2`) — so a job created without this field will **not** be V4. Always set it. |
| `args_schema` | object | No | JSON-Schema-like definition of `args` (see [Args Schema](#args-schema)) |
| `args_validation` | string | No | JSONata expression evaluated against `args` to gate the run (see [Args Validation](#args-validation)) |
| `mutex_key` | string \| null | No | Placeholder-templated key. Two runs of the same sync job with the same `mutex_key` cannot execute concurrently |
| `state_key` | string \| null | No | Placeholder-templated key. Namespaces the persistent state used by `get_state` / `update_state` / `delete_state` |
| `resources` | array | No | The pipeline DAG (see [Designing the Resource Graph](#designing-the-resource-graph)) |

> With an API token, `environment_id` is auto-set from the token's environment.

### Response shape

`GET /sync-job/:id` returns the row directly:

```json
{
  "id": "11aa...",
  "label": "Sync GitHub Repos",
  "integration_name": "github",
  "environment_id": "9c2e...",
  "default_runtime_version": 4,
  "args_schema": { /* ... */ },
  "args_validation": null,
  "mutex_key": "{{args.integrated_account_id}}",
  "state_key": "{{args.integrated_account_id}}",
  "resources": [ /* nodes */ ],
  "created_at": "2026-04-01 10:00:00",
  "updated_at": "2026-04-01 10:00:00"
}
```

`GET /sync-job` uses the standard list envelope. `DELETE /sync-job/:id` returns `{ "id": "<sync_job_uuid>" }`.

---

## Designing the Resource Graph

`resources` is an **array of named nodes** that together form a directed acyclic graph (DAG). Edges are declared on each node via `depends_on`. The runtime computes the dependency graph, picks an execution order, and streams data between nodes.

Every node has these common fields:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `name` | string | **Yes** | Unique within the job. Used as the dependency target and to address the node's output in templates |
| `type` | enum | **Yes** | One of `request`, `transform`, `spool`, `add_context`, `destination`, `event`, `get_state`, `update_state`, `delete_state` |
| `depends_on` | string | No | Name of an upstream node. Omit to make this a root node |
| `run_if` | string (JSONata) | No | If present, the node only executes when the expression returns truthy |
| `debug` | boolean | No | When `true`, the runtime emits the JSONata input/output for `transform` and `add_context` nodes to logs. Use sparingly |

### Templating: placeholders vs JSONata

V4 has **two** ways to compute values, and they behave differently:

- **`{{...}}` placeholders** ([@truto/replace-placeholders](https://www.npmjs.com/package/@truto/replace-placeholders)) — used in node fields like `resource.id`, `query.*`, `body.*`, `integrated_account_id`, `config.id`, `config.config.*`. They support type casts (`{{x:int}}`, `{{x:bool}}`, `{{x:json}}`, `{{x:str}}`, `{{x:any}}`), fallbacks (`{{a|b}}`), defaults (`{{a?:default}}`), and ignoring missing values (`{{x:undefined}}`).
- **JSONata expressions** — used in `transform.config.expression`, `add_context.config.expression`, `update_state.config.value_expression`, `args_validation`, `run_if`, and any field documented as "JSONata". Supports the full [JSONata](https://jsonata.org) language plus the extensions in [Truto JSONata 2.1.1](https://github.com/trutohq/truto-jsonata/blob/c19001edcf334ff684256198b7131e6400e1ae50/README.md#custom-functions) (the version Truto runs), such as `$sortNodes`, `$teeStream`, `$jsonToParquet`, `$parseDocument`, `$generateEmbeddings*`, `$recursiveCharacterTextSplitter`, `$dtFromIso`, `$firstNonEmpty`.

You can also pass a JSONata expression directly to `request.query` by giving it as a **string** (instead of an object). The string is evaluated with the full context.

### What's in scope

When the runtime evaluates a placeholder or expression for a node, the following keys are available:

| Key | Where it comes from | Example |
|-----|---------------------|---------|
| `args.*` | The `args` object passed when creating the sync job run | `{{args.integrated_account_id}}` |
| `sync_job_run` | The current run row (status, started_at, finished_at, etc.) | `sync_job_run.started_at.toISOString()` |
| `tenant_id` | The integrated account's `tenant_id` (when the node is bound to one) | `{{tenant_id}}` |
| `<context fields>` | Anything in the integrated account's `context` (credentials, instance config, custom keys) | `{{instance_url}}`, `{{site_id}}` |
| `resources.<unified-model>.<resource>.<field>` | The output of upstream `request` nodes, addressed by the unified-API resource path | `{{resources.knowledge-base.pages.id}}` |
| `resources.<node-name>` | The output of `transform`, `spool`, `add_context`, and state nodes, addressed by node `name` | `resources.\`get-last-synced-at\`.value` |
| Anything from `add_context` | Each `add_context` node merges its output into the downstream context, so its keys become top-level | `{{last_synced_at}}`, `{{file_name}}` |
| `payload.records` | Inside `destination.config` — the records being written for this destination | `{{payload.records.0.content}}` |
| `total_records_size` | The cumulative records seen so far for the active request | Used inside transforms |

> Resource paths that contain `-` must be quoted in JSONata with backticks (`` `knowledge-base` ``). In `{{...}}` placeholders, write the path with dots: `{{resources.knowledge-base.pages.id}}`.

### Node types

#### `request` — fetch from a unified, proxy, or custom resource

```json
{
  "type": "request",
  "name": "list-repos",
  "resource": "repos",
  "method": "list",
  "integrated_account_id": "{{args.integrated_account_id}}",
  "query": {
    "organization": "{{args.organization:str}}",
    "privacy":      "{{args.privacy:str}}"
  }
}
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `resource` | string | **Yes** | Either a single segment (proxy/custom path, e.g. `repos`) or `<unified_model>/<resource>` (e.g. `crm/contacts`, `knowledge-base/page-content`). The `<unified_model>/...` form goes through the Unified API; a single-segment path goes through proxy/custom |
| `method` | string | **Yes** | The unified-API method: typically `list`, `get`, `create`, `update`, `delete`, plus integration-specific ones (`download`, `upload`, etc.) |
| `integrated_account_id` | string | **Yes** | Usually `"{{args.integrated_account_id}}"` so the run picks the right tenant. Multi-account jobs use multiple `args.*_integrated_account_id` placeholders |
| `id` | string | No | For `get`/`update`/`delete` methods, the record id. Often templated from a parent loop: `"{{drive_items.id}}"` |
| `query` | object \| string | No | Query parameters passed to the API. Strings are evaluated as JSONata; objects have each value evaluated as a placeholder |
| `body` | object \| string | No | Request body for `create`/`update`. Same rules as `query` |
| `loop_on` | string | No | A path into the upstream context. The request is executed **once per element** in the resolved array (see [Looping](#pattern-loop_on-parent-records)) |
| `recurse` | object | No | Re-runs the request as long as `recurse.if` is truthy, merging `recurse.config` (typically `query` updates) into the next call. Used for hierarchical fetches (page tree, folder tree) |
| `delete_tracking` | `"hard"` \| `"soft"` | No | When syncing to SuperQuery or a datastore, mark records that disappeared from the source as deleted (`soft`) or remove them (`hard`). Only valid for unified-API resources |
| `delete_tracking_query` | object | No | Restricts which existing rows participate in delete tracking |

The runtime auto-paginates `list` requests via the unified API's cursor protocol, then streams batches of records into downstream nodes.

#### `transform` — reshape data with JSONata

```json
{
  "type": "transform",
  "name": "remove-remote-data",
  "depends_on": "get-page-content",
  "config": {
    "expression": "resources.`knowledge-base`.`page-content`.$sift(function($v, $k) {$k != 'remote_data'})"
  }
}
```

The expression's input is the full context for the upstream request (see [What's in scope](#whats-in-scope)). Output replaces the upstream batch as the input for downstream nodes — return `null` or an empty value to drop the batch silently.

Use `transform` when you need to **reshape** records before they hit a destination (e.g. drop fields, build a Parquet blob, generate embeddings, re-key by something). Use `add_context` instead when you only need to **expose** a derived value to downstream nodes without changing the records.

#### `add_context` — expose computed values to downstream nodes

```json
{
  "type": "add_context",
  "name": "add-page-name",
  "depends_on": "list-pages",
  "config": {
    "expression": "{ \"page_id\": resources.`knowledge-base`.pages.id, \"page_title\": resources.`knowledge-base`.pages.title }"
  }
}
```

The object returned by the JSONata expression is merged into the downstream context. The keys become **top-level**, so downstream nodes can reference `{{page_id}}` or `{{page_title}}` directly. Records are not modified.

`add_context` is the canonical way to "carry forward" parent data when you `loop_on` children. Without it, the inner request loses access to the parent.

#### `spool` — collect a page tree, or a whole list

```json
{ "name": "all-page-content", "type": "spool", "depends_on": "remove-remote-data" }
```

On runtime version 4, a `spool` collects one page of its parent together with every page that page's `recurse` produced, and passes them on together. The parent's next page, and each `loop_on` iteration, is spooled separately, so the nodes below the spool run once per page. Only `transform` and `spool` nodes directly below a spool run: put a `transform` between the spool and an `add_context` or `request`. Use it when a downstream `transform` needs a whole page tree at once — for example, to concatenate a Notion page and its nested blocks:

```json
{
  "name": "combine-page-content",
  "type": "transform",
  "depends_on": "all-page-content",
  "config": {
    "expression": "$reduce($sortNodes(resources.`knowledge-base`.`page-content`, 'id', 'parent.id'), function($acc, $v) { $acc & $v.body.content }, '')"
  }
}
```

Set `"wait_for_all_pages": true` to wait for every page of the list that feeds the spool — its next pages and its `recurse` pages — and pass all their records on once, after the last page (an empty last page included). Use it to build a map from one paginated list before you work through another; see [Pattern: build a map from a whole list](#pattern-build-a-map-from-a-whole-list). With the flag:

- **One list.** Each `loop_on` value, and each record of a parent node that queues the request, is a list of its own, and the nodes below run once per list. The spool needs a `request` above it, with only `transform` and `spool` nodes between; a job without one is refused.
- **A list with no records** passes on an empty list: the nodes below run once, with no records.
- **Order.** The records come grouped by page, not always in the order they were fetched.
- **Context.** An `add_context` beside the spool, on a `transform` between the list and the spool, sets context for that page only: it doesn't reach the nodes below the spool. Build the map below the spool.
- **A spool without the flag** between the list and this one passes each page straight on.
- **Interruptions.** If the run is interrupted while the spool passes on, it passes on again; the requests below are still queued once, but webhook and datastore sends below it can go out again.
- **Failures fail the run.** A lost page of that list (a provider error other than a `429`, or an error in a `transform` between the list and the spool), or an error in a `transform`, `add_context` or `spool` below it while it passes on, fails the run, so an `update_state` on the `complete` event doesn't move the watermark. A failed destination below it is logged, as any destination is. A failed page of a list further down, such as the one the map is used for, is a `record_error`, as before.
- **Size.** At most 2,000,000 bytes of JSON passes on; a bigger list, or a single page over that, fails the run with a `413`. Keep only the fields you need with a `transform` before the spool, and keep a map put in context small: it is copied into every request queued below it.

> Spooling holds every spooled record in the run's storage. Don't spool millions of records — favor batch-by-batch streaming with `destination.loop_on` instead.

#### `get_state` / `update_state` / `delete_state` — persistent run state

State is namespaced by the sync job's `state_key`. Each `(state_key, key)` pair is one durable cell.

```json
[
  {
    "type": "get_state",
    "name": "get-last-synced-at",
    "config": { "key": "last_synced_at", "default": "{{args.start_date}}" }
  },
  {
    "type": "add_context",
    "name": "add-last-synced-at",
    "depends_on": "get-last-synced-at",
    "config": {
      "expression": "{ \"last_synced_at\": resources.`get-last-synced-at`.value }"
    }
  },
  {
    "type": "update_state",
    "name": "update-last-synced-at",
    "depends_on": "on-complete",
    "config": {
      "key": "last_synced_at",
      "value_expression": "sync_job_run.status = 'completed' ? sync_job_run.started_at.toISOString()"
    }
  }
]
```

| Field | Where | Description |
|-------|-------|-------------|
| `config.key` | all three | Name of the state cell |
| `config.default` | `get_state` | Placeholder-templated fallback returned when the cell is unset |
| `config.value` | `update_state` | Static placeholder-templated value to write |
| `config.value_expression` | `update_state` | JSONata expression — wins over `value`. Returning `undefined` skips the write (use this to only update on success) |
| `config.hold_on_lost_pages`, `config.hold_on_denied_lists` | `update_state` | 0 to 100: how many runs in a row keep the old value when the run lost pages, or the app denied a list. See [Hold the saved time](#hold-the-saved-time-when-a-run-misses-records) |

Read state is exposed at `resources.<get-state-node-name>.value` and is typically promoted to the top of context via an `add_context` node so downstream `request.query` placeholders can reference it.

State is also reachable directly via the [`/sync-job-run-state`](#sync-job-run-state) HTTP API.

#### `event` — emit lifecycle hooks

```json
{ "name": "on-complete", "type": "event", "config": { "name": "complete" } }
```

`config.name` is one of `start`, `complete`, `error`. The `event` node fires at that lifecycle point and is most often used as a `depends_on` target for `update_state` (so state only advances when the run completed; a completed run can still have [missed records](#hold-the-saved-time-when-a-run-misses-records)).

#### `destination` — write data out

There are three destination types. All share these common fields:

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `destination_type` | `"webhook"` \| `"datastore"` \| `"superquery"` | **Yes** | |
| `config.id` | string | **Yes** | The destination resource id (webhook id, datastore id, or SuperQuery destination id). Almost always templated from `args` |
| `resources_to_persist` | string[] | **Yes** | Names of upstream nodes whose output should be sent here. Multiple destinations can subscribe to overlapping sets |
| `run_if` | string (JSONata) | No | Skip this destination if false (e.g. only POST to a webhook when one was configured) |
| `loop_on` | string | No (datastore-only) | Iterate over an array in the records to issue one datastore call per element (used for object-storage uploads) |

##### Webhook destination

```json
{
  "name": "webhook",
  "type": "destination",
  "destination_type": "webhook",
  "config": { "id": "{{args.webhook_id}}" },
  "run_if": "$exists(args.webhook_id)",
  "resources_to_persist": ["list-repos", "list-pull-requests"]
}
```

The webhook receives a payload of `{ resource, records, meta, retryAfter? }`. Records persisted from a `transform` node show up under `payload.records` in the webhook handler.

##### Datastore destination

Needs the Pro add-on to create the datastore ([Datastores](./datastores.md)). Without Pro, use a webhook destination.

```json
{
  "name": "s3-zendesk-users-parquet",
  "type": "destination",
  "destination_type": "datastore",
  "method": "uploadObject",
  "loop_on": "payload.records",
  "run_if": "$exists(payload.records) and $type(payload.records) = \"array\" and $count(payload.records) > 0",
  "config": {
    "id": "{{args.s3_datastore_id}}",
    "config": {
      "path": "company_id={{args.company_id}}/ingest_dt={{payload.records.ingest_dt}}/ingest_hr={{payload.records.ingest_hr}}",
      "file_name": "{{payload.records.file_name}}",
      "content":   "{{payload.records.parquet:any}}",
      "headers":   { "Content-Type": "application/vnd.apache.parquet" }
    }
  },
  "resources_to_persist": ["users-to-parquet"]
}
```

| Field | Description |
|-------|-------------|
| `method` | The datastore method to call. For S3/GCS/Azure Blob Storage: `uploadObject`. For Postgres: `insertRows`, `upsertRows`, `deleteRows`. For BigQuery and Snowflake: `insertRows`. For Pinecone: `upsert`, `upsertDocuments`. The exact set depends on the datastore type |
| `config.id` | Datastore id (created via `/datastore`) |
| `config.config` | Method-specific arguments. Each value is placeholder-templated against the destination context (`args`, `payload`, all `add_context` keys, the integrated-account context fields) |

##### SuperQuery destination

```json
{
  "name": "superquery",
  "type": "destination",
  "destination_type": "superquery",
  "config": { "id": "{{args.superquery_destination_id}}" },
  "resources_to_persist": ["list-repos"]
}
```

Records from each persisted unified-API resource are written to one SuperQuery table per resource, keyed by `truto_sync_job_id`, `truto_integrated_account_id`, `truto_sync_job_run_id`, and `truto_synced_at`. Pair with `delete_tracking` on the upstream `request` to keep the table aligned with the source.

---

## Args Schema

`args_schema` declares the runtime arguments the job accepts. It is a flat object whose keys are arg names. Each value supports:

| Field | Type | Description |
|-------|------|-------------|
| `type` | string | `"string"`, `"number"`, `"boolean"`, etc. |
| `format` | string | One of the special Truto formats below, or any JSON-Schema format name |
| `required` | boolean | Whether the run must supply the value |
| `description` | string | Free-text description shown in the dashboard |

**Truto-specific `format` values** — these tell the dashboard to render the right picker and help the platform validate the arg:

| `format` | Meaning |
|----------|---------|
| `integrated_account_id` | A connected account uuid (renders an account picker scoped to the integration) |
| `webhook_id` | A webhook uuid |
| `datastore_id` | A datastore uuid |
| `date` | An ISO date |
| `updated_at` | An ISO timestamp used as an incremental cursor |

Example:

```json
{
  "args_schema": {
    "integrated_account_id": { "type": "string", "format": "integrated_account_id", "required": true },
    "webhook_id":            { "type": "string", "format": "webhook_id" },
    "s3_datastore_id":       { "type": "string", "format": "datastore_id", "required": true },
    "start_date":            { "type": "string", "format": "date", "required": true },
    "company_id":            { "type": "string", "required": true }
  }
}
```

## Args Validation

`args_validation` is a JSONata expression evaluated against `{ args }` before the run starts. It must return either `null` (or any falsy value) to proceed, or `{ "message": "..." }` to abort the run with that error.

```json
{
  "args_validation": "$firstNonEmpty(args.webhook_id, args.s3_datastore_id) ? null : { \"message\": \"Need one of webhook_id or s3_datastore_id\" }"
}
```

Use this to enforce conditional requirements that `args_schema` can't express (e.g. "exactly one of A or B must be set").

---

## `mutex_key` and `state_key`

Both fields are placeholder-templated strings (typically `"{{args.integrated_account_id}}"`).

- **`mutex_key`** — Two runs of the same sync job that resolve to the same `mutex_key` cannot run concurrently. Creating a second run while one with the same `mutex_key` is `created`, `running`, or `rate_limited` fails with `400` (`sync_job_run_not_completed`); it is not queued. Use this to prevent two cron-triggered runs for the same tenant from racing each other when one takes longer than the cron interval.
- **`state_key`** — Namespaces the durable state used by `get_state` / `update_state` / `delete_state`. Setting it per-account isolates incremental cursors per tenant, which is almost always what you want.

If you don't set `state_key` but use state nodes, all runs share the same namespace — usually a bug.

---

## Common Patterns

### Pattern: incremental sync with `state_key`

```jsonc
{
  "label": "Sync Google Calendar events for all users",
  "default_runtime_version": 4,
  "mutex_key": "{{args.integrated_account_id}}",
  "state_key": "{{args.integrated_account_id}}",
  "args_schema": {
    "start_date":            { "type": "string", "format": "date", "required": true },
    "integrated_account_id": { "type": "string", "format": "integrated_account_id", "required": true },
    "webhook_id":            { "type": "string", "format": "webhook_id" }
  },
  "resources": [
    { "type": "get_state",   "name": "get-last-synced-at",
      "config": { "key": "last_synced_at", "default": "{{args.start_date}}" } },

    { "type": "add_context", "name": "add-last-synced-at", "depends_on": "get-last-synced-at",
      "config": { "expression": "{ \"last_synced_at\": resources.`get-last-synced-at`.value }" } },

    { "type": "request", "name": "list-events", "depends_on": "get-last-synced-at",
      "resource": "calendar/events", "method": "list",
      "integrated_account_id": "{{args.integrated_account_id}}",
      "query": { "updated_at": { "gt": "{{last_synced_at}}" } } },

    { "name": "webhook", "type": "destination", "destination_type": "webhook",
      "config": { "id": "{{args.webhook_id}}" },
      "run_if": "$exists(args.webhook_id)",
      "resources_to_persist": ["list-events"] },

    { "name": "on-complete", "type": "event", "config": { "name": "complete" } },

    { "type": "update_state", "name": "update-last-synced-at", "depends_on": "on-complete",
      "config": {
        "key": "last_synced_at",
        "value_expression": "sync_job_run.status = 'completed' ? $dtFromIso(sync_job_run.started_at.toISOString()).minus({ \"minutes\": 2 }).toUTC().toISO()"
      } }
  ]
}
```

Key points:
- `get_state` is a **root node** (no `depends_on`) so the cursor is read before any request fires.
- The cursor is exposed to placeholders via `add_context`, then used in `query.updated_at.gt`.
- The `update_state` node depends on the `on-complete` event, so a failed run doesn't move the state on. A run that lost pages or was denied a list still ends `completed`, and moves it on: to read that window again, [hold the saved time](#hold-the-saved-time-when-a-run-misses-records).
- Subtracting a few minutes (`.minus({ "minutes": 2 })`) gives an overlap window to avoid missing records updated mid-run.

### Pattern: `loop_on` parent records

To fetch a child resource for every parent record:

```json
[
  { "type": "request", "name": "list-zendesk-tickets",
    "resource": "ticketing/tickets", "method": "list",
    "integrated_account_id": "{{args.integrated_account_id}}" },

  { "type": "request", "name": "list-zendesk-comments",
    "resource": "ticketing/comments", "method": "list",
    "depends_on": "list-zendesk-tickets",
    "loop_on": "resources.ticketing.tickets",
    "query": { "ticket": { "id": "{{resources.ticketing.tickets.id}}" } },
    "integrated_account_id": "{{args.integrated_account_id}}" }
]
```

- `loop_on` is a path into context that resolves to an array; the request fires **once per element**.
- Inside the loop, `resources.ticketing.tickets` resolves to the **current parent record** (not the array).
- To carry parent fields through to a downstream destination, add an `add_context` node between parent and child that exposes them as top-level keys.

### Pattern: hierarchical recursion with `recurse`

For tree-shaped resources (page hierarchies, folder trees), `recurse` repeats the request until the condition is false:

```json
{
  "type": "request",
  "name": "page-content",
  "resource": "knowledge-base/page-content",
  "method": "list",
  "query": { "page": { "id": "{{args.page_id}}" } },
  "recurse": {
    "if": "{{resources.knowledge-base.page-content.has_children:bool}}",
    "config": {
      "query": { "page_content_id": "{{resources.knowledge-base.page-content.id}}" }
    }
  },
  "integrated_account_id": "{{args.notion_integrated_account_id}}"
}
```

Each iteration runs once per record produced by the previous iteration that satisfies `recurse.if`. The merged `recurse.config` overrides the original `query` for the recursive call.

### Pattern: spool then aggregate

When a downstream transform needs a page and everything its `recurse` produced at once, use `spool`:

```json
[
  { "type": "request", "name": "page-content", "...": "..." },
  { "type": "transform", "name": "strip-remote-data", "depends_on": "page-content",
    "config": { "expression": "resources.`knowledge-base`.`page-content`.$sift(function($v, $k) { $k != 'remote_data' })" } },
  { "type": "spool", "name": "all-page-content", "depends_on": "strip-remote-data" },
  { "type": "transform", "name": "combine", "depends_on": "all-page-content",
    "config": { "expression": "$reduce($sortNodes(resources.`knowledge-base`.`page-content`, 'id', 'parent.id'), function($acc, $v) { $acc & $v.body.content }, '')" } }
]
```

### Pattern: build a map from a whole list

To look up records of one paginated list while you work through another, such as each ticket's assignee, wait for the whole first list with `wait_for_all_pages`, build the map in a `transform`, and put it in context:

```json
[
  { "type": "request", "name": "list-users", "resource": "ticketing/users", "method": "list", "integrated_account_id": "{{args.integrated_account_id}}" },
  { "type": "transform", "name": "stamp-users", "depends_on": "list-users",
    "config": { "expression": "resources.ticketing.users.{ \"id\": $string(id), \"email\": emails[0].email }" } },
  { "type": "spool", "name": "all-users", "depends_on": "stamp-users", "wait_for_all_pages": true },
  { "type": "transform", "name": "users-index", "depends_on": "all-users",
    "config": { "expression": "[{ \"email_by_id\": $merge(resources.ticketing.users.{ id: email }) }]" } },
  { "type": "add_context", "name": "add-users", "depends_on": "users-index",
    "config": { "expression": "{ \"email_by_id\": resources.ticketing.users.email_by_id }" } },
  { "type": "request", "name": "list-tickets", "resource": "ticketing/tickets", "method": "list", "depends_on": "users-index", "integrated_account_id": "{{args.integrated_account_id}}" },
  { "type": "transform", "name": "stamp-tickets", "depends_on": "list-tickets",
    "config": { "expression": "resources.ticketing.tickets.{ \"id\": id, \"assignee_email\": $lookup($$.email_by_id, $string(assignees[0].id)) }" } }
]
```

`users-index` returns one record, so `list-tickets` is queued once, after the last page of users, with every user in `email_by_id`. Without the flag it would be queued once per page of users, each time with only that page's users.

### Pattern: multi-destination fanout with conditional branches

A single `request` can feed multiple destinations, each gated by `run_if`:

```json
[
  { "type": "request", "name": "list-pages", "...": "..." },
  { "type": "transform", "name": "to-parquet", "depends_on": "list-pages",
    "config": { "expression": "$jsonToParquet(resources.`knowledge-base`.pages)" } },

  { "name": "webhook", "type": "destination", "destination_type": "webhook",
    "config": { "id": "{{args.webhook_id}}" },
    "run_if": "$exists(args.webhook_id)",
    "resources_to_persist": ["list-pages"] },

  { "name": "s3", "type": "destination", "destination_type": "datastore", "method": "uploadObject",
    "config": {
      "id": "{{args.s3_datastore_id}}",
      "config": { "path": "tenants/{{tenant_id}}/pages", "file_name": "pages.parquet",
                  "content": "{{payload.records.0:any}}",
                  "headers": { "Content-Type": "application/vnd.apache.parquet" } }
    },
    "run_if": "$exists(args.s3_datastore_id)",
    "resources_to_persist": ["to-parquet"] }
]
```

The dashboard or a wrapping cron trigger only supplies `args.webhook_id` for accounts that should webhook, and `args.s3_datastore_id` for those that should land in S3 — the same job definition serves both.

---

## Authoring Checklist

Before saving a sync job, verify:

- [ ] `default_runtime_version: 4` is set explicitly.
- [ ] `args_schema` lists every `args.*` placeholder used anywhere in `resources`.
- [ ] Every node `name` is unique. Dashes are fine; quote them with backticks in JSONata (`` `my-node` ``).
- [ ] Every `depends_on` references an existing `name`. The graph has no cycles.
- [ ] `request.integrated_account_id` is set on every `request` node (often `"{{args.integrated_account_id}}"`).
- [ ] If using state nodes, `state_key` is set (almost always `"{{args.integrated_account_id}}"`).
- [ ] If running on a cron, `mutex_key` is set so overlapping runs are serialized.
- [ ] Every destination's `config.id` is templated from `args` (do not hard-code datastore or webhook ids).
- [ ] Each destination has at least one entry in `resources_to_persist`.
- [ ] Optional inputs are gated with `run_if` and the `args_schema` marks them `required: false`.
- [ ] `update_state` nodes depend on an `on-complete` `event` node so cursors don't advance on failed runs. A `completed` run with a gap still advances them: decide with the person if the job should [hold the saved time](#hold-the-saved-time-when-a-run-misses-records).
- [ ] Avoid `spool` for unbounded data — prefer streaming via `loop_on` on the destination.

---

## Sync Job Runs

A sync job run is a single execution of a sync job for a specific integrated account.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/sync-job-run` | List runs |
| `GET` | `/sync-job-run/:id` | Get a run |
| `POST` | `/sync-job-run` | Trigger a run |
| `PATCH` | `/sync-job-run/:id` | Update a run's `meta`, `error_handling`, `delay_between_requests_ms` or `resource_stats`. Truto sets `status`, `started_at`, `finished_at` and `retry_attempt` as the run runs: a body that sends any of them is a `400` (`sync_job_run_read_only_field`) and changes nothing. One exception keeps older scripts working: `status: "stopped"` alone stops the run as `DELETE` does. Use `DELETE` to stop a run |
| `DELETE` | `/sync-job-run/:id` | Stop / delete a run |

> **In-dashboard assistant note:** the Platform Assistant's API catalog exposes only `GET`, `POST`, and `DELETE` on sync-job runs — **not `PATCH`**. To **re-run** a job, `POST /sync-job-run` (a fresh run); to **stop** an in-progress run, `DELETE /sync-job-run/:id`. Don't reach for `PATCH` to change a run's status from the assistant.

### Trigger a Sync Job Run

```bash
curl -X POST https://api.truto.one/sync-job-run \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "sync_job_id":           "<sync_job_uuid>",
    "integrated_account_id": "<account_uuid>",
    "status": "created",
    "args": {
      "integrated_account_id": "<account_uuid>",
      "webhook_id":            "<webhook_uuid>",
      "start_date":            "2026-01-01"
    }
  }'
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `sync_job_id` | uuid | Yes | Sync job to run |
| `integrated_account_id` | uuid | Yes | Account to sync from (also typically passed inside `args`) |
| `status` | string | Yes | Initial status (typically `"created"`) |
| `args` | object | No | Runtime arguments — must satisfy `args_schema` and `args_validation` |
| `resources` | array | No | Override the sync job's `resources` for this one run (rarely used) |
| `super_query` | `"apac"` \| `"wnam"` | No | SuperQuery region for `superquery` destinations |
| `error_handling` | string | No | V1 only: `fail_fast` (default), `ignore`, or `batch`. V4 ignores it |
| `ignore_previous_run` | boolean | No | V1–V3 only: skip incremental sync logic. V4 ignores it — delete the state (`/sync-job-run-state`) to force a full re-sync |
| `force` | boolean | No | V1–V3 only: bypass the duplicate-run check. V4 ignores it |
| `events_to_send` | string[] | No | Restrict which webhook events fire |
| `datastore_id` | uuid | No | Override a datastore destination |
| `mutex_key` / `state_key` | string | No | Override the sync-job-level keys |

### Status Values

| Status | Description |
|--------|-------------|
| `created` | Run has been created, pending execution |
| `running` | Currently executing |
| `rate_limited` | Backing off an upstream rate limit; resumes on its own |
| `completed` | Ran to its end. It can still have missed records: check `lost_pages` and `denied_lists` |
| `failed` | Failed with errors |
| `stopped` | Manually stopped |

### Debug a run

| Symptom | Command | Next action |
|---|---|---|
| Run is `failed` | `truto logs --log-type rapid_bridge --sync-job-run-id <run_id> -o json` | Read `logs` on the failing node and the provider status |
| Run is `rate_limited` | none | Wait. It resumes on its own |
| Run `completed` with `num_records` 0 | `GET /sync-job-run-state?state_key=<key>` | A stale cursor can skip everything: `DELETE` the cursor and run again |
| Run `completed` but records are missing: `lost_pages` above 0, or `denied_lists` not empty | `GET /sync-job-run/<run_id>` | Read `held_state`. When it is `null`, the next run skips that window: [hold the saved time](#hold-the-saved-time-when-a-run-misses-records), and set the saved time back once to get the missed records |
| Provider returned errors per request | `truto logs --log-type unified_proxy_api --integrated-account-id <id> -o json` | Fix the query, scope or auth; reconnect the account if it needs reauthentication |
| `POST /sync-job-run` returned `429` or `402` | Read `truto_error_code` | See [Plan, limits and cost](#plan-limits-and-cost) |

Log retention depends on the plan ([Files & Logs](./files-and-logs.md#plan-and-limits)).

### Webhook Events

Sync job runs emit webhook events (subscribe with [Webhooks](./webhooks-and-notifications.md); these `sync_job_run:*` events count as 1 API call each when delivered, except `record` and `record_error`):
- `sync_job_run:created` — When a run is created
- `sync_job_run:started` — When a run starts executing
- `sync_job_run:updated` — When a caller changes a run's `meta`, `error_handling`, `delay_between_requests_ms` or `resource_stats` (`PATCH /sync-job-run/:id`); status changes have their own events (`started`, `rate_limited`, `completed`, `failed`, and `deleted` for a stop through `DELETE`; a stop through `PATCH` with `status: "stopped"` sends `updated`)
- `sync_job_run:rate_limited` — When a run backs off a rate limit
- `sync_job_run:completed` / `sync_job_run:failed` — When a run finishes
- `sync_job_run:record` / `sync_job_run:record_error` — Per-record delivery and per-record errors
- `sync_job_run:deleted` — When a run is deleted

---

## Hold the saved time when a run misses records

**Use this when** a run says `completed` but records are missing, when `lost_pages` is above 0 or `denied_lists` is not empty, or when a person asks that a sync "doesn't skip data" after an outage or a permission error.

A V4 run that could not read a page, or that the app refused a list, still ends `completed`. Its `update_state` node then moves the saved time on, and the next run never asks for the records it missed. With a hold, that node keeps the old saved time, so the next run reads the same time window again. It is off until you set it.

### Before you set it

1. **Version.** Read `default_runtime_version` on the sync jobs (`GET /sync-job`). The hold works on version 4 only. On versions 1 to 3 you can set it and read it back, and nothing is ever held.
2. **Node.** The job needs an `update_state` node directly under an `event` node named `complete`. A job that saves no time has nothing to hold.
3. **The node's own number wins.** `hold_on_lost_pages` or `hold_on_denied_lists` on the node beats the environment's setting, also when it is `0`.
4. **Shared saved time.** Two jobs that save the same `key` under the same `state_key` undo each other's hold: the job with no gap moves the time on. When `state_key` is a placeholder such as `{{args.state_key}}`, its value is in the `args` of the job's runs and cron triggers. Give each job its own `key`, and seed the new one with the old value (`POST /sync-job-run-state?state_key=...`; a `PATCH` on a key that doesn't exist is a `404`).
5. **Tell the person** which jobs it reaches, that their destination gets the records of a held window again (save records by `id`), and what it costs (below).

The jobs an environment setting can reach (`list` gives 25 rows unless you send `--limit`):

```bash
truto sync-jobs list --limit 5000 -o json | jq -r '.[]
  | select(.default_runtime_version == 4)
  | select(any(.resources[]?; .type == "update_state"))
  | [.id, .label] | @tsv'
```

### For a whole environment

`sync_job_hold_runs`: a whole number from 1 to 100, or `null` for off (the default). `3` is a good start: up to 3 runs in a row keep the old time, and the next run with a gap saves the new one. It covers lost pages and denied lists.

**Size it for an outage.** Each run that loses pages uses up one. With a job that runs every hour, `3` covers an outage of about 3 hours; with a job that runs every 15 minutes, about 45 minutes. Pick a number that covers the longest outage the person wants to survive.

```bash
# API: on, check, off
curl -X PATCH https://api.truto.one/environment/$ENV_ID \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" -H "Content-Type: application/json" \
  -d '{"sync_job_hold_runs": 3}'
curl https://api.truto.one/environment/$ENV_ID -H "Authorization: Bearer $TRUTO_API_TOKEN"
curl -X PATCH https://api.truto.one/environment/$ENV_ID \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" -H "Content-Type: application/json" \
  -d '{"sync_job_hold_runs": null}'

# CLI: on, check, off
truto environments update $ENV_ID -b '{"sync_job_hold_runs":3}' -o json
truto environments get $ENV_ID -o json
truto environments update $ENV_ID -b '{"sync_job_hold_runs":null}' -o json
```

- Find the ID with `GET /environment` or `truto environments list -o json`. The CLI's table view of the list doesn't show the setting.
- Write down the value before you change it, and read it back after. `0`, `101` or `"3"` (text) is a `400`. To turn it off, send `null`, not `0`.
- In the CLI, use `-b`. The flag `--sync-job-hold-runs` is not in CLI 1.0.58: it answers `unknown option`.
- Platform MCP server: `get_environment` and `update_environment`, with `id` and `body: {"sync_job_hold_runs": 3}` (needs the `platform:write` scope). If they answer `Environment not found` for an ID that `list_environments` shows, use the API or the CLI.
- Dashboard: **Settings > Sync jobs**.
- It changes only runs that end after you set it. Reading the value back shows that it is on; that a run really held shows only after a run with a gap ([below](#check-that-a-run-held)). Don't break a connection to test it.

### For one job

Put one or both settings in the `config` of the job's `update_state` node. Each is a whole number from 0 to 100.

| Field | Keeps the old value when |
|---|---|
| `hold_on_lost_pages` | The run lost list pages |
| `hold_on_denied_lists` | The app denied the run a list |

```json
{
  "type": "update_state",
  "name": "update-last-synced-at",
  "depends_on": "on-complete",
  "config": {
    "key": "last_synced_at",
    "value_expression": "sync_job_run.started_at.toISOString()",
    "hold_on_lost_pages": 3,
    "hold_on_denied_lists": 3
  }
}
```

> **`resources` is stored exactly as you send it.** A `PATCH /sync-job/:id` with only the changed node deletes every other step of the job. Always send the whole list.

1. Read the job and keep a copy: `GET /sync-job/:id`.
2. Change only the `config` of the `update_state` node, in the full `resources` list.
3. Send the full list: `PATCH /sync-job/:id` with `{"resources": [ ...every node... ]}`.
4. Read the job back. Check that it has as many nodes as before, and the new setting.

The same steps in the CLI (`--stdin` takes the JSON on one line, so use `jq -c`):

```bash
truto sync-jobs get $SYNC_JOB_ID -o json > job.json    # keep it: the undo needs it

# The update_state nodes directly under a complete event, with the settings they have now
jq -c '[.resources[] | select(.type == "event" and .config.name == "complete") | .name] as $complete
  | .resources[] | select(.type == "update_state" and (.depends_on | IN($complete[])))
  | {name, key: .config.key, hold_on_lost_pages: .config.hold_on_lost_pages, hold_on_denied_lists: .config.hold_on_denied_lists}' job.json

NODE=update-last-synced-at    # one name from that list
jq -c --arg node "$NODE" '{resources: (.resources | map(if .name == $node
  then .config += {hold_on_lost_pages: 3, hold_on_denied_lists: 3} else . end))}' job.json > body.json
truto sync-jobs update $SYNC_JOB_ID --stdin --dry-run < body.json   # items_dropped must be []; it always ends with "0 sync-job(s) updated"
truto sync-jobs update $SYNC_JOB_ID --stdin -o json < body.json
```

Change only that node. If the list shows numbers it had before, tell the person that you replace them.

To undo it, read the job again and give the node back the two settings it had in `job.json`. A setting it did not have is removed, and the node then follows the environment's setting again:

```bash
truto sync-jobs get $SYNC_JOB_ID -o json > now.json
jq -c --arg node "$NODE" --slurpfile old job.json '
  ($old[0].resources[] | select(.name == $node) | .config
    | with_entries(select(.key == "hold_on_lost_pages" or .key == "hold_on_denied_lists"))) as $was
  | {resources: (.resources | map(if .name == $node
      then .config |= (del(.hold_on_lost_pages, .hold_on_denied_lists) + $was) else . end))}' now.json > undo.json
truto sync-jobs update $SYNC_JOB_ID --stdin -o json < undo.json > after.json
diff <(jq -S .resources job.json) <(jq -S .resources after.json) && echo "steps are as before"
```

Only `updated_at` stays changed. If `diff` shows other lines, somebody else changed the job in between: leave those changes. `0` means never hold, whatever the environment says. The Platform MCP server can't write sync jobs: use the API, the CLI or the dashboard. A setting on an `update_state` node with no `complete` event above it is a `400`.

### Check that a run held

Ask for the newest runs. Without the sort, the runs are not in time order.

```bash
curl -g "https://api.truto.one/sync-job-run?sync_job_id=$SYNC_JOB_ID&sort_by[created_at]=desc&limit=5" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"

# The CLI can't sort: read more runs than the job has, and sort them here
truto sync-job-runs list --sync-job-id $SYNC_JOB_ID --limit 5000 \
  --select id,created_at,status,lost_pages,denied_lists,held_state -o json \
  | jq 'sort_by(.created_at) | reverse | .[:5]'
```

- Filter by `sync_job_id`, not by account: version 4 runs are not found by `integrated_account_id`.
- Platform MCP server: `list_sync_job_runs` with `sync_job_id` and `created_at_order: "desc"`. If the tool has no `created_at_order` input, its list is not in time order: read one run with `get_sync_job_run`, by the ID that `start_sync_job_run` or a webhook event gave you, or use the API.

| Field on the run | Meaning |
|---|---|
| `lost_pages` | How many list pages the run could not read or send on. `0` is none. `null`: not counted (version 1 to 3, or an old run) |
| `denied_lists` | `[{ resource, method, status, count }]`: lists the app refused, for example with a `403`. `[]` is none |
| `held_state` | One entry for each saved value the run held or let go. `null`: nothing was held |

In a `held_state` entry, `held: true` with `held_runs: 1` and `max_runs: 3` means that the run kept the old time, for the first of at most 3 runs. `held: false` means that the limit was reached and the new time was saved. `because` names the gap. `settled: true` means that the lists that failed all through the hold no longer hold the time, until they work again. `held_until` is set only for a run that read nothing and lost no page: the latest moment the time moves on. `held_state` can appear shortly after `status` turns `completed`; the `sync_job_run:completed` event always carries it.

Then read the saved time itself: `GET /sync-job-run-state?state_key=<key>` (or `truto sync-job-run-states list --state-key <key> -o json`). If a run says `held: true` but the time is newer than that run's window, another job with the same `state_key` and `key` moved it.

A run with a gap and `held_state: null`: the setting was off when the run ended, the job is not on version 4, the node's own number is `0`, the job has no `update_state` node directly under `complete` (or its `run_if` was false), or that list already used up its limit (the environment's setting and `hold_on_denied_lists` only). The same list in the docs: [Why does a run have no held time?](https://truto.one/docs/guides/sync-jobs/v4-reference#why-does-a-run-have-no-held-time)

### What it costs, and what it does not do

- **Calls.** Each held run makes the next run read its window again, and each page of it is an API call. Runs with no gap cost nothing extra. Measured on one large workload with `3`: about 0.03% more calls when only denied lists (`403`) held, about 2.6% over two weeks when lost pages held too, and up to about 10% on a day the app was down.
- **A list the account may never read** repeats its window for up to the number you set, once. It then stops holding until the app lets a run read it.
- **A page that is lost in every run** does the same with the environment's setting. With a job's own `hold_on_lost_pages` it never stops: the time is held again after each save, so with `3` it is held in 3 of every 4 runs, and the extra calls go on until the page can be read. Tell the person this before you set it on one job.
- **After the limit, the time moves on.** The records of the lost window are not read again by themselves. To get them, set the saved time back for one run ([Sync Job Run State](#sync-job-run-state)), or run a backfill job.
- **A run in which the app denied everything** (it read no records and lost no page) doesn't use up the number: the time can stay for up to 14 days, and for an account that never had a good read, until its first one. An outage is not this case: a run that lost pages always uses up one.
- **It does not give access.** For a `403`, the person still has to fix the scope or permission in the app.

---

## Sync Job Cron Triggers

Cron triggers schedule automatic execution on a recurring basis. Always pair them with `mutex_key` on the sync job to prevent overlapping runs. CLI: `truto sync-job-triggers`. Every scheduled run makes real API calls to the customer's app, so a short interval multiplies calls: on Free (25,000 calls a month), a sync that costs 500 calls every 15 minutes uses the whole month's calls in about half a day (500 x 96 runs = 48,000 calls a day). Pick the longest interval that meets your need. A run skipped by a plan cap or call limit is not retried; the schedule fires again at its next time.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/sync-job-cron-trigger` | List triggers |
| `GET` | `/sync-job-cron-trigger/:id` | Get a trigger |
| `POST` | `/sync-job-cron-trigger` | Create a trigger |
| `PATCH` | `/sync-job-cron-trigger/:id` | Update a trigger |
| `DELETE` | `/sync-job-cron-trigger/:id` | Delete a trigger |
| `POST` | `/sync-job-cron-trigger/:id/schedule` | Activate / reschedule the trigger |

### Create and schedule

```bash
curl -X POST https://api.truto.one/sync-job-cron-trigger \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "sync_job_id":           "<sync_job_uuid>",
    "integrated_account_id": "<account_uuid>",
    "cron_expression": "0 */6 * * *",
    "args": { "integrated_account_id": "<account_uuid>", "webhook_id": "<wh_uuid>" }
  }'

curl -X POST https://api.truto.one/sync-job-cron-trigger/$TRIGGER_ID/schedule \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

Triggers are inactive until `/schedule` is called. Updating `cron_expression` requires re-calling `/schedule`.

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `sync_job_id` | uuid | Yes | Sync job to trigger |
| `integrated_account_id` | uuid | No | Account to sync (often required by the job's `args`) |
| `cron_expression` | string | Yes | Standard 5-field cron expression |
| `args` | object | No | Default `args` for runs created by this trigger |
| `super_query`, `error_handling`, `events_to_send`, `meta` | various | No | Same semantics as on `/sync-job-run` |

---

## Sync Job Templates

Templates are reusable sync job blueprints — useful when the same DAG should be installable across many environments or shared with other Truto teams.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/sync-job-template` | List templates |
| `GET` | `/sync-job-template/:id` | Get a template |
| `POST` | `/sync-job-template` | Create a template |
| `PATCH` | `/sync-job-template/:id` | Update a template |
| `DELETE` | `/sync-job-template/:id` | Delete a template |

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `label` | string | Yes | Template name |
| `default_runtime_version` | number | Yes | Set to `4` |
| `resources` | array | No | The DAG (same shape as on a sync job) |
| `integration_name` | string \| null | No | Target integration. Leave empty for multi-integration templates |
| `description` | string | No | Template description |
| `sharing` | `"deny"` \| `"ask"` \| `"allow"` | No | Cross-team sharing policy. Defaults to `deny` |
| `args_schema` | object | No | Same shape as on a sync job |
| `args_validation` | string | No | Same shape as on a sync job |

The Truto CLI exposes templates via `truto sync-job-templates list/get/create/update/delete` — handy when scaffolding a new job from a known-good example.

---

## Sync Job Run State

Persistent key-value state used by `get_state` / `update_state` / `delete_state`, namespaced by the sync job's `state_key`. Also reachable directly via HTTP for one-off inspection or seeding.

### Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/sync-job-run-state?state_key={key}` | List state entries |
| `GET` | `/sync-job-run-state/:id?state_key={key}` | Get a state entry |
| `POST` | `/sync-job-run-state?state_key={key}` | Create / update a state entry |
| `PATCH` | `/sync-job-run-state/:id?state_key={key}` | Update a state entry |
| `DELETE` | `/sync-job-run-state/:id?state_key={key}` | Delete a state entry |

The `state_key` query parameter is **required** on all operations — it acts as the namespace.

### Create / update state

```bash
curl -X POST "https://api.truto.one/sync-job-run-state?state_key=<integrated_account_id>" \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{ "key": "last_synced_at", "value": "2026-01-15T00:00:00Z" }'
```

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `key` | string | Yes | State entry key — matches `config.key` in `get_state` / `update_state` nodes |
| `value` | any | Yes | State value (any JSON-serializable value) |

Common admin-time uses:
- Seeding a starting cursor before the first run.
- Forcing a full re-sync by `DELETE`-ing the cursor.
- Inspecting where a cron-driven incremental sync currently sits.
