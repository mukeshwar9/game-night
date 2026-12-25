import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { buildKey } from '../../scripts/e2e-build.mjs'

let root
const write = (file, text) => {
  mkdirSync(dirname(join(root, file)), { recursive: true })
  writeFileSync(join(root, file), text)
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'e2e-build-'))
  // GIT_DIR and friends would point these commands at the repo running the tests.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))
  execFileSync('git', ['init', '-q'], { cwd: root, env })
  write('.gitignore', '*.local\ndist-e2e/\n')
  write('src/main.jsx', 'one')
  write('src/lib/a.test.js', 'one')
  write('tests/e2e/a.spec.js', 'one')
  write('README.md', 'one')
  execFileSync('git', ['add', '-A'], { cwd: root, env })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('buildKey', () => {
  it('stays the same while only tests, docs and the build itself change', () => {
    const key = buildKey(root, {})
    write('src/lib/a.test.js', 'two')
    write('tests/e2e/a.spec.js', 'two')
    write('tests/e2e/new.spec.js', 'one')
    write('README.md', 'two')
    write('dist-e2e/index.html', 'built')
    expect(buildKey(root, { E2E_PORT: '1' })).toBe(key)
  })

  it.each([
    ['an edited source file', () => write('src/main.jsx', 'two')],
    ['a new file git does not know yet', () => write('src/new.js', 'one')],
    ['a deleted source file', () => rmSync(join(root, 'src/main.jsx'))],
    ['a config file nobody listed', () => write('some.config.js', 'one')],
    ['a local .env file git ignores', () => write('.env.local', 'VITE_X=1')],
  ])('changes with %s', (_, change) => {
    const key = buildKey(root, {})
    change()
    expect(buildKey(root, {})).not.toBe(key)
  })

  it('changes with a VITE_ variable, such as the emulator port', () => {
    expect(buildKey(root, { VITE_EMULATOR_DB_PORT: '9001' })).not.toBe(buildKey(root, { VITE_EMULATOR_DB_PORT: '9000' }))
  })
})
