# Lint and Audit

`truto integrations lint` runs the static auditor over an IntegrationFile. No LLM, no writes, no cost. This reference covers the audit sources an author meets most, their finding types, and how to act on them. Every finding names its rule in its `source` field; `lint -o json` shows it.

---

## Audit sources

The auditor runs many checks; the ones below are the ones an author meets most. Each finding carries a `source` field so you can filter by category.

### `presence_check`

Section-level "is this block present?" checks against the extracted config.

- **Severity:** `warn` for missing auth (credentials + authorization both absent), `info` for missing pagination / rate_limit / error_expression
- **Example:** "no `config.credentials` or `config.authorization` block — the runtime cannot authenticate calls without one of these"
- **Action:** Add the missing section. The build agent handles this during Phase A; if you see these after a build, something went wrong.

### `critic_method_config`

Per-method semantic violations from heuristic checks (no LLM involved at audit time). Catches things the runtime would reject or that indicate a misconfiguration.

- **Severity:** `error` for known-broken configs, `warn` for likely issues
- **Example:** "method has `method: POST` but path contains `{{id}}` -- POST endpoints typically don't take an ID in the path."
- **Action:** Fix the method block. Usually a path or HTTP-method mismatch.

### `description_quality`

Per-method quality assessment of each `description` documentation row. Only fires when the IntegrationFile includes `documentation` rows (i.e. file mode, not slug mode which doesn't fetch docs).

- **Severity:** `info` or `warn`
- **Example:** "description is too short (< 10 chars)" or "description repeats the method name verbatim."
- **Action:** Rewrite the description to be more informative. The docs phase generates these; re-run `--docs-only` to regenerate.

### `method_coverage`

Set-diff of methods present in the live integration vs. the extracted file. Only fires when a live integration exists (UPDATE mode; skipped on CREATE).

- **Severity:** `warn` for methods the live integration has but the extracted file dropped (potential regression), `info` for methods the extracted file has but the live doesn't (additions).
- **Action:** For dropped methods -- verify the removal is intentional: `apply` stops on a live method the file drops (exit 3, nothing written) until `--allow-method-removal` or the method is back in the file. For additions -- no action needed; they'll be created on apply.

### `pattern_match`

Catalog-driven loose shape comparison. Compares the extracted config's section-level shapes (pagination, rate_limit, headers, etc.) against documented common patterns from the pattern catalog (`SLUGS.md`).

- **Severity:** `info`
- **Example:** "pagination shape doesn't match any common_pattern in the catalog. Closest: cursor-based with `next_cursor` field."
- **Action:** Review whether the extracted shape is correct for this vendor's API. The finding is informational -- non-standard shapes aren't necessarily wrong.
- **When it skips:** When no `integrationConfigDir` is configured or no exemplars loaded. All other audit sources still run.

### `method_naming`

Naming convention checks for method names and path templates. These are the findings that **block `build_complete`** during the autonomous build phase.

Two categories of checks:

**Numbered suffix detection** -- flags methods like `list_2`, `update_3`, `create_2` that indicate the agent used a fallback name instead of the canonical Truto method name.

| Pattern | Likely fix |
|---------|-----------|
| `list_2` with GET ending in `{{id}}` or `{{...id}}` | Rename to `get` (single-record lookup, not a list) |
| `update_2` with PATCH alongside an existing `update` (PUT) | Rename to `partial_update` |
| `create_2` with POST and a `/search`-like path | Rename to `list` with `"method": "post"` and `"add_query_to_body": true` |
| Generic `<verb>_<n>` | Often indicates two endpoints on different paths were grouped under the same resource; consider splitting into separate resources or using a descriptive method name |

**Path template check** -- flags item-level methods (`get`, `update`, `partial_update`, `delete`) whose last path segment is a non-canonical ID placeholder like `{{query.attachment_id}}` instead of `{{id}}`.

- **Severity:** `warn`
- **Example:** `method "get" has a non-canonical id placeholder as its last path segment ("{{query.attachment_id}}"). The last segment must be {{id}}.`
- **Action:** Rewrite the path to end in `{{id}}`. Parent/scoping parameters still use `{{query.<name>}}`, but the record's own identifier is always `{{id}}`.

### `credential_check`

A credential the connecting user types in (`api_key`, `basic`) that nothing checks at connect: no `request` step in `post_install` or `validation` fails on an HTTP error, so a wrong key still shows "Connection successful". A `throw_error: "process"` request counts when a later transform raises on its result with `$error(…)`. A request to a `no_auth` method (one that sends no Authorization header) counts only when it carries a typed-in credential itself (a password field, or a field the authorization block reads), as a login or token exchange does; a connection parameter such as `{{subdomain}}` in its path does not count.

- **Severity:** `warn` (lint exits 1 on it). A build stops on it with a `credential_check_missing` question that holds `config.actions`.
- **Action:** Add a `request` step at the end of `actions.post_install` (a `validation` action's `request` step counts too) that calls the cheapest read any valid key can make (the current user or account, else a list of one item). If the docs have no such read, answer the build's question `none`.

### `placeholder_supply` and `response_path`

`placeholder_supply`: a `{{value}}` that nothing supplies (no credential field, no action writing it to context, not caller input), in the integration's authorization, base_url, headers or query, or in a method's path, pagination_path, base_url, headers, query or authorization. `response_path`: a list with no `response_path` whose documented response is an envelope with the rows under one key; the runtime then returns the wrapper as one record.

- **Severity:** `warn`, except `placeholder_supply` on an OAuth token read in authorization (it is stored at `oauth.token.*`), which is `error`. A build stops on each `warn` with a question for the methods involved, but not on a value used only in a `query` (optional input).
- **Action:** Supply the value (a credential field, an action, or `{{query.<name>}}`), or set `response_path` to the key the rows sit under.

### `method_path`

A method path that cannot be called as written: a placeholder path (`/__deleted__`), a missing `path`, a `base_url` path the method's path replaces, or a path parameter written the way docs write it (`{id}`, `:id`, `<id>`, `<int:id>`, `[id]`, `[...slug]`, the same percent-encoded such as `%7Bid%7D` or `%5Bid%5D`, a shell variable such as `$ACCOUNT_ID`, or a name in braces in the query string such as `?user={user_id}`), which the runtime sends literally. A lower-case `$value` or `$count` (OData) and a literal `$Task` are not flagged.

- **Severity:** `error`.
- **Action:** Use `{{id}}` for the record id of get, update and delete, or `{{query.<name>}}` for any other value; put the base path at the start of every method path.

### `docs_completeness`

Fires once for the whole file when no method has a description (zero MCP tools), and once per method for a documentation row the method lacks: a `response_schema` for a described method, a `body_schema` for a method that declares a JSON `body_format`.

- **Severity:** `warn` -- deliberately not an `error`. The integration still works over the proxy/unified APIs without it; it just has nothing to show in the MCP tool list or the capabilities API.
- **Example:** "none of the 12 method(s) has a description (no `description` documentation row and no inline `description`), so the integration exposes zero MCP tools..."
- **Action:** `truto integrations build <docs-url> --docs-only <slug>` to generate description rows, then `truto integrations apply <slug>.docs.integration.json --docs-only`. See [Known Mistakes](known-mistakes.md) for the full pattern and which betas have hit it.

### Agent-readiness rules (CLI 1.0.54 and later)

What an agent needs from each method to call it as a tool. Each finding has a stable `rule` id and, for a schema property, a `path`: compare findings by rule, resource, method and path, never by message.

| `rule` | Severity | Fires on |
|---|---|---|
| `no_description` | `warn` | A method with no description (no row and no inline `description`). It is not offered as an MCP tool. |
| `short_description` | `warn` | A description under 25 characters after trimming, such as "List deals". |
| `write_without_body_schema` | `warn` | A POST, PUT or PATCH with no `body_schema`. Not when `add_query_to_body` is set (the query is the body). A write that takes no body says so with an empty `body_schema`, `{"type": "object"}`. In the shared view of an integration you do not own, a write whose only input is a `query_schema` is `info`, because that view hides `add_query_to_body`. |
| `untyped_property` | `warn` | A property in a query, body or response schema with no `type`, `$ref`, `enum`, `const` or combinator. `path` names it, for example `body_schema.contact.email`. |

One gap gives one finding: when `docs_completeness` already names a missing description or body schema for a method, or the zero-tools finding covers every method, these rules add nothing for it. A method with no description gets only `no_description`.

- **Action:** write or regenerate the description and schema rows (`truto integrations build <docs-url> --docs-only <slug>`, or edit the rows in the file), then lint again. These are warnings: an integration that linted clean before 1.0.54 can now exit 1, and the build's `confidence: high` needs them gone.

---

## Severity levels

| Level | Meaning | Default exit behavior |
|-------|---------|----------------------|
| `error` | Known-broken; the runtime would reject this | Exit 1 (always) |
| `warn` | Likely issue; should be reviewed | Exit 1 (unless `--ignore-warnings`) |
| `info` | Informational; nothing is broken | Never blocks exit |

---

## Exit codes

| Code | Meaning |
|------|---------|
| 0 | No findings worse than the threshold (info-only, or all warnings ignored) |
| 1 | Blocking findings present |
| 2 | Input error (file unreadable, slug not found, parse failure, directory passed instead of file, unknown option) |

### `--ignore-warnings`

Lowers the exit-1 bar to `error`-level only. Without this flag, any `warn`-level finding (including `method_naming`) returns exit 1.

### `--ignore-info`

Suppresses `info`-level findings from the human-readable table output. Machine-readable formats (`-o json`, `-o yaml`, `-o ndjson`, `-o csv`) always include every finding regardless of this flag.

---

## Structured output

```bash
# JSON -- full findings + summary envelope
truto integrations lint acme.integration.json -o json

# NDJSON -- same envelope as JSON, one line
truto integrations lint acme.integration.json -o ndjson

# YAML -- same envelope as JSON
truto integrations lint acme.integration.json -o yaml

# CSV -- flat rows with stable column order
truto integrations lint acme.integration.json -o csv
```

JSON/YAML output shape:

```json
{
  "source": "acme.integration.json",
  "mode": "file",
  "findings": [ ... ],
  "summary": {
    "total": 5,
    "error": 0,
    "warn": 3,
    "info": 2
  }
}
```

CSV column order: `severity`, `section`, `source`, `resource`, `method`, `message`.

---

## Input modes

### File mode

```bash
truto integrations lint ./acme.integration.json
```

Offline except two reads: the category list, which falls back to the built-in list, and, for a file with an `id`, that integration's live documentation rows for the orphan-row check (skipped with a notice when the read fails). Loads the file, parses via the IntegrationFile schema, runs all audit sources. If `--integration-config-dir` or the profile's `integrationConfigDir` points at a corpus, `pattern_match` fires; otherwise it silently skips.

### Slug mode

```bash
truto integrations lint acme
```

Fetches the live integration's `config` from the platform, wraps it in a synthetic IntegrationFile, and audits that. It also reads every live documentation row, for the description, tool-name, file-upload, orphan-row and agent-readiness checks; `description_quality` still produces no findings in slug mode. A shared integration your team can read but does not own is found by name too (CLI 1.0.54 and later), and its shared view hides some request settings, as the agent-readiness table says.

The CLI distinguishes file vs. slug by checking whether the argument resolves to an existing file on disk (via `stat`). Directories are rejected with a clear error.

---

## Integration with the build loop

During Phase A, the agent calls `validate_integration` (which runs the same `auditIntegration` function) to check its work. The `BUILD_DONE_CHECKLIST` in the system prompt requires:

- `validate_integration` returns 0 errors.
- All `source: "method_naming"` findings are resolved.

This means `method_naming` warnings effectively block the autonomous build from completing. The agent must fix numbered suffixes and non-canonical path templates before it can signal `build_complete`.

---

## `--integration-config-dir`

Resolution order (same as `truto integrations build`):

1. `--integration-config-dir <path>` flag
2. `$TRUTO_INTEGRATION_CONFIG_DIR` environment variable
3. The `integrationConfigDir` of the profile `-p` names, else the active one's (`~/.truto/config.json`)
4. Walk-up resolution (searches parent directories for an integration config directory)
5. Bundled corpus subset (fallback)

When no exemplars resolve, `pattern_match` silently skips. Every other audit source still runs.
