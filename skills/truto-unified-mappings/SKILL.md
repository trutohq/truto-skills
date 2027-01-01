---
name: truto-unified-mappings
description: >-
  Build, generate or author unified API mappings: the JSONata rows that map one
  Truto integration's proxy API to a unified model (crm, ats, hris, ...) with
  `truto unified-mappings build`, then validate and apply. Use when the user
  mentions `unified-mappings build`, `validate`, `apply`, `--continue`, a
  `.mappings.json` MappingFile, `response_mapping` / `request_body_mapping`, or
  wants an app's proxy responses in a unified schema. Unified APIs need the Pro
  add-on or the 30-day trial.
whenToUse: Mapping an integration's proxy resources into a unified model (one schema across apps in a category). Not for building the integration itself, or for a one-off response shape (use the Proxy API).
---

# Truto Unified Mappings Build

Truto is integration infrastructure that connects SaaS products and AI agents to any app. It has 1,500+ integrations and 29 pre-built unified APIs. A unified API gives one schema across all apps in a category (`crm`, `ats`, `hris`, `ecommerce`, ...). A **mapping** is the JSONata that turns one app's proxy responses and request bodies into that schema.

This skill authors those mappings. `truto unified-mappings build` runs an LLM loop. It routes each unified resource and method to a proxy endpoint, samples it, writes JSONata, validates it, and saves one JSON artifact: the **MappingFile**. You validate it, then apply it to the platform.

## When to use this skill

| Situation | Do this |
|-----------|---------|
| The integration is not in the catalog | Build it first with [truto-integrations-build](../truto-integrations-build/SKILL.md). It needs proxy resources before you can map them. |
| A pre-built unified API already maps the integration | Do not build. Call it (`truto unified <model> <resource>`). To change one field for your environment, see [customizing-integrations.md](../truto/references/customizing-integrations.md). |
| You need one app's raw data only | Use the Proxy API (every plan). No mapping needed. |
| You need your own unified model (new schema) | A Pro feature (mapping editor, version history). Build mappings here, after the model exists (`truto unified-models list`). |
| Fix one field for every account | Hand-edit the base (`unified-model-mappings`) or the environment override (`env-unified-model-mappings`), see [truto-cli](../truto-cli/SKILL.md); test with `truto unified test-mapping`. |
| Fix one customer's account only | Set that account's `unified_model_override` (`truto accounts update <id>`); see [Unified API Customization](../truto/references/unified-api-customization.md). Its expressions run beside the base ones and their results are merged in, so a `query_mapping` there keeps the base's other query keys unless it returns `"truto_replace": true`. |

This skill covers the **build -> optional edit -> apply -> eligible read verification** workflow. It does NOT cover:

- Building the integration definition (proxy resources, auth, pagination) -- see [truto-integrations-build](../truto-integrations-build/SKILL.md).
- The JSONata language and Truto's custom `$functions` -- see [truto-jsonata](../truto-jsonata/SKILL.md).
- Hand-editing per-environment overrides via the admin CLI -- see [customizing-integrations.md](../truto/references/customizing-integrations.md) and [truto-cli](../truto-cli/SKILL.md).
- General CLI auth, profiles, and data-plane commands -- see [truto-cli](../truto-cli/SKILL.md).

## Plan, cost and limits

Plan facts live in [plans-and-billing.md](../truto/references/plans-and-billing.md). What matters here:

| Item | Rule |
|------|------|
| Plan gate | Unified APIs need the Pro add-on (+$499 a month on any paid plan), or the 30-day trial on Free. Your own unified models are Pro. Without Pro after the trial, a unified call returns `402 unified_add_on_required` (a custom-model feature returns `402 add_on_required`). The Proxy API stays free on every plan: use it instead. |
| After the trial | Unified installs stop on day 31. Calls and syncs on what is installed keep working 7 more days (to day 38). Webhooks about changes in a connected app, such as new mail, keep coming after that, also without Pro. On Free, calls through Truto's Google app stop after 30 days, or sooner when the free calls are used: to go on reading the mail itself, add a card (Pay as you go). |
| Build and apply cost | Free of Truto charges. You pay your own Anthropic, Fireworks and Firecrawl keys. |
| Live samples (`--account`) | Each sample is a real request to the app. Each 2xx counts as one API call on the person's plan (25,000 a month free on Free). Do not loop a failing call: fix the cause first. Only proven reads are sampled; write cells are never sampled. Per-account limit: 50 requests / 10 s. |
| Calls at runtime | A unified call that fans out into 3 proxy requests is 3 API calls. Every successful page counts. Mapping a list through extra lookups raises call cost, so avoid needless dependent calls. |
| Truto's Google or QuickBooks OAuth app | Sampling through it is priced per call (Google weighted, QuickBooks reads) and Free teams get only 2,500 in the first 30 days. Prefer `--source-url` docs when the budget is tight. On the person's own OAuth app every call is a normal call. |
| API token limits | 100 requests / 1 s and 500 / 10 s per token. On 429 wait `Retry-After`. |

Errors you can meet while sampling or testing with a live account:

| Error | Action |
|-------|--------|
| 429 `free_plan_call_limit` | Free's 25,000 monthly calls are used. Build from `--source-url` docs instead, add a card (dashboard Settings > Billing), or wait for `resets_at`. |
| 402 `free_plan_connection_limit` | Over 25 active connections on Free after a 7-day grace, or 25 already on a team that isn't verified. Delete one, or add a card. |
| 429 `truto_app_call_limit` | Free calls on Truto's Google or QuickBooks app are used. Add a card, or use the person's own OAuth app. |
| 402 `unified_add_on_required` | No Pro after the trial. Turn on Pro in Settings > Billing, or use the Proxy API. |
| 429 without `truto_is_remote_error` | Truto's own limit. Wait `Retry-After`. |
| 429 with `truto_is_remote_error: true` | The app's own limit. Wait `Retry-After`, then re-run. A 401 or failed token refresh stops further samples on that account; the build uses docs examples instead. |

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
3. No account yet: the person runs `truto signup` (free, work email, no card). An agent cannot finish the sign-up captcha.
4. CI or no browser: `truto login --token <your-api-token>` (Windows: `truto login --token $env:TRUTO_API_TOKEN`).

### 2. Store the API key and corpus directories in your profile

```bash
truto profiles set-key anthropic                 # selected provider; interactive, masked
# Or: truto profiles set-key fireworks
truto profiles set-key firecrawl                  # crawling or Fireworks web tools
truto profiles set unifiedMappingDir /path/to/unified-mapping-corpus
truto profiles set integrationConfigDir /path/to/integration-configs
```

| Key | Purpose | Without it |
|-----|---------|------------|
| `anthropicApiKey` / `fireworksApiKey` | Powers the selected provider | Build cannot start without its provider key |
| `firecrawlApiKey` | Crawls docs and supports Fireworks web tools | Source crawling may use cheaper extraction; Fireworks web tools are unavailable |
| `unifiedMappingDir` | Corpus of unified mapping exemplars (other integrations' `.mappings`/model files) | Falls back to a bundled subset; fewer exemplars to crib from |
| `integrationConfigDir` | Proxy-config corpus for exemplars | Fewer proxy exemplars |

Each key's resolution order: `--flag` > environment variable (`$ANTHROPIC_API_KEY`, `$TRUTO_UNIFIED_MAPPING_DIR`, …) > the profile `-p` names, else the active one (`~/.truto/config.json`) > interactive prompt on a TTY with `CI` unset (never with `--yes` or `-o json`), which offers to save the key to that profile. A `-p` naming no profile stops the build before any prompt.

> **Note:** Hybrid search (BM25 + cosine) is powered by a local ONNX model (`all-MiniLM-L6-v2`, ~35 MB) downloaded automatically on first use. No external API key is required for embeddings.
>
> **LLM provider:** Mapping builds support Anthropic and Fireworks. Select `--llm-provider anthropic|fireworks`. `--anthropic-model` overrides Anthropic tiers. Fireworks uses one shared agent + extraction model and a classification model: `--llm-model` pins all three (`--llm-classification-model` may still override classification); `--llm-agent-model` / `--llm-extraction-model` are alternatives to `--llm-model`, cannot be combined with it, and must name the same model. Without these flags a TTY prompts for the model; otherwise the built-in Fireworks defaults apply. Web search through Fireworks requires Firecrawl access.

---

## The workflow

Build, optionally edit, prepare, then apply the prepared plan once the human approves it. Validation is automatic at apply; the separate validation command is useful for inspection.

```bash
# 1. Build — generates <integration>.<model>.mappings.json
#    At least one of --account (or a marked test account) or --source-url is required
truto unified-mappings build acme crm --account <integrated-account-id>

# Optional validation — deterministic target reads, no LLM or writes
truto unified-mappings validate acme.crm.mappings.json

# Prepare — reconcile mapping rows with the platform (base or env override); no writes, saves a plan
truto unified-mappings apply acme.crm.mappings.json --target base --prepare

# On the human's approval of the plan: write exactly that plan
truto unified-mappings apply acme.crm.mappings.json --plan acme.crm.mappings.json.plan.json --expect-digest <digest>
```

### Build

`build` takes an **integration slug** and a **unified model slug** (run `truto
unified-models list` to find models). For every unified resource + method that a
proxy endpoint can serve (`contacts.list`, `accounts.get`, `deals.create`, …) it
generates the mapping fields and writes them to the MappingFile.

```bash
# Live-grounded (recommended): sample the connected account's real responses
truto unified-mappings build acme crm --account $ACCOUNT

# Doc-grounded: no account, ground response shapes on an API docs URL
truto unified-mappings build acme crm --source-url https://docs.acme.com/openapi.json --yes

# Multiple sources: remote URL + local files + glob
truto unified-mappings build acme crm \
  --source-url https://docs.acme.com/api \
  --source-url ./specs/acme-openapi.json \
  --source-url './notes/*.md' --yes

# Scope to specific resources/methods
truto unified-mappings build acme crm --resources contacts,accounts --methods list,get
```

The default flow is **agentic**: Claude (Opus) orchestrates routing, sampling,
generation, validation, and commit through tools. Pass `--structured` for a
fixed per-cell pipeline — still LLM-generated (Sonnet), only the orchestration
is fixed, not the JSONata output. See
[references/agent-and-tools.md](references/agent-and-tools.md) for the loop, the
full tool list, and the sampling ladder.

**Live samples and bootstrap calls pass the shared effective-request safety gate.** Method names alone never prove a read; overrides, dependencies and request behavior are checked. Unsafe or unproven calls are skipped. Within 30 minutes of a write to the integration or its environment integration row (the account may still run its older cached config) the build refreshes the config cache and waits about 7 minutes before its first live sample, counting down on stderr; later samples don't wait. If the refresh fails, or another write lands during the wait, every sample until the latest write's 30 minutes end is skipped, and the reason gives the time it can run again. Documentation examples are used where available.
Write cells (`create`/`update`/`delete`) are built from the proxy's documented
request body, so they do not need a live response sample.

#### Questions and confidence

A read cell with no observed sample (only the spec's field names, another integration's sample, or nothing), a read cell the build couldn't finish for want of a sample, or a low-confidence route waits on a question instead of shipping a guess -- the agent can also ask directly, with the same `ask_question` tool and loop as integration methods, using mapping-specific reasons (`no_sample`, `required_field_unknown`, `route_unclear`, `value_list_unknown`). A waiting cell is saved with `db_info.action: "skip"`, so even an older CLI won't write it.

`truto unified-mappings build … -o json` never prompts: progress moves to stderr, and stdout carries one JSON document at the end -- the run result (the same shape as `apply`'s, below), plus `questions` and `report_path`. A run that stops early prints `{ "status": "failed", "exit": …, "error": "…" }` instead, with `exit` 3 for an answer refused as a credential, so key on `exit`, not `status`. The build has no `--fail-on`: it exits 0 when nothing waits or is blocked; 3 when a cell waits or is blocked (a routed cell it could not produce too), the file changed during the build, the file belongs to another target (with or without its `.committed`), or another run holds it; 1 when a cell failed with an error (for example an LLM or network failure, or a read cell whose response mapping did not validate) and waits on no question, or the build failed, even if other cells wait. In a terminal, any open question is asked first, before the refinement loop below starts.

**The agent loop:**

1. `truto unified-mappings build acme crm --account $ACCOUNT -o json` (or `--source-url`).
2. Read the document. `questions` lists what's open; `report_path` names `acme.crm.mappings.report.json` (and a `.report.md` alongside it, for people) -- one record per cell with its route, sample source, checks, assumptions and `confidence`.
3. Ask the human each open question in chat, in plain words, with its suggestion. **Never put a credential in an answer** -- it's refused outright, exit 3; say where the value actually comes from instead.
4. `truto unified-mappings build --continue acme.crm.mappings.json --answer q1="…"` (repeatable; or `--answers <file>`, `-` for stdin). Never paste a credential: a credential-looking answer is refused (exit 3) and the refusal names character positions, not text. It reuses the account and documentation sources the build recorded, so no `--account` / `--source-url` is needed (pass them only for a file built by an older CLI, or to override). A file built before such URLs were refused may record a source URL that carried a query string or user info (a token) without them (`sampled_from.sources_withheld` lists it); a `--continue` whose answer must rebuild a cell then stops (exit 1). Save that page to a local file and pass its path with `--source-url`, plus the build's other sources (a `--source-url` replaces them all); the full URL is refused. A `no_sample` confirmation rebuilds nothing, reads no source and needs none. A route answer names `resource.method`: an answer that is only that name (with words like "yes", "use", "keep" and plain punctuation: no `?`, `!`, dash, symbol, emoji or word in another script) is taken as it is, any other is read by the matcher, and the cell moves only to a method the answer names and does not turn down; an answer naming no method keeps the route only as a plain yes ("yes", "correct", "that's right", "keep it") to the CLI's own question, and anything else ("you decide") leaves it open (a leading "No" turns down the method the cell reads, but not "No problem", "No doubt" or "No changes needed", and a double negative such as "nothing wrong with people.list" turns nothing down). A rebuilt cell keeps its route (a conditional one stays conditional, and a never-built one is rebuilt on all its methods, each with its guard). For a `no_sample` question, a `--source-url` the build did not read, or the same one whose docs changed since, rebuilds the cell from it. Answering without `--account` or such a source rebuilds nothing: a built cell is kept as reviewed (unless another answer in the same call rebuilds it, which leaves the question open for the new mapping while that still has no observed sample). Only the cells waiting on now-answered questions rebuild; every other cell stays as committed (a change to one is put back, and a cell the agent adds is dropped). A cell whose rebuild fails keeps waiting on its question with the failure in its reason -- re-ask the human or answer again.
5. `truto unified-mappings validate acme.crm.mappings.json`, then `truto unified-mappings apply acme.crm.mappings.json --prepare`. Show the human the plan.
6. On their approval only: `truto unified-mappings apply acme.crm.mappings.json --plan <path> --expect-digest <digest>`.

`--continue` takes only the file -- no integration slug, unified model, `--resources`, `--methods`, `--fresh`, `--only-missing`, `--out` or `--recheck`. It needs the file to be exactly the committed build: after a hand edit, run `build --recheck <file>` first, which takes an edited cell off its question; an answer to a question left holding nothing is refused (exit 1). Until a question is answered, `apply` skips each cell waiting on it, built or not, as "waiting for an answer (q1)" with the `--continue` command as its next step.

**Confidence** is information only -- it never blocks `apply`. Use the low-confidence cells in `report_path` and their `assumptions` to point review at the routes worth a second look first, the same way as for integration methods -- see [truto-integrations-build: Questions, confidence and the agent loop](../truto-integrations-build/SKILL.md#questions-confidence-and-the-agent-loop).

**Follow-ups.** Mapping build has no `--refine` / `--instructions` flag -- its refinement loop (below) is terminal-only. For a scripted follow-up, either edit `acme.crm.mappings.json` by hand and run `truto unified-mappings build --recheck acme.crm.mappings.json` (offline: refreshes the report only, no LLM, no sampling), or re-run the build command itself -- it resumes from the existing file and retries failed/empty cells (see [Iterating on an existing file](#iterating-on-an-existing-file) below).

#### Refinement loop

In an interactive terminal (with `CI` unset), once any open question above is answered or skipped, the build ends in a **refinement loop**: type a
free-form instruction (for example `engagements.create: strip the trailing Z
from start times`) and the agent rebuilds the affected cell. Type `:show` to
print the full per-cell review in the terminal. Press Enter on an empty line to
finish. The loop is skipped with `--no-refine`, `--yes`, `--only-missing`, or
when output is piped. An instruction does not spend the build's two repair
rounds; the rebuilt cell's automatic repairs still count.

### Validate

Audit a MappingFile -- deterministic, no LLM, no writes, no cost:

```bash
truto unified-mappings validate acme.crm.mappings.json
truto unified-mappings validate acme.crm.mappings.json -v   # list advisory warnings in full
```

Validation reads target config/schema and checks the expressions and supported sample/example outputs. Missing samples and unsupported runtime behavior remain unverified. It exits non-zero on **errors**. Advisory **warnings** (the per-cell
review flags in `build_summary.warnings`) never fail validation — they are
summarized by default, listed in full with `-v`. Pass `--environment-id` to
resolve env schema overrides. `-o json` prints one document in place of the
text summary, even on an early failure: `{ ok, cells: [{ resource, method,
status, findings }], findings }`, shaped like a build's cell record; exit
codes are unchanged. `validate` and `apply --dry-run` read the file
from a path or a pipe (`<(…)`); every other mode that reads it (`build --recheck`,
`build --continue`, `apply`, `--prepare`, `--plan`) needs a regular file and
refuses a pipe at once.

No `$eval` in any expression. Read JSON with `$jsonParse`, and stop with `<field> must be valid JSON.` when it gives `null` (see the `truto-jsonata` skill).

### Apply

```bash
truto unified-mappings apply acme.crm.mappings.json --target base
truto unified-mappings build --recheck acme.crm.mappings.json # optional offline report refresh
truto unified-mappings apply acme.crm.mappings.json --dry-run # optional offline preview
truto unified-mappings apply acme.crm.mappings.json --prepare
truto unified-mappings apply acme.crm.mappings.json --plan acme.crm.mappings.json.plan.json --expect-digest <digest>
```

Build saves a matching report and committed pair. Apply freshly checks edited cells and reconciles their authored configuration with baseline/live rows, preserving inheritance and concurrent edits. Stale `db_info` action/id/version hints do not authorize an overwrite. Target changes use a separate copy. Eligible cells can land while others remain pending; every write is reread for recovery.

`--target env` selects environment overrides (any value other than `base` or `env` exits 1). `--resolve '<cell>=mine|theirs'` resolves only a reported clash, with checks still enforced: the clash's `next` is the command that keeps the draft (`--resolve '<cell>=mine'`), and its reason says to take live by running it with `=theirs` in place of `=mine` (a cell named both ways is refused). `--yes` skips confirmation. `--plan-out` chooses a prepared-plan path; `--plan` requires `--expect-digest` and never regenerates. Dry run cannot certify a merge or live behavior.

`--test-account <id>` or a profile `test-account.<integration>` enables eligible read verification with disclosed Truto token/reauth/webhook effects. Use only authorized marked accounts; never infer permission for provider mutations. Exit codes: 0 complete, 2 partial, 3 blocked, 1 auth/unexpected failure, 4 executed test failure on an otherwise complete run.

See [the shared artifact workflow](../truto-cli/references/integration-workflow.md) for repairs, partial/crash recovery, secret handling, verification limits and restores. Local JSONata checks do not establish worker parity; engine versions and selection remain unchanged.

---

## Reading the output file

The produced `<integration>.<model>.mappings.json` is a **MappingFile**. See
[references/mapping-file.md](references/mapping-file.md) for the full shape; the
essentials:

| Field | Purpose |
|-------|---------|
| `integration_name` / `unified_model_name` | What this file maps, by slug |
| `write_target` | `base` (team-owned) or `env` (per-environment override); any other value is refused (exit 1) |
| `cells[]` | One entry per unified resource/method: a `config` (mapping fields) + `db_info` (apply action) |
| `build_summary` | `status`, `counts`, `built`, `skipped` (with reasons), `unbuilt_routed`, `warnings` |

The `build_summary` is built for human review. `skipped` lists **why** a cell
got no mapping (for example "no proxy endpoint serves this method"); `warnings`
flag cells worth a second look (hardcoded `custom_fields`, create/update
transform drift, single-key guards) grouped by cell and kind. Always skim it
before `apply`.

---

## Iterating on an existing file

If the final MappingFile at `--out` (default `<integration>.<model>.mappings.json`)
already exists, the build **resumes** from it — existing cells are kept and
failed/empty cells are retried. It also carries forward mappings already applied
on the platform (local cells win on conflict). The `.working.json` file is only
used for incremental writes during a run and is removed when the build finishes.
Pass `--fresh` to ignore existing seeds and start from scratch.

### Only missing cells (`--only-missing`)

Build only the cells absent from the existing file — existing cells and skipped
cells are untouched, failures are not retried:

```bash
truto unified-mappings build acme crm --only-missing
```

The refinement loop is skipped in this mode.

---

## Key flags reference

| Flag | Default | Description |
|------|---------|-------------|
| `-a, --account <id>` | marked test account | Integrated account ID for live proxy samples (proven reads only). Without it the integration's marked test account (`truto profiles set test-account.<integration> <id>`) is used; the profile `defaultIntegratedAccount` never is |
| `--source-url <url\|path>` | -- | API docs URL or local file path (repeatable or comma-separated -- `<URL>,./local.json` is two sources; merged into one source index). Supports glob patterns (e.g. `'./specs/*.json'`). **A URL carrying user info or a query string is refused outright, before any source is fetched** (download the gated page to a local file and build from that path instead); a URL that passes is shown and recorded without its user info, query and fragment (a URL typed without its scheme, `docs.acme.test/spec.json`, is a URL), a local path exactly as typed. At least one of an account (`--account` or a marked test account) or `--source-url` is required. |
| `--yes` | -- | Non-interactive: skip account/docs prompts. Requires an account (`--account` or a marked test account) and/or `--source-url`. |
| `--llm-provider <provider>` | interactive pick on a TTY; `anthropic` under `CI` or without a TTY | Select `anthropic` or `fireworks` |
| `--anthropic-api-key <key>` | env / profile / prompt | Override Anthropic API key |
| `--fireworks-api-key <key>` | env / profile / prompt | Override Fireworks API key |
| `--llm-model <model>` | TTY prompt, else `glm-5p3-flash` + `deepseek-v4p1-flash` | Fireworks preset/model for agent, extraction and classification. `--llm-agent-model` / `--llm-extraction-model` are alternatives (one shared model, not combined with `--llm-model`); `--llm-classification-model` overrides classification |
| `--firecrawl-api-key <key>` | env / profile / prompt | Override Firecrawl API key |
| `--no-firecrawl` | -- | Skip Firecrawl; use cheaper extraction only for doc sites |
| `--resources <list>` | all planned | Comma-separated unified resources to build |
| `--methods <list>` | all | Comma-separated methods (`list,get,create,update,delete,…`) |
| `--structured` | agentic | Run a fixed per-cell pipeline instead of the agentic loop (still LLM-generated; only the orchestration is fixed) |
| `--no-web-search` | -- | Disable `web_search` / `web_fetch` tools and the source web-search rung |
| `--recheck <file>` | -- | Offline: revalidate an edited MappingFile and refresh its report without rebuilding (no LLM, discovery, sampling or network) |
| `--continue <file>` | -- | Rebuild only the cells waiting on now-answered questions; every other cell stays as committed. Takes `--answer`/`--answers` (in a terminal, with neither, it asks); takes no integration or model, and no `--resources`, `--methods`, `--fresh`, `--only-missing`, `--out` or `--recheck` |
| `--answer <id=text>` | -- | With `--continue`: one question's answer, e.g. `--answer q1="…"`. Repeatable |
| `--answers <file>` | -- | With `--continue`: answers from a file (`-` for stdin) -- a JSON object `{ "q1": "…" }` or one `q1=…` per line |
| `--fresh` | -- | Ignore an existing working/final file and start from scratch |
| `--only-missing` | -- | Build only absent cells; don't retry failures or modify existing cells |
| `--no-refine` | -- | Skip the interactive post-build refinement loop |
| `--fail-fast` | skip + continue | Stop on the first cell error |
| `--environment-id <id>` | -- | Resolve schema overrides / target env override rows |
| `--target <base\|env>` | `base` | Write-target hint recorded for `apply` (any other value exits 1) |
| `--out <file>` | `<integration>.<model>.mappings.json` | Output path |
| `--unified-mapping-dir <path>` | profile / env / bundled | Unified mapping exemplar corpus |
| `--integration-config-dir <path>` | profile / env | Proxy-config exemplar corpus |
| `--anthropic-model <model>` | Tiered (opus orchestration, sonnet generation) | Override Anthropic tiers |
| `--debug-log <path>` / `--no-debug-log` | on, `~/.truto/logs/` | JSONL transcript of the build |
| `--agent` | -- | Deprecated no-op (agentic is the default) |

---

## References

| Reference | Content |
|-----------|---------|
| [Agent loop and tools](references/agent-and-tools.md) | The agentic loop vs `--structured` pipeline, the full tool list (routing, sampling, generation, validation, finalize), the live → DB → source sampling ladder, read-only sampling, web tools, and prompt caching |
| [MappingFile](references/mapping-file.md) | Output JSON shape, the per-cell `config` fields (`response_mapping`, `query_mapping`, `request_body_schema`/`request_body_mapping`, `error_mapping`), `db_info`, the `build_summary` (counts, skipped reasons, warning kinds), and how `apply` consumes it |

## Related skills

- **[truto-integrations-build](../truto-integrations-build/SKILL.md)** -- build the integration definition first (proxy resources, auth, pagination) before mapping it
- **[truto-jsonata](../truto-jsonata/SKILL.md)** -- the JSONata language + Truto's custom `$functions` used in every mapping field
- **[truto-cli](../truto-cli/SKILL.md)** -- general CLI admin, discovery (`capabilities`), data-plane commands, and `unified test-mapping` for iterating on a single `response_mapping` locally
- **[truto](../truto/SKILL.md)** -- application code; `customizing-integrations.md` covers per-environment unified mapping overrides
