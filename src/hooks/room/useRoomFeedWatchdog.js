import { useEffect, useRef } from 'react'
import { auth, db, usingEmulators } from '../../lib/firebase'
import { nextStrikes, shouldReload, WATCHDOG_POLL_MS } from '../../lib/feedWatchdogLogic'

const RELOADED_KEY = 'gn-feed-watchdog-reload'

// The room's game type according to the server, read over REST so it does not share the
// SDK's socket or cache with the listener being checked. Anything unexpected is "unknown".
async function serverGameType(gameId) {
  const base = db?.app?.options?.databaseURL
  const user = auth?.currentUser
  if (!base || !user || usingEmulators) return null
  const token = await user.getIdToken()
  const res = await fetch(`${base.replace(/\/$/, '')}/games/${encodeURIComponent(gameId)}/gameType.json?auth=${encodeURIComponent(token)}`, { cache: 'no-store' })
  return res.ok ? res.json() : null
}

// Reloads a page whose live room view stopped following the server (sweep finding F1).
export default function useRoomFeedWatchdog(gameId, renderedType) {
  const rendered = useRef(renderedType)
  useEffect(() => { rendered.current = renderedType })

  useEffect(() => {
    if (!gameId) return undefined
    let strikes = 0
    let busy = false
    const poll = async () => {
      if (busy || document.hidden) return
      busy = true
      try {
        const type = await serverGameType(gameId)
        strikes = nextStrikes(strikes, rendered.current, type)
        if (strikes === 0) return
        let last = null
        try { last = Number(sessionStorage.getItem(RELOADED_KEY)) || null } catch { /* storage blocked: no memory of the last reload */ }
        if (!shouldReload(strikes, last, Date.now())) return
        try { sessionStorage.setItem(RELOADED_KEY, String(Date.now())) } catch { /* ignore */ }
        window.location.reload()
      } catch { /* offline or blocked: no evidence either way */ } finally { busy = false }
    }
    const id = setInterval(poll, WATCHDOG_POLL_MS)
    return () => clearInterval(id)
  }, [gameId])
}
