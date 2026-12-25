// `npm run lint`: ESLint over the whole repo, re-checking only files whose
// content changed since they were last linted. Unchanged files replay their
// stored errors and warnings, so the output and exit code match a full run.
// `npx eslint .` is the run without a cache.
//
// Most of a full run is the React Compiler analysis in
// eslint-plugin-react-hooks. It reads one file at a time, which is what makes
// a per-file cache safe: a rule that looks across files (import/no-cycle, a
// typed rule) would go stale here.

import { execFileSync, spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { cacheKey, seedCache, shareCache } from './lint-cache.mjs'

const root = fileURLToPath(new URL('..', import.meta.url)).replace(/[\\/]$/, '')
const key = cacheKey(root)
const local = join(root, 'node_modules', '.cache', 'eslint', key)

// The folder every worktree of this clone shares; null outside a git checkout.
function gitCommonDir() {
  try {
    const dir = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
    return resolve(root, dir.trim())
  } catch {
    return null
  }
}

const common = gitCommonDir()
const cache = common && { root, local, shared: join(common, 'eslint-cache', key) }

// Sharing only saves time: a cache that cannot be read or written must not
// turn a passing lint into a failing one.
function quietly(step) {
  try {
    if (cache) step(cache)
  } catch (error) {
    console.warn(`lint cache not shared: ${error.message}`)
  }
}

quietly(seedCache)
const { status } = spawnSync(
  process.execPath,
  [
    join(root, 'node_modules', 'eslint', 'bin', 'eslint.js'), '.',
    '--cache', '--cache-strategy', 'content', '--cache-location', local,
    ...process.argv.slice(2),
  ],
  { cwd: root, stdio: 'inherit' },
)
quietly(shareCache)
process.exit(status ?? 1)
