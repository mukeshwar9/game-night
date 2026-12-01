import { useEffect, useRef, useState } from 'react'
import { ref, update } from 'firebase/database'
import { toast } from 'sonner'
import { db } from '../lib/firebase'
import RowRowScene from '../components/RowRowScene'
import useGameKeys from '../hooks/useGameKeys'
import { getServerNow } from '../hooks/useServerClock'
import { sounds } from '../lib/sounds'
import { isSeatOnline } from '../lib/raceLogic'
import { autoStage } from '../lib/rowRowViewLogic'
import {
  CHOP_GAME_MS, CHOP_STUN_MS, applyStroke, normalizeRiverStats, riverRaceEntry, riverRow, strokeWriteDelay,
} from '../lib/chopLogic'

// ROW ROW in a room (ROW_ROW switch on): the RaceShell racer and watcher.
// Every racer paddles the same seeded river; rivals are boats drawn from the
// room's live stats (round/stats/{round}/{uid}), which each racer writes for
// itself: at most every 100 ms with a trailing write, at once on a hit and in
// the last moments before the bell (strokeWriteDelay). Local play never waits
// for the network.

const STREAK_CHIMES = new Set([10, 25, 50])

export const RIVER_RACE = {
  type: 'chopchop',
  title: 'ROW ROW',
  sameWhat: 'RIVER',
  rules: [
    'TAP THE LEFT OR RIGHT HALF TO PADDLE · 30s',
    'NEVER PADDLE INTO A STRIPED BOOM',
    'A BOOM = 1s STUN, STREAK LOST',
    'EVERYONE GETS THE SAME RIVER · MOST LENGTHS WINS',
  ],
  baseMs: CHOP_GAME_MS,
  scaled: false,
  entry: riverRaceEntry,
  isDone: () => false, // time-boxed: the round ends at the deadline
  row: (stats) => riverRow(stats),
  hideLive: true, // the river shows everyone
}

const isPhone = () => typeof window !== 'undefined' && autoStage({
  coarse: window.matchMedia?.('(pointer: coarse)').matches,
  w: window.innerWidth,
  h: window.innerHeight,
})

/** Everyone in the round as the scene's racers; `youId` gets the camera. */
function roomRacers(game, round, youId, mine) {
  const all = game.round?.stats?.[round.id] || {}
  return (round.racers || []).map((id, seat) => ({
    id,
    name: game.players?.[id]?.name ?? 'RACER',
    avatar: game.players?.[id]?.avatar,
    seat,
    you: id === youId,
    away: id !== youId && !isSeatOnline(game.players, id),
    stats: id === youId && mine ? mine : all[id] ?? null,
  }))
}

export function RowRowRacer({ game, round, mySeat, myStats, statsPath, now }) {
  const statsRef = useRef(normalizeRiverStats(myStats))
  const [, setTick] = useState(0)
  const stunnedRef = useRef(false)
  const stunTimer = useRef(null)
  const writeRef = useRef({ lastAt: null, timer: null })
  const gameRef = useRef(game)
  useEffect(() => { gameRef.current = game })
  const [staged, setStaged] = useState(isPhone)
  const live = round.endsAt == null || now < round.endsAt

  const flush = () => {
    const w = writeRef.current
    clearTimeout(w.timer)
    w.timer = null
    w.lastAt = getServerNow()
    update(ref(db, statsPath), statsRef.current).catch(() => toast.error('SCORE SYNC FAILED — CHECK CONNECTION'))
  }
  const schedule = (bonk) => {
    const w = writeRef.current
    const wait = strokeWriteDelay({ lastAt: w.lastAt, now: getServerNow(), bonk, endsAt: round.endsAt })
    if (wait <= 0) flush()
    else if (!w.timer) w.timer = setTimeout(flush, wait)
  }

  // Register as present (0 lengths) so a racer who never paddles still ranks;
  // flush any held write at the bell; leave full screen at the results.
  useEffect(() => {
    if (!myStats) flush()
    const bell = round.endsAt != null ? setTimeout(() => { if (writeRef.current.timer) flush() }, Math.max(0, round.endsAt - getServerNow() - 20)) : null
    const w = writeRef.current
    return () => {
      clearTimeout(stunTimer.current)
      clearTimeout(bell)
      if (w.timer) flush()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per round (the Racer is keyed by round id)
  }, [])
  useEffect(() => { if (!live) setStaged(false) }, [live])

  const stroke = (side) => {
    if (round.endsAt != null && getServerNow() >= round.endsAt) return
    if (stunnedRef.current) return
    const res = applyStroke(round.seed, statsRef.current, side)
    statsRef.current = res.stats
    if (res.bonk) {
      sounds.rowSplash()
      stunnedRef.current = true
      clearTimeout(stunTimer.current)
      stunTimer.current = setTimeout(() => { stunnedRef.current = false }, CHOP_STUN_MS)
    } else if (res.chopped) {
      sounds.paddle(res.stats.streak)
      if (STREAK_CHIMES.has(res.stats.streak)) sounds.rowChime()
    }
    schedule(res.bonk)
    setTick((n) => n + 1)
  }

  useGameKeys((e) => {
    if (e.repeat || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return false
    stroke(e.key === 'ArrowLeft' ? 'L' : 'R')
    return true
  }, { enabled: live })

  return (
    <RowRowScene
      seed={round.seed}
      getRacers={() => roomRacers(gameRef.current, round, mySeat, statsRef.current)}
      getClock={() => (round.endsAt == null ? null : { left: Math.max(0, round.endsAt - getServerNow()), total: CHOP_GAME_MS })}
      onStroke={stroke}
      disabled={!live}
      prompt={statsRef.current.chops === 0 && statsRef.current.bonks === 0 && live ? 'TAP A SIDE TO PADDLE' : null}
      banner={!live ? { text: 'TIME!' } : null}
      staged={staged && live}
      nativeFullscreen
    />
  )
}

/** A spectator (or a late joiner, or a TV in the room): the same river, the camera on the leader, read-only. */
export function RowRowWatcher({ game, round }) {
  const gameRef = useRef(game)
  useEffect(() => { gameRef.current = game })
  const leader = () => {
    const all = gameRef.current.round?.stats?.[round.id] || {}
    let best = round.racers?.[0] ?? null
    for (const id of round.racers || []) {
      if (normalizeRiverStats(all[id]).chops > normalizeRiverStats(all[best]).chops) best = id
    }
    return best
  }
  return (
    <div aria-label="Spectator river">
      <RowRowScene
        seed={round.seed}
        getRacers={() => roomRacers(gameRef.current, round, leader(), null)}
        getClock={() => (round.endsAt == null ? null : { left: Math.max(0, round.endsAt - getServerNow()), total: CHOP_GAME_MS })}
        disabled
        label="ROW ROW — watching"
      />
    </div>
  )
}

RIVER_RACE.Watcher = RowRowWatcher
