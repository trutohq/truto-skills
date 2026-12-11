# Daemon Jobs

Use a daemon job for general background work that runs on a daemon (a long-running background worker). To pull data from a customer's connected app into a webhook or datastore, use a [sync job](./sync-jobs.md) instead: it handles pagination, retries and state for you. Daemon jobs do none of that.

CLI: `truto daemons`, `truto daemon-jobs list|get|create|update|delete`, `truto daemon-job-runs`, `truto daemon-job-triggers` (cron triggers).

## Plan and limits

The daemon job endpoints do not need Pro. Some plans cap daemon job runs per UTC day (`max_daemon_job_runs_per_day`): a new run then gets `429` `plan_daily_limit`; wait for `resets_at` (00:00 UTC) or email support@truto.one. Requests a job sends to a customer's app through Truto count as normal API calls ([what counts](./plans-and-billing.md#what-counts-as-a-call)). If a create or run call returns a plan-limit `429` or `402`, read `truto_error_code` and follow [limit errors](./plans-and-billing.md#limit-errors).

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/daemon-job` | List daemon jobs |
| `GET` | `/daemon-job/:id` | Get a daemon job |
| `POST` | `/daemon-job` | Create a daemon job |
| `PATCH` | `/daemon-job/:id` | Update a daemon job |
| `DELETE` | `/daemon-job/:id` | Delete a daemon job |

### Create Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `label` | string | Yes | Display name |
| `args_schema` | object | No | Arguments JSON schema |
| `args_validation` | string | No | Validation expression (JSONata) |

## Daemon Job Runs

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/daemon-job-run` | List runs |
| `GET` | `/daemon-job-run/:id` | Get a run |
| `POST` | `/daemon-job-run` | Trigger a run |
| `PATCH` | `/daemon-job-run/:id` | Update a run. It can't move back: a `completed`, `failed` or `stopped` run can't go back to `created` or `running`, and a `running` one can't go back to `created` (`400` `daemon_job_run_status_transition`) |
| `DELETE` | `/daemon-job-run/:id` | Stop a run |

### Run Create Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `daemon_job_id` | uuid | Yes | Daemon job to run |
| `daemon_id` | uuid | Yes | Daemon to run against |
| `args` | object | No | Runtime arguments (validated against the job's `args_schema`) |

### Run Status Values

| Status | Description |
|--------|-------------|
| `created` | Run created |
| `running` | Currently executing |
| `completed` | Finished successfully |
| `failed` | Failed with errors |
| `stopped` | Manually stopped |

## Response

`GET /daemon-job/:id` returns the daemon job directly:

```json
{
  "id": "dj01...",
  "label": "Refresh Cache",
  "args_schema": null,
  "args_validation": null,
  "environment_id": "9c2e...",
  "created_at": "2024-09-01 10:00:00",
  "updated_at": "2024-09-01 10:00:00"
}
```

`GET /daemon-job-run/:id` returns the run directly:

```json
{
  "id": "djr01...",
  "daemon_job_id": "dj01...",
  "daemon_id": "dm01...",
  "status": "completed",
  "args": {},
  "daemon_group_key": null,
  "started_at": "2024-09-10 12:00:00",
  "finished_at": "2024-09-10 12:00:30",
  "environment_id": "9c2e...",
  "created_at": "2024-09-10 12:00:00",
  "updated_at": "2024-09-10 12:00:30"
}
```

`GET /daemon-job` and `GET /daemon-job-run` use the [standard list envelope](./unified-api.md#list-envelope). `DELETE /daemon-job-run/:id` returns the run with `status: "stopped"` — it does not actually delete the record.

## Gotchas

- `DELETE /daemon-job-run/:id` does not delete the record. It sets `status` to `stopped`. To stop a running job, call it.
- `POST /daemon-job-run` always sets `status` to `created`, whatever the body says.
- `PATCH` cannot move a run backward (`400` `daemon_job_run_status_transition`). Create a new run instead.
- Pass `args` that match the job's `args_schema`, or the run is refused.
