// Where `npm run lint` keeps ESLint's per-file results, and how a fresh
// checkout borrows them from another worktree of the same clone.

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, sep } from 'node:path'

const ROOT_MARK = '<checkout>/'
const KEEP_MS = 30 * 24 * 60 * 60 * 1000

// A result may be reused only under the same rules, plugins and Node. ESLint
// checks its own version, the config and each plugin's version; the lockfile
// adds what those plugins load themselves (the React Compiler is one).
export function cacheKey(root, nodeVersion = process.version) {
  const hash = createHash('sha256').update(nodeVersion)
  for (const file of ['package-lock.json', 'eslint.config.js']) hash.update(readFileSync(join(root, file)))
  return hash.digest('hex').slice(0, 16)
}

// ESLint keys its cache by absolute path, inside JSON strings.
const rootInJson = (root) => JSON.stringify(root + sep).slice(1, -1)
export const toShared = (text, root) => text.replaceAll(rootInJson(root), ROOT_MARK)
export const fromShared = (text, root) => text.replaceAll(ROOT_MARK, rootInJson(root))

// Written beside the target and renamed, so a lint in another worktree never
// reads half a file.
function writeWhole(file, text) {
  mkdirSync(dirname(file), { recursive: true })
  const partial = `${file}.${process.pid}`
  writeFileSync(partial, text)
  renameSync(partial, file)
}

export function seedCache({ root, local, shared }) {
  if (existsSync(local) || !existsSync(shared)) return false
  writeWhole(local, fromShared(readFileSync(shared, 'utf8'), root))
  return true
}

export function shareCache({ root, local, shared, now = Date.now() }) {
  if (!existsSync(local)) return
  writeWhole(shared, toShared(readFileSync(local, 'utf8'), root))
  const dir = dirname(shared)
  for (const name of readdirSync(dir)) {
    const file = join(dir, name)
    if (now - statSync(file).mtimeMs > KEEP_MS) rmSync(file, { force: true })
  }
}
