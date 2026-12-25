import { useEffect, useRef, useState } from 'react'
import AirHockeyTable from '../components/AirHockeyTable'
import {
  COURT_W,
  COURT_H,
  MALLET_R,
  createState,
  step,
  computeAI,
  getWinner,
} from '../lib/airhockeyLogic'
import { isTurned, pointOnCourt, stepOnCourt } from '../lib/turnedCourtLogic'
import { sounds } from '../lib/sounds'
import { cn } from '@/lib/utils'
import useBotDifficulty from '../hooks/useBotDifficulty'
import { readBotRecord, recordBotResult, easierLevel, formatLevelRecord, describeLevelRecord } from '../lib/botRecordLogic'

// Solo AIR HOCKEY vs reaction-delay AI — the physics-tuning environment.
// Drag your mallet (bottom half); keyboard arrows/WASD fallback.

const DIFFICULTIES = ['easy', 'normal', 'hard']
const KEY_SPEED = 0.012 // court units per tick while a key is held

export default function AirHockeyDemo() {
  const [state, setState] = useState(createState)
  const [difficulty, setDifficulty] = useBotDifficulty('airhockey', DIFFICULTIES)
  // Your W–L against each level. A table counts under the easiest level picked
  // after its first goal, so a late switch to HARD can't claim a HARD win.
  const [record, setRecord] = useState(() => readBotRecord('airhockey'))
  const countedLevelRef = useRef(difficulty)
  const pickDifficulty = (d) => {
    setDifficulty(d)
    const { X, O } = state.score
    countedLevelRef.current = X + O > 0 ? easierLevel(countedLevelRef.current, d, DIFFICULTIES) : d
  }
  const [flash, setFlash] = useState(null)
  const tableRef = useRef(null)
  const stateRef = useRef(state)
  const inputRef = useRef({ x: COURT_W / 2, y: COURT_H - 0.25 })
  const keysRef = useRef(new Set())
  const turnedRef = useRef(false)
  const draggingRef = useRef(false)
  const rafRef = useRef(null)
  const lastTsRef = useRef(0)
  const accRef = useRef(0)

  // Keep a ref mirror of the sim state for the rAF loop (written in effects
  // and the loop itself — never read during render).
  useEffect(() => {
    stateRef.current = state
  }, [state])

  // Pointer drag → target position (mallet chases finger with smoothing).
  useEffect(() => {
    const el = tableRef.current
    if (!el) return
    const toCourt = (e) => pointOnCourt(el.getBoundingClientRect(), e.clientX, e.clientY, COURT_W, COURT_H)
    const down = e => { draggingRef.current = true; Object.assign(inputRef.current, toCourt(e)) }
    const move = e => { if (draggingRef.current) Object.assign(inputRef.current, toCourt(e)) }
    const up = () => { draggingRef.current = false }
    el.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      el.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  }, [])

  // Keyboard fallback.
  useEffect(() => {
    const kd = e => {
      keysRef.current.add(e.key.toLowerCase())
      turnedRef.current = isTurned(tableRef.current.getBoundingClientRect())
    }
    const ku = e => keysRef.current.delete(e.key.toLowerCase())
    window.addEventListener('keydown', kd)
    window.addEventListener('keyup', ku)
    return () => {
      window.removeEventListener('keydown', kd)
      window.removeEventListener('keyup', ku)
    }
  }, [])

  // Fixed-timestep accumulator loop (pong pattern).
  useEffect(() => {
    let alive = true
    const loop = ts => {
      if (!alive) return
      const dt = Math.min(50, ts - (lastTsRef.current || ts))
      lastTsRef.current = ts
      accRef.current += dt

      // Keyboard nudges the input target directly.
      const k = keysRef.current
      if (k.size) {
        let right = 0, down = 0
        if (k.has('arrowup') || k.has('w')) down -= KEY_SPEED
        if (k.has('arrowdown') || k.has('s')) down += KEY_SPEED
        if (k.has('arrowleft') || k.has('a')) right -= KEY_SPEED
        if (k.has('arrowright') || k.has('d')) right += KEY_SPEED
        const by = stepOnCourt(turnedRef.current, right, down)
        inputRef.current.x += by.x
        inputRef.current.y += by.y
      }

      const DT = 1 / 120
      let dirty = false
      while (accRef.current >= DT * 1000 && alive) {
        accRef.current -= DT * 1000
        const cur = stateRef.current
        // Pass this substep's own DT so the AI's effective speed is
        // difficulty-dependent, not substep-count-dependent (M-10).
        const aiTarget = computeAI(cur, difficulty, DT)
        const inputs = {
          X: { ...inputRef.current },
          O: { x: aiTarget.x, y: aiTarget.y },
        }
        // Player mallet chases the input target with smoothing (drag feel).
        const m = cur.mallets.X
        inputs.X = {
          x: m.x + (inputs.X.x - m.x) * 0.55,
          y: m.y + (inputs.X.y - m.y) * 0.55,
        }
        const { state: next, events } = step(cur, inputs, DT)
        for (const ev of events) {
          if (ev.type === 'hit') sounds.hit(3)
          if (ev.type === 'wall') sounds.move('O')
          if (ev.type === 'goal') {
            sounds.win()
            setFlash('goal')
            setTimeout(() => setFlash(null), 600)
          }
        }
        stateRef.current = next
        dirty = true
      }
      // One render per animation frame, not one per substep (M-10) — several
      // substeps can run per frame at this fixed 1/120 timestep.
      if (dirty) setState(stateRef.current)
      rafRef.current = requestAnimationFrame(loop)
    }
    rafRef.current = requestAnimationFrame(loop)
    return () => { alive = false; cancelAnimationFrame(rafRef.current) }
  }, [difficulty])

  const winner = getWinner(state)
  const reset = () => {
    stateRef.current = createState(); setState(createState())
    countedLevelRef.current = difficulty
  }
  useEffect(() => {
    if (winner) setRecord(recordBotResult('airhockey', countedLevelRef.current, winner === 'X' ? 'win' : 'loss'))
  }, [winner])

  const clampInput = () => {}

  void clampInput
  void MALLET_R

  return (
    <div className="arena-page arena-lengthways space-y-3" style={{ '--arena-ratio': COURT_H }}>
      {/* CPU row: own chips with your record per level (the board-game demos use DifficultySlider) */}
      <div role="group" aria-label="CPU difficulty" className="arena-x arena-r6 arena-chips flex items-center justify-center gap-1.5">
        <span className="font-pixel text-[8px] text-retro-dim tracking-widest mr-1">CPU</span>
        {DIFFICULTIES.map(d => (
          <button
            key={d}
            type="button"
            onClick={() => pickDifficulty(d)}
            aria-pressed={difficulty === d}
            aria-label={`${d}, your record ${describeLevelRecord(record[d])}`}
            className={cn(
              'min-h-11 px-4 py-1 font-pixel text-[9px] uppercase rounded border-2 transition press flex flex-col items-center justify-center gap-1',
              difficulty === d
                ? 'border-retro-cta text-retro-cta shadow-neon-cta'
                : 'border-retro-edge text-retro-dim hover:border-retro-p1',
            )}
          >
            <span>{d}</span>
            {formatLevelRecord(record[d]) && <span className="text-[7px] text-retro-dim">{formatLevelRecord(record[d])}</span>}
          </button>
        ))}
      </div>

      {/* Score strip */}
      <div className="arena-line flex items-center justify-between font-pixel text-[10px]">
        <span className="arena-x arena-r1 text-retro-p1">YOU {state.score.X}</span>
        <span className="arena-x arena-r2 text-retro-dim">FIRST TO 7</span>
        <span className="arena-o arena-r1 text-retro-p2">CPU {state.score.O}</span>
      </div>

      <AirHockeyTable puck={state.puck} mallets={state.mallets} flash={flash} tableRef={tableRef} />

      {winner ? (
        <div className="arena-o arena-r6 text-center space-y-2">
          <p className={cn(
            'font-pixel text-sm',
            winner === 'X' ? 'text-retro-win text-glow-win' : 'text-retro-danger',
          )}>
            {winner === 'X' ? 'YOU WIN THE TABLE!' : 'CPU TAKES IT'}
          </p>
          <button
            onClick={reset}
            className="px-6 py-2.5 bg-retro-cta text-retro-bg font-pixel text-xs rounded hover:shadow-neon-cta transition press"
          >
            PLAY AGAIN
          </button>
        </div>
      ) : (
        <>
          <p className="arena-o arena-r6 font-mono text-[10px] text-retro-dim text-center leading-relaxed">
            DRAG YOUR MALLET · DEFEND THE <span className="arena-upright">BOTTOM</span><span className="arena-sideways">LEFT</span> GOAL<br />
            <span className="kbd-hint">ARROWS / WASD ALSO WORK</span>
          </p>
        </>
      )}
    </div>
  )
}
