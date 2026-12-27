// Intent: signing out stops this phone receiving the old account's pushes, and
// the next account on it still gets its own.
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { releasePush, resyncPush, tokenHash } from './push.js'

const fcm = vi.hoisted(() => ({ rows: new Map(), deleted: 0, offline: false, uid: 'alice', token: null, removal: null }))
const TOKEN = 'dQw4w9WgXcQ:APA91bHun4MxP5egoKMwt2KZFBaFUH-1RYqx_demo-token'
const NEXT_TOKEN = 'cRt9y2LmNpQ:APA91bGx7vK3sTqWz8JdHfAaLpOiUy-2MnBvC_demo-token'

vi.mock('./firebase', () => ({ db: {} }))
vi.mock('./auth', () => ({ getUid: () => fcm.uid }))
vi.mock('firebase/database', () => ({
  ref: (_db, path) => path,
  set: async (path, value) => { fcm.rows.set(path, value) },
  remove: (path) => {
    if (fcm.offline) return new Promise(() => {})
    return Promise.resolve(fcm.removal).then(() => fcm.rows.delete(path))
  },
}))
vi.mock('firebase/messaging', () => ({
  getMessaging: () => ({}),
  // FCM hands out the same token until it is deleted.
  getToken: async () => (fcm.token ??= fcm.deleted ? NEXT_TOKEN : TOKEN),
  deleteToken: async () => { fcm.deleted += 1; fcm.token = null },
}))
vi.stubEnv('VITE_FIREBASE_VAPID_KEY', 'demo-vapid-key')

const storage = new Map()
vi.stubGlobal('localStorage', {
  getItem: (k) => (storage.has(k) ? storage.get(k) : null),
  setItem: (k, v) => storage.set(k, String(v)),
  removeItem: (k) => storage.delete(k),
})
vi.stubGlobal('window', { PushManager: {}, Notification: {} })
vi.stubGlobal('PushManager', {})
vi.stubGlobal('Notification', { permission: 'granted' })
vi.stubGlobal('navigator', { serviceWorker: { register: async () => ({}) }, userAgent: 'test phone' })

const record = async (uid = 'alice', token = TOKEN) => `users/${uid}/fcmTokens/${await tokenHash(token)}`

beforeEach(() => {
  storage.clear()
  Object.assign(fcm, { deleted: 0, offline: false, uid: 'alice', token: null, removal: null })
  fcm.rows.clear()
})

describe('releasing push before sign-out', () => {
  it('takes this phone’s token off the account after a reload', async () => {
    storage.set('push-enabled', '1') // turned on before this page load
    await resyncPush()
    expect(fcm.rows.has(await record())).toBe(true)

    await releasePush()
    expect(fcm.rows.has(await record())).toBe(false)
    expect(fcm.deleted).toBe(1)
  })

  it('registers the next account on this phone, and not the old one', async () => {
    storage.set('push-enabled', '1')
    await resyncPush()
    await releasePush()
    fcm.uid = 'guest'
    await resyncPush()
    expect([...fcm.rows.keys()]).toEqual([await record('guest', NEXT_TOKEN)])
  })

  it('keeps the next account’s token when the old record is slow to go', async () => {
    storage.set('push-enabled', '1')
    await resyncPush()
    let finishRemoval
    fcm.removal = new Promise(resolve => { finishRemoval = resolve })
    await releasePush(20)
    fcm.uid = 'guest'
    await resyncPush()
    finishRemoval()
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(fcm.token).toBe(NEXT_TOKEN)
    expect([...fcm.rows.keys()]).toEqual([await record('guest', NEXT_TOKEN)])
  })

  it('leaves messaging alone when notifications were never on', async () => {
    await releasePush()
    expect(fcm.deleted).toBe(0)
  })

  it('does not hold up sign-out while offline', async () => {
    storage.set('push-enabled', '1')
    await resyncPush()
    fcm.offline = true
    await expect(releasePush(20)).resolves.toBeUndefined()
  })
})
