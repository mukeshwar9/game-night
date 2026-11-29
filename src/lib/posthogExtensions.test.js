import { describe, it, expect, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import { EXTENSION_CHUNKS, installExtensionLoader } from './posthogExtensions'

const call = (ext, kind) => new Promise(resolve => ext.loadExternalDependency({}, kind, resolve))

describe('installExtensionLoader', () => {
  it('loads a known extension from its own chunk, then calls back without an error', async () => {
    const target = {}
    const chunk = vi.fn(() => Promise.resolve())
    installExtensionLoader(target, { 'lazy-recorder': chunk })
    await expect(call(target.__PosthogExtensions__, 'lazy-recorder')).resolves.toBeUndefined()
    expect(chunk).toHaveBeenCalledTimes(1)
  })

  it('passes a failed chunk load back as an error', async () => {
    const target = {}
    installExtensionLoader(target, { 'lazy-recorder': () => Promise.reject(new Error('offline')) })
    await expect(call(target.__PosthogExtensions__, 'lazy-recorder')).resolves.toEqual(new Error('offline'))
  })

  it('refuses anything not bundled (toolbar, script remote config, site apps) without fetching', async () => {
    const target = { __PosthogExtensions__: { loadExternalDependency: vi.fn(), other: 1 } }
    installExtensionLoader(target, {})
    const ext = target.__PosthogExtensions__
    expect(ext.other).toBe(1)
    await expect(call(ext, 'toolbar')).resolves.toMatch(/not bundled/)
    await expect(call(ext, 'remote-config')).resolves.toMatch(/not bundled/)
    await expect(call(ext, 'toString')).resolves.toMatch(/not bundled/)
    await expect(new Promise(resolve => ext.loadSiteApp({}, 'https://x/app.js', resolve))).resolves.toMatch(/not loaded/)
  })

  it('maps every extension the old full build carried inline', () => {
    // posthog-js's all-external-dependencies entry lists them, one require each.
    const src = readFileSync(new URL('../../node_modules/posthog-js/lib/src/entrypoints/all-external-dependencies.js', import.meta.url), 'utf8')
    const bundled = [...src.matchAll(/require\("\.\/([\w-]+)"\)/g)].map(m => m[1])
    expect(bundled.length).toBeGreaterThan(5)
    for (const kind of bundled) expect(EXTENSION_CHUNKS[kind], kind).toBeTypeOf('function')
    // The session recorder under every name PostHog's remote config can ask for.
    expect(EXTENSION_CHUNKS.recorder).toBe(EXTENSION_CHUNKS['lazy-recorder'])
    expect(EXTENSION_CHUNKS['posthog-recorder']).toBe(EXTENSION_CHUNKS['lazy-recorder'])
  })
})
