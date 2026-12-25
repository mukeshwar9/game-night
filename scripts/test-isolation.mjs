// Sorts the unit tests for vitest.config.js: `own` may change something other
// files would see and needs a process to itself, `shared` does not.

import { readdirSync, readFileSync } from 'node:fs'
import { join, sep } from 'node:path'

// Any mention counts, even in a comment: a wrong "own" costs a process start, a
// wrong "shared" makes another file fail by run order. vi.fn() stays inside the
// file that made it; mocks, stubs, spies, fake timers and module resets do not.
const TOUCHES_OUTSIDE = /\bvi\.(?!fn\b)|\b(globalThis|global|window|document|navigator|localStorage|sessionStorage|process|defineProperty)\b|\b(Math|Date|performance|crypto|console)\.\w+ *=[^=]/

export function splitByIsolation(root) {
  const files = readdirSync(join(root, 'src'), { recursive: true })
    .filter((file) => /\.test\.jsx?$/.test(file))
    .map((file) => `src/${file.split(sep).join('/')}`)
    .sort()
  const own = files.filter((file) => TOUCHES_OUTSIDE.test(readFileSync(join(root, file), 'utf8')))
  return { own, shared: files.filter((file) => !own.includes(file)) }
}
