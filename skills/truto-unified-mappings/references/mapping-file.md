# MappingFile

The on-disk artifact `truto unified-mappings build` writes and `apply` consumes
(for example `acme.crm.mappings.json`). It is plain JSON — safe to read,
hand-edit, diff, and commit.

## File → platform mapping rows

Each `cells[]` entry becomes **one mapping row**. `write_target` picks where it
lands (`base` or `env`; any other value is refused):

| `write_target` | Lands in | Same rows in the CLI | Row identity |
|----------------|----------|----------------------|--------------|
| `base` | The base (team-owned) mapping of the unified model | `truto unified-model-mappings` | unified model, resource, integration, method |
| `env` | A per-environment override of an installed unified model | `truto env-unified-model-mappings` | environment unified model, resource, integration, method |

A row's `config` stores `cell.config` verbatim. Unified APIs need the Pro add-on (or
the 30-day trial); see [plans-and-billing.md](../../truto/references/plans-and-billing.md).

## Top-level shape

```jsonc
{
  "schema_version": 1,
  "integration_name": "acme",
  "unified_model_name": "crm",
  "integration_id": "…",                 // resolved at build time
  "unified_model_id": "…",
  "environment_id": "…",                 // present for env builds
  "write_target": "base",                // "base" | "env"
  "built_at": "2026-06-30T…Z",
  "cells": [ /* MappingCell[] */ ],
  "build_summary": { /* informational */ },
  "refinements": [ /* accepted refinement instructions */ ]
}
```

`apply` reads **only** `cells`. `build_summary` and `refinements` are
informational — editing or deleting them is safe and never changes what gets
pushed.

## MappingCell

One per unified resource/method. The build writes this shape:

```jsonc
{
  "unified_resource_name": "contacts",
  "unified_method_name": "list",
  "config": { /* the mapping — see below */ },
  "db_info": {                             // build context for apply
    "action": "create",                    // "create" | "update" | "skip"
    "existing": { "id": "…", "version": 3 } // set when a row already existed at build time
  },
  "sample": { "source": "docs", "data": { /* … */ } }, // no "data" for a live sample
  "ai": {
    "match_confidence": "high",
    "routing_notes": "…",
    "conditional": null,
    "validation": { "compile_ok": true, "response_mapping_ok": true, "schema_ok": true }
  }
}
```

| Field | Meaning |
|-------|---------|
| `unified_resource_name` / `unified_method_name` | The unified cell this row maps (for example `contacts` / `list`) |
| `config` | The mapping itself (the `IntegrationMappingMethod` JSON stored in the DB row) |
| `db_info.action` | The build's action for the cell: `create`, `update` or `skip`. `skip` keeps the cell out of apply (a `skip` you set by hand stays, even when an answer rebuilds the cell); otherwise apply decides from its baseline and the live rows (see [How `apply` consumes the file](#how-apply-consumes-the-file)) |
| `db_info.existing` | The row (`id`, `version`) the platform had at build time: context, not authority |
| `sample.source` | Where the grounding sample came from: `live` proxy, `docs`, `source` URL, `spec`, `corpus`, `manual` or `none` |
| `sample.data` | The sample (a list trimmed for storage), kept for review and re-validation. Never saved for a `live` sample: account data stays in memory |
| `ai` | Routing audit (`match_confidence` `high`/`medium`/`low`, `routing_notes`, an optional `conditional` guard) and the per-cell check results (`validation`: `compile_ok`, `response_mapping_ok`, `schema_ok`, `unverified`, `error`) |

Files with the older flat names (`resource_name`, `method_name`, `apply_db_action`, `existing_row_id` / `existing_version`, `sample` + `sample_provenance`, `proxy_match`, `validation`) are still read.

### The `config` (mapping fields)

`config` is the JSON that lands in the DB row. The fields present depend on the
method:

| Field | Present for | Purpose |
|-------|-------------|---------|
| `resource` / `method` | all | The proxy resource + method this cell routes to |
| `response_mapping` | reads + writes | JSONata transforming the proxy response into the unified schema shape |
| `query_mapping` | `list` / `get` (and writes that take query) | Maps unified filter/pagination params onto proxy query params |
| `request_body_schema` | `create` / `update` | The unified input schema; **required fields are marked** |
| `request_body_mapping` | `create` / `update` | JSONata transforming the unified input into the proxy request body |
| `error_mapping` | when the proxy needs it | Normalizes provider error envelopes |

`response_mapping` (and the others) may be a JSONata string or an operator-style
object mapping. For the expression language and Truto's custom `$functions`, see
the [truto-jsonata](../../truto-jsonata/SKILL.md) skill.

## `build_summary` (the review surface)

Informational, but the single best thing to read before `apply`:

```jsonc
{
  "status": "partial",                   // complete | partial | incomplete
  "status_reason": "2 routed cells had no verifiable sample",
  "outcome": "finalized",                // finalized | stalled_no_progress | budget_exceeded | gave_up | structured | resumed_no_op
  "generated_at": "2026-06-30T…Z",
  "counts": { "planned": 18, "built": 15, "routed_unbuilt": 2, "skipped": 1, "flagged": 3 },
  "built": { "contacts": ["list", "get", "create"], "accounts": ["list", "get"] },
  "unbuilt_routed": [
    { "cell": "deals.update", "proxy": "opportunities.update", "confidence": "high", "reason": "no verifiable sample", "resolve": "re-run with --account or --source-url" },
    { "cell": "people.list", "proxy": "people.search", "confidence": "high",
      "routes": [                          // a conditional routing: every route, `proxy` is the first
        { "proxy": "people.search", "confidence": "high", "when": "$exists(rawQuery.q)" },
        { "proxy": "people.list", "confidence": "medium" }
      ],
      "reason": "no verifiable sample", "resolve": "re-run with --account or --source-url" }
  ],
  "skipped": [
    { "cell": "notes.delete", "reason": "no proxy endpoint serves this method" }
  ],
  "warnings": [
    { "cell": "contacts.create", "warnings": [
      { "kind": "custom_fields", "message": "custom fields hardcoded instead of collected dynamically", "resolve": "…" }
    ] }
  ],
  "notes": ["generic /search endpoint fanned out to 3 resources without a discriminator"]
}
```

`build_summary` lives inside this file and is always informational. A separate sidecar report (`<file>.report.json`, mirrored as `<file>.report.md` for people -- e.g. `acme.crm.mappings.report.json`) carries the per-cell audit trail the build loop used to decide what to ask about: route, sample source, checks, assumptions, any open question, and a `confidence` rating. `report_path` in `unified-mappings build -o json`'s output names it. See [truto-integrations-build: Questions, confidence and the agent loop](../../truto-integrations-build/SKILL.md#questions-confidence-and-the-agent-loop) for how confidence and questions work; the mapping report's cell records use the same confidence rule and questions, with a cell's route and sample in place of a method's doc section and example.

### `status` vs `outcome`

- **`status`** is the verdict: `complete` (every routed cell was built, and
  apply skips none of them), `partial` (the build finished but left recorded
  gaps: routed cells it could not build, usually for want of a verifiable
  sample, listed in `unbuilt_routed`; or built cells apply skips,
  `counts.waiting` for those an open question holds until it is answered and
  `counts.blocked` for those a failed local check holds until it passes;
  `status_reason` names each; still a successful run), `incomplete` (cut short
  before every cell was attempted; re-running may build more; it wins over
  `partial`).
- **`counts`**: `planned`, `built`, `routed_unbuilt`, `skipped`, `flagged`
  (built cells with a review warning), and, only when non-zero, `waiting`
  (built cells an open question holds) and `blocked` (built cells a failed
  local check holds).
- **`outcome`** is the diagnostic for *how the loop ended*: `finalized`,
  `stalled_no_progress`, `budget_exceeded`, `gave_up`, `structured`,
  `resumed_no_op`.

### `skipped` vs `unbuilt_routed`

- **`skipped`** — acceptable gaps: the router found **no** proxy endpoint serving
  that unified method. Nothing to fix.
- **`unbuilt_routed`** — a proxy endpoint *was* matched but the cell could not be
  built (usually no verifiable sample). Each carries the route's `confidence`, a
  `reason` and often a `resolve` (for example "re-run with `--account`"). A cell the
  build routed conditionally (more than one proxy method, each with a `when`
  guard) also carries `routes`: every route as `{ proxy, confidence, when }`,
  `proxy` being the first; it is omitted for a single route. A `--continue`
  rebuilds such a cell on that route (on all of `routes`, each with its guard,
  for a conditional one, as a fresh build would), and its summary keeps the
  gaps of the cells it did not rebuild.

### `warnings` and warning kinds

Every per-cell review flag lives here (cells on disk carry none of their own),
grouped by cell. Each warning has a `kind` for triage, a human `message`,
optional `alternatives`, and an optional `resolve`:

| `kind` | Flags |
|--------|-------|
| `routing` | Unsure which proxy serves this unified resource/method |
| `discriminator` | A shared proxy endpoint fanned out without a `when` guard |
| `transport` | Proxy verb / `add_query_to_body` mismatch |
| `method` | Method-shape concern |
| `custom_fields` | Custom fields hardcoded instead of collected dynamically |
| `guard` | Multi-key output guarded by a single key's existence |
| `fallback` | Request/query mapping falls back to `undefined`, not the parent |
| `field_drop` | A field was dropped during schema repair |
| `consistency` | Cross-method drift (same field mapped differently) |
| `id_type` | id coerced to the wrong type (string vs uuid vs number) |
| `completeness` | Sample/route looked thin (empty body, undocumented endpoint) |
| `unverified` | Mapping could not be verified against a real sample |
| `general` | Uncategorized |

`counts.flagged` is the number of **built** cells carrying at least one warning —
they were built with advisory findings; this does not say they were applied or live-tested.

## `refinements`

Append-only history of the post-build refinement loop. Each entry records the
`ts`, the verbatim `instruction` you typed, the `cells_changed`
(`resource.method`), and a one-line `summary`. Informational; `apply` ignores it.

## How `apply` consumes the file

Apply reconciles each authored cell against a trustworthy baseline and current live rows, validates the projected values and observes every write. `db_info` is build context, not authority to trust stale action/id/version hints. A deliberate skipped cell remains labelled. `build_summary` is informational, not proof that a later edited file passed checks.

The build saves a matching report and `<artifact>.committed` pair. `build --recheck <file>` optionally refreshes local evidence; apply rechecks automatically. Target changes use a separate copy; base rows and environment overrides retain separate baselines and inheritance. Dry run is offline and does not compare live state. Plans, explicit clash resolutions, partial results and marked-account tests follow [the artifact workflow](../../truto-cli/references/integration-workflow.md).
