---
name: truto-google-ai
description: Set up Gmail, Google Calendar and Google Drive, and Google Tasks, Sheets, Slides and Docs on the person's own Google client, for an AI product or AI agent on Truto, from start to finish. Turns on the sign-in for AI agents (`oauth2_agent`), connects users with the right scopes, creates an MCP server for each connection, calls Google's tools from a backend over plain HTTP, and covers new-mail push, approvals, attachments, limits and price. Use whenever AI reads, searches, drafts or sends a user's Google data through Truto.
whenToUse: Gmail, Google Calendar, Google Drive, Google Tasks, Google Sheets, Google Slides or Google Docs for an AI product, assistant or agent on Truto. "Set up Gmail for our AI product", "let our agent read email", "search the user's Drive with AI", send email with approval, new email push, oauth2_agent, OAuth 2.0 for AI agents, Google MCP server, search_threads, get_message, truto_get_attachment, input_required. Not for a product that uses Google data with no AI; use `truto` for that.
---

# Google for AI products

Let an AI product search a user's mail, read their files or send an email they approve. The product's backend calls Google's own MCP servers through Truto with plain HTTP requests. It needs no AI client.

Do the steps in order and do them yourself. The person only answers the questions in step 1, signs in to Google, and adds a card when one is needed.

## Do not

- **Do not search Gmail on a schedule to find new email.** Most searches find nothing, and a search is the most expensive call. Use [push](#4-turn-on-new-mail-push-gmail-only-if-asked).
- **Do not read Google data for an AI through the Proxy, Custom or Unified API.** Read it with the tools of the MCP server. The two calls in the push steps are the exception: they return IDs, never an email.
- **Do not print, log or commit an MCP URL or a webhook secret.** Anyone who has the URL can call the tools. The commands below write both to a private file, because Truto shows each of them only once.
- **Do not reconnect an existing Google connection with `oauth2_agent`.** It moves that connection, and every other call on it, to the sign-in for AI agents. Leave it as it is and make a new one.
- **Do not tell a user to remove Truto's access at Google before they connect again.** That ends every connection of their Google account, the normal one too.
- **Do not send a bare `PATCH /environment-integration/{id}` with an `override`.** It replaces everything saved there. The `override-*` commands below keep the rest.

## 1. Find out what is needed

Look in the codebase and in what the person already said. Ask only what is still open, in one message:

1. Which apps: Gmail, Google Calendar, Google Drive, or Google Tasks, Sheets, Slides, Docs? Each one is a separate integration, a separate connection and a separate MCP server. The last four need the person's own Google client: see [Own Google client](#own-google-client).
2. Read only, or also drafts and sending?
3. Must new email reach the product by itself? That is push, and it is for Gmail only.
4. Which Truto environments? If nobody says, set up the one you are signed in to, and repeat step 2 for production when the person agrees.
5. For push: the public HTTPS address of the product's webhook endpoint. If there is none yet, build the route first ([Gmail push](./references/gmail-push.md)), then use its address or a tunnel to the developer's computer.

Check the sign-in and the version of the CLI:

```bash
truto --version
truto whoami -o json
truto environment-integrations override-sign-in --help
```

- If `whoami` fails, run `truto login`. The person approves it in the browser. No Truto account yet: follow https://truto.one/setup.md.
- The commands here need CLI `1.0.59` or later. If `truto --version` is lower, or `override-sign-in` is an unknown command, run `truto upgrade`.
- **Check the plan before you set anything up:**

  ```bash
  truto limits -o json      # `plan` is `free` or `paid`
  truto team get -o json    # `created_at` of the team
  ```

  On `paid`, calls through Truto's Google app work. On `free`, they work only in the 30-day trial, which starts at `created_at`. Push needs the trial or the Pro add-on on every plan, unless the Emails Unified API is installed already (step 4). `GET https://api.truto.one/team/<team_id>` with an API token gives the exact end, in `entitlements.trial_ends_at`.

  If the trial is over and the plan is `free`, stop here and tell the person: nothing below can be tested until they add a card in [Settings > Billing](https://app.truto.one/settings/billing). If they want push, they turn on Pro there too. You cannot do either for them.
- A token belongs to one environment. `whoami` shows the team, and `truto environments list -o json` shows the environment of this token.
- **Do not change production by accident.** `truto login --profile-name production` also makes that profile the active one, so every later command without `-p` runs on production. After the login, go back with `truto profiles use <development_profile>`, and put `-p <profile>` on every command from then on.

## 2. Set up each environment, once

Do this for each app: `gmail`, `googlecalendar`, `googledrive`. Use these names, not the combined `google` integration: it has no sign-in for AI agents.

**See what is installed, and which Google connections exist:**

```bash
truto environment-integrations list --integration-name gmail -o json --limit 5
truto accounts list --integration-name gmail -o json --select id,tenant_id,status,authentication_method
```

The `id` of the first answer is the environment integration ID. Accounts with the method `oauth2` are normal connections: do not touch them.

**If the first list is empty, install the integration:**

```bash
truto integrations list --name gmail -o json          # its id is the integration ID
truto environment-integrations create --integration-id <integration_id> -o json
```

**Turn on the sign-in for AI agents.** It is off until you do this. If `show-override` already has `credentials.oauth2_agent.enabled: true`, skip the first command. Users then see two choices in the Connect UI, "OAuth 2.0" and "OAuth 2.0 for AI agents", so tell the person before you do it in production.

```bash
truto environment-integrations override-sign-in <environment_integration_id> --enable oauth2_agent
truto environment-integrations show-override <environment_integration_id> -o json
```

In the second answer, `credentials.oauth2_agent.enabled` must be `true`, and everything that was there before must still be there.

Truto's Google app is used, and Google's page says "Truto". If the person wants their own app's name there, they create a separate Google client with **Use this client for an AI-powered agent** selected, because Google's MCP servers refuse any other client. See below.

### Own Google client

Google Tasks (`googletasks`), Sheets (`googlesheets`), Slides (`googleslides`) and Docs (`googledocs`) work only with the person's own Google client. Truto's Google app does not cover them for AI agents, and without an own client the connection stops with `app_credentials_not_configured`. For Gmail, Calendar and Drive an own client is a choice.

The person does this part, because it needs their Google Cloud project. Give them the whole list at once:

1. Turn on the APIs of each product:

   | Product | APIs | The product's own scopes |
   |---|---|---|
   | Google Tasks | `tasksmcp.googleapis.com` | `tasks.readonly`, `tasks` |
   | Google Sheets | `sheets.googleapis.com`, `sheetsmcp.googleapis.com` | `spreadsheets` |
   | Google Slides | `slides.googleapis.com`, `slidesmcp.googleapis.com` | `presentations` |
   | Google Docs | `docs.googleapis.com`, `docsmcp.googleapis.com` | `documents` |

2. On **Data Access**, add `openid`, `https://www.googleapis.com/auth/userinfo.email`, `https://www.googleapis.com/auth/userinfo.profile` and the product's own scopes. Each name in the table follows `https://www.googleapis.com/auth/`.
3. Create a separate client of the type **Web application** with **Use this client for an AI-powered agent** selected.
4. In the Truto dashboard, open the integration's **Configuration** tab. Under **AI agents**, turn on **Use your own OAuth app for AI agents**, add the **Redirect URL** shown there to the Google client, enter the client ID, the client secret and the full list of scopes, and save. Never ask for the client secret in the chat.

Then turn on the sign-in with the two commands above, for that integration. While the Google app is in **Testing**, only its test users can connect, and each connection ends after 7 days.

Google's tools for these four, and the scopes of Gmail, Calendar and Drive on an own client, are in [Google for AI agents](https://truto.one/docs/guides/integrations/google-ai-agents). No tool creates a new spreadsheet, presentation or document. `delete_task` always asks the user, so handle it as an [approval](https://truto.one/docs/guides/integrations/google-ai-agents#5-handle-approvals).

## 3. Connect a user and create the MCP server

Do this for each user and each app. In the product it is part of the connect flow. Run it once by hand with the developer's own test account first.

**Make the connect link.** `--scopes` narrows the list that is saved for this sign-in. For Gmail that is the three profile scopes, `gmail.readonly` and `gmail.modify`.

- Always send the first three: without them the connection fails.
- Write each scope in full, as below. Truto drops a scope that is not on the list, and a short name such as `gmail.readonly` is not. When none is left, Google's page asks for the whole list, write access included.

Without `--scopes`, a Gmail link asks for write access (`gmail.modify`) too. So always send it for Gmail.

Read mail only:

```bash
truto link-tokens create --tenant-id <your_customer_id> --integration gmail --sign-in oauth2_agent \
  --scopes openid,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/userinfo.profile,https://www.googleapis.com/auth/gmail.readonly \
  -o json
```

Read mail, write drafts and send:

```bash
truto link-tokens create --tenant-id <your_customer_id> --integration gmail --sign-in oauth2_agent \
  --scopes openid,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/userinfo.profile,https://www.googleapis.com/auth/gmail.modify \
  -o json
```

For `googlecalendar` and `googledrive`, leave `--scopes` out. To keep those read only, limit the MCP server to `--methods read` below.

`<your_customer_id>` is the product's own ID of its customer. For the developer's own test, use one that no customer has, for example `test-google-ai`.

The answer has the connect address in `connect_url`. It is meant to be shown: give it to the person who connects, and to nobody else. In the product, send `POST /link-token` with `{"tenant_id": "<your_customer_id>", "scopes": ["openid", ...]}` and build the same address from its `link_token`:

```
https://app.truto.one/connect-account?link_token=<link_token>&integration=gmail&auth_format=oauth2_agent
```

If the answer also has `connect_url_warning`, the page will not open as you asked: fix what it says first. When the sign-in for AI agents is off, the page offers the normal one, so go back to step 2.

Ask the person to open the address and sign in to Google. It works once, within 7 days. Whoever opens it can connect an account, so do not log it or commit it.

**Check the new account.** Look every 10 seconds, for up to 10 minutes:

```bash
truto accounts list --tenant-id <your_customer_id> --integration-name gmail -o json \
  --select id,status,authentication_method,created_at
```

Take the newest one. Its `status` must be `active` and its `authentication_method` must be `oauth2_agent`. A user with a normal connection now has two accounts, and that is right. Then compare `context.oauth.token.scope` of `truto accounts get <account_id> -o json` with the scopes you asked for, because a user can untick one. It is one text with a space between the scopes.

**Create the MCP server.** Its URL is shown once. This writes it to a file that only you can read:

```bash
( umask 077; truto mcp-tokens create <account_id> -n "Read mail" --methods read -o json > "${TMPDIR:-/tmp}/truto-mcp.json" )
```

- `--methods read` gives a server that can only read: 8 tools for Gmail, 5 for Calendar. A call to any other tool is refused.
- For drafts and sending, name the tools in place of `--methods`: `--tools search_threads,get_thread,get_message,truto_get_attachment,create_draft,send_message,reply`.

**In the product,** let a webhook say that a user has connected, in place of the look every 10 seconds: the event `integrated_account:active` ([payload](../truto/references/connection-flow.md)). Create that webhook as in step 4, point 3, also when the product has no push. Then, in this order:

1. Read the account. Go on only when its `tenant_id` is a user of this product who asked to connect, because the webhook gets the events of every account in the environment, and when its `authentication_method` is `oauth2_agent`. Compare its scopes as above. Store its ID for the user.
2. Create the server with `POST /integrated-account/<account_id>/mcp` and the body `{"name": "Read mail", "config": {"methods": ["read"]}}`. Store `url` from the answer as a secret, beside the account ID.
3. For push, check `has_webhook_lookup_key`, store the mailbox's history ID and subscribe the account (step 4). Do this last: the first notice can come at once, and the product must know the account by then.

The event `integrated_account:authentication_error` says that the user must sign in again: the account's status is then `needs_reauth`. Make the link for that account, with the body `{"integrated_account_id": "<account_id>", "persist_previous_context": true}` in place of `--tenant-id` (`-b '<body>'` on the command line) and the same `--sign-in` and `--scopes`. The second field keeps what is stored on the account ([reconnecting](../truto/references/connection-flow.md#reconnecting-an-existing-account)). The same event then comes again: keep the MCP server, and only subscribe again.

## 4. Turn on new-mail push (Gmail, only if asked)

**Once per environment, production too.** Skip what is already there.

1. Install the Emails Unified API. Truto makes the webhook through it.

   ```bash
   truto env-unified-models list --unified-model-name emails -o json     # not empty: it is installed
   truto unified-models list --like name=emails -o json                  # its id is the unified model ID
   truto env-unified-models create --unified-model-id <unified_model_id> --environment-id <environment_id> -o json
   ```

   `truto environments list -o json` gives the environment ID. Installing it needs the Pro add-on or the 30-day trial. A `402` `unified_add_on_required` means neither is there: tell the person, and stop the push part until they decide. Once installed, it keeps working on Pay as you go.
2. Turn on the webhooks of Truto's Google app:

   ```bash
   truto environment-integrations override-shared-app-webhooks <environment_integration_id> --enable
   ```

3. Create the webhook. The second event says that a user has connected, and the third that a user must sign in again. The `secret` is shown only now:

   ```bash
   ( umask 077; truto webhooks create -b '{"target_url":"https://<your_endpoint>","event_types":["record:updated","integrated_account:active","integrated_account:authentication_error"]}' -o json > "${TMPDIR:-/tmp}/truto-webhook.json" )
   ```

   Put the `secret` in the product's environment variables. Each environment has its own webhook and its own secret. If `truto webhooks list -o json` already shows one for this address, use that one, and check that it has the three events.

   If nobody has the secret of that webhook any more, it cannot be read again. Create a new webhook for the same address, put its secret in the product, and then delete the old one with `truto webhooks delete <id>`. Ask the person first when the product is live: until the new secret is in, the product refuses the new webhook's events, and the old one must stay.
4. After you install the Emails Unified API, wait 5 minutes before you subscribe an account. Until then, notices can be dropped.

**For each connection, and again each time it reconnects:**

```bash
truto accounts get <account_id> -o json --select id,status,has_webhook_lookup_key
curl 'https://api.truto.one/custom/gmail/v1/users/me/profile?integrated_account_id=<account_id>' \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
truto integrated-accounts subscribe-webhook <account_id>
```

- `has_webhook_lookup_key` must be `true` before you subscribe. If it is not, see [the account is not ready](./references/gmail-push.md#the-account-is-not-ready).
- The second call gives the mailbox's history ID in `result.historyId`. Store it before you subscribe: it is the starting point for reading new mail. After a reconnect, keep the ID that is already stored.
- The subscribe command fails with the reason when Truto or Google refuses. Truto starts Gmail's watch on the inbox and renews it every day. Do not send a topic name, except with the person's own Google client.
- In the product, this is `POST /integrated-account/<account_id>/subscribe-webhook`. It answers `200` also for a refusal: when `success` is `false`, the reason is in `error`. When `renewal_error` is there, the daily renewal is not set: subscribe again if `renewal_retry` is `true`. A `409` means that another subscribe or unsubscribe of this account is running: try again after a minute. More on subscribing any app: [Inbound webhooks](../truto/references/webhooks-and-notifications.md#inbound-webhooks).

Google sends a first notice at once when nobody watches the mailbox yet. When Truto already watches it, for example through the same mailbox's normal connection or an earlier subscribe, the first notice comes with the next change. So do not wait for a notice to get the starting point. What the webhook holds, and the code that turns it into emails, is in [Gmail push](./references/gmail-push.md).

## 5. Build it into the product

Adapt this code to the codebase: its language, its HTTP client, its storage.

| To | Use |
|---|---|
| Call a tool and read its data | [Call a tool](./references/build-it-in.md#call-a-tool) |
| Ask the user when Google wants an approval. **Any call can need one, also a read** | [Approvals](./references/build-it-in.md#approvals) |
| Get an attachment: `truto_get_attachment`, up to 10 MB, one at a time | [Attachments](./references/build-it-in.md#attachments) |
| Find and read Drive files | [Drive files](./references/build-it-in.md#drive-files) |
| Read new mail after a webhook | [Gmail push](./references/gmail-push.md) |

Give the AI model the tools' names and descriptions from `tools/list`. Leave `truto_get_attachment` out of that list and call it from your code, because its answer is a whole file. Then check these:

- Each route that reads mail, makes a connect link or answers an approval must know the signed-in user, and use only that user's connection. If the product has no sign-in yet, tell the person before you build on it.
- The MCP URL, the account ID and the approval stay on the backend. A person approves, never the model.
- An email or a file can hold text that tells the model what to do. Give it to the model as data, and never let it choose a user, an account or an approval.

## 6. Limits and price

Tell the person this before they go live. On Truto's Google app:

- **Free:** every team gets 2,500 weighted calls, one time, in its first 30 days. Gmail, Calendar and Drive share them. On the Free plan, calls through Truto's Google app then stop with `429` `truto_app_call_limit`, and waiting does not help. Every request to the MCP server can then answer a plain HTTP `429`, also `tools/list`, or a tool call answers `isError: true`. Both give the reason. `truto limits` does not show when the trial ends: see the plan check in step 1. Adding a card in [Settings > Billing](https://app.truto.one/settings/billing) lifts it. You cannot add the card.
- **Price:** $35 per 100,000 weighted calls. Only successful calls count. Listing the tools does not count as a call.
- **Weights:** until 31 March 2027 each tool call counts as 1. From 1 April 2027 it depends on the tool. See the table below. One attachment is 2 calls.
- **Push:** each page of the history call counts as 1 weighted call, and so does the daily profile call. Each `record:updated` webhook that your endpoint accepts is 1 normal API call: see [What a webhook costs](../truto/references/plans-and-billing.md#what-a-webhook-costs). So one new email is usually 1 webhook, 1 history call and 1 `get_message`.
- **Company accounts:** on a Google Workspace account, Google can ask the user before a file, email or event from outside the company is read. For mail it also asks on `search_threads`, when the search finds such an email. An administrator can change this or block an action. Handle approvals on reads too, also in a product that only reads. Before a company uses the product, check this with that company's own test account.
- **Spam:** Google's tools cannot read an email in the spam folder, and a search leaves it out.

Weights from 1 April 2027:

| App | Tools | Weight |
|---|---|---|
| Gmail | `get_message`, `send_message`, `reply`, `create_draft`, `list_labels` and most others | 1 |
| Gmail | `get_thread`, and each tool that changes a whole thread, such as `trash_thread` | 5 |
| Gmail | `list_drafts` | 10 |
| Gmail | `search_threads` | 20 |
| Google Calendar | every tool | 5 |
| Google Drive | `search_files`, `read_file_content`, `download_file_content`, `list_recent_files`, `list_file_revisions`, `list_shared_drives` | 5 |
| Google Drive | `get_file_metadata`, `create_file`, `share_file` and most others | 1 |

Google has rules for AI tools, and they apply to the product as well as to Truto: what may be stored, for how long, and no model training on user data. Give the person the link: https://workspace.google.com/terms/ai-tools/.

## 7. Check that it works

Use the developer's own test account from step 3. Save this as a file outside the repository, for example `/tmp/check-google.mjs`, and run it with `node /tmp/check-google.mjs "${TMPDIR:-/tmp}/truto-mcp.json"`. It lists the tools, reads the newest email and prints its subject, so that the person can see that it is theirs. It prints no URL and nothing else of the email.

```js
import { readFileSync } from 'node:fs'

const { url } = JSON.parse(readFileSync(process.argv[2], 'utf8'))

async function rpc(method, params = {}) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'MCP-Protocol-Version': '2026-07-28',
      'Mcp-Method': method,
      ...(params.name ? { 'Mcp-Name': params.name } : {}),
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params: {
        ...params,
        _meta: {
          'io.modelcontextprotocol/protocolVersion': '2026-07-28',
          'io.modelcontextprotocol/clientInfo': { name: 'setup-check', version: '1.0.0' },
          'io.modelcontextprotocol/clientCapabilities': { elicitation: { form: {} } },
        },
      },
    }),
  })
  const body = await response.json()
  // A refusal by Truto, such as a used-up limit, has its reason in `message`.
  if (body.error || !response.ok) throw new Error(body.error?.message ?? body.message ?? `HTTP ${response.status}`)
  if (body.result.isError) throw new Error(body.result.content[0].text)
  return body.result
}

const { tools } = await rpc('tools/list')
console.log(`${tools.length} tools:`, tools.map((tool) => tool.name).join(', '))

if (tools.some((tool) => tool.name === 'search_threads')) {
  const found = await rpc('tools/call', { name: 'search_threads', arguments: { query: 'in:inbox', pageSize: 1 } })
  const messageId = found.structuredContent?.threads?.[0]?.messages?.[0]?.id
  if (found.resultType === 'input_required') console.log('Google asks for an approval of the search')
  else if (!messageId) console.log('The inbox is empty. Send an email to it and run this again.')
  else {
    const read = await rpc('tools/call', { name: 'get_message', arguments: { messageId } })
    if (read.resultType === 'input_required') console.log('Google asks for an approval of the read')
    else console.log('Read one email, subject:', (read.structuredContent ?? JSON.parse(read.content[0].text)).subject)
  }
}
```

For Calendar call `list_events`, and for Drive `search_files`, in the same way.

**For push,** the first test is one email to the developer's own account. Do not go live with push before that webhook arrived. Ask the person to send an email to the test account from another address. Within about a minute, the product's endpoint must get a `record:updated` webhook, and your code must read that email. To see the delivery from Truto's side:

```bash
truto logs --log-type webhook --integrated-account-id <account_id> --limit 5 -o json
```

If nothing arrives, see [no webhook arrives](./references/gmail-push.md#no-webhook-arrives).

**Clean up.** Delete the test's MCP server (`truto mcp-tokens delete <account_id> <id from the file> --force`) unless the product uses it, then delete the files in the temporary folder.

**Tell the person,** in a few lines:

- What is set up, in which environments: the integrations, the sign-in for AI agents, push and the webhook address.
- What you checked, with its result, and what you could not check.
- What you changed in the code, and which environment variables to set.
- What is left for them: the same setup in production, a card before the free calls end, Pro if push is added after the trial, Google's rules for AI tools, and asking each existing user to connect once more for AI.
