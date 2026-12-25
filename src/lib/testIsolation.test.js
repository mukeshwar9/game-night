import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { splitByIsolation } from '../../scripts/test-isolation.mjs'

let root
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'test-isolation-'))
  mkdirSync(join(root, 'src', 'lib'), { recursive: true })
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

it('gives a process of its own to every file that can change what others see', () => {
  const files = {
    'plain.test.js': "import { add } from './add'\nit('adds', () => expect(add(1, 1)).toBe(2))",
    'fn.test.jsx': 'const done = vi.fn()',
    'mock.test.js': "vi.mock('./add')",
    'timers.test.js': 'vi.useFakeTimers()',
    'storage.test.js': 'globalThis.localStorage = {}',
    'random.test.js': 'Math.random = () => 0',
    'notATest.js': 'vi.mock()',
  }
  for (const [name, text] of Object.entries(files)) writeFileSync(join(root, 'src', 'lib', name), text)
  expect(splitByIsolation(root)).toEqual({
    own: ['mock', 'random', 'storage', 'timers'].map((name) => `src/lib/${name}.test.js`),
    shared: ['src/lib/fn.test.jsx', 'src/lib/plain.test.js'],
  })
})
