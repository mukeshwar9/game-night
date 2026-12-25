#!/usr/bin/env node
// Splits the end-to-end specs across CI runners by how long each spec takes.
//
//   npm run test:e2e -- $(node scripts/e2e-shards.mjs 2/6)      # run part 2 of 6
//   gh run view <run id> --log | grep 'Browser tests' | node scripts/e2e-shards.mjs --record
//
// Playwright's own --shard splits by test count. A two-player race takes a
// minute and a solo page check one second, so its slowest part of six ran more
// than twice as long as an even split. Timings live in tests/e2e/durations.json
// and only steer the balance: every spec on disk is always in exactly one part,
// timed or not, so stale numbers cost time and never coverage.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { stripVTControlCharacters } from 'node:util'

const SPEC_DIR = fileURLToPath(new URL('../tests/e2e/', import.meta.url))
const TIMINGS = fileURLToPath(new URL('../tests/e2e/durations.json', import.meta.url))

// Seconds assumed for a spec with no timing yet: about twice the average, so a
// slow newcomer does not tip an already full part over.
export const UNTIMED_SECONDS = 60

export const listSpecs = () => readdirSync(SPEC_DIR).filter(f => f.endsWith('.spec.js')).sort()
export const readTimings = () => JSON.parse(readFileSync(TIMINGS, 'utf8'))

// Longest first, each onto the emptiest part. The order is fixed (seconds, then
// name) because every runner works the plan out for itself and they must agree.
export function planShards(specs, timings, count) {
  const cost = (spec) => timings[spec] ?? UNTIMED_SECONDS
  const parts = Array.from({ length: count }, () => ({ seconds: 0, specs: [] }))
  const byCost = [...specs].sort((a, b) => cost(b) - cost(a) || (a < b ? -1 : 1))
  for (const spec of byCost) {
    const part = parts.reduce((least, p) => (p.seconds < least.seconds ? p : least))
    part.seconds += cost(spec)
    part.specs.push(spec)
  }
  return parts
}

// Seconds per spec from Playwright's list reporter. Failed attempts are left
// out (a timeout says nothing about the spec) and skipped tests cost nothing.
export function timingsFromLog(log) {
  const unit = { ms: 0.001, s: 1, m: 60 }
  const seconds = {}
  for (const line of log.split('\n')) {
    const m = /([✓-])\s+\d+ \[\w+\] › tests\/e2e\/([\w-]+\.spec\.js):\d+:\d+ › .*?(?:\(([\d.]+)(ms|s|m)\))?\s*$/.exec(line)
    if (m) seconds[m[2]] = (seconds[m[2]] ?? 0) + (m[1] === '✓' && m[3] ? Number(m[3]) * unit[m[4]] : 0)
  }
  return seconds
}

function record() {
  const measured = timingsFromLog(stripVTControlCharacters(readFileSync(0, 'utf8')))
  const known = readTimings()
  const next = {}
  for (const spec of listSpecs()) {
    const value = measured[spec] ?? known[spec]
    if (value !== undefined) next[spec] = Math.round(value)
  }
  writeFileSync(TIMINGS, `${JSON.stringify(next, null, 2)}\n`)
  console.log(`Recorded ${Object.keys(measured).length} specs in tests/e2e/durations.json`)
}

function main(arg) {
  if (arg === '--record') return record()
  const [, part, count] = (/^(\d+)\/(\d+)$/.exec(arg ?? '') ?? []).map(Number)
  if (!(part >= 1 && part <= count)) {
    console.error('usage: node scripts/e2e-shards.mjs <part>/<parts> | --record')
    process.exit(2)
  }
  const { specs } = planShards(listSpecs(), readTimings(), count)[part - 1]
  // An empty list would make Playwright run every spec.
  if (!specs.length) {
    console.error(`Part ${part} of ${count} has no specs: use fewer parts.`)
    process.exit(1)
  }
  console.log(specs.map(s => `tests/e2e/${s}`).join(' '))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv[2])
