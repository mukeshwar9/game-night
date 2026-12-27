// Intent: an unblock made on one device is not undone by another device that
// still holds the block (audit finding B14-02), and a block made before it
// reached the account is still uploaded.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const account = vi.hoisted(() => ({ blocks: {}, listener: null, offline: false }))

vi.mock('./auth', () => ({ getUid: () => 'me' }))
// The account's blocks/{uid} node, echoing writes to the listener the way the
// database does before the server has accepted them.
vi.mock('./social', () => {
  const echo = () => account.listener?.({ ...account.blocks })
  return {
    subscribeBlocks: (cb) => { account.listener = cb; echo(); return () => { account.listener = null } },
    blockUser: (uid, name) => {
      account.blocks = { ...account.blocks, [uid]: { name, at: 2 } }
      echo()
      return account.offline ? new Promise(() => {}) : Promise.resolve()
    },
    unblockUser: async (uid) => {
      account.blocks = Object.fromEntries(Object.entries(account.blocks).filter(([id]) => id !== uid))
      echo()
    },
  }
})

const storage = new Map()
vi.stubGlobal('localStorage', {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
})

// A fresh module is a fresh page load on the same device.
async function openApp() {
  vi.resetModules()
  const mute = await import('./mute.js')
  mute.startBlockSync()
  await Promise.resolve()
  return mute
}

beforeEach(() => {
  storage.clear()
  Object.assign(account, { blocks: {}, listener: null, offline: false })
})

describe('block sync', () => {
  it('keeps a player unblocked after the unblock was made on another device', async () => {
    const before = await openApp()
    await before.blockPlayer('rival', 'Rex')
    account.blocks = {} // unblocked on the other device while this one was closed
    const after = await openApp()
    expect(after.isMuted('rival')).toBe(false)
    expect(account.blocks).toEqual({})
  })

  it('does the same for a block that arrived from the other device', async () => {
    account.blocks = { rival: { name: 'Rex', at: 1 } }
    expect((await openApp()).isMuted('rival')).toBe(true)
    account.blocks = {}
    expect((await openApp()).isMuted('rival')).toBe(false)
    expect(account.blocks).toEqual({})
  })

  it('uploads a block the account never had', async () => {
    storage.set('gn-muted-players', JSON.stringify({ rival: { name: 'Rex', at: 1 } }))
    expect((await openApp()).isMuted('rival')).toBe(true)
    expect(account.blocks.rival.name).toBe('Rex')
  })

  it('uploads a block made offline and closed before it was accepted', async () => {
    const before = await openApp()
    account.offline = true
    before.toggleMute('rival', 'Rex')
    account.blocks = {} // the queued write is lost with the page
    account.offline = false
    const after = await openApp()
    expect(after.isMuted('rival')).toBe(true)
    expect(account.blocks.rival.name).toBe('Rex')
  })
})
