// The game-art style pref. Intent (the POP POSTER rollout answer): POP POSTER is
// the default, the other looks stay in Settings and a saved choice stays. A saved
// id of a retired look (pixel OBJECT and CAST, BOLD png, SOFT svg) lands on the
// default.
import { afterEach, describe, expect, it, vi } from 'vitest'

function stubStorage(initial) {
  const store = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) })
  return store
}

// The module reads the pref once at import time, so each case imports it fresh.
async function load(initial = {}) {
  vi.resetModules()
  const store = stubStorage(initial)
  const mod = await import('./gameArtStyle')
  return { mod, store }
}

afterEach(() => vi.unstubAllGlobals())

describe('game art style pref', () => {
  it('defaults to POP POSTER', async () => {
    const { mod } = await load()
    expect(mod.getGameArtStyle()).toBe('poster')
  })

  it.each(['object', 'cast'])('migrates a saved retired pixel %s style to POP POSTER', async (retired) => {
    const { mod, store } = await load({ 'retro-gameart': retired })
    expect(mod.getGameArtStyle()).toBe('poster')
    expect(store.get('retro-gameart')).toBe('poster')
  })

  it.each(['cutpaper', 'toon', 'scene', 'icons'])('keeps a saved %s choice', async (id) => {
    const { mod, store } = await load({ 'retro-gameart': id })
    expect(mod.getGameArtStyle()).toBe(id)
    expect(store.get('retro-gameart')).toBe(id)
  })

  it('applyGameArtStyle stores a valid id and falls back to the default for an unknown one', async () => {
    const { mod, store } = await load()
    expect(mod.applyGameArtStyle('toon')).toBe('toon')
    expect(store.get('retro-gameart')).toBe('toon')
    expect(mod.applyGameArtStyle('object')).toBe('poster')
    expect(store.get('retro-gameart')).toBe('poster')
  })

  it('works without storage', async () => {
    vi.resetModules()
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') } })
    const mod = await import('./gameArtStyle')
    expect(mod.getGameArtStyle()).toBe('poster')
    expect(mod.applyGameArtStyle('toon')).toBe('toon')
  })
})
