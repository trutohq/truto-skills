# New mail from Gmail, by push

How a product gets each new email without searching. The setup comes first: [step 4 of the skill](../SKILL.md#4-turn-on-new-mail-push-gmail-only-if-asked).

The loop: a webhook says that the mailbox changed > ask which messages are new since the stored history ID > read each one with `get_message` > store the new history ID.

## The webhook

```json
{
  "event": "record:updated",
  "payload": {
    "resource": "emails/emails",
    "records": [{ "email_address": "ada@example.com", "history_id": "9876543210" }],
    "integrated_account_id": "7f3c2a1e-5b9d-4e8f-a2c1-3d4e5f6a7b8c",
    "raw_event_type": "history_changed"
  }
}
```

It holds no email and no message ID. `history_id` can be a number or a string: store it as a string.

In the handler:

1. Check `X-Truto-Signature` on the raw body with the webhook's `secret`. See [how to verify](../../truto/references/webhooks-and-notifications.md#verify-and-respond).
2. Go on only for `payload.resource` `emails/emails` and a connection made for AI. If the same mailbox also has a normal connection, each change can send one webhook for each of them.
3. Put the work in a queue and answer `200`. Handle one webhook at a time for each account.

## From a webhook to the new emails

`store` and `readEmail` are the product's own. `readEmail` calls `get_message` ([Call a tool](./build-it-in.md#call-a-tool)).

```ts
type Store = {
  getHistoryId(accountId: string): Promise<string | null>
  setHistoryId(accountId: string, historyId: string): Promise<void>
  isDone(accountId: string, messageId: string): Promise<boolean>
  markDone(accountId: string, messageId: string): Promise<void>
}

export async function onMailboxChanged(
  accountId: string,
  newId: string,
  store: Store,
  readEmail: (accountId: string, messageId: string) => Promise<void>
) {
  const storedId = await store.getHistoryId(accountId)
  if (!storedId) {
    // The first notice, sent when the account was subscribed: the starting point.
    await store.setHistoryId(accountId, newId)
    return
  }

  let cursor: string | null = null
  do {
    const query = new URLSearchParams({
      integrated_account_id: accountId,
      startHistoryId: storedId,
      historyTypes: 'messageAdded',
      labelId: 'INBOX',
    })
    if (cursor) query.set('next_cursor', cursor)
    const response = await fetch(`https://api.truto.one/proxy/history?${query}`, {
      headers: { Authorization: `Bearer ${process.env.TRUTO_API_TOKEN}` },
    })
    if (!response.ok) throw new Error(`History call failed: ${response.status}`)
    const page: any = await response.json()
    for (const record of page.result ?? []) {
      for (const { message } of record.messagesAdded ?? []) {
        if (await store.isDone(accountId, message.id)) continue
        await readEmail(accountId, message.id)
        await store.markDone(accountId, message.id)
      }
    }
    cursor = page.next_cursor
  } while (cursor)

  // Only now, after the last page. Never replace an ID with a lower one.
  if (BigInt(newId) > BigInt(storedId)) await store.setHistoryId(accountId, newId)
}
```

Call it with `String(payload.records[0].history_id)`.

- **Store the new ID last.** If you store it before the last page is read, you lose the emails between the two IDs.
- **Keep `labelId=INBOX`.** Without it, the list also has the user's sent mail and drafts.
- **Skip what you have read,** because Google can send a notice twice. Skip a message that the user has deleted since.
- Keep one history ID for each connection.

## Once a day, without a webhook

Google can send a notice late or not at all. So once a day, for each connection, get the mailbox's current history ID and run the same function with it:

```bash
curl 'https://api.truto.one/custom/gmail/v1/users/me/profile?integrated_account_id=<account_id>' \
  -H "Authorization: Bearer $TRUTO_API_TOKEN"
```

The ID is in `result.historyId`. This call returns no email. It is the one use of the Custom API here.

## The history call answers 404

Google no longer knows the stored ID. It keeps one for at least a week as a rule, but sometimes only for a few hours.

1. Get the current history ID as above, and keep it aside.
2. Search once with `search_threads` for the mail since the last read, for example `in:inbox after:2026/12/01`. Use the day before the last read, and follow `nextPageToken`.
3. Read the messages you do not have yet. Compare message IDs, not threads: a reply in an old conversation keeps the thread's ID.
4. Then store the history ID from point 1.

## The account is not ready

`has_webhook_lookup_key` is not `true`:

1. Check that push is on: `truto environment-integrations show-override <environment_integration_id> -o json` must have `shared_app_webhooks: true`.
2. If the account connected before push was turned on, run this, wait a minute, and read the account again:

   ```bash
   curl -X POST https://api.truto.one/integrated-account/run-post-install-actions \
     -H "Authorization: Bearer $TRUTO_API_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"id": "<account_id>"}'
   ```

3. If it stays `false`, check that the scopes the account granted include `https://www.googleapis.com/auth/userinfo.email`. Without it, the user connects again.

## No webhook arrives

Check in this order:

1. `truto integrated-accounts subscribe-webhook <account_id>` ends with no error. Run it again after the account reconnects. If the answer has `renewal_retry: true`, run it again.
2. The Emails Unified API is installed in this environment, and 5 minutes have passed since.
3. The webhook is in the same environment, active, and has `record:updated`: `truto webhooks list -o json`.
4. `truto logs --log-type webhook --integrated-account-id <account_id> --limit 5 -o json` shows what the endpoint answered. Fix the endpoint if it is not a 2xx.

**If you unsubscribe or delete the normal connection of the same mailbox,** the notices stop for both connections. Subscribe the connection for AI again right away.

## With the person's own Google client

Google then sends its notices to a topic in the person's own Google Cloud project, and the product reads them there. Truto sends no webhook for them. Follow [Use your own Google client](https://truto.one/docs/guides/integrations/google-ai-agents#use-your-own-google-client), and subscribe each connection with the topic:

```bash
truto integrated-accounts subscribe-webhook <account_id> --args '{"topic_name":"projects/<project_id>/topics/<topic>"}'
```

## Calendar and Drive

Truto sends no webhook for Calendar changes. Google can send them [to the product's own endpoint](https://truto.one/docs/guides/webhooks/managed-vendor-webhooks#get-calendar-changes-at-your-own-endpoint); read the events with `list_events` after a notice. For Drive, see [Receive file changes as webhooks](https://truto.one/docs/integration-guides/googledrive#receive-file-changes-as-webhooks).
