---
name: truto-integrations-build
description: >-
  Build, scaffold or author a new Truto integration from vendor API docs
  (OpenAPI, Postman, Mintlify, GraphQL or any doc site) with `truto integrations
  build`, then lint, apply and publish it. Use when an app is missing from
  Truto's 1,500+ integrations, or the user mentions `integrations build`,
  `integrations apply`, `integrations lint`, `--continue`, `--recheck`, an
  IntegrationFile, or converting vendor API docs into an integration. Free on
  every plan.
whenToUse: An app the customer needs is not in Truto's catalog, or an integration definition needs new methods, fixes or docs. Not for debugging live accounts, calling an integration, or building unified mappings.
---

# Truto Integrations Build

Truto is integration infrastructure that connects SaaS products and AI agents to any app. It has 1,500+ integrations. When an app is not in the catalog, this skill builds it from the app's API docs with the Truto CLI and your coding agent. `truto integrations build` is free on every plan (Free included). The alternative is to ask Truto to build it (48 hours).

The `build` command runs an LLM loop. It finds endpoints, writes the config, and saves one JSON artifact: the **IntegrationFile**. You lint it, then apply it to the team.

## When to use this skill

| Situation | Do this |
|-----------|---------|
| App not in the catalog (`truto integrations list --name <app> -o yaml` finds nothing) | Build it here |
| Integration exists but lacks a method, or a method is wrong | One method, no LLM: `truto integrations add-method`. More: build with the existing slug (see [Iterating](#iterating-on-an-existing-integration)) or `--refine` |
| Apply refused with `400 plan_count_limit` (`limit_key: max_custom_integrations`) | The plan's cap on your own integrations. Delete one you no longer use, or email support@truto.one. See [Plans and Billing](../truto/references/plans-and-billing.md#limit-errors) |
| Integration exists, one endpoint is missing and you only need to call it once | Use the Proxy or Custom API with the live account (see [truto-cli](../truto-cli/SKILL.md)); no build needed |
| Method docs or schemas are weak | `--docs-only` |
| Live account returns errors or wrong data | Not this skill: debug with [truto-cli](../truto-cli/SKILL.md) |
| Map the integration to a unified model (crm, ats, hris) | Use [truto-unified-mappings](../truto-unified-mappings/SKILL.md) after this build |

This skill covers **build -> optional edit -> apply -> eligible read verification**. Fresh checks and reports are automatic; lint and recheck are optional inspection tools. It does NOT cover:

- The `integration.config` field-by-field schema -- see [authoring-integrations.md](../truto/references/authoring-integrations.md) in the `truto` skill.
- General CLI auth, profiles, data-plane commands -- see the [truto-cli](../truto-cli/SKILL.md) skill.
- Per-environment overrides -- see [customizing-integrations.md](../truto/references/customizing-integrations.md).
- JSONata in config expressions -- see the [truto-jsonata](../truto-jsonata/SKILL.md) skill.

## Plan, cost and limits

Plan facts live in [plans-and-billing.md](../truto/references/plans-and-billing.md). What matters here:

| Item | Rule |
|------|------|
| Build, lint, apply, recheck | Free on every plan. Truto does not charge for them. |
| LLM and crawl cost | You pay your own Anthropic, Fireworks and Firecrawl keys. Cap it with `--max-pages`, `--no-companion-docs`, `--source-tier openapi-only` (see [Troubleshooting and cost control](#troubleshooting-and-cost-control)). |
| New integration visibility | Private (`sharing: deny`) and beta. It is usable by your team only until you publish. |
| Test-account read checks | Each request Truto sends to the app that gets a 2xx is one API call on your plan (25,000 a month free on Free). Do not loop a failing call: fix the cause first. The per-account limit is 50 requests / 10 s. |
| Connecting a test account | Free. A connection counts toward the Free limit of 25 active connections. |
| Management calls (apply, get, update) | They use your API token: 100 requests / 1 s and 500 / 10 s per token. On 429 wait `Retry-After`, then retry. |
| Pro-only features | Custom unified models, datastores, log streaming, SSO, your own key store, a custom OAuth callback domain: `402 add_on_required` without Pro (after the 30-day trial). Building and using a proxy integration needs none of them. |

Plan-limit errors you can meet while verifying with a live account:

| Error | Action |
|-------|--------|
| 429 `free_plan_call_limit` | Free's 25,000 monthly calls are used. Skip live verification, or ask the person to add a card (dashboard Settings > Billing), or wait for `resets_at`. |
| 402 `free_plan_connection_limit` | Over 25 active connections on Free after a 7-day grace, or 25 already on a team that isn't verified. Delete an unused connection, or add a card. |
| 429 `truto_app_call_limit` | Truto's Google or QuickBooks app free calls are used. Add a card, or use the person's own OAuth app. |
| 429 without `truto_is_remote_error` | Truto's own limit. Wait `Retry-After`. |
| 429 with `truto_is_remote_error: true` | The app's own limit. Wait `Retry-After`; the integration's `rate_limit` config should detect it (see [Known Mistakes](references/known-mistakes.md)). |

---

## One-time setup

### 1. Install and authenticate the CLI

**Linux / macOS:**

```bash
curl -fsSL https://cli.truto.one/install.sh | bash
```

**Windows (PowerShell):**

```powershell
irm https://cli.truto.one/install.ps1 | iex
```

Get access in this order, and stop at the first that works:

1. `truto whoami -o json` -- already signed in? Use it. (`TRUTO_API_TOKEN` also works.)
2. `truto login -p <profile>` -- the person has an account; they approve in the browser. In an agent shell (no terminal), plain `truto login -p <profile>` prints the URL and waits; `--no-browser` needs a terminal.
3. No account yet: the person runs `truto signup` (free, work email, no card). An agent cannot finish the sign-up captcha. Agent registration by email is in https://truto.one/auth.md.
4. CI or no browser: `truto login --token <your-api-token>` (Windows: `truto login --token $env:TRUTO_API_TOKEN`).

Apply writes to the team the token belongs to, in one environment. Check `truto whoami -o json` for the team first.

### 2. Store API keys and config directory in your profile

```bash
truto profiles set-key anthropic                # interactive, masked (default LLM provider)
truto profiles set-key fireworks                # interactive, masked (optional LLM provider)
truto profiles set-key firecrawl sk-...         # non-interactive (web crawl + Fireworks web tools)
truto profiles set integrationConfigDir /path/to/integration-configs
```

| Key | Purpose | Without it |
|-----|---------|------------|
| `anthropicApiKey` | Powers the agentic build loop when `--llm-provider anthropic` (the default) | Build cannot start under the Anthropic provider |
| `fireworksApiKey` | Powers the agentic build loop when `--llm-provider fireworks`; also used by `--embedding-provider fireworks` | Required only if you pick the Fireworks provider |
| `firecrawlApiKey` | Crawls generic doc sites into clean markdown; also backs `web_search` / `web_fetch` when running on Fireworks | Falls back to `llms-full.txt` / `.md` trick / Turndown (lower tiers); Fireworks builds lose `web_search` / `web_fetch` |
| `integrationConfigDir` | Directory of existing `<slug>.json` configs for pattern matching | `pattern_match` audit findings skip; other audit sources still run |

Each key's resolution order: `--flag` > environment variable (`$ANTHROPIC_API_KEY`, `$FIREWORKS_API_KEY`, `$FIRECRAWL_API_KEY`, etc.) > the profile `-p` names, else the active one (`~/.truto/config.json`) > interactive prompt (Anthropic and Fireworks always; Firecrawl when crawling is needed), only in a terminal with `CI` unset and never under `-o json`, which offers to save the key to that profile. A `-p` naming no profile stops the build before any prompt; nothing is saved.

> Hybrid search (BM25 + cosine) is powered by a local ONNX model (`all-MiniLM-L6-v2`) downloaded automatically on first use (~35 MB). No external API key is required. To use Fireworks-hosted `qwen3-embedding-8b` embeddings instead, pass `--embedding-provider fireworks` (requires `FIREWORKS_API_KEY`).

---

## The workflow

Build, optionally edit the artifact, prepare, then apply the prepared plan once the human approves it. Apply has no `--yes`: a plain `apply <file>` writes at once, so always `--prepare` first.

```bash
# 1. Build — generates <slug>.integration.json from API docs
truto integrations build https://api.acme.com/openapi.json acme

# Optionally edit acme.integration.json
# 2. Prepare — checks the projected config and doc rows, writes nothing to Truto, saves a plan
truto integrations apply acme.integration.json --prepare

# 3. On the human's approval of the plan: write exactly that plan
truto integrations apply acme.integration.json --plan acme.integration.json.plan.json --expect-digest <digest>
```

This is the happy path. When the build stops on an open question instead, see [Questions, confidence and the agent loop](#questions-confidence-and-the-agent-loop) below.

### Build

The `build` command accepts one or more source URLs (OpenAPI spec, Postman collection, Mintlify/Readme docs, GraphQL endpoint, or a generic doc page) and an optional integration slug. It auto-selects the highest-fidelity source (openapi > postman > graphql > docs). A source URL carrying user info or a query string is refused outright (exit 2), before anything is fetched -- download the gated page to a local file and build from that path instead.

By default the build runs on **Anthropic Claude** (tiered: Opus for the agent loop, Sonnet for extraction/docs, Haiku for classification). To run on **Fireworks AI** instead, pass `--llm-provider fireworks` and pick a workhorse model with `--llm-model` (see [LLM providers](#llm-providers) below).

```bash
# Multiple sources — the CLI picks the best one as primary
truto integrations build \
  https://docs.crisp.chat/guides/rest-api/ \
  https://docs.crisp.chat/static/data/collections/rest-api-v1.postman \
  crisp

# Local OpenAPI/Postman file as source
truto integrations build ./vendor-openapi.json acme

# Skip the interactive instructions prompt (useful for scripting)
truto integrations build https://api.acme.com/openapi.json --instructions "all endpoints follow /id patterns"

# Write to a specific output path
truto integrations build https://api.acme.com/openapi.json acme --out ./configs/acme.integration.json
```

#### Build phases

The build runs in three phases. See [references/orchestrator-phases.md](references/orchestrator-phases.md) for full details.

**Phase A -- autonomous build.** The agent reads the source index, inspects the pattern catalog, and builds the entire IntegrationFile autonomously. It emits cascade patches (multi-section updates) that are applied silently. Phase A ends when the agent signals `build_complete` or the turn budget is exhausted.

The agent's tools:

| Group | Tools |
|-------|-------|
| Corpus (read existing integrations) | `list_integrations`, `find_examples`, `read_integration_summary`, `read_integration_section`, `read_integration_resource`, `read_integration_method` |
| Source (query the discovered API docs) | `read_source_overview`, `read_source_resource`, `read_source_method`, `search_source`, `list_source_pages`, `read_source_page` |
| In-progress | `read_current` |
| Reference docs | `list_patterns`, `read_pattern` |
| Validation | `validate_integration` |
| Stop and ask | `ask_question` — stops one or more methods (or shared config, named as `config.<key>`) on something only the docs or the user can settle, after searching once (one web search, up to two page fetches). See [Questions, confidence and the agent loop](#questions-confidence-and-the-agent-loop) below |
| Web | `web_search`, `web_fetch` — Anthropic **server-side** under `--llm-provider anthropic` (default); **client-side via Firecrawl** under `--llm-provider fireworks` (requires `FIRECRAWL_API_KEY`) |

**Phase B -- interactive refinement.** After Phase A, the CLI opens your editor on the working JSON and enters a refinement loop. You type a free-text instruction; the agent proposes patches; you accept, reject, or refine further. Press Enter with no input to finish.

Special commands during Phase B:

| Command | Effect |
|---------|--------|
| `:edit` | Opens the working file in your editor (`$VISUAL` / `$EDITOR` / `--editor` flag) for manual editing |
| *(empty input)* | Exits Phase B and proceeds to the docs phase |

After Phase B, the docs phase generates per-method descriptions and schemas. All finalization precedes checks of the exact saved candidate; a matching report and committed pair are automatic. Semantic corrections share a two-round allowance for the entire authorized run. Partial scope, blocked methods and unrun checks remain explicit.

### Questions, confidence and the agent loop

Every build ends with a short summary -- on stderr in a terminal, and ONCE as a single JSON document on stdout with `-o json` (nothing else prompts: no instructions prompt, no provider/key picker, no editor; Phase B runs only if you scripted it with `--refine` / `--refinements-file` / `--auto-accept-patches`, and with no terminal a scripted Phase B accepts each patch as `--auto-accept-patches` would). It names the status, counts, open questions, blocked and low-confidence methods, and the next command:

```json
{
  "status": "waiting",
  "exit": 3,
  "counts": { "methods": 42, "built": 39, "waiting": 2, "blocked": 1, "excluded": 0, "high": 30, "medium": 8, "low": 4 },
  "gaps": ["2 methods wait for an answer (1 open question)"],
  "questions": [{ "id": "q1", "text": "…", "suggestion": "…", "methods": ["invoices.get", "payments.list"] }],
  "blocked": [{ "method": "files.upload", "reason": "audit:file_input — …" }],
  "low_confidence": [{ "method": "invoices.get", "reasons": ["open question q1", "not tested live"] }],
  "out_path": "/abs/acme.integration.json",
  "report_path": "/abs/acme.integration.report.json",
  "next": "truto integrations build --continue acme.integration.json --answer q1=\"…\""
}
```

`status` is `complete`, `incomplete` (smaller gaps only, e.g. a missing doc row -- still exits 0), `waiting` (methods, or the shared config, wait on an answer), `blocked`, or `failed`. Exit codes (`--fail-on` picks what counts as failed; default `blocking`): **0** complete or incomplete with only smaller gaps, **3** finished but something still waits or is blocked, **1** failed. A run that stops before its summary prints `{ "status": "failed", "exit": …, "error": "…" }`, and that `exit` is not always 1: 2 for some usage errors (a deprecated flag), 3 for a `--continue` answer refused as a credential (nothing written), so key on `exit`, not `status`. `--fail-on none` never exits 3 once the build has run (still 1 on a thrown error or an unsaved report); `errors` / `incomplete` widen what counts as failed. A runner that treats any non-zero exit as a failed job reads a build that waits for answers as failed: pass `--fail-on none` and read `status` from the summary, or treat 3 as waiting.

**The loop an agent runs:**

1. `truto integrations build <source> acme -o json`.
2. Read the JSON summary. `complete`/`incomplete` -> go straight to lint. Otherwise there are open `questions` and/or `blocked`/`low_confidence` methods to look at first.
3. Ask the human each open question in chat, in plain words, with its `suggestion`. **Never put a credential (a key, token, password) in an answer** -- it's refused outright, nothing runs, exit 3. Say where the value actually comes from (a credential field, a setup step) instead.
4. `truto integrations build --continue acme.integration.json --answer q1="…" --answer q2="…"` (repeatable; or `--answers <file>`, a JSON object or one `q1=…` per line, `-` for stdin). Never paste a credential: a credential-looking answer is refused (exit 3) and the refusal names character positions, not text; the check reads through encodings, quotes escaped in a JSON string and a token padded with `=` after any `Authorization` scheme, while a placeholder, a field name, a masked example (`re_xxxxxxxxx`) or a type name after a weaker credential name (`auth: OAuth2ClientCredentials`) passes. Only the methods still waiting on the answered questions are rebuilt, as a new run that spends no repair round; the integration's own fields (`name`, `id`, `category`, `sharing`, `is_beta`) stay as committed, and every other method stays byte-identical -- if the model touches one anyway, the CLI puts it back, and a method it adds is dropped, except a waiting method renamed or moved to another resource with the same verb and path, and, after a shared-config answer, a method that a new or changed step of an action the runtime runs (`post_install`, `validation`, `post_connect_user_form`, or a `type: "scheduled"` one) calls (the read a credential-check answer adds to `post_install`). A run that would lose a waiting method (removed while the model added one the CLI drops, as a changed verb or path does) is refused with exit 1 and writes nothing; answer again. A removal the rebuild lists in the file's `excluded_operations` stands. A removed method no longer counts as built: the report lists it under `operations.missing` (`excluded` when `excluded_operations` lists it), so without that entry the verdict is incomplete. A method a gate held (`gate:` in `_build.known_skips`) stays held when the answer rebuilds, renames or moves it; only a hand edit releases it. With `-o json`, `continued` lists what was rebuilt, renamed, removed, put back and dropped. If the rebuild turns up a new gap, that's a new question (it can only hold what was being rebuilt or shared config, never another method); the one you just answered is not asked again, unless its gap needs a change to the file (an unsupplied `{{value}}`, a list wrapper with no `response_path`, a file in a JSON body, or a list no example shows answered anything but a plain yes) and the rebuild left it there -- then it waits on a new question.
5. `truto integrations lint acme.integration.json`. It exits 1 on warnings as well as errors; review the warnings, but only an ERROR blocks apply (`--ignore-warnings` makes lint fail on ERRORs only).
6. `truto integrations apply acme.integration.json --prepare`. Show the human the plan.
7. On their approval only: `truto integrations apply acme.integration.json --plan acme.integration.json.plan.json --expect-digest <digest>`.
8. Publish only when the human asks. `truto integrations apply` creates a new integration private (`sharing: deny`) and in beta (`is_beta: true`). Read its current version after the apply, then send it:
   `truto integrations get <id> --select version -o json`, then
   `truto integrations update <id> -b '{"sharing":"allow","is_beta":false}' --publish --lock-version <version>`.
   For what a `Version mismatch`, 403 or 404 means there, see [Updating an integration](../truto-cli/SKILL.md#updating-an-integration-version-publishing) in the truto-cli skill. None of them is a server fault by itself.

`--continue` takes only the file -- no source URL, slug, `--out`, `--docs-only`, `--only-missing`, `--refine`, `--instructions` or `--spec`. In a real terminal (no `-o json`), the build asks each open question itself at the end instead of exiting -- press Enter to skip one (it stays open). Answers are saved in the report with who gave them and when; a later build or `--continue` of the same file reuses them and asks again only about a gap that still needs a change to the file.

**Confidence** is information only -- it never blocks apply or publishing. Each method in the report (`acme.integration.report.json`, and `acme.integration.report.md` for people) carries a `confidence.level` (`high`/`medium`/`low`) and `confidence.reasons`. A method is `low` with no doc section, an ERROR or stop finding, a failed read test, or an open question. `high` needs its own doc section, a response example, clean lint (no warning either, so from CLI 1.0.54 also none of the agent-readiness warnings: a description of 25 characters or more, a body schema on a write, a type on every schema property), a spec match or a passed read test, and at most one assumption. The model's own rating can move a method one step toward its own level, except that an ERROR, a stop finding, a failed read test or an open question keeps it `low` whatever the model thinks. Use the summary's `low_confidence` list to point the human's review at those methods and their `assumptions` first -- not as something that has to clear before moving on.

**Follow-ups.** Give `--instructions "<text>"` up front to skip the interactive instructions prompt. Afterwards, there's no feedback command -- either edit `acme.integration.json` by hand and run `truto integrations build --recheck acme.integration.json` (offline: no LLM, no discovery, just refreshed checks and report, plus the `_build` marker when its known skips change; a method you fixed by hand no longer waits on its question, a CLI question other than a missing doc section is released once its gap is fixed elsewhere (a credential field for its `{{value}}`; a list question only once no list check fires on the method; `apply` never does this, so run the recheck), and a question left holding nothing is no longer asked or offered; `--continue` refuses an answer to it, exit 1), or make the model change something with `truto integrations build <source> acme --refine "rename list_2 in contacts to get"` (repeatable; `--refinements-file <path>` for many at once, one per line; `--auto-accept-patches` to skip the accept/skip/chat prompt for a headless run).

Cross-check new or edited methods against [Known Mistakes](references/known-mistakes.md) -- especially anything the summary doesn't flag.

### Lint

Run the static auditor over an IntegrationFile -- no LLM, no writes, no cost.

```bash
# Lint a local file
truto integrations lint acme.integration.json

# Lint a live integration by slug (fetches config from platform)
truto integrations lint acme

# Machine-readable output
truto integrations lint acme.integration.json -o json
truto integrations lint acme.integration.json -o csv
```

Exit codes:

| Code | Meaning |
|------|---------|
| 0 | No blocking findings |
| 1 | Blocking findings present (warn+ by default, error-only with `--ignore-warnings`) |
| 2 | Input error (file unreadable, slug not found, parse failure) |

Key flags:

| Flag | Effect |
|------|--------|
| `--ignore-warnings` | Only exit 1 on `error`-level findings; warnings become non-blocking |
| `--ignore-info` | Suppress `info`-level findings from human-readable output (machine formats always include them) |
| `--integration-config-dir <path>` | Point the `pattern_match` source at a config corpus |

No `$eval` in any expression. Read JSON with `$jsonParse`, and stop with `<field> must be valid JSON.` when it gives `null` (see the `truto-jsonata` skill). In an error expression, answer an error that is not valid JSON with the provider's status and a fixed text, such as "the answer is not valid JSON". Don't put the unreadable text in the message: the caller finds it in `raw_response`.

See [references/lint-and-audit.md](references/lint-and-audit.md) for the main audit sources. Every finding names its rule in `source` (`lint -o json`).

### Apply

```bash
truto integrations apply acme.integration.json --prepare  # plan; no platform writes
truto integrations apply acme.integration.json --plan acme.integration.json.plan.json --expect-digest <digest>
truto integrations apply acme.integration.json --dry-run  # optional offline preview
truto integrations build --recheck acme.integration.json # optional report refresh
```

Apply rechecks edited artifacts, reconciles against committed/live state, preserves concurrent edits and observes every write. Eligible methods can land while skipped/held items remain pending. A method doc-input change can regenerate unedited documentation from its recorded source using configured model access (`--no-docs-refresh` turns this off: no model call or source fetch, and each such method keeps its rows, with a note); doc rows edited or deleted by hand (applied or not) and rows whose generation fails are retained, never regenerated or re-added.

Apply has no prompt and no `--yes`: a plain `apply <file>` writes live at once. An agent runs `--prepare [--plan-out <path>]`, shows the human the plan, and on their approval runs `--plan <path> --expect-digest <digest>`, which writes exactly that plan. Resolve a reported clash with `--resolve '<item>=mine|theirs'`; use `--docs-only` for documentation, and deliberate removal flags only for the removals the run names (a live method the file drops stops the whole run before any write, exit 3, and is named in `blocked`).

Mark/select a test account with `truto profiles set test-account.<integration> <id>` or `--test-account <id>`. Only proven eligible reads run, with Truto-side token/reauth/webhook effects disclosed. Saved, applied, checked and tested remain distinct; missing evidence is not a pass. Exit codes: 0 complete, 2 partial, 3 blocked, 1 auth/unexpected error, 4 executed test failure on an otherwise complete run.

See [the shared artifact workflow](../truto-cli/references/integration-workflow.md) for exact plan, partial/recovery, secret prerequisites, two-round repair, verification and restore behavior.

---

## Reading the output file

The produced `<slug>.integration.json` is an **IntegrationFile** with these top-level fields:

| Field | Type | Purpose |
|-------|------|---------|
| `name` | string | Integration slug (e.g. `"acme"`) |
| `id` | string? | Present on UPDATE mode; the platform's integration UUID |
| `label` | string? | Human-readable label (e.g. `"Acme CRM"`) |
| `category` | string? | Integration category (e.g. `"crm"`, `"ticketing"`) |
| `config` | object | The `integration.config` payload -- credentials, authorization, resources, pagination, rate limiting, webhooks, actions |
| `documentation` | array? | Per-method doc rows (description, query_schema, body_schema, response_schema) + integration-wide rows (readme, oauth_*) |
| `audit_notes` | array? | Audit findings carried alongside the config for reference |

See [references/integration-file.md](references/integration-file.md) for the full shape and tips on hand-editing.

---

## Iterating on an existing integration

Pass an existing slug as a positional argument; the build loop pulls the live config, audits it against the source, and offers refinement:

```bash
truto integrations build https://api.acme.com/openapi.json acme
```

When `acme` already exists on the platform, the build resumes from the existing config rather than starting from scratch. Phase A is skipped when resuming from a working file that already has 3+ sections with meaningful content — the CLI goes straight to Phase B for refinement.

### Only missing methods (`--only-missing`)

On an existing integration slug, add API methods that appear in the source but are not yet on the live integration — without changing existing methods, auth, or pagination:

```bash
truto integrations build https://api.acme.com/openapi.json acme --only-missing
```

Incompatible with `--legacy-flow` and `--docs-only`. Phase B refinement is skipped in this mode.

---

## Docs-only mode

Regenerate only per-method documentation rows (descriptions, schemas) without re-running the full build:

```bash
# From a local file
truto integrations build https://api.acme.com/openapi.json --docs-only acme.integration.json

# From a live integration slug
truto integrations build https://api.acme.com/openapi.json --docs-only acme

# Only regenerate specific resources
truto integrations build https://api.acme.com/openapi.json --docs-only acme --resource contacts,deals
```

The source URL is still required. Config is preserved exactly (except a credential secret the read returned in plaintext, which is never written), and docs save separately as `<slug>.docs.integration.json` or `<input-stem>.docs.integration.json`; a failed method keeps its existing docs. Apply with `--docs-only`.

---

## LLM providers

The build loop supports two LLM providers, picked interactively when you omit `--llm-provider` on a TTY (defaults to `anthropic` in CI / non-TTY):

| Provider | Flag | Models | Web tools | Notes |
|----------|------|--------|-----------|-------|
| **Anthropic** (default) | `--llm-provider anthropic` | Tiered Claude (`claude-opus-4-6` agent, `claude-sonnet-4-6` extraction, `claude-haiku-4-5` classification) | Anthropic **server-side** `web_search` / `web_fetch` | Adaptive thinking, `cache_control` blocks, container metadata |
| **Fireworks AI** | `--llm-provider fireworks` | One shared **workhorse** model for agent + extraction, plus a separate cheap **classification** model | **Client-side** `web_search` / `web_fetch` via Firecrawl (requires `FIRECRAWL_API_KEY`) | No adaptive thinking, no Anthropic server tools, no `cache_control`; Fireworks prompt caching is automatic (CLI sends `x-session-affinity`) |

### Picking Fireworks

```bash
# Interactive — the CLI prompts for provider when --llm-provider is omitted on a TTY
truto integrations build https://docs.example.com acme

# Non-interactive — pin Fireworks and a workhorse model
export FIREWORKS_API_KEY=...
truto integrations build https://docs.example.com acme \
  --llm-provider fireworks \
  --llm-model minimax-m3
```

### Fireworks model presets

Fireworks uses a **shared workhorse model** for agent + extraction, plus a separate cheap **classification** model. Naming a workhorse — `--llm-model`, `--llm-agent-model` / `--llm-extraction-model` (the same shared model; not combined with `--llm-model`, and equal if both are given), or a pick at the interactive prompt — pins classification to it too. Override classification with `--llm-classification-model`. Without a model flag and without a TTY, the defaults below apply.

| Tier | Claude default | Fireworks default | Used for |
|------|----------------|-------------------|----------|
| Agent + extraction | Opus + Sonnet | `glm-5p3-flash` (one model for both) | Discovery agent, build loop, docs, schemas |
| Classification | `claude-haiku-4-5` | `deepseek-v4p1-flash` | Page classification, routing |

**Workhorse presets** (pick one for agent + extraction):

| Preset | Fireworks model | Notes |
|--------|-----------------|-------|
| `glm-5p3-flash` | `accounts/fireworks/models/glm-5p3-flash` | 1M context, efficient coding/agent (default) |
| `minimax-m3` | `accounts/fireworks/models/minimax-m3` | K2.7-class agent, 512k context |

`glm-5p2` was the default until Fireworks stopped serving it serverless; the name still works and now resolves to `glm-5p3-flash`. `kimi-k2p7`, `qwen3p7-plus`, `deepseek-v4-pro`, `kimi-k2p6` and `gpt-oss-20b` are no longer offered, because Fireworks does not serve them serverless; their names still resolve, so a run that pins one gets Fireworks' error instead of silently using another model: an agent or extraction model stops the build at agentic discovery's model check (or at its first model call where that check does not run, such as a local spec or `--legacy-discovery`), and a classification model only warns and falls back to the extraction model. A rejected model key, no credit or a quota error during agentic discovery stops the build (exit 1) instead of falling back to legacy discovery, which would crawl with Firecrawl and then fail on the same key.

**Classification preset:** `deepseek-v4p1-flash` (default; `deepseek-v4-flash` is an alias). Raw `accounts/.../models/...` IDs also work on any tier flag.

> **Don't mix `--anthropic-model` with `--llm-provider fireworks`** — the CLI hard-errors. With Fireworks, use `--llm-model` or the tier flags. With Anthropic, use `--anthropic-model`.

### Embedding provider

Hybrid source search (BM25 + cosine) defaults to a **local ONNX** model (`all-MiniLM-L6-v2`, ~35 MB, no API key). To use Fireworks-hosted embeddings instead:

```bash
truto integrations build https://docs.example.com acme \
  --embedding-provider fireworks \
  --embedding-model qwen3-embedding-8b
```

`--embedding-provider fireworks` requires `FIREWORKS_API_KEY`. Supported `--embedding-model` presets: `local-minilm`, `qwen3-embedding-8b` (and aliases `qwen3`, `best`). The default for `--embedding-provider fireworks` is `qwen3-embedding-8b`.

### Web tools and Firecrawl

`web_search` / `web_fetch` are always exposed to the agent, but the backend depends on the LLM provider:

| | Anthropic (default) | Fireworks |
|---|---------------------|-----------|
| `web_search` / `web_fetch` | Anthropic server tools | Firecrawl-backed **client-side** tools |
| Required keys | `ANTHROPIC_API_KEY` | `FIREWORKS_API_KEY` **and** `FIRECRAWL_API_KEY` |
| Per-run budgets (build / discovery) | 10 search / 20 fetch | 10 search / 20 fetch |
| OpenAPI spec hunt (`find_openapi_spec`) | 5 search / 5 fetch per invocation | 5 search / 5 fetch per invocation |

Without a Firecrawl key, **Fireworks builds still run** but cannot use `web_search` or `web_fetch`. Doc crawling via `map_doc_site` / `scrape_pages` also requires Firecrawl. Use `--no-firecrawl` only when you accept a docs-only path without live web tools.

### LLM response cache

The on-disk LLM cache (`~/.truto/cache/anthropic/<sha256>.json`, 7-day TTL) is keyed by model + system prompt + inputs and applies to **both** providers (Fireworks calls go through the same Anthropic-compatible adapter, so the cache path is shared despite the name). `--no-llm-cache` / `--refresh-llm-cache` work for both providers; switching models or providers invalidates automatically.

---

## Catalog awareness and audit checks

The static auditor runs several checks that shape the build output:

1. **Pattern match** (catalog-driven) -- reads existing integration configs (via `--integration-config-dir` or profile) and the pattern catalog (`SLUGS.md`) to compare the extracted config's shapes against documented common patterns for pagination, rate limiting, headers, etc. Surfaces `info`-level findings when the shape diverges. The more configs the agent can see, the better the audit. Point `integrationConfigDir` at the full corpus for best results.
2. **Method naming** (standalone) -- detects numbered suffixes (`list_2`, `update_3`) that indicate the agent used a fallback name instead of the canonical Truto method name. Surfaces `warn`-level findings that block `build_complete`.
3. **Path template checks** (standalone, part of `method_naming`) -- flags item-level methods (`get`, `update`, `partial_update`, `delete`) whose last path segment is `{{query.*_id}}` instead of the canonical `{{id}}`.

---

## Troubleshooting and cost control

These flags cut your own LLM and crawl spend. They do not change Truto billing.

| Flag | Effect |
|------|--------|
| `--no-firecrawl` | Skip Firecrawl entirely; use only higher-tier sources (`llms-full.txt`, `.md` trick, etc.). Also disables `web_search` / `web_fetch` under `--llm-provider fireworks` |
| `--no-embeddings` | Skip embedding the source index for this build (BM25-only search). Cached embeddings still survive for future runs |
| `--no-llm-cache` | Disable the on-disk LLM response cache (works for both Anthropic and Fireworks) |
| `--refresh-firecrawl-cache` | Force a fresh Firecrawl crawl (bypasses 24h TTL cache) |
| `--refresh-llm-cache` | Force fresh LLM responses (bypasses 7d TTL cache; still writes new responses back) |
| `--source-tier <tier>` | Pin the extraction tier instead of auto-detecting |
| `--max-pages <n>` | Cap doc pages walked (default 200) |
| `--legacy-flow` | Use the older section-by-section orchestrator (escape hatch) |
| `--embedding-provider <provider>` | `local` (default, MiniLM ONNX) or `fireworks` (Qwen3, requires `FIREWORKS_API_KEY`) |
| `--embedding-model <model>` | Embedding model preset (e.g. `local-minilm`, `qwen3-embedding-8b`) |

Cache locations: `~/.truto/cache/firecrawl/<sha256>.json` (24h TTL), `~/.truto/cache/anthropic/<sha256>.json` (7d TTL — shared by both LLM providers).

See [references/troubleshooting.md](references/troubleshooting.md) for source-tier selection, Firecrawl-tier gotchas, and debugging stuck builds.

---

## Key flags reference

| Flag | Default | Description |
|------|---------|-------------|
| `--llm-provider <provider>` | `anthropic` (CI / non-TTY) | `anthropic` (Claude) or `fireworks` (Fireworks AI). Prompts interactively when omitted on a TTY |
| `--anthropic-api-key <key>` | Profile / env / prompt | Anthropic API key (default provider) |
| `--anthropic-model <model>` | Tiered: `claude-opus-4-6` (agent), `claude-sonnet-4-6` (extraction), `claude-haiku-4-5` (classification) | Override Claude model for all tasks (Anthropic provider only) |
| `--fireworks-api-key <key>` | Profile / env / prompt | Fireworks API key (required for `--llm-provider fireworks`) |
| `--llm-model <model>` | `glm-5p3-flash` (Fireworks) | Pin one Fireworks model for agent, extraction and classification. Presets: `glm-5p3-flash` (the default), `minimax-m3`, or a raw `accounts/.../models/...` ID |
| `--llm-agent-model <model>` | same as `--llm-model` | Alternative to `--llm-model` (not combined with it); agent and extraction share one model |
| `--llm-extraction-model <model>` | same as `--llm-model` | Alternative to `--llm-model`; must equal `--llm-agent-model` if both are given |
| `--llm-classification-model <model>` | `deepseek-v4p1-flash` (Fireworks) | Fireworks classification-tier model. Preset: `deepseek-v4p1-flash` |
| `--embedding-provider <provider>` | `local` | `local` (MiniLM ONNX, no API key) or `fireworks` (Qwen3, requires `FIREWORKS_API_KEY`) |
| `--embedding-model <model>` | `local-minilm` (local), `qwen3-embedding-8b` (fireworks) | Embedding model preset |
| `--firecrawl-api-key <key>` | Profile / env / prompt | Firecrawl API key (web crawl + Fireworks web tools) |
| `--integration-config-dir <path>` | Profile / env / walk-up | Existing config corpus for pattern matching |
| `--out <file>` | `<slug>.integration.json` | Output file path |
| `--fail-on <level>` | `blocking` | What counts as a failed build (exit 1): `blocking` (new platform-schema error or a thrown error), `errors` (also any new final-audit ERROR), `incomplete` (also an incomplete verdict), `none` (exit 0 once the file is written, never 3) |
| `--recheck <file>` | -- | Offline: revalidate an edited file and refresh its report/`known_skips` without rebuilding (no LLM, no discovery). Exit 0 if clean, 3 if a method waits or is blocked (or the file holds a literal secret), 1 on error |
| `--continue <file>` | -- | Rebuild only the methods waiting on now-answered questions; every other method stays byte-identical. Takes `--answer`/`--answers` (in a terminal, with neither, it asks); takes no source or slug, and refuses flags that change what is built (`--out`, `--docs-only`, `--only-missing`, `--refine`, `--instructions`, `--spec`, …) |
| `--answer <id=text>` | -- | With `--continue`: one question's answer, e.g. `--answer q1="…"`. Repeatable |
| `--answers <file>` | -- | With `--continue`: answers from a file (`-` for stdin) -- a JSON object `{ "q1": "…" }` or one `q1=…` per line |
| `--instructions <text>` | Interactive prompt | Skip the instructions prompt |
| `--refine <text>` | Interactive prompt | Run one Phase B refinement turn non-interactively instead of prompting for it. Repeatable, in order. With no terminal its patches are accepted as `--auto-accept-patches` would |
| `--refinements-file <path>` | -- | Many `--refine` instructions, one per line (`#` comments and blank lines skipped); runs after any `--refine` flags |
| `--auto-accept-patches` | -- | Accept every Phase B patch without the accept/skip/chat prompt (headless runs) |
| `--editor <cmd>` | `$VISUAL` / `$EDITOR` / profile | Editor for `:edit` command |
| `--no-editor` | -- | Don't spawn an editor |
| `--source-tier <tier>` | `auto` | Pin extraction tier |
| `--legacy-discovery` | agentic (default) | Force legacy deterministic discovery instead of the agentic loop |
| `--allow-partial-coverage` | -- | Turn off agentic discovery's thin-coverage guards for a deliberate partial re-discovery. Without it an UPDATE finding under half the live resources stops (a `--docs-only` run falls back to legacy discovery instead), and a thin CREATE falls back to legacy discovery (recorded incomplete) |
| `--no-spec-web-search` | -- | Skip web search when hunting for an OpenAPI spec URL |
| `--max-pages <n>` | 200 | Cap on doc pages |
| `--only-missing` | -- | UPDATE mode: add missing methods only; requires existing slug |
| `--companion-docs <url>` | -- | Explicit doc-site root to crawl alongside a spec (repeatable) |
| `--no-companion-docs` | -- | Don't crawl companion doc pages |
| `--docs-only <file-or-slug>` | -- | Skip build loop; regenerate only documentation rows |
| `--resource <names>` | all | Comma-separated resources for `--docs-only` mode |
| `--no-firecrawl` | -- | Skip Firecrawl entirely; disables Fireworks `web_search` / `web_fetch` |
| `--no-embeddings` | -- | Skip embedding the source index (BM25-only search) |
| `--no-llm-cache` | -- | Disable the on-disk LLM response cache (both providers) |
| `--refresh-llm-cache` | -- | Bypass the LLM cache (still writes new responses back) |
| `--refresh-firecrawl-cache` | -- | Bypass the Firecrawl 24h cache |
| `--legacy-flow` | -- | Use the older section-by-section orchestrator (escape hatch) |

> **Don't propose deprecated flags.** `--resources`, `--dry-run`, `--yes`, `--include-low-confidence`, `--plan-out`, `--report-out`, `--category`, `--label`, `--base-url`, `--no-bootstrap`, `--no-basic-details`, `--no-query-schema`, `--no-body-schema`, `--descriptions-only`, `--rewrite-bad-descriptions`, `--no-llm-canonicalize`, `--no-llm-regroup`, `--no-llm-split-buckets`, `--strict`, `--no-validate`, `--keep-inline-docs`, `--lookup-only`, `--force-overwrite-bootstrap`, `--resanitise-existing-docs`, `--show-suppressed` and `--feedback-loop` all hard-fail (exit `2`) before any LLM key resolution or crawling runs. Their old short forms `-c` and `-l` fail as an unknown option (exit `2` from CLI 1.0.54, `1` before). From CLI 1.0.54 `--yes` and `-y` are the global "never prompt" option, which the build accepts; with `--legacy-flow`, which asks questions, they exit `2`. Use the runtime error's suggested replacement (to write the file, `truto integrations apply <file>`; `--dry-run`: `truto integrations apply --dry-run <file>`; `--strict`: `truto integrations lint <file>`).

---

## References

| Reference | Content |
|-----------|---------|
| [Orchestrator Phases](references/orchestrator-phases.md) | Phase A (autonomous build), Phase B (interactive refinement), docs phase, agent tools, patch format |
| [IntegrationFile](references/integration-file.md) | Output JSON shape, field-by-field breakdown, hand-editing tips, relationship to `apply` |
| [Lint and Audit](references/lint-and-audit.md) | The main audit sources (method_naming, pattern_match, presence_check, critic, description_quality, method_coverage, docs_completeness, and the checks CLI V2 adds or widens: credential_check, placeholder_supply, response_path, method_path), severities, exit codes, structured output |
| [Known Mistakes](references/known-mistakes.md) | Patterns that have broken real integrations before: what each looks like, how the CLI flags it (or doesn't), and the fix |
| [Troubleshooting](references/troubleshooting.md) | Source-tier selection, cache invalidation, Firecrawl tiers, stuck builds, `--legacy-flow` |

## Related skills

- **[truto-unified-mappings](../truto-unified-mappings/SKILL.md)** -- next step after this build: map the integration's proxy resources to a unified model (unified APIs need the Pro add-on or the 30-day trial)
- **[truto-cli](../truto-cli/SKILL.md)** -- general CLI admin, discovery, data-plane commands
- **[truto](../truto/SKILL.md)** -- application code integration; `authoring-integrations.md` has the full `integration.config` schema reference
- **[truto-jsonata](../truto-jsonata/SKILL.md)** -- JSONata expressions used in config fields (auth headers, pagination, rate-limit detection, webhook handling)
