import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cached } from '../../scripts/emulator-tools.mjs'

describe('cached', () => {
  let root
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'emulator-tools-')) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('builds once and hands the same folder to later callers', async () => {
    const build = vi.fn((work) => writeFileSync(join(work, 'tool'), 'v1'))
    const first = await cached('tool-1', build, root)
    expect(readFileSync(join(first, 'tool'), 'utf8')).toBe('v1')
    expect(await cached('tool-1', build, root)).toBe(first)
    expect(build).toHaveBeenCalledTimes(1)
  })

  it('gives two callers that start together one complete folder', async () => {
    const build = async (work) => {
      writeFileSync(join(work, 'a'), 'whole')
      await new Promise(resolve => setTimeout(resolve, 20))
      writeFileSync(join(work, 'b'), 'whole')
    }
    const [one, two] = await Promise.all([cached('tool-1', build, root), cached('tool-1', build, root)])
    expect(one).toBe(two)
    expect(readdirSync(one)).toEqual(['a', 'b'])
    expect(readdirSync(root)).toEqual(['tool-1'])
  })

  it('leaves nothing behind when a build fails, so the next run tries again', async () => {
    await expect(cached('tool-1', () => { throw new Error('offline') }, root)).rejects.toThrow('offline')
    expect(readdirSync(root)).toEqual([])
    const folder = await cached('tool-1', () => {}, root)
    expect(existsSync(folder)).toBe(true)
  })
})
