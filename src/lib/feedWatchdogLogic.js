// @ts-check
// Pure rules for the room-feed watchdog (hooks/room/useRoomFeedWatchdog.js).
//
// Sweep finding F1: after a Side Kick race a guest's phone stopped applying room updates
// (the room on the server was right, the page stayed on the old game) until the app was
// force-stopped. Nothing in the page logged an error, so the watchdog does not try to find
// out why: it asks the server over plain REST (independent of the Firebase SDK's socket,
// cache and listeners) which game the room is on, and reloads a page that stays on a
// different one.

export const WATCHDOG_POLL_MS = 12_000
/** Consecutive disagreeing polls before the page reloads (a switch landing mid-poll is one). */
export const WATCHDOG_STRIKES = 2
/** A reload that did not cure it must not loop: at most one per this window. */
export const WATCHDOG_RELOAD_GAP_MS = 120_000

/**
 * @param {number} strikes  disagreeing polls in a row so far
 * @param {string|null|undefined} rendered  the game type this page is showing
 * @param {unknown} server  the game type the server returned (null/undefined/non-string: unknown)
 * @returns {number}
 */
export function nextStrikes(strikes, rendered, server) {
  if (typeof server !== 'string' || !server || !rendered) return 0
  return server === rendered ? 0 : strikes + 1
}

/**
 * @param {number} strikes
 * @param {number|null} lastReloadAt  epoch ms of the previous watchdog reload, if any
 * @param {number} now
 */
export function shouldReload(strikes, lastReloadAt, now) {
  if (strikes < WATCHDOG_STRIKES) return false
  return lastReloadAt == null || now - lastReloadAt >= WATCHDOG_RELOAD_GAP_MS
}
