import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useRealtimePeer } from './useRealtimePeer'
import {
  createDelayLine, createNetMeter, createSendClock, delaySteps, hostInputDelayMs, isInputStale, latestInput, mergeTapInput,
  snapshotEverySteps, stampSnapshot, STALE_INPUT_MS,
} from './netLogic'
import { createStartGate, isTouchInput } from './startGate'
import { createNetNotes, observeLongTasks, reportRoundNet } from './netTelemetry'

// useRealtimeHost — host-authoritative simulation loop for a 2-player real-time
// game. X (the room creator) is the host; the host runs the one true sim and
// streams snapshots to the guest over the WebRTC data channel. The page supplies
// the game-specific bits (sim, snapshot schema, sfx map, finish-firebase-work);
// this hook owns the connection lifecycle, the loop, the countdown, the snapshot
// throttle, and the sfx-broadcast plumbing.
//
// Two loop drivers:
//   • 'rAF'  — requestAnimationFrame with a fixed-timestep accumulator (Pong).
//              Pass `stepSim(state, inputs, dt) => { state, events }`.
//   • 'tick' — setTimeout(tickMs) running one discrete step per tick (Snake).
//              Pass `tickSim(state, inputs) => { state, events }`.
//
// `stepSim` / `tickSim` are pure (never mutate their `state` arg, return a new
// state). `readHostInput(sim)` reads the page's local controls hook and
// returns what the host player (X) wants this step. The guest's input is read
// from a ref the hook owns (`guestInputRef`); the hook's internal `onMessage`
// writes into it on every incoming `{t:'i'}` frame.
//
// After every step the hook:
//   • emits `{t:'e', k: event.type, by?: event.by}` to the guest for each event
//     (sfx broadcast) — `by` is included only when the event carries one
//     (e.g. Space Duel/Air Hockey's `{type, by: 'X'|'O'}`), so events with no
//     `by` (Sumo's `clash`/`out`) go out exactly as before,
//   • calls `onEvent(event, sim)` so the page can do local sfx + Firebase writes
//     (e.g. `update(ref(db, …), { snakeScoreX, … })` on `eat`).
//   • `setRender(buildView(sim))` once per rAF frame (rAF driver) or per tick
//     (tick driver) so the host's own UI updates live — distinct from the wire
//     payload built by `buildSnapshot` so the page owns its view shape.
//   • on driver==='rAF': sends a snapshot every `snapshotMs` worth of sim steps
//     (4 steps at 120 Hz ≈ 30 Hz), counted in sim steps rather than frame
//     times (createSendClock), so a host frame that lands a millisecond early
//     does not skip a send and the average rate holds when frames vary.
//   • on driver==='tick': snapshots every tick (bandwidth is tiny at <10 Hz).
//
// Every snapshot goes out as `{ ...buildSnapshot(sim), q, st }`: `q` counts up
// within the round (the guest drops anything older than what it has drawn;
// the channel is unordered) and `st` is the sim clock in ms (guests that
// interpolate place snapshots on it). Pages never need to read either, and a
// snapshot field of their own must take another name.
//
// At the end of a round (the loop stops) the hook sends one `realtime_net`
// lag report (netTelemetry.js) tagged with `gameType`.
//
// `getWinner(sim)` → 'X'|'O'|'draw'|null. When non-null the loop stops and
// `finishRound(winner)` runs once (page owns the runTransaction patch — it
// knows which per-game score keys to stamp).
//
// Pause/resume (F-47): the sim only steps while the peer is 'connected'. On
// 'reconnecting'/'failed' the loop freezes on the current sim view (no
// scoring against a dropped player), clears the guest's input and the host
// input delay line, and on reconnect runs the COUNTDOWN again before
// resuming the same sim — a reconnect never rebuilds the round.
//
// Fairness (opt-in, rAF driver only): with `equalizeHostInput: true` the
// host's own input goes through a delay line of ≈ RTT/2 (capped) so it
// reaches the sim no sooner than the guest's does — see netLogic.js for the
// measurement and the rationale. Tick-driven games skip it (tick quantisation
// dwarfs one network hop). Off by default so existing pages are unchanged.
//
// Touch to start (opt-in, `waitForTouch: true`): the round holds its first
// frame until `hostReady` and the guest's `{t:'r'}` (or a touch input) have both
// arrived, then counts down (startGate.js). Meanwhile the host keeps sending that
// frame with `w: [X ready, O ready]` or `c: countdown`, which the guest hook
// turns into `waiting` / `countdown` on the view.
//
// Returns `{ status, statusRef, retry, retryKey, isHost: true }` so the page can render
// the connecting / countdown / reconnecting / failed overlay via
// `RealtimeOverlay` and switch to its spectator + finished views.

const DEFAULT_COUNTDOWN = 2000
const HELD_SNAPSHOT_MS = 100

// Guest input is expired after STALE_INPUT_MS (netLogic.js) with no `{t:'i'}`
// message — only when consumeGuestInput is false (a latched, non-tap payload
// like Space Duel's {turn,thrust,fire} or Air Hockey's target). Without this,
// a stalled/dropped data channel leaves the last continuous input (e.g.
// "turning left, thrusting") applied forever — the ship keeps moving with no
// guest actually driving it. consumeGuestInput:true games (Sumo's tap-count)
// already self-clear every step, so they never hit this path.

export function useRealtimeHost(opts) {
  const {
    gameId, mySymbol, enabled,
    isPublic = false,                         // public-lobby room → relay-only ICE when TURN is configured
    driver,                                   // 'rAF' | 'tick'
    COUNTDOWN_MS = DEFAULT_COUNTDOWN,
    tickMs,                                    // REQUIRED when driver==='tick'
    createState,                               // () => simState
    stepSim,                                   // (state, inputs, dt) => { state, events }  (rAF)
    tickSim,                                   // (state, inputs) => { state, events }      (tick)
    readHostInput,                             // (sim) => local input for X
    consumeGuestInput = false,                  // clear guest input after each step so edge-triggered taps are consumed once
    equalizeHostInput = false,                  // rAF: delay the host's own input by ≈ RTT/2 (fairness, netLogic.js)
    mergeHostInput,                             // (a, b) => merged — host delay line shrink; default: sum taps (consume) / latest wins
    holdHostInput,                              // (last) => input — host delay line growth; default: repeat last (latched) / null (consume)
    onEvent,                                   // (event, sim) => void  (sfx + firebase; page-owned)
    snapshotMs = 33,                            // rAF: snapshot throttle; tick: ignored
    buildView,                                  // (sim) => view   — pushed to setRender per frame/tick
    buildSnapshot,                             // (sim) => { t:'s', ... } payload sent to the guest
    getWinner,                                  // (sim) => 'X'|'O'|'draw'|null
    finishRound,                                // (winner) => Promise<void>
    setRender,                                  // (view) => void
    initialRender,                              // view pushed while idle / waiting for connection
    gameType,                                   // registry id, for the round-end lag report
    waitForTouch = false,
    hostReady = false,                          // waitForTouch: the host player has touched
  } = opts

  const simRef = useRef(null)
  const finishedRef = useRef(false)
  const guestInputRef = useRef(null)
  const guestInputAtRef = useRef(0)   // performance.now() of the last received {t:'i'} message
  const guestReadyRef = useRef(false)

  // Page-supplied callbacks live in a ref that is refreshed on every commit
  // (in a layout effect, so it lands before the loop effect below can re-run).
  // The ~60 Hz loop reads the latest ones through this ref, which keeps them OUT
  // of the loop effect's dependency array. That is the fix for the frozen-sim
  // bug: the loop calls setRender() ~60×/s, so if a page-supplied callback whose
  // identity changes each render (e.g. an inline `readHostInput`) were a dep, the
  // effect would tear down and re-run every frame — and its first line rebuilds
  // the authoritative sim via createState(). Stashing them here means the sim is
  // created exactly once per connection lifecycle. Mirrors the sendRef pattern.
  const cbRef = useRef(null)
  useLayoutEffect(() => {
    cbRef.current = {
      createState, stepSim, tickSim, readHostInput, onEvent,
      buildView, buildSnapshot, getWinner, finishRound, setRender, initialRender,
      mergeHostInput, holdHostInput, hostReady,
    }
  })

  // `onMessage` is stable (owns no game-specific deps) so the peer connection
  // effect inside useRealtimePeer won't tear down on every re-render.
  const onMessage = useCallback((msg) => {
    if (msg.t === 'r') guestReadyRef.current = true
    if (msg.t === 'i') {
      if (isTouchInput(msg.d)) guestReadyRef.current = true
      guestInputAtRef.current = performance.now()
      // Additive accumulation for tap-count inputs (Sumo's { press: N }):
      // two guest taps can land between host substeps, and a plain
      // last-write-wins assignment would coalesce them into a single
      // impulse — the guest silently loses pushes the host never loses.
      // Only messages that carry a numeric `press` field accumulate; every
      // other shape (Pong's continuous paddle dir, Pac-Mac's direction
      // string) keeps the prior last-write-wins replace behavior.
      const prev = guestInputRef.current
      if (prev && typeof prev.press === 'number' && typeof msg.d?.press === 'number') {
        guestInputRef.current = { ...msg.d, press: prev.press + msg.d.press }
      } else {
        guestInputRef.current = msg.d
      }
    }
    // 's' never arrives on the host; 'e' is what we emit, not receive.
  }, [])

  const peer = useRealtimePeer({ gameId, mySymbol, enabled, isPublic, onMessage })
  const { getRtt, getNetInfo } = peer
  const sendRef = useRef(peer.send)
  useEffect(() => { sendRef.current = peer.send }, [peer.send])
  const peerSend = (obj) => sendRef.current(obj)

  // Reset the round-guard whenever the round (re)starts.
  useEffect(() => {
    if (enabled) {
      finishedRef.current = false
      guestInputRef.current = null
      guestInputAtRef.current = 0
      guestReadyRef.current = false
    }
  }, [enabled])

  // The loop effect depends ONLY on connection/identity values, so it (and the
  // createState() below) runs exactly once per connection lifecycle — never per
  // render. All game-specific callbacks are read fresh from cbRef.current.
  useEffect(() => {
    if (!enabled) return
    simRef.current = cbRef.current.createState()
    finishedRef.current = false
    // Snapshot stream (sequence + sim clock) and the round's lag meter.
    let seq = 0
    let simMs = 0
    const meter = createNetMeter()
    const stopLongTasks = observeLongTasks(() => meter.longTask())
    const net = createNetNotes({ getRtt, getNetInfo })
    const sendSnapshot = (c, now) => {
      if (seq % 30 === 0) net.note()
      peerSend(stampSnapshot(c.buildSnapshot(simRef.current), seq++, simMs))
      meter.snapshot(now)
    }
    const report = () => {
      stopLongTasks?.()
      reportRoundNet({ game: gameType, side: 'host', meter, net: net.get(), longTasks: !!stopLongTasks })
    }

    // Once the sim has stepped, pauses (reconnecting, the resume countdown)
    // freeze on its current view instead of snapping back to initialRender.
    // The paused view only changes with the countdown digit (the sim is
    // frozen), so it is cached and handed back as the same object: setRender
    // then bails out instead of re-rendering the page every frame of a
    // countdown or a reconnect wait.
    let started = false
    let paused = null
    const pausedView = (c, countdown) => {
      const base = started ? simRef.current : c.initialRender
      if (paused?.base === base && paused.countdown === countdown) return paused.view
      const view = started
        ? { ...c.buildView(simRef.current), countdown }
        : countdown ? { ...c.initialRender, countdown } : c.initialRender
      paused = { base, countdown, view }
      return view
    }

    const gate = waitForTouch ? createStartGate(COUNTDOWN_MS) : null
    let heldKey = null
    let heldSentAt = 0
    // True while the gate holds the sim: paint the frozen frame, tell the guest why.
    const holdAtGate = (c, now) => {
      const connected = peer.statusRef.current === 'connected'
      const hostIn = !!c.hostReady
      const g = gate.next(now, { connected, hostReady: hostIn, guestReady: guestReadyRef.current })
      if (g.run) return false
      if (!connected && !gate.started) guestReadyRef.current = false
      const guestIn = guestReadyRef.current
      const key = `${g.waiting}${hostIn}${guestIn}${g.countdown}`
      const changed = key !== heldKey
      if (changed) {
        heldKey = key
        c.setRender({
          ...c.buildView(simRef.current),
          countdown: g.countdown,
          waiting: g.waiting ? { X: hostIn, O: guestIn } : null,
        })
      }
      if (connected && (changed || now - heldSentAt >= HELD_SNAPSHOT_MS)) {
        heldSentAt = now
        peerSend({
          ...stampSnapshot(c.buildSnapshot(simRef.current), seq++, simMs),
          w: g.waiting ? [hostIn ? 1 : 0, guestIn ? 1 : 0] : null,
          c: g.countdown,
        })
      }
      return true
    }

    if (driver === 'rAF') {
      const DT = 1 / 120
      let raf, last = performance.now(), acc = 0, startAt = 0
      const sendClock = createSendClock(snapshotEverySteps(snapshotMs, DT))
      // Page hooks read through cbRef (inline lambdas must not restart the loop).
      const hostDelay = createDelayLine({
        merge: (a, b) => (cbRef.current.mergeHostInput || (consumeGuestInput ? mergeTapInput : latestInput))(a, b),
        hold: (last) => (cbRef.current.holdHostInput
          ? cbRef.current.holdHostInput(last)
          : consumeGuestInput ? null : last),
      })

      const loop = (now) => {
        raf = requestAnimationFrame(loop)
        const c = cbRef.current
        if (peer.statusRef.current !== 'connected') {
          last = now; startAt = now + COUNTDOWN_MS; acc = 0
          meter.pause()
          hostDelay.reset()
          guestInputRef.current = null
          if (gate) holdAtGate(c, now)
          else c.setRender(pausedView(c, 0))
          return
        }
        if (gate) {
          if (holdAtGate(c, now)) { last = now; return }
          heldKey = null
        } else if (now < startAt) {
          last = now
          c.setRender(pausedView(c, Math.ceil((startAt - now) / 1000)))
          return
        }
        meter.frame(now - last)
        let dt = (now - last) / 1000; last = now
        if (dt > 0.1) dt = 0.1
        acc += dt
        if (!consumeGuestInput && guestInputRef.current && isInputStale(guestInputAtRef.current, now, STALE_INPUT_MS)) {
          guestInputRef.current = null
        }
        const hostDelaySteps = equalizeHostInput ? delaySteps(hostInputDelayMs(getRtt()), DT) : 0
        const events = []
        while (acc >= DT) {
          started = true
          const inputs = {
            X: hostDelay.push(c.readHostInput(simRef.current), hostDelaySteps),
            O: guestInputRef.current,
          }
          if (consumeGuestInput) guestInputRef.current = null
          const res = c.stepSim(simRef.current, inputs, DT)
          simRef.current = res.state
          if (res.events?.length) events.push(...res.events)
          acc -= DT
          simMs += DT * 1000
          sendClock.step()
        }
        for (const e of events) {
          peerSend(e.by != null ? { t: 'e', k: e.type, by: e.by } : { t: 'e', k: e.type })
          c.onEvent?.(e, simRef.current)
        }
        // Host renders its own view every frame (same view shape the page would
        // paint on the guest side, drawn straight from the authoritative sim).
        c.setRender(c.buildView(simRef.current))
        const w = c.getWinner(simRef.current)
        // One snapshot per `snapshotMs` of sim steps (createSendClock) —
        // and always on the deciding frame, so the guest sees the final
        // positions (e.g. Sumo's ring-out) rather than whatever the last one held.
        if (sendClock.take() || w) sendSnapshot(c, now)
        if (w && !finishedRef.current) {
          finishedRef.current = true
          cancelAnimationFrame(raf)
          c.finishRound(w)
        }
      }
      raf = requestAnimationFrame(loop)
      return () => { cancelAnimationFrame(raf); report() }
    }

    if (driver === 'tick') {
      if (!tickMs) throw new Error('useRealtimeHost: driver "tick" requires tickMs')
      let timer, lastSnap = 0, startAt = 0

      const loop = () => {
        timer = setTimeout(loop, tickMs)
        const c = cbRef.current
        if (peer.statusRef.current !== 'connected') {
          startAt = Date.now() + COUNTDOWN_MS
          guestInputRef.current = null
          if (gate) holdAtGate(c, Date.now())
          else c.setRender(pausedView(c, 0))
          return
        }
        if (gate) {
          if (holdAtGate(c, Date.now())) return
          heldKey = null
        } else if (Date.now() < startAt) {
          c.setRender(pausedView(c, Math.ceil((startAt - Date.now()) / 1000)))
          return
        }
        if (!consumeGuestInput && guestInputRef.current && isInputStale(guestInputAtRef.current, performance.now(), STALE_INPUT_MS)) {
          guestInputRef.current = null
        }
        started = true
        const inputs = { X: c.readHostInput(simRef.current), O: guestInputRef.current }
        if (consumeGuestInput) guestInputRef.current = null
        const res = c.tickSim(simRef.current, inputs)
        simRef.current = res.state
        simMs += tickMs
        for (const e of res.events || []) {
          peerSend(e.by != null ? { t: 'e', k: e.type, by: e.by } : { t: 'e', k: e.type })
          c.onEvent?.(e, simRef.current)
        }
        // Host paints its own view each tick.
        c.setRender(c.buildView(simRef.current))
        // Tick games snapshot every tick (bandwidth is small at ≤10 Hz).
        const now = performance.now()
        if (now - lastSnap >= tickMs) {
          lastSnap = now
          sendSnapshot(c, now)
        }
        const w = c.getWinner(simRef.current)
        if (w && !finishedRef.current) {
          finishedRef.current = true
          clearTimeout(timer)
          c.finishRound(w)
        }
      }
      timer = setTimeout(loop, tickMs)
      // Tick games draw no frames of their own, so they send no lag report.
      return () => { clearTimeout(timer); stopLongTasks?.() }
    }

    stopLongTasks?.()
    throw new Error(`useRealtimeHost: unknown driver "${driver}"`)
  }, [gameId, mySymbol, enabled, peer.statusRef, getRtt, getNetInfo, driver, tickMs,
      COUNTDOWN_MS, consumeGuestInput, snapshotMs, equalizeHostInput, gameType, waitForTouch])

  return { status: peer.status, statusRef: peer.statusRef, retry: peer.retry, retryKey: peer.retryKey, isHost: true }
}