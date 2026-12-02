// Round-end lag telemetry for the peer-to-peer games: one `realtime_net`
// event per side per round, so real phones tell us whether a laggy round was
// the network (RTT, ICE path, snapshot gaps, reordering) or the device (frame
// rate, long tasks). The numbers come from createNetMeter (netLogic.js) and
// rtc.js; the event schema is in trackLogic.js. Nothing here identifies a
// person: browser and OS are coarse families, and there is no room id.

import { track } from '../track'

const MIN_PLAY_SECONDS = 5   // a round that never really ran says nothing

/**
 * Count main-thread long tasks (> 50 ms) while a round runs. Returns a stop
 * function, or null where the Long Tasks API is missing (Safari), so the
 * report can say "unknown" rather than zero.
 * @param {() => void} onLongTask
 * @returns {(() => void) | null}
 */
export function observeLongTasks(onLongTask) {
  try {
    const PO = globalThis.PerformanceObserver
    if (!PO?.supportedEntryTypes?.includes('longtask')) return null
    const obs = new PO((list) => { for (let i = 0; i < list.getEntries().length; i++) onLongTask() })
    obs.observe({ type: 'longtask' })
    return () => { try { obs.disconnect() } catch { /* ignore */ } }
  } catch {
    return null
  }
}

/**
 * Keeps the latest RTT and ICE / device info while the link is up. The round
 * report is sent from the loop's cleanup, which can run after the peer has
 * already closed, so it reads this copy rather than the live connection.
 * @param {{ getRtt: () => number|null, getNetInfo: () => any }} peer
 */
export function createNetNotes(peer) {
  let rtt = null
  let info = null
  return {
    note() {
      const i = peer.getNetInfo?.()
      if (!i) return
      info = i
      const r = peer.getRtt?.()
      if (r != null) rtt = r
    },
    get: () => ({ rtt, info }),
  }
}

/**
 * Send the round's lag report. `side` is 'host' or 'guest'; `net` comes from
 * createNetNotes; `longTasks` says whether long tasks were counted at all.
 * Skipped for a round shorter than MIN_PLAY_SECONDS.
 * @param {{ game?: string, side: 'host'|'guest', meter: ReturnType<typeof import('./netLogic').createNetMeter>,
 *   net: { rtt: number|null, info: any }, longTasks?: boolean }} args
 */
export function reportRoundNet({ game, side, meter, net, longTasks = false }) {
  try {
    const m = meter.summary()
    if (m.play_s < MIN_PLAY_SECONDS) return
    const { rtt, info } = net
    track('realtime_net', {
      game: game || 'unknown',
      side,
      rtt_ms: rtt ?? undefined,
      ice: info?.path?.path ?? 'unknown',
      play_s: m.play_s,
      fps_p50: m.fps_p50 ?? undefined,
      fps_p5: m.fps_p5 ?? undefined,
      long_tasks: longTasks ? m.long_tasks : undefined,
      gap_p95_ms: m.gap_p95_ms ?? undefined,
      reorders: m.reorders,
      browser: info?.device?.browser,
      os: info?.device?.os,
      peer_browser: info?.peerDevice?.browser,
      peer_os: info?.peerDevice?.os,
    })
  } catch { /* telemetry must never break a game */ }
}
