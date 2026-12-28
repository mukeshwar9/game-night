// Block list: players whose chat and reactions this device hides, and who can
// no longer send this account friend requests or invites (blocks/{uid} in
// Firebase, see social.js blockUser). The list lives in localStorage for
// synchronous reads and is mirrored to the account: toggleMute writes through,
// and startBlockSync (run once signed in) pulls the account's list down, so a
// block survives a reinstall and follows the account to another device, and an
// unblock made there is not undone here. The map logic is pure and tested in
// moderationLogic.js; this file is the storage + change-notification wrapper,
// the sync, and a hook for components.

import { useSyncExternalStore } from 'react'
import { parseMutedMap, toggleMutedMap, mutedList, unsyncedMutes } from './moderationLogic'
import { blockUser, unblockUser, subscribeBlocks } from './social'
import { getUid } from './auth'

const KEY = 'gn-muted-players'
// Per account: the blocks this device has seen saved on it.
const SAVED_KEY = 'gn-blocks-saved'
const EVENT = 'gn-mute-change'
const EMPTY = Object.freeze({})

let cachedRaw
let cachedMap = EMPTY

// Same raw string → same object, so useSyncExternalStore sees a stable
// snapshot between changes.
export function getMutedMap() {
  let raw
  try { raw = localStorage.getItem(KEY) } catch { return cachedMap } // storage blocked: memory only
  if (raw === cachedRaw) return cachedMap
  cachedRaw = raw
  cachedMap = raw ? parseMutedMap(raw) : EMPTY
  return cachedMap
}

function write(map) {
  const raw = Object.keys(map).length === 0 ? null : JSON.stringify(map)
  try {
    if (raw === null) localStorage.removeItem(KEY)
    else localStorage.setItem(KEY, raw)
    cachedRaw = raw
  } catch { /* storage blocked or full: the mute lasts in memory until reload */ }
  cachedMap = raw === null ? EMPTY : map
  try { window.dispatchEvent(new Event(EVENT)) } catch { /* no window */ }
}

function readSavedByAccount() {
  try {
    const value = JSON.parse(localStorage.getItem(SAVED_KEY))
    return value && typeof value === 'object' ? value : {}
  } catch { return {} }
}

function savedBlocks(me) {
  const list = readSavedByAccount()[me]
  return Array.isArray(list) ? list : []
}

function setSavedBlocks(me, uids) {
  if (!me) return
  try { localStorage.setItem(SAVED_KEY, JSON.stringify({ ...readSavedByAccount(), [me]: uids })) } catch { /* storage blocked: blocks upload again next boot */ }
}

// Writes still waiting for the server. The database echoes a write to listeners
// before it is accepted, so these do not count as saved yet: a block made
// offline and closed before reconnecting must still upload on the next start.
const unsaved = new Set()

function saveBlock(uid, name) {
  const me = getUid()
  unsaved.add(uid)
  setSavedBlocks(me, savedBlocks(me).filter(id => id !== uid))
  return blockUser(uid, name).then(() => {
    unsaved.delete(uid)
    setSavedBlocks(me, [...savedBlocks(me).filter(id => id !== uid), uid])
  })
}

export function isMuted(uid) {
  return !!uid && !!getMutedMap()[uid]
}

// Mutes `uid` (remembering `name` for the Profile list) or unmutes it.
// Returns true when the player is now muted.
export function toggleMute(uid, name) {
  if (!uid) return false
  const next = toggleMutedMap(getMutedMap(), uid, name)
  write(next)
  const nowMuted = !!next[uid]
  // Fire and forget: the local hide already applies; if the write fails (offline,
  // rules) the next sync pass re-uploads it.
  const sync = nowMuted ? saveBlock(uid, next[uid].name) : unblockUser(uid)
  sync.catch(() => { /* retried by the next startBlockSync */ })
  return nowMuted
}

// Blocks `uid` and waits for the account write, so a caller can toast a failure.
// Also drops the friendship and any pending requests (social.js blockUser).
export async function blockPlayer(uid, name) {
  if (!uid) return
  if (!isMuted(uid)) write(toggleMutedMap(getMutedMap(), uid, name))
  await saveBlock(uid, name)
}

export function unmute(uid) {
  if (isMuted(uid)) toggleMute(uid)
}

// Mirrors blocks/{uid} into the local list while signed in. The first snapshot
// also uploads mutes the account never had. Returns the unsubscribe.
export function startBlockSync() {
  const me = getUid()
  let first = true
  return subscribeBlocks(remote => {
    const parsed = parseMutedMap(remote)
    const onAccount = Object.keys(parsed).filter(uid => !unsaved.has(uid))
    if (first) {
      first = false
      // A block this device once saw saved, now missing, was lifted on another
      // device: count it as on the account so it is not uploaded again.
      const lifted = savedBlocks(me).map(uid => [uid, true])
      const missing = unsyncedMutes(getMutedMap(), { ...Object.fromEntries(lifted), ...parsed })
      for (const [uid, entry] of Object.entries(missing)) {
        saveBlock(uid, entry.name).catch(() => { /* retried next boot */ })
        parsed[uid] = entry
      }
    }
    setSavedBlocks(me, onAccount)
    if (JSON.stringify(parsed) !== JSON.stringify(getMutedMap())) write(parsed)
  })
}

export function getMutedList() {
  return mutedList(getMutedMap())
}

// Fires on changes from this tab (EVENT) and other tabs ('storage').
export function subscribeMuted(cb) {
  const onStorage = (e) => { if (e.key === null || e.key === KEY) cb() }
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', onStorage)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', onStorage)
  }
}

// The current mute map; re-renders the caller whenever it changes.
export function useMutedMap() {
  return useSyncExternalStore(subscribeMuted, getMutedMap, () => EMPTY)
}
