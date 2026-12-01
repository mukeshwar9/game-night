import { useEffect, useMemo, useRef, useState } from 'react'
import RowRowScene from '../components/RowRowScene'
import useGameKeys from '../hooks/useGameKeys'
import { useAuth } from '../lib/AuthContext'
import { newRaceSeed } from '../lib/raceLogic'
import { sounds } from '../lib/sounds'
import { cn } from '@/lib/utils'
import { defaultKitAvatar } from '../lib/avatarKit/catalog'
import { CHOP_GAME_MS, CHOP_STUN_MS, GHOST_LEVELS, applyStroke, botStatsAt, normalizeRiverStats } from '../lib/chopLogic'
import { autoStage, standings } from '../lib/rowRowViewLogic'
import { readBotRecord, recordBotResult, formatLevelRecord, describeLevelRecord } from '../lib/botRecordLogic'

// Solo ROW ROW: the same 30-second river as the online race, against CPU boats
// that paddle the same seeded course (chopLogic botRun). One boat at the
// chosen level, or three (that level plus one easier and one harder) so the
// edge chips have someone to show. The clock starts on the first stroke; the
// win/loss record is against the chosen-level boat and keeps the old keys.

const TICK_MS = 100
const STREAK_CHIMES = new Set([10, 25, 50])

/** The CPU boats for a level: [level, slot]. */
function cpuBoats(level, count) {
  if (count === 1) return [[level, 0]]
  const i = GHOST_LEVELS.indexOf(level)
  return [[level, 0], [GHOST_LEVELS[Math.max(0, i - 1)], 1], [GHOST_LEVELS[Math.min(GHOST_LEVELS.length - 1, i + 1)], 2]]
}

const isPhone = () => typeof window !== 'undefined' && autoStage({
  coarse: window.matchMedia?.('(pointer: coarse)').matches,
  w: window.innerWidth,
  h: window.innerHeight,
})

export default function RowRowDemo() {
  const { profile } = useAuth()
  const [seed, setSeed] = useState(newRaceSeed)
  const [stats, setStats] = useState(() => normalizeRiverStats(null))
  const statsRef = useRef(stats)
  const stunnedRef = useRef(false)
  const stunTimer = useRef(null)
  const [level, setLevel] = useState('normal')
  const [count, setCount] = useState(1)
  const [record, setRecord] = useState(() => readBotRecord('chopchop'))
  const startRef = useRef(null)
  const [startAt, setStartAt] = useState(null)      // performance.now() of the first stroke
  const [elapsed, setElapsed] = useState(0)
  const running = startAt != null && elapsed < CHOP_GAME_MS
  const over = startAt != null && elapsed >= CHOP_GAME_MS
  const boats = useMemo(() => cpuBoats(level, count), [level, count])
  const [staged, setStaged] = useState(false)

  const elapsedNow = () => (startRef.current == null ? 0 : Math.min(CHOP_GAME_MS, performance.now() - startRef.current))
  const cpuAt = (t) => boats.map(([lv, slot]) => ({ lv, slot, stats: botStatsAt(seed, lv, slot, t) }))

  useEffect(() => {
    if (startAt == null) return undefined
    const id = setInterval(() => {
      const t = elapsedNow()
      setElapsed(t)
      if (t < CHOP_GAME_MS) return
      clearInterval(id)
      // The bell: the score is final. Settle the result here, once.
      clearTimeout(stunTimer.current)
      setStaged(false)
      const mine = statsRef.current.chops
      const theirs = botStatsAt(seed, level, 0, CHOP_GAME_MS).chops
      if (mine > theirs) sounds.win(); else if (mine === theirs) sounds.draw(); else sounds.lose()
      if (mine !== theirs) setRecord(recordBotResult('chopchop', level, mine > theirs ? 'win' : 'loss'))
    }, TICK_MS)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the level and boats are locked while the clock runs
  }, [startAt])

  useEffect(() => () => clearTimeout(stunTimer.current), [])

  const stroke = (side) => {
    if (over || stunnedRef.current) return
    if (startRef.current == null) {
      startRef.current = performance.now()
      setStartAt(startRef.current)
      if (isPhone()) setStaged(true)
    }
    const res = applyStroke(seed, statsRef.current, side)
    statsRef.current = res.stats
    setStats(res.stats)
    // Feedback on contact: the sound starts with the stroke, not after a re-render.
    if (res.bonk) {
      sounds.rowSplash()
      stunnedRef.current = true
      clearTimeout(stunTimer.current)
      stunTimer.current = setTimeout(() => { stunnedRef.current = false }, CHOP_STUN_MS)
    } else if (res.chopped) {
      sounds.paddle(res.stats.streak)
      if (STREAK_CHIMES.has(res.stats.streak)) sounds.rowChime()
    }
  }

  useGameKeys((e) => {
    if (e.repeat || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return false
    stroke(e.key === 'ArrowLeft' ? 'L' : 'R')
    return true
  }, { enabled: !over })

  const again = () => {
    const fresh = normalizeRiverStats(null)
    statsRef.current = fresh
    stunnedRef.current = false
    startRef.current = null
    clearTimeout(stunTimer.current)
    setSeed(newRaceSeed()); setStats(fresh); setStartAt(null); setElapsed(0)
  }

  const me = { id: 'you', name: profile?.displayName || 'YOU', avatar: profile?.avatar, seat: 0, you: true }
  const getRacers = () => {
    const t = elapsedNow()
    return [
      { ...me, stats: statsRef.current },
      ...cpuAt(t).map(({ lv, slot, stats: s }) => ({
        id: `cpu${slot}`, name: count === 1 ? 'CPU' : lv.toUpperCase(), avatar: defaultKitAvatar(`rowrow-cpu-${slot}`), seat: slot + 1, stats: s,
      })),
    ]
  }
  const getClock = () => ({ left: CHOP_GAME_MS - elapsedNow(), total: CHOP_GAME_MS })

  const final = over ? standings([
    { id: 'you', name: 'YOU', chops: stats.chops, bonks: stats.bonks },
    ...cpuAt(CHOP_GAME_MS).map(({ lv, slot, stats: s }) => ({ id: `cpu${slot}`, name: count === 1 ? 'CPU' : lv.toUpperCase(), chops: s.chops, bonks: s.bonks })),
  ]) : []
  const rival = over ? botStatsAt(seed, level, 0, CHOP_GAME_MS).chops : 0
  const won = stats.chops > rival
  const drew = stats.chops === rival

  return (
    <div className="w-full mx-auto space-y-2.5">
      <RowRowScene
        key={seed}
        seed={seed}
        getRacers={getRacers}
        getClock={getClock}
        onStroke={stroke}
        disabled={over}
        prompt={startAt == null ? 'TAP A SIDE TO PADDLE' : null}
        banner={over ? { text: 'TIME!' } : null}
        staged={staged}
        nativeFullscreen
      />

      {over ? (
        <div className="text-center space-y-2">
          <p className={cn('font-pixel text-sm', won ? 'text-retro-win text-glow-win' : drew ? 'text-retro-text' : 'text-retro-danger')}>
            {won ? 'YOU WIN!' : drew ? 'LEVEL!' : 'CPU WINS'}
            <span className="block mt-1 text-[9px] text-retro-dim">{stats.chops} — {rival} LENGTHS · {stats.bonks} BOOM{stats.bonks === 1 ? '' : 'S'} · BEST STREAK ×{stats.best}</span>
          </p>
          {final.length > 2 && (
            <ol className="mx-auto w-fit text-left font-pixel text-[8px] text-retro-dim space-y-1" aria-label="Race results">
              {final.map((r, i) => <li key={r.id} className={r.id === 'you' ? 'text-retro-cta' : undefined}>{i + 1}. {r.name} · {r.chops}</li>)}
            </ol>
          )}
          <button onClick={again} className="px-6 py-2.5 bg-retro-cta text-retro-bg font-pixel text-xs rounded hover:shadow-neon-cta transition press">
            RACE AGAIN
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap justify-center gap-1.5">
          {GHOST_LEVELS.map((d) => (
            <button
              key={d}
              onClick={() => setLevel(d)}
              disabled={running}
              aria-pressed={level === d}
              aria-label={`${d} pace, your record ${describeLevelRecord(record[d])}`}
              className={cn(
                'px-3 py-1 font-pixel text-[8px] uppercase rounded border-2 transition press flex flex-col items-center gap-0.5 disabled:opacity-60',
                level === d ? 'border-retro-cta text-retro-cta shadow-neon-cta' : 'border-retro-border text-retro-dim hover:border-retro-p1/50',
              )}
            >
              <span>{d}</span>
              {formatLevelRecord(record[d]) && <span className="text-[7px] text-retro-dim">{formatLevelRecord(record[d])}</span>}
            </button>
          ))}
          <button
            onClick={() => setCount((c) => (c === 1 ? 3 : 1))}
            disabled={running}
            aria-label={`${count === 1 ? 'One CPU boat' : 'Three CPU boats'}, tap to change`}
            className="px-3 py-1 font-pixel text-[8px] rounded border-2 border-retro-border text-retro-dim transition press disabled:opacity-60"
          >
            {count === 1 ? '1 BOAT' : '3 BOATS'}
          </button>
        </div>
      )}
    </div>
  )
}
