import { mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ESLint } from 'eslint'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cacheKey, seedCache, shareCache } from '../../scripts/lint-cache.mjs'

let base
beforeEach(() => { base = mkdtempSync(join(tmpdir(), 'lint-cache-')) })
afterEach(() => rmSync(base, { recursive: true, force: true }))

function checkout(name, files) {
  const root = join(base, name)
  mkdirSync(root)
  for (const [file, text] of Object.entries(files)) writeFileSync(join(root, file), text)
  return { root, local: join(root, '.cache', 'k'), shared: join(base, 'git', 'k') }
}

// Lints a checkout and returns its messages plus the files a rule really ran on.
async function lint({ root, local }) {
  const linted = []
  const seen = {
    meta: { type: 'problem', schema: [] },
    create: (context) => ({ Program: () => { linted.push(context.filename.slice(root.length + 1)) } }),
  }
  const eslint = new ESLint({
    cwd: root, cache: true, cacheStrategy: 'content', cacheLocation: local, overrideConfigFile: true,
    overrideConfig: [{ plugins: { t: { meta: { name: 't', version: '1' }, rules: { seen } } }, rules: { 't/seen': 'error', 'no-undef': 'error' } }],
  })
  const results = await eslint.lintFiles(['*.js'])
  return { linted: linted.sort(), messages: Object.fromEntries(results.map(r => [r.filePath.slice(root.length + 1), r.messages.map(m => m.message)])) }
}

describe('lint cache shared between worktrees', () => {
  it('replays another checkout\'s results and lints only what differs', async () => {
    const a = checkout('a', { 'ok.js': 'export const a = 1\n', 'bad.js': 'missing()\n', 'edit.js': 'export const b = 1\n' })
    const first = await lint(a)
    expect(first.linted).toEqual(['bad.js', 'edit.js', 'ok.js'])
    shareCache(a)

    const b = checkout('b', { 'ok.js': 'export const a = 1\n', 'bad.js': 'missing()\n', 'edit.js': 'gone()\n' })
    expect(seedCache(b)).toBe(true)
    const second = await lint(b)
    expect(second.linted).toEqual(['edit.js'])
    expect(second.messages).toEqual({ 'ok.js': [], 'bad.js': ["'missing' is not defined."], 'edit.js': ["'gone' is not defined."] })
  })

  it('keeps a checkout\'s own cache once it has one', () => {
    const a = checkout('a', { 'x.js': '' })
    mkdirSync(join(a.root, '.cache')); mkdirSync(join(base, 'git'))
    writeFileSync(a.local, 'mine'); writeFileSync(a.shared, 'theirs')
    expect(seedCache(a)).toBe(false)
    expect(readFileSync(a.local, 'utf8')).toBe('mine')
  })

  it('drops shared caches nobody has written for a month', () => {
    const a = checkout('a', { 'x.js': '' })
    mkdirSync(join(a.root, '.cache')); mkdirSync(join(base, 'git'))
    writeFileSync(a.local, '[]')
    const old = join(base, 'git', 'old')
    writeFileSync(old, '[]'); utimesSync(old, 1, 1)
    shareCache(a)
    expect(existsSync(old)).toBe(false)
    expect(existsSync(a.shared)).toBe(true)
  })

  it('changes key with the lockfile, the lint config and Node', () => {
    const files = { 'package-lock.json': '{}', 'eslint.config.js': 'export default []' }
    const { root } = checkout('a', files)
    const key = cacheKey(root, 'v1')
    expect(cacheKey(root, 'v1')).toBe(key)
    expect(cacheKey(root, 'v2')).not.toBe(key)
    for (const file of Object.keys(files)) {
      writeFileSync(join(root, file), `${files[file]} `)
      expect(cacheKey(root, 'v1')).not.toBe(key)
      writeFileSync(join(root, file), files[file])
    }
  })
})
