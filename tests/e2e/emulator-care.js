// Keeps one Database emulator usable for a whole run, and ends the run when it
// is gone.
//
// The emulator records every rule evaluation for its coverage report and never
// frees the record. One online race adds about 8 MB a second, so a long run
// fills the Java heap, and every later test then waits out its timeout, twice,
// against a dead server. The one thing that starts a new record is loading rules
// whose text differs from the loaded ones, so this reloads the same rules under
// a numbered comment. Open listeners and pending writes carry on across it.
import { DB_ORIGIN } from './emulator.js'

// A reload holds up other writes for about half a second while the emulator
// reads the rules again. Two races side by side add some 500 MB in this time,
// which the default heap (a quarter of the computer's memory) has room for.
const EVERY_MS = 30_000
// Well past any pause seen on a busy machine: a request has 15 s, three in a row.
const REQUEST_MS = 15_000
const RETRY_MS = 2_000
const TRIES = 3

const MARK = '\n// reload '
const RULES_URL = `${DB_ORIGIN}/.settings/rules.json?ns=demo-game-night-default-rtdb`

async function request(url, init) {
  const res = await fetch(url, { ...init, headers: { Authorization: 'Bearer owner' }, signal: AbortSignal.timeout(REQUEST_MS) })
  const text = await res.text()
  if (!res.ok) throw new Error(`${res.status} ${text.slice(0, 200)}`)
  return text
}

export async function reloadRules(count, url = RULES_URL) {
  const rules = (await request(url)).split(MARK)[0]
  await request(url, { method: 'PUT', body: `${rules}${MARK}${count}\n` })
}

// Runs `reload` every `everyMs`; after `tries` failures in a row calls `onDead`
// once with the last error and stops. Returns the function that stops it.
export function tendEmulator({ reload = reloadRules, onDead, everyMs = EVERY_MS, retryMs = RETRY_MS, tries = TRIES }) {
  let timer
  let stopped = false
  let count = 0
  let failures = 0
  const tick = async () => {
    try {
      await reload(++count)
      failures = 0
    } catch (error) {
      if (stopped) return
      if (++failures >= tries) {
        stopped = true
        onDead(error)
      }
    }
    if (!stopped) timer = setTimeout(tick, failures ? retryMs : everyMs)
  }
  timer = setTimeout(tick, everyMs)
  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
