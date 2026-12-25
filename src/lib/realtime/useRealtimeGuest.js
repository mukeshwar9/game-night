import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useRealtimePeer } from './useRealtimePeer'
import {
  createNetMeter, createSnapshotBuffer, isFreshSnapshot, isHeldSnapshot, meterSnapshot,
  INTERP_DELAY_MS, MAX_EXTRAPOLATE_MS,
} from './netLogic'
import { createNetNotes, observeLongTasks, reportRoundNet } from './netTelemetry'

// useRealtimeGuest — render-only loop for the guest (O) seat of a 2-player
// real-time game. The guest never simulates; it paints the host's snapshots
// and ships its local input upstream. As with the host hook, transport is
// delegated to `useRealtimePeer`; the page provides a single `tick` callback
// that translates the latest snapshot + age + dt into (a) the view the page
// should render and (b) the optional input payload to send to the host.
//
//   tick(snap, ageSec, dt, held) => { view, input } | null
//
// Returning `null` means "no update yet" (no snapshot) and the hook wills push
// `initialRender` instead. Page-owned bits inside `tick`:
//   • decode the snapshot schema (game-specific) into a view,
//   • dead-reckon host entities (e.g. extrapolate the ball from `vy + spin*age`),
//   • locally predict the guest's own entity (e.g. advance own paddle by
//     `dir * speed * dt` for zero-input-lag feel),
//   • read the local controls hook and return the input to send upstream.
//
// `INPUT_MS` throttles upstream send frequency. The Pong guest sends a dir at
// ~30 Hz (INPUT_MS = 33); the Snake / Tron / Sumo guests send only on
// edge-triggered changes (INPUT_MS = 0, page returns input: null between
// presses). `input: null` is never sent.
//
// Between two throttled sends, `tick` can be called several times (it runs
// every rAF, ~60 Hz, while sends are capped to INPUT_MS). A plain
// last-write-wins replace of the pending payload silently drops anything true
// only on an intermediate frame — e.g. Space Duel's edge-triggered `fire`
// flag, which `tick`'s local input hook clears the moment it is read, so a
// press landing on a frame that isn't the send frame vanishes (~half of
// guest shots). `mergeInput(pending, next)` lets a page combine the pending
// payload with each new one instead of overwriting it — e.g. OR the boolean
// flag across frames — so nothing true gets lost before it is actually sent;
// the merged payload is cleared right after it goes out. Default (omitted)
// is `(pending, next) => next`, i.e. the previous plain replace behavior —
// every other game is unaffected.
//
// Pause (F-47): while the peer isn't 'connected' (reconnecting / failed) and a
// snapshot has already arrived, the loop skips `tick` entirely — the view
// freezes on the last frame (matching the host's frozen sim) and no input is
// sent or accumulated, so nothing stale lands on the host after reconnecting.
//
// Stale snapshots: the host numbers its snapshots (`q`, see useRealtimeHost)
// and the channel is unordered, so a snapshot older than the newest one seen
// is dropped instead of drawing the game a step back in time.
//
// Interpolation (opt-in, `lerpSnapshot`): instead of drawing the newest
// snapshot, the hook keeps a few (createSnapshotBuffer, netLogic.js) and
// draws `interpMs` (≈ 1.5 send intervals) behind the host's stream, blending
// the two snapshots around that moment with `lerpSnapshot(a, b, t)` — a
// per-game function that sits beside its decodeSnapshot. `tick` then gets the
// blended snapshot with `ageSec` 0, or, when the buffer runs dry, the newest
// one with how far past it the clock is, capped at MAX_EXTRAPOLATE_MS (the
// page's dead reckoning covers that much, then the view holds). Remote
// entities run that much later; the guest's own predicted entities do not.
// Games that pass no `lerpSnapshot` keep drawing the newest snapshot.
//
// At the end of a round the hook sends one `realtime_net` lag report
// (netTelemetry.js) tagged with `gameType`.
//
// Touch to start (opt-in, `waitForTouch: true`, see useRealtimeHost): `ready`
// says this player touched; the hook repeats `{t:'r'}` until the host's snapshot
// shows it, and puts `waiting` / `countdown` from the snapshot on the view. While
// the host holds the round, `tick` gets dt and age 0 so nothing is predicted,
// and `held` true. The host reads its own controls only from the first step, so a
// press made while waiting stays replaceable; a page must give its guest the
// same: controls that remember a heading or clear a one-off press when read are
// not read while held. The hold is also left out of the lag report.
//
// `sfxMap` is `{ [kind]: (by?) => void }` — applied to incoming `{t:'e', k, by?}`
// frames; `by` (the event's originating side, 'X'|'O') is passed through when
// the host included one, `undefined` otherwise — existing sfxMap callbacks
// that ignore their argument are unaffected.

const READY_REPEAT_MS = 200

export function useRealtimeGuest(opts) {
  const {
    gameId, mySymbol, enabled,
    isPublic = false,                            // public-lobby room → relay-only ICE when TURN is configured
    tick,                                       // (snap, ageSec, dt) => { view, input } | null
    setRender, initialRender,
    sfxMap = {},
    INPUT_MS = 0,                                // ms between upstream input sends; 0 = no throttle
    mergeInput,                                  // (pending, next) => merged; default replaces (last-write-wins)
    lerpSnapshot,                                // (a, b, t) => snap; opts in to interpolation
    interpMs = INTERP_DELAY_MS,                  // how far behind the host's stream to draw when interpolating
    gameType,                                    // registry id, for the round-end lag report
    waitForTouch = false,
    ready = false,                               // waitForTouch: the guest player has touched
  } = opts

  const snapRef = useRef(null)
  const snapAtRef = useRef(0)
  const lastSeqRef = useRef(null)
  const bufferRef = useRef(null)                 // createSnapshotBuffer while interpolating
  const meterRef = useRef(null)                  // createNetMeter for the current round
  const interpolate = typeof lerpSnapshot === 'function'

  // Page-supplied callbacks (and sfxMap) are kept in a ref refreshed every commit
  // so they stay OUT of the loop effect's / onMessage's dependency arrays. Same
  // class of bug as the host: the loop calls setRender() ~60×/s, so an unstable
  // `tick` (e.g. Tron's, which closes over an unmemoized getDir) would tear down
  // and re-register the rAF loop every frame. Reading through the ref lets the
  // loop run once per connection lifecycle while still calling the latest tick.
  const cbRef = useRef(null)
  useLayoutEffect(() => {
    cbRef.current = { tick, setRender, initialRender, sfxMap, mergeInput, lerpSnapshot, ready }
  })

  const onMessage = useCallback((msg) => {
    if (msg.t === 's') {
      if (!isFreshSnapshot(msg.q, lastSeqRef.current)) { meterRef.current?.reorder(); return }
      if (typeof msg.q === 'number') lastSeqRef.current = msg.q
      const at = performance.now()
      snapRef.current = msg
      snapAtRef.current = at
      if (meterRef.current) meterSnapshot(meterRef.current, msg, at, waitForTouch)
      if (typeof msg.st === 'number') bufferRef.current?.push(msg, msg.st, at)
    }
    else if (msg.t === 'e') cbRef.current.sfxMap[msg.k]?.(msg.by)
  }, [waitForTouch])

  // A host that reloaded numbers its snapshots from 0 again, so forget the old
  // numbers as soon as the link drops (not in the rAF loop: a hidden tab has none).
  const onStatus = useCallback((status) => {
    if (status === 'connected') return
    lastSeqRef.current = null
    bufferRef.current?.reset()
  }, [])

  const peer = useRealtimePeer({ gameId, mySymbol, enabled, isPublic, onMessage, onStatus })
  const { getRtt, getNetInfo } = peer
  const sendRef = useRef(peer.send)
  useEffect(() => { sendRef.current = peer.send }, [peer.send])
  const peerSend = (obj) => sendRef.current(obj)

  useEffect(() => {
    if (!enabled) return
    // A new round (or retry) must not repaint the previous round's final
    // snapshot while waiting for the host's first one.
    snapRef.current = null
    lastSeqRef.current = null
    const buffer = interpolate ? createSnapshotBuffer({ delayMs: interpMs, maxExtrapolateMs: MAX_EXTRAPOLATE_MS }) : null
    bufferRef.current = buffer
    const meter = createNetMeter()
    meterRef.current = meter
    const stopLongTasks = observeLongTasks(() => meter.longTask())
    const net = createNetNotes({ getRtt, getNetInfo })
    let frames = 0
    let raf, last = performance.now(), lastInput = 0, readySentAt = 0
    // Pending outgoing payload, accumulated via mergeInput() across every
    // tick() call since the last send — reset per connection lifecycle, same
    // scope as `lastInput`/`last` above.
    let pending = null
    const loop = (now) => {
      raf = requestAnimationFrame(loop)
      const c = cbRef.current
      const interval = now - last
      let dt = Math.min(interval / 1000, 0.1); last = now
      let snap = snapRef.current
      if (waitForTouch && c.ready && peer.statusRef.current === 'connected'
        && (!snap || (snap.w && !snap.w[1])) && now - readySentAt >= READY_REPEAT_MS) {
        readySentAt = now
        peerSend({ t: 'r' })
      }
      if (!snap) { c.setRender(c.initialRender); return }
      if (peer.statusRef.current !== 'connected') { pending = null; meter.pause(); buffer?.reset(); return }
      if (!(waitForTouch && isHeldSnapshot(snap))) meter.frame(interval)
      if (++frames % 60 === 0) net.note()
      let age = (now - snapAtRef.current) / 1000
      const at = buffer?.sample(now)
      if (at) {
        snap = at.t > 0 && at.a !== at.b ? c.lerpSnapshot(at.a, at.b, at.t) : at.a
        age = at.ageMs / 1000
      }
      const held = waitForTouch && isHeldSnapshot(snap)
      if (held) { age = 0; dt = 0 }
      const res = c.tick(snap, age, dt, held)
      if (!res) { c.setRender(c.initialRender); return }
      c.setRender(waitForTouch
        ? { ...res.view, countdown: snap.c || 0, waiting: snap.w ? { X: !!snap.w[0], O: !!snap.w[1] } : null }
        : res.view)
      if (res.input != null) {
        const merge = c.mergeInput || ((_pending, next) => next)
        pending = merge(pending, res.input)
      }
      if (pending != null && (INPUT_MS <= 0 || now - lastInput >= INPUT_MS)) {
        lastInput = now
        peerSend(pending)
        pending = null
      }
    }
    raf = requestAnimationFrame(loop)
    return () => {
      cancelAnimationFrame(raf)
      stopLongTasks?.()
      bufferRef.current = null
      meterRef.current = null
      reportRoundNet({ game: gameType, side: 'guest', meter, net: net.get(), longTasks: !!stopLongTasks })
    }
  }, [gameId, mySymbol, enabled, peer.statusRef, INPUT_MS, interpolate, interpMs, gameType, getRtt, getNetInfo, waitForTouch])

  return { status: peer.status, statusRef: peer.statusRef, retry: peer.retry, retryKey: peer.retryKey, isHost: false }
}