# P4 · Debug a Sync Job

**Use this when** a sync job run failed, is stuck, is rate-limited, or completed but the destination didn't receive data. Every runtime (V1–V4) runs in the background, with the same run states and a stuck threshold — so "is it actually broken, or just working slowly / waiting?" is the question that saves you from a destructive over-correction. Most of this playbook is identical across versions; **[detect the version first](#step-1--which-runtime-version)** and mind the per-version callouts.

> Judgment, not a script — apply [the adaptive contract](../SKILL.md#the-adaptive-contract). Some states (`rate_limited`, an in-progress run) self-heal and need **no action**. Confirm the state before touching anything; a reflexive restart is the classic mistake here.

## Step 1 — which runtime version?

Before anything else, `GET /sync-job/{id}` and read **`default_runtime_version`** (1–4). It frames everything below — the config you'll read and what a fix may touch:

| Version | `resources` config shape | Storage | Notes |
| --- | --- | --- | --- |
| **V1** (`SyncJobRun`) | flat request/transform list (pre-DAG) | classic KV | oldest; runs only as V1 |
| **V2** (`SyncJobRunV2`) | flat request/transform list | classic KV | a V2 job may run on **V2 or V3** |
| **V3** (`SyncJobRunV3`) | flat request/transform list | SQLite | runs only as V3 |
| **V4** (`SyncJobRunV4`) | typed **DAG** of nodes | SQLite | current; new jobs should be V4 — see [Sync Jobs](../../truto/references/sync-jobs.md) |

**Portable across all four (most of this playbook):** run states, `resource_stats`, the `rate_limited` self-heal, the 5-minute stuck threshold, `rapid_bridge` logs, the destination-empty branch, and every anti-pattern below.

**Version-specific:** the **config shape** (pre-V4 is a flat request/transform list, so "which node failed" reads differently than a V4 DAG) and run-**version compatibility** (a V2 job can run as V2 or V3; V1/V3/V4 must match). If `route_context` already pins the job you may already know the version — otherwise this GET is step one.

## What you must establish

- the **runtime version** ([step 1](#step-1--which-runtime-version)) — it frames everything else;
- the run's **status**;
- **where it stopped** — which resource, how far it got (`resource_stats`);
- the **root-cause class** — auth, mapping, rate-limit, upstream, or downstream **delivery** (an empty destination is often not a sync bug at all).

## What a sync run costs

A sync run is not one call. Each request it sends to the app that the app answers with a 2xx is 1 API call, and every successful page counts. A full re-sync of a large account can use thousands of calls. On a Free team (25,000 calls a month), warn the person before you start or force a full re-sync. Plan facts: [Plans and Billing](../../truto/references/plans-and-billing.md).

## Run states

A run is one of six states. Two of them (`running`, `rate_limited`) are *in progress* and generally resolve on their own.

| `status` | Meaning | Default action |
| --- | --- | --- |
| `created` | Queued, not started | Wait |
| `running` | Executing | Wait — only "stuck" if flat past the threshold (below) |
| `rate_limited` | Backing off a rate limit | **None — it auto-resumes.** Confirm `retry_after`, explain the self-heal |
| `completed` | Ran to its end; it can still have missed records | Read `lost_pages` and `denied_lists` first: a gap there means [records were not read](#when-completed-but-records-are-missing). With no gap and an empty destination, it's a **delivery** problem — [check the destination type](#when-completed-but-the-destination-is-empty) |
| `failed` | Errored out | The failure reason **isn't on the run row** — read the `rapid_bridge` logs to classify (see [Evidence](#evidence--what-to-read)) |
| `stopped` | Manually stopped | Check who/why before re-running |

## Evidence — what to read

1. **The run.** `GET /sync-job-run/{id}`, or discover the bad run with `GET /sync-job-run?sync_job_id=…&status=failed` (confirm exact filters with `describe_api_operation`; project with `jsonata`). Read: `status`, `resource_stats` (free-form per-resource progress — typically `fetched`/`persisted` counts per resource/method; this is your "where did it stop"), `error_handling` (`fail_fast` | `ignore` | `batch`), `ignore_previous_run`, `mutex_key`, `state_key`. On V4 also `lost_pages`, `denied_lists` and `held_state`. For the newest runs, add `"sort_by[created_at]": "desc"` to the query; `sort` is refused.
2. **The job shape**, if you need the resource DAG: `GET /sync-job/{id}` — the `resources[]` nodes and their dependencies.
3. **Run logs — where a failed run's reason actually lives.** The run row carries `status`/`resource_stats` but **not** why it failed; the error is emitted to the run's logs. `GET /log` with `log_type: "rapid_bridge"`, filtered by `sync_job_run_id` (and `sync_job_run_event` to focus on a phase, e.g. `record_error` / `failed`). Read: `status`, `num_records`, `resource`, `retry_after`, `retry_count`, `logs[]` ([`/log` quick-map](./error-and-evidence-model.md#the-log-quick-map)). (Transform / `add_context` JSONata errors only appear here if that node had `debug: true`.)
4. **Missed schedules.** If the run never even started, the cron may not have fired: `GET /log` with `log_type: "sync_job_cron_trigger"` — filterable by `environment_id` only, so fetch the env's cron fires and match `entity_id` (the sync-job id) on the entries yourself.

## Branch on status

| Finding | Cause class | Where it goes |
| --- | --- | --- |
| `failed` with `integrated_account_needs_reauth` in the logs | Auth | [P6](./diagnose-integrated-account.md) |
| `failed` with a mapping/transform error | Mapping | [P3](./debug-unified-api.md) |
| `failed` with an upstream `5xx` / provider error | Upstream | Retry policy per the [Error model](./error-and-evidence-model.md#retry-rule); treat as flaky provider |
| Run refused or skipped with `429` `plan_daily_limit` or `plan_concurrent_sync_runs` | Plan cap on sync runs (daily count, or runs at once) | Wait for `resets_at` (next 00:00 UTC) or for running syncs to finish; a skipped scheduled run is not retried, the next schedule fires as normal. Ask `support@truto.one` to raise a cap |
| Run refused or skipped with `429` `free_plan_call_limit` or `spend_limit_reached` | The team's calls or spend limit stopped it | Tell the person: add a card, or raise the limit in Settings > Billing. Do not re-run in a loop |
| `POST /datastore` refused with `402` `add_on_required` | Creating a datastore needs the Pro add-on (feature `datastores`) | Turn on Pro, or use a webhook destination |
| `rate_limited` | Rate limit | **No action** — confirm `retry_after`, explain it resumes itself |
| `running` and flat (`resource_stats` not advancing) **past 5 minutes** | Genuinely stuck | Surface it for escalation — see [Stuck runs](#stuck-runs-are-a-platform-concern) |
| `completed`, and `lost_pages` is above 0 or `denied_lists` is not empty | The run could not read part of the data | [Records are missing](#when-completed-but-records-are-missing) |
| `completed` with no gap, but the destination got nothing | Delivery, not sync | [Which destination?](#when-completed-but-the-destination-is-empty) — webhook → P5; datastore/SuperQuery → datastore checks |
| Run never started; no `sync_job_cron_trigger` entry | Cron didn't fire | Inspect the cron trigger / schedule |

## When `completed` but records are missing

A V4 run that lost pages, or that the app refused a list, still says `completed`. Unless its saved time was held, the next run starts after the window it missed.

1. Read `held_state` on the run. `held: true`: the next run reads the same window again, so tell the person to wait for it. `held: false`: the limit was reached and the window was skipped. `null`: nothing was held.
2. Name the gap. `denied_lists` gives the resource and the status: a `403` is a scope or permission in the app ([P6](./diagnose-integrated-account.md)), and no setting in Truto gives that access. `lost_pages` is an outage, a timeout or a failed later page: the `rapid_bridge` logs name the error.
3. If the person wants later gaps read again, offer the hold: `PATCH /environment/{id}` with `{"sync_job_hold_runs": 3}`, and `null` to turn it off. It is a write, so it needs approval ([P1](./safe-admin-changes.md)). Say first that it reaches every V4 job in the environment, that records of a held window arrive again, and that each repeated page is an API call. Check the conditions, the setting for one job and the cost in [Hold the saved time](../../truto/references/sync-jobs.md#hold-the-saved-time-when-a-run-misses-records).
4. The hold does not bring back a window that was already skipped. For that, set the saved time back once (`/sync-job-run-state`) or run a backfill, with the person's approval: it spends calls.

## When `completed` but the destination is empty

A sync run writes to one or more **destinations** — a `webhook`, a `datastore` (S3 / GCS / Azure Blob Storage / Postgres / BigQuery / Snowflake / Pinecone), or `superquery`. A `completed` run with an empty destination is a *delivery* problem, not a fetch problem, and the destination type decides where you go:

- Read the run's `rapid_bridge` logs: `num_records` shows the fetch side produced rows, while **`webhook_successful`** and **`datastore_successful`** tell you whether each delivery leg actually succeeded.
- **Webhook** destination → [P5](./debug-webhook-delivery.md).
- **Datastore** destination → inspect the datastore config and delivery — see [Datastores](../../truto/references/datastores.md). A leg with `datastore_successful: false`, or a `resources_to_persist` that didn't match any produced resource, lands nothing even though the run completed.
- **SuperQuery** destination → confirm the SuperQuery destination id and region on the run.

If `num_records > 0` but nothing arrived, the fault is the destination leg, not the sync — don't re-run the fetch.

## Stuck runs are a platform concern

The stuck threshold is **5 minutes** of no progress for an in-progress run. Below that, a slow run is just a slow run.

Recovering a genuinely-stuck run is a **platform/admin** matter, not an assistant action. Truto staff have a recovery path that restarts stuck `created` runs and resumes or restarts stuck `running` / `rate_limited` runs; it is outside your meta-tools (it isn't in the API catalog you can call). So **surface the stuck run for escalation; don't reflexively restart**, and never reach for `ignore_previous_run` as a workaround (see anti-patterns).

## Skip / Stop

- **Skip discovery** when `route_context` or the user already pins the run id and status — go straight to the run + its logs.
- **Skip deep log reads** for a `rate_limited` run — confirm `retry_after` and explain the self-heal; there's nothing to fix.
- **Stop** once status + stop-point + cause class are known. If one resource clearly failed, don't enumerate every other resource for completeness.

## Anti-patterns

- Reflexively restarting, or forcing a full re-sync (`ignore_previous_run: true` on V1–V3; deleting the run state on V4) — that **forces a full re-sync, which spends many API calls,** by discarding the incremental cursor. Only do it with a clear reason and the user's approval ([P1](./safe-admin-changes.md)).
- "Fixing" a `rate_limited` run that will resume on its own.
- Reading `completed` as "nothing was missed" on a V4 run without a look at `lost_pages` and `denied_lists`.
- Changing one node of a job with a `PATCH /sync-job/{id}` that holds only that node: `resources` is stored as sent, so the other steps are deleted.
- Calling an empty destination a sync failure before checking webhook delivery ([P5](./debug-webhook-delivery.md)).
- Proposing writes against a **running** job — let it finish or stop it first.

## Reuses

- **Reuses** [Sync Jobs](../../truto/references/sync-jobs.md), [Files & Logs](../../truto/references/files-and-logs.md), and the [Error & evidence model](./error-and-evidence-model.md). For V4 runtime details, read `truto://skill/truto/references/sync-jobs`.
- To **create or generate** a sync job (rather than debug one), see [P7 · Create / generate a sync job](./create-sync-jobs.md).
