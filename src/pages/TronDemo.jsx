import { useEffect, useRef, useState } from 'react'
import TronArena from '../components/TronArena'
import StartPrompt from '../components/StartPrompt'
import useFirstTouch from '../hooks/useFirstTouch'
import { useTronControls } from '../hooks/useTronControls'
import { createState, tick, computeAI, getWinner, TICK_MS } from '../lib/tronLogic'
import { sounds } from '../lib/sounds'
import { cn } from '@/lib/utils'
import DifficultySlider from '../components/DifficultySlider'
import useBotDifficulty from '../hooks/useBotDifficulty'
import { BOT_LEVEL_IDS } from '../lib/botLevels'

export default function TronDemo() {
  const arenaRef = useRef(null)
  const [firstFrame] = useState(createState)
  const simRef = useRef(firstFrame)
  const [view, setView] = useState({ cycles: firstFrame.cycles })
  const [winner, setWinner] = useState(null)
  const [round, setRound] = useState(0)
  const [level, setLevel] = useBotDifficulty('tron', BOT_LEVEL_IDS)
  const { getDir } = useTronControls(arenaRef, !winner)
  const { touched, startProps } = useFirstTouch({ enabled: !winner })

  useEffect(() => {
    if (winner || !touched) return
    let timer, aiDir = 'left'
    const loop = () => {
      timer = setTimeout(loop, TICK_MS)
      const s = simRef.current
      aiDir = computeAI(s, 'O', level)
      const inputs = { X: getDir(s.cycles.X.dir), O: aiDir }
      const { state: next, events } = tick(s, inputs)
      simRef.current = next
      for (const e of events) {
        if (e.type === 'die') sounds.miss()
      }
      setView({ cycles: next.cycles })
      const w = getWinner(next)
      if (w) {
        setWinner(w)
        clearTimeout(timer)
      }
    }
    timer = setTimeout(loop, TICK_MS)
    return () => clearTimeout(timer)
  }, [winner, touched, round, level]) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = () => {
    simRef.current = createState()
    setView({ cycles: simRef.current.cycles })
    setWinner(null)
    setRound(n => n + 1)
  }

  const resultMsg = winner === 'X' ? 'OPPONENT CRASHED'
    : winner === 'O' ? 'YOU CRASHED'
    : 'DRAW'

  return (
    <div className="arena-page space-y-3">
      <DifficultySlider levels={BOT_LEVEL_IDS} value={level} onChange={setLevel} />
      <div {...startProps} className="arena-start">
      <TronArena
        ref={arenaRef}
        cycles={view.cycles}
        mySide="X"
        namesX="YOU"
        namesO="BOT"
        prompt={!touched && !winner ? <StartPrompt /> : null}
        overlay={winner ? (
          <div className="text-center space-y-2">
            <p className={cn('font-pixel text-base text-retro-win text-glow-win')}>
              {resultMsg}
            </p>
            <button
              onClick={reset}
              className="px-4 py-2 bg-retro-cta text-retro-bg font-pixel text-[10px] rounded hover:shadow-neon-cta press"
            >
              PLAY AGAIN
            </button>
          </div>
        ) : null}
      />
      </div>
      <p className="arena-upright text-center font-pixel text-[8px] text-retro-dim">VS COMPUTER<span className="kbd-hint"> · ↑↓←→ · WASD</span></p>
    </div>
  )
}
