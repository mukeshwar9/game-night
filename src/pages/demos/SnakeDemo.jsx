import { useState, useRef, useEffect } from 'react'
import SnakeArena from '../../components/SnakeArena'
import StartPrompt from '../../components/StartPrompt'
import useFirstTouch from '../../hooks/useFirstTouch'
import { useSnakeControls } from '../../hooks/useSnakeControls'
import { createState as createSnakeState, tick as snakeTick, computeAI as snakeAI, getWinner as snakeWinner, WIN_SCORE as SNAKE_WIN, TICK_MS as SNAKE_TICK } from '../../lib/snakeLogic'
import { sounds } from '../../lib/sounds'
import { cn } from '@/lib/utils'
import DifficultySlider from '../../components/DifficultySlider'
import useBotDifficulty from '../../hooks/useBotDifficulty'
import { BOT_LEVEL_IDS } from '../../lib/botLevels'

// ─── Snake demo (you vs a greedy AI, fully local) ──────────────────────────────

const viewOf = (sim) => ({
  snakes: sim.snakes,
  food: sim.food,
  eatenX: sim.snakes.X.eaten,
  eatenO: sim.snakes.O.eaten,
})

export default function SnakeDemo() {
  const arenaRef = useRef(null)
  const [firstFrame] = useState(createSnakeState)
  const simRef = useRef(firstFrame)
  const [view, setView] = useState(() => viewOf(firstFrame))
  const [winner, setWinner] = useState(null)
  const [round, setRound] = useState(0)
  const [level, setLevel] = useBotDifficulty('snake', BOT_LEVEL_IDS)
  const [scoreX, setScoreX] = useState(0)
  const [scoreO, setScoreO] = useState(0)
  const { getDir } = useSnakeControls(arenaRef, !winner)
  const { touched, startProps } = useFirstTouch({ enabled: !winner })

  useEffect(() => {
    if (winner || !touched) return
    let timer, aiDir = 'left'
    const loop = () => {
      timer = setTimeout(loop, SNAKE_TICK)
      const s = simRef.current
      // AI re-evaluates every tick (cheap; the sim runs at ~8 Hz).
      aiDir = snakeAI(s, 'O', level)
      const inputs = { X: getDir(s.snakes.X.dir), O: aiDir }
      const { state: next, events } = snakeTick(s, inputs)
      simRef.current = next
      for (const e of events) {
        if (e.type === 'eat') sounds.hit()
        else if (e.type === 'die') sounds.miss()
      }
      setView(viewOf(next))
      const w = snakeWinner(next)
      if (w) {
        setWinner(w)
        if (w === 'X') setScoreX(n => n + 1)
        else if (w === 'O') setScoreO(n => n + 1)
        clearTimeout(timer)
      }
    }
    timer = setTimeout(loop, SNAKE_TICK)
    return () => clearTimeout(timer)
  }, [winner, touched, round, level]) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    simRef.current = createSnakeState()
    setView(viewOf(simRef.current))
    setWinner(null)
    setRound(n => n + 1)
  }

  const matchWinner = scoreX >= 3 ? 'X' : scoreO >= 3 ? 'O' : null

  return (
    <div className="arena-page space-y-3">
      <DifficultySlider levels={BOT_LEVEL_IDS} value={level} onChange={setLevel} />
      <div className="arena-o arena-r4 arena-match flex justify-center gap-6 font-pixel text-[10px]">
        <span className={cn('text-retro-p1', scoreX >= 3 && 'text-glow-p1')}>YOU {scoreX}</span>
        <span className="text-retro-dim">{SNAKE_WIN} WINS</span>
        <span className={cn('text-retro-p2', scoreO >= 3 && 'text-glow-p2')}>{scoreO} BOT</span>
      </div>
      <div {...startProps} className="arena-start">
      <SnakeArena
        ref={arenaRef}
        snakes={view.snakes}
        food={view.food}
        eatenX={view.eatenX}
        eatenO={view.eatenO}
        mySide="X"
        namesX="YOU"
        namesO="BOT"
        prompt={!touched && !winner ? <StartPrompt /> : null}
        overlay={winner ? (
          <p className="font-pixel text-base text-retro-cta text-glow-cta">
            {winner === 'X' ? 'YOU WIN!' : winner === 'O' ? 'BOT WINS' : 'DRAW'}
          </p>
        ) : null}
      />
      </div>
      <p className="arena-upright text-center font-pixel text-[8px] text-retro-dim">FIRST TO {SNAKE_WIN}<span className="kbd-hint"> · ↑↓←→ · WASD</span><span className="touch-hint"> · SWIPE</span></p>
      {matchWinner && (
        <p className="arena-o arena-r5 text-center font-pixel text-[10px] text-retro-win text-glow-win">
          {matchWinner === 'X' ? '🏆 MATCH: YOU' : '🏆 MATCH: BOT'}
        </p>
      )}
      {winner && (
        <div className="arena-o arena-r6 flex justify-center gap-2">
          {!matchWinner && (
            <button onClick={reset} className="px-4 py-2 bg-retro-cta text-retro-bg font-pixel text-[10px] rounded hover:shadow-neon-cta press">
              NEXT ROUND
            </button>
          )}
          {matchWinner && (
            <button
              onClick={() => { setScoreX(0); setScoreO(0); reset() }}
              className="px-4 py-2 bg-retro-cta text-retro-bg font-pixel text-[10px] rounded hover:shadow-neon-cta press"
            >
              PLAY AGAIN
            </button>
          )}
        </div>
      )}
    </div>
  )
}
