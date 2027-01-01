import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

/**
 * Checks what the skills tell an agent to do at the limits of a team that
 * isn't verified. Each rule holds for every paragraph, list item and table row
 * that `when` matches: one that does not match `needs` is reported.
 */
const RULES = [
  {
    // A write can be missing from the answer and still have gone through.
    name: 'A stopped batch: say `persist: true`, or link to "When a batch stops"',
    when: text =>
      /free_plan_batch_limit/.test(text) ||
      (/\bbatch/i.test(text) &&
        /only the rest|(?:whole|same|entire) batch|rest of the batch/i.test(text)),
    needs: /persist: true|#when-a-batch-stops/,
  },
  {
    // A unified answer is kept unless the resource has `persist: false`.
    name: 'Only a proxy write needs `persist: true` to be in the answer: say "proxy"',
    when: text => /\bwrites? without `persist: true`/i.test(text),
    needs: /\bproxy writes? without `persist: true`/i,
  },
  {
    // An event is kept and can be resent. A sync job's file is not.
    name: "The 10,000 webhook deliveries: name a sync job's file, or link to the limits",
    when: text =>
      /\b10,?000\b/.test(text) && /webhook|deliver(?:y|ies)/i.test(text),
    needs: /\bfiles?\b|#free-teams-that-arent-verified/i,
  },
  {
    name: '"Never drops a delivery" holds only at the plan\'s daily cap: name the cap',
    when: text =>
      /deliver(?:y|ies)/i.test(text) &&
      /\b(?:never|not|no) (?:\w+ )?(?:drop(?:s|ped)?|lost|lose[sn]?)\b/i.test(text),
    needs:
      /(?:\bcap\b|limit)[^.]*(?:never|not|no) (?:\w+ )?(?:drop|los)|reached; deliver/i,
  },
  {
    name: '"Truto has not verified" or "not verified" is not what people see on a Free team: say "Test connection"',
    when: text => /Truto has not verified|["“]not verified["”]/i.test(text),
    needs: /Test connection|Any other plan/i,
  },
  {
    // Such a team is refused as soon as it has 25.
    name: 'Over 25 connections: say what holds for a team that isn\'t verified',
    when: text => /\bover 25\b/i.test(text) && /connection/i.test(text),
    needs: /isn't verified|not verified/i,
  },
]

/** Each list item and table row by itself, and each paragraph as one text. */
function unitsOf(markdown) {
  return markdown
    .split(/\n\s*\n|\n(?=\s*(?:\||[-*] |\d+\. |#))/)
    .map(unit => unit.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
}

export function faultsIn(markdown) {
  return unitsOf(markdown).flatMap(unit =>
    RULES.filter(({ when, needs }) => when(unit) && !needs.test(unit)).map(
      ({ name }) => `${name}\n    ${unit.slice(0, 200)}`
    )
  )
}

function filesIn(path) {
  if (!statSync(path).isDirectory()) return [path]
  return readdirSync(path).flatMap(name => filesIn(join(path, name)))
}

/** Throws with every fault in the texts an agent reads. */
export function checkLimitTexts(root) {
  const files = ['skills', 'rules', 'playbooks', 'README.md', 'AGENTS.md']
    .flatMap(path => filesIn(join(root, path)))
    .filter(path => /\.(?:md|mdc|ya?ml)$/.test(path))
  const faults = files.flatMap(path =>
    faultsIn(readFileSync(path, 'utf-8')).map(
      fault => `${relative(root, path)}: ${fault}`
    )
  )
  if (faults.length > 0) {
    throw new Error(`Texts about limits to correct:\n${faults.join('\n')}`)
  }
  return files.length
}
