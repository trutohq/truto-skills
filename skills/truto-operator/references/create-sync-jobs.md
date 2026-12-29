# P7 · Create / Generate a Sync Job

**Use this when** the user wants a *new* sync job built, or an existing one extended — "set up a nightly HubSpot → S3 sync", "generate a sync job for Salesforce contacts", "add a webhook destination to this job". This is the one operator playbook that **authors** rather than debugs; the write discipline of [P1](./safe-admin-changes.md) still applies to the final `POST` / `PATCH`.

> Judgment, not a script — apply [the adaptive contract](../SKILL.md#the-adaptive-contract). Build the *minimum* that satisfies the request, verify it with a test run, and stop.

## What you must establish before writing

1. **Runtime version.** New jobs are **V4** (`default_runtime_version: 4`) — the typed-DAG runtime. You must set this **explicitly**: `POST /sync-job` stamps a legacy default (currently `3`) when it's omitted, so a job created without it will *not* be V4. (Editing an *existing* job? `GET /sync-job/{id}` and match its version — see [P4 · step 1](./debug-sync-jobs.md#step-1--which-runtime-version); pre-V4 jobs use a flat request/transform list, not the V4 DAG, so compose in their shape.)
2. **Source + destination.** Which integration/account is the source, and where the data goes — a `webhook`, a `datastore` (S3 / GCS / Azure Blob Storage / Postgres / BigQuery / Snowflake / Pinecone), or SuperQuery. Confirm they already exist (`GET /integrated-account`, `GET /webhook` / `GET /datastore`): a sync job **references** an account/destination by id from `args`, it doesn't create them.
3. **What to pull.** Which resources/records, and whether it's a full or **incremental** (`state_key`) sync, one destination or fan-out.
4. **What happens after a gap** (incremental jobs only). A run that loses a page or is denied a list still completes, and moves the saved time past the records it missed. Read `sync_job_hold_runs` on the environment (`GET /environment/{id}`). When it is `null`, tell the person, and offer `hold_on_lost_pages: 3` and `hold_on_denied_lists: 3` on the job's `update_state` node: the next run then reads the window again, records arrive twice, and the repeated pages are API calls. With `hold_on_lost_pages` on the job, a page that is lost in every run goes on holding the time, in 3 of every 4 runs with `3`. See [Hold the saved time](../../truto/references/sync-jobs.md#hold-the-saved-time-when-a-run-misses-records).

## Plan limits that apply

Sync jobs are on every plan. Check these before you build, and tell the person if one applies ([Plans and Billing](../../truto/references/plans-and-billing.md)):

- **Calls.** A test run sends real requests to the app. Each 2xx answer is 1 API call, so a test run on a large account spends calls. On Free (25,000 calls a month), test with a small `args` scope first.
- **Destinations.** A `webhook` destination works on every plan. A `datastore` destination (sync to your own datastore) needs a datastore, and creating the datastore (`POST /datastore`) needs the Pro add-on (`402 add_on_required`, feature `datastores`). A sync job can only reference a datastore that exists.
- **Caps.** `429 plan_daily_limit` (`max_sync_runs_per_day`; also `max_webhook_deliveries_per_day`, where deliveries are never dropped and new runs are refused) and `429 plan_concurrent_sync_runs` stop new runs at a plan's daily or concurrent cap. `400 plan_count_limit` stops a create over a `max_*` count (for example `max_sync_jobs`).
- **Scheduled runs** that hit a plan limit are skipped and not retried. The next schedule fires as normal.

## Build it

The full V4 config contract — the `resources` DAG, the node types (`request` / `spool` / `transform` / `add_context` / `get_state` / `update_state` / `delete_state` / `event` / `destination`), placeholders, `args_schema`, `run_if` / `depends_on`, incremental state, and the **Authoring Checklist** — lives in [Sync Jobs](../../truto/references/sync-jobs.md). Read it before composing and don't invent node shapes. As an operator you express the same thing through your meta-tools:

1. **Discover the source surface.** `get_capabilities` on the integration/account to see which unified/proxy resources you can pull, and `describe_api_operation` for `POST /sync-job` to get the exact body schema. Don't guess field names.
2. **Compose the config** per [Sync Jobs](../../truto/references/sync-jobs.md): `label`, `integration_name`, `args_schema` (every `args.*` placeholder used in `resources`), the `resources` DAG, `mutex_key` / `state_key` if scheduled/incremental, and `default_runtime_version: 4`. Run your draft against the [Authoring Checklist](../../truto/references/sync-jobs.md#authoring-checklist).
3. **Create** — `POST /sync-job` (an approval-gated write; per [P1](./safe-admin-changes.md), state the label, source, destination, version and environment in chat *before* you trigger it — the approval card shows only `POST /sync-job`. The job goes to the page environment unless you pass `environment_id`, in the body: one in the query isn't read, and the create answers `400`. With no page environment, ask which one).
4. **Test-run it** — `POST /sync-job-run` with a real `integrated_account_id` and `args` (also approval-gated). This is the real verification; **don't declare success off the create alone.**
5. **Verify the run** — hand off to [P4](./debug-sync-jobs.md): `GET /sync-job-run/{id}` for `status` / `resource_stats`, and `GET /log` with `log_type: "rapid_bridge"` and `log_type_filter[sync_job_run_id]=…` for the details. Fix and re-run until the destination actually receives data.

## Skip / Stop

- **Skip** capability discovery when the user already named exact resources and the account is known.
- **Stop** once a test run reaches `completed` **and** the destination received data. Don't add resources or destinations the user didn't ask for.

## Anti-patterns

- Omitting `default_runtime_version: 4` — the job silently lands on a legacy runtime.
- Declaring success on `POST /sync-job` without a test run — creation doesn't prove the DAG runs.
- Extending a job with a `PATCH /sync-job/{id}` that sends only the new or changed node. `resources` is stored as sent, so every step you leave out is deleted: read the job, change the full list, send all of it, read it back.
- Hard-coding datastore / webhook ids instead of templating them from `args`.
- Inventing node types, placeholders, or `args` formats — read [Sync Jobs](../../truto/references/sync-jobs.md) first; never guess a config key.
- Reusing `PATCH /sync-job-run` to "fix" a run — it isn't in your API catalog; re-run with `POST /sync-job-run` instead.

## Supersedes / Reuses

- **Reuses** [Sync Jobs](../../truto/references/sync-jobs.md) (the full V4 authoring contract + checklist), [Discovering Capabilities](../../truto/references/discovering-capabilities.md), and [P4 · Debug a sync job](./debug-sync-jobs.md) for verification. Hands the final write to [P1 · Make a safe admin change](./safe-admin-changes.md).
