// `npm run test:changed`: the unit tests a change can break, for the runs
// between edits. The whole suite is `npm test`, and CI runs it on every pull
// request.
//
//   npm run test:changed                       since the branch left origin/main
//   npm run test:changed -- HEAD               uncommitted edits only
//   npm run test:changed -- HEAD --reporter=dot
//
// Vitest finds the tests whose imports reach a changed file. A test that opens
// files instead (theme tokens, rules text, picture hashes) has no import to
// follow, so every one of those runs each time.

import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const vitest = join(root, 'node_modules', 'vitest', 'vitest.mjs')
const args = process.argv.slice(2)
const since = args[0] && !args[0].startsWith('-') ? args.shift() : 'origin/main'

const git = (...command) => execFileSync('git', command, { cwd: root, encoding: 'utf8' }).trim()

// From where the branch left: main's own newer commits are not this change.
const base = git('merge-base', since, 'HEAD')
const reached = JSON.parse(execFileSync(process.execPath, [vitest, 'list', '--filesOnly', '--json', '--changed', base], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }))
  .map(({ file }) => relative(root, file))
const all = git('ls-files', '--cached', '--others', '--exclude-standard', '--', 'src/*.test.js', 'src/*.test.jsx')
  .split('\n').filter((file) => existsSync(join(root, file)))
const readsFiles = all.filter((file) => /\b(readFile|readdir|existsSync|import\.meta\.glob)/.test(readFileSync(join(root, file), 'utf8')))
const files = [...new Set([...reached, ...readsFiles])].sort()

console.log(`${files.length} of ${all.length} test files: ${reached.length} import something changed since ${base.slice(0, 8)}, the rest read files directly.`)
const { status } = spawnSync(process.execPath, [vitest, 'run', ...files, ...args], { cwd: root, stdio: 'inherit' })
process.exit(status ?? 1)
