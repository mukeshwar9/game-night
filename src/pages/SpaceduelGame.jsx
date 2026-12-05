import { useEffect, useRef, useState, useCallback } from 'react'
import { ref as dbRef, update, runTransaction } from 'firebase/database'
import { db } from '../lib/firebase'
import GameStatus from '../components/GameStatus'
import SpectatorCard from '../components/SpectatorCard'
import OfflineNotice from '../components/loading/OfflineNotice'
import SpaceduelArena from '../components/SpaceduelArena'
import TouchCoachmark from '../components/TouchCoachmark'
import { useSpaceduelControls } from '../hooks/useSpaceduelControls'
import { useRealtimeHost } from '../lib/realtime/useRealtimeHost'
import { useRealtimeGuest } from '../lib/realtime/useRealtimeGuest'
import { RealtimeOverlay } from '../lib/realtime/realtimeStatus'
import { showRealtimeOverlay } from '../lib/realtime/connectionLogic'
import {
  createState, step, getWinner,
  ROT_SPEED, THRUST, FRICTION, MAX_SPEED, SHIP_R, SHIP_MAX_HP,
} from '../lib/spaceduelLogic'
import { sounds } from '../lib/sounds'
import { cn } from '@/lib/utils'
import { toast } from 'sonner'
import useBusy from '@/hooks/useBusy'

const r4 = (n) => Math.round(n * 1e4) / 1e4
const wrap = (v) => ((v % 1) + 1) % 1
const TWO_PI = Math.PI * 2
// Fraction of the position/angle gap toward each fresh snapshot to correct
// per snapshot arrival (guest's own-ship prediction) — see guestTick below.
const SNAP_LERP = 0.25
const lerpAngle = (a, b, t) => {
  const diff = ((b - a + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI
  return a + diff * t
}

const initialShips = {
  X: { x: 0.25, y: 0.5, ang: 0, alive: true, thrust: false },
  O: { x: 0.75, y: 0.5, ang: Math.PI, alive: true, thrust: false },
}
const initialRender = { ships: initialShips, bullets: [], t: 0, hitsX: 0, hitsO: 0, hpX: SHIP_MAX_HP, hpO: SHIP_MAX_HP, countdown: 0 }

// The guest's WebRTC peer connection reaches 'connected' independently of
// (and slightly before) the host's own COUNTDOWN_MS gate, so render.countdown
// (which guestTick always reports as 0) can't drive the guest's overlay — it
// would show no countdown at all. Run an equivalent local timer keyed off the
// guest's own peer connection, same pattern as SumoGame. Keep in sync with
// useRealtimeHost's DEFAULT_COUNTDOWN.
const GUEST_COUNTDOWN_MS = 2000

function SpaceduelResult({ winner, mySymbol, players, hitsX = 0, hitsO = 0 }) {
  return (
    <div className="grid grid-cols-2 gap-2">
      {['X', 'O'].map(sym => {
        const hits = sym === 'X' ? hitsX : hitsO
        const col = sym === 'X' ? 'text-retro-p1' : 'text-retro-p2'
        const border = mySymbol === sym
          ? (sym === 'X' ? 'border-retro-p1/60' : 'border-retro-p2/60')
          : 'border-retro-border'
        return (
          <div key={sym} className={cn('bg-retro-card border rounded p-3 text-center space-y-1', border)}>
            <p className={cn('font-pixel text-[8px]', col)}>{players?.[sym]?.name?.toUpperCase() ?? sym}</p>
            <p className={cn('font-pixel text-xl', winner === sym ? 'text-retro-win text-glow-win' : 'text-retro-text')}>
              {winner === sym ? 'WIN' : winner === 'draw' ? 'DRAW' : 'LOST'}
            </p>
            <p className="font-pixel text-[8px] text-retro-dim">{hits} hits</p>
          </div>
        )
      })}
    </div>
  )
}

export default function SpaceduelGame({
  gameId, game, mySymbol, opponentOnline,
  onSwitchGame, onPlayAgain, onNewMatch, proposal,
}) {
  const isHost = mySymbol === 'X'
  const isSpectator = !mySymbol
  // Public-lobby rooms go relay-only when TURN is configured (rtc.js).
  const isPublic = game.visibility === 'public'
  const arenaRef = useRef(null)
  const { getInput, touch } = useSpaceduelControls(arenaRef, !isSpectator && game.status === 'playing')
  // M-49: independent pre-round display window for the coachmark, driven off
  // the game-status transition rather than render.countdown (which the guest
  // tick always reports as 0 — see TouchCoachmark) — so the coachmark reaches
  // both the host AND the joining/guest seat.
  const [coachActive, setCoachActive] = useState(false)
  useEffect(() => {
    const active = !isSpectator && game.status === 'playing'
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot display window driven by the status transition, mirrors RealtimeOverlay's everConnected ratchet
    setCoachActive(active)
    if (!active) return
    const t = setTimeout(() => setCoachActive(false), 3000)
    return () => clearTimeout(t)
  }, [isSpectator, game.status])

  const [render, setRender] = useState(initialRender)

  // Page-side bookkeeping that the page-owned callbacks need.
  const hitsRef = useRef({ X: 0, O: 0 })          // final hit tally, updated on hit events
  const predRef = useRef(null)                    // guest: locally-predicted own ship (O)
  const lastSnapRef = useRef(null)                // guest: last snapshot object (to detect new ones)
  const simRef = useRef(null)                     // host: mirror of the hook's sim, kept fresh for finish()

  // M-76: lightweight, no-consent-needed forfeit for the current round only
  // (hands the win to the opponent via the existing finishRound path) —
  // distinct from SWITCH GAME, which reroutes the whole room's game type.
  const [forfeitArmed, setForfeitArmed] = useState(false)
  const forfeitTimerRef = useRef(null)
  const [forfeitBusy, runForfeit] = useBusy()
  const handleForfeit = () => {
    if (!forfeitArmed) {
      setForfeitArmed(true)
      clearTimeout(forfeitTimerRef.current)
      forfeitTimerRef.current = setTimeout(() => setForfeitArmed(false), 3000)
      return
    }
    clearTimeout(forfeitTimerRef.current)
    setForfeitArmed(false)
    runForfeit(() => finishRound(mySymbol === 'X' ? 'O' : 'X'), () => toast.error('FORFEIT FAILED — CHECK CONNECTION'))
  }

  const finishRound = useCallback(async (winner) => {
    try {
      await runTransaction(dbRef(db, `games/${gameId}`), current => {
        // null, not undefined: a cold local cache retries against the server instead of aborting
        if (!current) return null
        if (current.status === 'finished') return
        const scores = { ...(current.scores || {}) }
        if (winner !== 'draw') scores[winner] = (scores[winner] || 0) + 1
        return {
          ...current, winner, status: 'finished', scores,
          spaceduelScoreX: winner === 'X' ? 1 : 0,
          spaceduelScoreO: winner === 'O' ? 1 : 0,
          spaceduelHitsX: hitsRef.current.X,
          spaceduelHitsO: hitsRef.current.O,
        }
      })
    } catch { /* the other client resolved it */ }
  }, [gameId])

  const onEvent = useCallback((event, sim) => {
    if (event.type === 'fire') {
      sounds.hit()
    } else if (event.type === 'hit') {
      sounds.hit()
      hitsRef.current = { X: sim.ships.X.hits, O: sim.ships.O.hits }
      simRef.current = sim
      update(dbRef(db, `games/${gameId}`), {
        spaceduelHitsX: sim.ships.X.hits,
        spaceduelHitsO: sim.ships.O.hits,
      }).catch(() => {})
    } else if (event.type === 'kill') {
      sounds.miss()
      hitsRef.current = { X: sim.ships.X.hits, O: sim.ships.O.hits }
      simRef.current = sim
      update(dbRef(db, `games/${gameId}`), {
        spaceduelHitsX: sim.ships.X.hits,
        spaceduelHitsO: sim.ships.O.hits,
      }).catch(() => {})
    }
  }, [gameId])

  const readHostInput = useCallback((sim) => {
    simRef.current = sim
    return getInput()
  }, [getInput])

  // Both ships' `thrusting` bit comes straight off the sim (set in step()
  // from that side's input) — this is what makes the guest's own flame visible
  // to the host too (item M-?: previously O always rendered thrust:false here).
  const buildView = useCallback((sim) => {
    const X = sim.ships.X, O = sim.ships.O
    return {
      ships: {
        X: { x: X.x, y: X.y, ang: X.ang, alive: X.alive, thrust: !!X.thrusting },
        O: { x: O.x, y: O.y, ang: O.ang, alive: O.alive, thrust: !!O.thrusting },
      },
      bullets: sim.bullets.map(b => ({ x: b.x, y: b.y })),
      t: sim.t, hitsX: X.hits, hitsO: O.hits, hpX: X.hp, hpO: O.hp, countdown: 0,
    }
  }, [])

  const buildSnapshot = useCallback((sim) => {
    simRef.current = sim
    const { X, O } = sim.ships
    return {
      t: 's',
      // X carries an extra bit (thrusting) so the guest can render the
      // opponent's flame — O doesn't need it on the wire since the guest
      // already knows its own live thrust locally.
      X: [r4(X.x), r4(X.y), r4(X.ang), r4(X.vx), r4(X.vy), X.alive ? 1 : 0, X.hp, X.thrusting ? 1 : 0],
      O: [r4(O.x), r4(O.y), r4(O.ang), r4(O.vx), r4(O.vy), O.alive ? 1 : 0, O.hp],
      b: sim.bullets.map(b => [r4(b.x), r4(b.y)]),
      bi: sim.bullets.map(b => [r4(b.vx), r4(b.vy)]),
      bl: sim.bullets.map(b => r4(b.life)),
      tb: r4(sim.t),
      hx: X.hits,
      ho: O.hits,
    }
  }, [])

  const hostConn = useRealtimeHost({
    gameId, mySymbol, isPublic, enabled: isHost && game.status === 'playing',
    gameType: game.gameType,
    driver: 'rAF',
    equalizeHostInput: true,   // host input delayed ≈ RTT/2 so neither seat has a latency edge
    createState,
    stepSim: step,
    readHostInput,
    consumeGuestInput: false,
    // The host's own input runs through an RTT/2 delay line (fairness, see
    // netLogic.js). `fire` is a one-read edge: OR it when the line shrinks and
    // never repeat it while the line grows, so every press fires exactly once.
    mergeHostInput: (a, b) => (b ? { ...b, fire: a?.fire || b.fire ? 1 : 0 } : a),
    holdHostInput: (last) => (last ? { ...last, fire: 0 } : null),
    onEvent,
    snapshotMs: 33,
    buildView,
    buildSnapshot,
    getWinner,
    finishRound,
    setRender, initialRender,
  })

  const guestTick = useCallback((snap, age, dt) => {
    // (re)seed local prediction whenever a fresh snapshot arrives — SMOOTH
    // correction rather than a hard reset: the local sim has usually run a
    // bit ahead of what the (network-delayed) snapshot reports, so snapping
    // straight to the raw snapshot every ~33ms reads as rubber-banding. Lerp
    // position/angle a fraction of the way toward the snapshot instead, and
    // trust velocity directly (it's a physical quantity, not something the
    // eye tracks continuously the way position/heading are).
    if (snap !== lastSnapRef.current) {
      lastSnapRef.current = snap
      const prev = predRef.current
      if (prev && prev.alive) {
        predRef.current = {
          x: prev.x + (snap.O[0] - prev.x) * SNAP_LERP,
          y: prev.y + (snap.O[1] - prev.y) * SNAP_LERP,
          ang: lerpAngle(prev.ang, snap.O[2], SNAP_LERP),
          vx: snap.O[3], vy: snap.O[4],
          alive: !!snap.O[5], thrust: false,
        }
      } else {
        predRef.current = {
          x: snap.O[0], y: snap.O[1], ang: snap.O[2], vx: snap.O[3], vy: snap.O[4],
          alive: !!snap.O[5], thrust: false,
        }
      }
    }
    const inp = getInput()

    // Locally predict own ship (zero-input-lag rotate + thrust + friction).
    let p = predRef.current
    if (p && p.alive) {
      p = { ...p }
      p.ang = (p.ang + (inp.turn || 0) * ROT_SPEED * dt) % (Math.PI * 2)
      if (inp.thrust) {
        p.vx += Math.cos(p.ang) * THRUST * dt
        p.vy += Math.sin(p.ang) * THRUST * dt
      }
      const fr = Math.exp(-FRICTION * dt)
      p.vx *= fr; p.vy *= fr
      const sp = Math.hypot(p.vx, p.vy)
      if (sp > MAX_SPEED) { p.vx = (p.vx / sp) * MAX_SPEED; p.vy = (p.vy / sp) * MAX_SPEED }
      p.x += p.vx * dt; p.y += p.vy * dt
      if (p.x < SHIP_R) { p.x = SHIP_R; p.vx = -0.5 * p.vx }
      else if (p.x > 1 - SHIP_R) { p.x = 1 - SHIP_R; p.vx = -0.5 * p.vx }
      if (p.y < SHIP_R) { p.y = SHIP_R; p.vy = -0.5 * p.vy }
      else if (p.y > 1 - SHIP_R) { p.y = 1 - SHIP_R; p.vy = -0.5 * p.vy }
      predRef.current = p
    }

    // Dead-reckon opponent (X) + bullets from the snapshot, capped at 0.1s.
    const a = Math.min(age, 0.1)
    let ox = snap.X[0] + snap.X[3] * a
    let oy = snap.X[1] + snap.X[4] * a
    ox = Math.min(1 - SHIP_R, Math.max(SHIP_R, ox))
    oy = Math.min(1 - SHIP_R, Math.max(SHIP_R, oy))
    const bullets = (snap.b || []).map((b, i) => ({
      x: wrap(b[0] + (snap.bi?.[i]?.[0] || 0) * a),
      y: wrap(b[1] + (snap.bi?.[i]?.[1] || 0) * a),
    }))
    const own = predRef.current
      ? { ...predRef.current, thrust: !!inp.thrust }
      : { x: 0.75, y: 0.5, ang: Math.PI, alive: true, thrust: !!inp.thrust }

    const view = {
      ships: {
        X: { x: ox, y: oy, ang: snap.X[2], alive: !!snap.X[5], thrust: !!snap.X[7] },
        O: own,
      },
      bullets,
      t: snap.tb ?? 0,
      hitsX: snap.hx ?? 0,
      hitsO: snap.ho ?? 0,
      hpX: snap.X[6] ?? SHIP_MAX_HP,
      hpO: snap.O[6] ?? SHIP_MAX_HP,
      countdown: 0,
    }
    return { view, input: { t: 'i', d: { turn: inp.turn, thrust: inp.thrust, fire: inp.fire } } }
  }, [getInput])

  const guestConn = useRealtimeGuest({
    gameId, mySymbol, isPublic, enabled: !isSpectator && !isHost && game.status === 'playing',
    gameType: game.gameType,
    tick: guestTick,
    setRender, initialRender,
    sfxMap: { fire: () => sounds.hit(), hit: () => sounds.hit(), kill: () => sounds.miss() },
    INPUT_MS: 33,
    // Sends are throttled to ~30 Hz but tick() runs every rAF (~60 Hz); `fire`
    // is edge-triggered and cleared the moment useSpaceduelControls' getInput()
    // reads it, so a tap landing between two sends would otherwise be lost.
    // Latch it (OR) across frames until it actually goes out; turn/thrust are
    // continuous held state, so last-write-wins (the latest tick) is correct
    // for those.
    mergeInput: (pending, next) => ({
      t: 'i',
      d: {
        turn: next.d.turn,
        thrust: next.d.thrust,
        fire: (pending?.d?.fire || next.d.fire) ? 1 : 0,
      },
    }),
  })

  const conn = isHost ? hostConn : guestConn

  // Guest-only local countdown (see GUEST_COUNTDOWN_MS above).
  const [guestCountdown, setGuestCountdown] = useState(0)
  const guestStartAtRef = useRef(0)
  useEffect(() => {
    if (isHost || isSpectator || game.status !== 'playing' || guestConn.status !== 'connected') {
      guestStartAtRef.current = 0
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-way reset driven by the external peer/game-status transition, mirrors coachActive above
      setGuestCountdown(0)
      return
    }
    guestStartAtRef.current = Date.now() + GUEST_COUNTDOWN_MS
    const iv = setInterval(() => {
      const remain = Math.ceil((guestStartAtRef.current - Date.now()) / 1000)
      setGuestCountdown(remain > 0 ? remain : 0)
      if (remain <= 0) clearInterval(iv)
    }, 200)
    return () => clearInterval(iv)
  }, [isHost, isSpectator, game.status, guestConn.status])

  // Single round decides the match → match target is 1.
  const matchWinner = (game.scores?.X || 0) >= 1 ? 'X' : (game.scores?.O || 0) >= 1 ? 'O' : null

  // --- Finished screen (everyone) ---
  if (game.status === 'finished') {
    return (
      <div className="space-y-4">
        <SpaceduelResult
          winner={game.winner} mySymbol={mySymbol} players={game.players}
          hitsX={game.spaceduelHitsX ?? render.hitsX}
          hitsO={game.spaceduelHitsO ?? render.hitsO}
        />
        <GameStatus
          status={game.status} winner={game.winner} mySymbol={mySymbol}
          scores={game.scores} players={game.players} gameType={game.gameType}
          onPlayAgain={!matchWinner && !proposal && !isSpectator ? onPlayAgain : null}
          onNewMatch={matchWinner && !proposal && !isSpectator ? onNewMatch : null}
          onSwitchGame={!proposal && !isSpectator ? onSwitchGame : null}
        />
      </div>
    )
  }

  // --- Spectator: live hit tally is kept in RTDB so spectatorship means something ---
  if (isSpectator) {
    return (
      <div className="space-y-4">
        <SpectatorCard game={game} statusOverride="LIVE SHIPS ARE PEER-TO-PEER" />
        <div className="bg-retro-card border border-retro-border rounded p-4 text-center space-y-2">
          <div className="flex justify-around font-pixel text-base">
            <span className="text-retro-p1">X {game.spaceduelHitsX ?? 0}</span>
            <span className="text-retro-dim text-[8px] self-center">HITS</span>
            <span className="text-retro-p2">{game.spaceduelHitsO ?? 0} O</span>
          </div>
        </div>
      </div>
    )
  }

  // --- Playing --- (SWITCH GAME is hidden while live — M-76 — replaced by a
  // dedicated FORFEIT ROUND action below, which only concedes this round.)
  const overlayCountdown = isHost ? render.countdown : guestCountdown
  const overlay = showRealtimeOverlay(conn.status, overlayCountdown)
    ? <RealtimeOverlay conn={conn.status} countdown={overlayCountdown} retry={conn.retry} gameId={gameId} mySymbol={mySymbol} opponentOnline={opponentOnline} />
    : null

  return (
    <div className="space-y-3 [@media(max-height:420px)]:space-y-1.5">
      <SpaceduelArena
        ref={arenaRef}
        ships={render.ships}
        bullets={render.bullets}
        t={render.t}
        hitsX={render.hitsX}
        hitsO={render.hitsO}
        hpX={render.hpX}
        hpO={render.hpO}
        mySide={mySymbol}
        namesX={game.players?.X?.name}
        namesO={game.players?.O?.name}
        dim={conn.status !== 'connected'}
        overlay={overlay}
        touch={touch}
      />
      <TouchCoachmark
        gameKey="spaceduel"
        gesture="buttons"
        text="ROTATE LEFT/RIGHT · THRUST + FIRE BELOW"
        active={coachActive}
      />
      <p className="text-center font-pixel text-[8px] text-retro-dim [@media(max-height:420px)]:hidden">
        SINGLE ROUND · 60s CAP · MOST HITS WINS ON TIME
      </p>
      {!opponentOnline && <OfflineNotice label="OPPONENT" />}
      {!proposal && (
        <div className="text-center">
          <button
            onClick={handleForfeit}
            disabled={forfeitBusy}
            className={cn(
              'min-h-11 px-4 font-pixel text-[9px] tracking-wide rounded transition-colors disabled:opacity-50',
              forfeitArmed ? 'text-retro-danger' : 'text-retro-dim hover:text-retro-danger',
            )}
          >
            {forfeitBusy ? 'FORFEITING…' : forfeitArmed ? 'TAP AGAIN TO FORFEIT' : 'FORFEIT ROUND'}
          </button>
        </div>
      )}
    </div>
  )
}