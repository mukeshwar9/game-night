// @ts-check
import { goOffline, goOnline, onValue, ref } from 'firebase/database'

// Reconnects as soon as the network is back. After a drop Firebase waits longer
// after every failed try (1.3 times, up to 5 minutes), and only the browser's own
// `online` event shortens that. A dead router, a tunnel or a phone that keeps its
// bars sends no such event, so a room could stay frozen long after the signal
// returned. While the connection is lost and the page is on screen, a tiny
// request asks whether the server can be reached; the first answer after a
// failure restarts Firebase's connection. A slow network that keeps answering
// never fails the check, so a connection being made is not interrupted.
export const CHECK_MS = 3000
const CHECK_TIMEOUT_MS = 4000

/** @param {import('firebase/database').Database} db */
export async function serverReachable(db) {
  try {
    await fetch(new URL('/.json?shallow=true', ref(db).toString()), { mode: 'no-cors', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(CHECK_TIMEOUT_MS) })
    return true
  } catch { return false }
}

/**
 * Watch the connection of `db`; returns a stop function.
 * @param {import('firebase/database').Database} db
 * @param {(db: import('firebase/database').Database) => Promise<boolean>} [reachable]
 */
export function watchReconnect(db, reachable = serverReachable) {
  let connected = true // nothing to win back before the first connection
  let seen = false
  let failed = false
  let stopped = false
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let timer
  const idle = () => stopped || connected
  const later = () => { clearTimeout(timer); if (!idle()) timer = setTimeout(check, CHECK_MS) }
  async function check() {
    if (!document.hidden) {
      const ok = await reachable(db)
      if (idle()) return
      // The native shell disconnects on purpose in the background: leave it so.
      if (ok && failed && !document.hidden) { failed = false; goOffline(db); goOnline(db) }
      else if (!ok) failed = true
    }
    later()
  }
  const off = onValue(ref(db, '.info/connected'), snap => {
    const now = snap.val() === true
    if (now) seen = true
    if (!seen || now === connected) return
    connected = now
    failed = false
    if (now) clearTimeout(timer); else later()
  })
  return () => { stopped = true; clearTimeout(timer); off() }
}
