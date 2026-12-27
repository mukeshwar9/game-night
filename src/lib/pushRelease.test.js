// Intent: signing out stops this phone receiving the old account's pushes
// (audit finding B14-03).
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { releasePush, resyncPush, tokenHash } from './push.js'

const fcm = vi.hoisted(() => ({ rows: new Map(), deleted: 0, offline: false }))
const TOKEN = 'dQw4w9WgXcQ:APA91bHun4MxP5egoKMwt2KZFBaFUH-1RYqx_demo-token'

vi.mock('./firebase', () => ({ db: {} }))
vi.mock('./auth', () => ({ getUid: () => 'alice' }))
vi.mock('firebase/database', () => ({
  ref: (_db, path) => path,
  set: async (path, value) => { fcm.rows.set(path, value) },
  remove: (path) => (fcm.offline ? new Promise(() => {}) : Promise.resolve(fcm.rows.delete(path))),
}))
vi.mock('firebase/messaging', () => ({
  getMessaging: () => ({}),
  getToken: async () => TOKEN,
  deleteToken: async () => { fcm.deleted += 1 },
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

const record = async () => `users/alice/fcmTokens/${await tokenHash(TOKEN)}`

beforeEach(() => {
  storage.clear()
  Object.assign(fcm, { deleted: 0, offline: false })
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
    expect(storage.has('push-enabled')).toBe(false)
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
