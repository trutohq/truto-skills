# Workflows

Use a workflow to run Truto work on its own when a Truto event fires. The usual case: start a sync job the moment a customer's account becomes `active`, so your product has data without extra code. Workflows react to Truto events only. For a time schedule, use a sync job cron trigger ([Sync Jobs](./sync-jobs.md#sync-job-cron-triggers)). To get event data into your backend, use a webhook ([Webhooks & Notifications](./webhooks-and-notifications.md)).

Workflows are on every plan. CLI: `truto workflows list|get|create|update|delete`, `truto workflow-runs list|get|delete`.

## Plan and limits

- A workflow run that starts a sync job makes the same API calls that sync job makes, and each successful request is one call ([what counts](./plans-and-billing.md#what-counts-as-a-call)).
- Some plans cap workflow runs per UTC day. At the cap, Truto skips the run and does not retry it. The `429` has `truto_error_code` `plan_daily_limit`; wait for the next UTC day (`resets_at`) or email support@truto.one. See [limit errors](./plans-and-billing.md#limit-errors).
- A Free team over its 25,000 monthly calls gets `429` `free_plan_call_limit` from the sync the workflow starts: add a card in Settings > Billing, or wait for `resets_at`.

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/workflow` | List workflows |
| `GET` | `/workflow/:id` | Get a workflow |
| `POST` | `/workflow` | Create a workflow |
| `PATCH` | `/workflow/:id` | Update a workflow |
| `DELETE` | `/workflow/:id` | Delete a workflow |

## Create a Workflow

Workflows accept both JSON and YAML request bodies:

```bash
curl -X POST https://api.truto.one/workflow \
  -H "Authorization: Bearer $TRUTO_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{
    "trigger_name": "integrated_account:active",
    "config": {
      "steps": [
        {
          "type": "run",
          "action": "run_sync_job",
          "config": {
            "sync_job_id": "<sync_job_uuid>"
          }
        }
      ]
    }
  }'
```

### Create Fields

| Field | Type | Required | Description |
|-------|------|----------|-------------|
| `trigger_name` | string | Yes | Event that starts the workflow. Must be an existing trigger name, for example `integrated_account:active`. An unknown name returns `NotFoundError`. |
| `environment_id` | uuid | Auto | Auto-set from API token |
| `config` | object | Yes | Workflow configuration with steps |

### Config Object

| Field | Type | Description |
|-------|------|-------------|
| `run_if` | string | Optional JSONata expression — workflow only runs if this evaluates to true |
| `steps` | array | Array of step objects (executed sequentially) |

### Step Object

| Field | Type | Description |
|-------|------|-------------|
| `type` | string | Must be `run` |
| `action` | string | Action to perform (e.g., `run_sync_job`) |
| `config` | object \| string | Action configuration. Can be a JSONata string that evaluates to an object. `run_sync_job` requires `sync_job_id`. |
| `run_if` | string | Optional JSONata expression — step is skipped if this evaluates to false |
| `cron_expression` | string | Optional — if set, creates a sync job cron trigger instead of an immediate run |

### Query Parameters (List)

| Parameter | Type | Description |
|-----------|------|-------------|
| `trigger_name` | string | Filter by trigger event |
| `environment_id` | uuid | Filter by environment |

### Response

`GET /workflow/:id` returns the workflow directly:

```json
{
  "id": "wf01...",
  "environment_id": "9c2e...",
  "trigger_name": "integrated_account:active",
  "config": {
    "steps": [
      {
        "type": "run",
        "action": "run_sync_job",
        "config": { "sync_job_id": "11aa..." }
      }
    ]
  },
  "created_at": "2024-09-01 10:00:00",
  "updated_at": "2024-09-01 10:00:00"
}
```

`GET /workflow` uses the standard list envelope.

## Workflow Runs

Track workflow execution history.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/workflow-run` | List workflow runs |
| `GET` | `/workflow-run/:id` | Get a workflow run |
| `DELETE` | `/workflow-run/:id` | Delete a workflow run |

Workflow runs are created internally when a matching event fires — there is no `POST` endpoint.

### Run Status Values

| Status | Description |
|--------|-------------|
| `created` | Run initialized |
| `running` | Currently executing |
| `completed` | Finished successfully |
| `failed` | Failed with errors |

### Workflow Run Response

`GET /workflow-run/:id` returns:

```json
{
  "id": "wfr01...",
  "workflow_id": "wf01...",
  "status": "completed",
  "result": {
    "success": true,
    "steps": [
      {
        "type": "run",
        "action": "run_sync_job",
        "success": true,
        "result": { /* step output */ }
      }
    ]
  },
  "retry_attempt": 0,
  "started_at": "2024-09-10 12:00:00",
  "finished_at": "2024-09-10 12:00:05",
  "created_at": "2024-09-10 12:00:00",
  "updated_at": "2024-09-10 12:00:05"
}
```

Failed runs include `result.error` and per-step `error` strings. `GET /workflow-run` uses the standard list envelope.

## Gotchas

- An unknown `trigger_name` returns `NotFoundError`. Use a real event name, such as `integrated_account:active` (the account is ready for API calls; see [Connection Flow](./connection-flow.md)).
- Steps run in order, one after the other, never in parallel.
- The only supported step `action` is `run_sync_job`. Any other action returns `BadRequestError`.
- There is no `POST /workflow-run`. Truto creates runs when the event fires. To run a sync job by hand, call `POST /sync-job-run`.
- A failed run keeps its error in `result.error` and in each step's `error`. Read it with `GET /workflow-run/:id` before you change the workflow.
