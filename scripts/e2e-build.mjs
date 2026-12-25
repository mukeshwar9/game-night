// The production build the browser tests run against (E2E_PREVIEW=1), made only
// when something that goes into it changed since dist-e2e/ was built.
//
//   node scripts/e2e-build.mjs [--force]
//
// The build stamps the commit it was made from as the error-report release; a
// reused build keeps the older stamp, which nothing in the tests reads.

import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const OUT_DIR = 'dist-e2e'

// Left out by name, so a new folder or config file counts as an input until
// someone says it is not one.
const NOT_INPUTS = /^(tests|docs|functions|worker|ios|android|\.github|\.claude|\.lavish)\/|\.md$|\.test\.jsx?$|^(playwright|vitest|vitest\.rules|eslint)\.config\.js$|^database\.rules\.json$/

const git = (root, args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 }).split('\0').filter(Boolean)

export function inputFiles(root) {
  const files = git(root, ['ls-files', '-z', '--cached', '--others', '--exclude-standard'])
  // Vite reads .env files too, and git ignores the local ones.
  const env = readdirSync(root).filter((name) => /^\.env(\.|$)/.test(name))
  return [...new Set([...files, ...env])].filter((file) => !NOT_INPUTS.test(file)).sort()
}

export function buildKey(root, env = process.env) {
  const hash = createHash('sha256').update(process.version)
  for (const name of Object.keys(env).filter((key) => key.startsWith('VITE_')).sort()) hash.update(`\0${name}=${env[name]}`)
  for (const file of inputFiles(root)) {
    const path = join(root, file)
    // Deleted but not committed yet: still listed by git, gone from the build.
    if (!existsSync(path) || !lstatSync(path).isFile()) continue
    hash.update(`\0${file}\0`).update(readFileSync(path))
  }
  return hash.digest('hex')
}

const isScript = process.argv[1] === fileURLToPath(import.meta.url)
if (isScript) {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const stamp = join(root, OUT_DIR, '.build-key')
  const key = buildKey(root)
  if (!process.argv.includes('--force') && existsSync(stamp) && readFileSync(stamp, 'utf8') === key) {
    console.log(`${OUT_DIR}/ is up to date, not building again (node scripts/e2e-build.mjs --force builds anyway)`)
    process.exit(0)
  }
  const { status } = spawnSync(
    process.execPath,
    [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--mode', 'emulator', '--outDir', OUT_DIR, '--emptyOutDir'],
    { cwd: root, stdio: 'inherit' },
  )
  // An edit made while Vite was reading would be missing from the build but
  // present in a key taken now, so keep the key from before.
  if (status === 0) writeFileSync(stamp, key)
  process.exit(status ?? 1)
}
