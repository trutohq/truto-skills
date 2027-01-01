import assert from 'node:assert/strict'
import { test } from 'node:test'
import { join } from 'node:path'
import { checkLimitTexts, faultsIn } from './check-limit-texts.mjs'

// Run with `node --test scripts/check-limit-texts.test.mjs`.

test('the skills, rules and playbooks have no fault', () => {
  assert.ok(checkLimitTexts(join(import.meta.dirname, '..')) > 40)
})

const WRONG = [
  // A stopped batch.
  '| 402 `free_plan_batch_limit` | The batch stopped | Send the rest |',
  'When a batch stops early, send only the rest in a new one.',
  '- Do not repeat the whole batch after a stop. The answer holds all it did.',
  '1. On `free_plan_batch_limit`, read `requests_made` and go on from there.',
  'A write without `persist: true` is missing from the answer.',
  '- Look first: writes without `persist: true` are not in `result`.',
  // The webhook limit.
  'A team can get 10,000 webhooks a day. Later events are kept as `failed`.',
  '| Webhook deliveries | 10000 in 24 hours | Resend them later |',
  'After 10,000 deliveries Truto keeps everything: resend it the next day.',
  'Truto never drops a delivery.',
  'Deliveries are not lost, whatever the plan.',
  // What people see, and the connections.
  'An unverified team shows the "not verified" screen to end users.',
  'Adding a card removes the “not verified” banner.',
  'Your customers read "Truto has not verified Acme" when they connect.',
  '| 402 `free_plan_connection_limit` | Over 25 connections on Free | Delete one |',
]
for (const text of WRONG) {
  test(`finds: ${text}`, () => {
    assert.equal(faultsIn(`Before.\n\n${text}\n\nAfter.`).length, 1)
  })
}

const RIGHT = [
  '| `free_plan_batch_limit` | [Find what is left](./x.md#when-a-batch-stops) |',
  'A proxy write without `persist: true` is missing from the answer.',
  'Adding a card removes the "Test connection" notice.',
  'A batch takes an account and a list of resources.',
  "Over 10,000 webhook deliveries, events are kept. A sync job's file is not.",
  'A search returns at most 10,000 records.',
  'At the webhook-delivery cap, deliveries are never dropped.',
  'On any other plan, people see "Truto has not verified Acme".',
]
for (const text of RIGHT) {
  test(`leaves: ${text}`, () => assert.deepEqual(faultsIn(text), []))
}
