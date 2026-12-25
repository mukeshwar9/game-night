import { useEffect, useRef, useState } from 'react'
import PaintArena from '../components/PaintArena'
import StartPrompt from '../components/StartPrompt'
import useFirstTouch from '../hooks/useFirstTouch'
import { usePaintControls } from '../hooks/usePaintControls'
import { createState, step, computeAI, getWinner, AI_DIFFICULTIES } from '../lib/paintLogic'
import { sounds } from '../lib/sounds'
import DifficultySlider from '../components/DifficultySlider'
import useBotDifficulty from '../hooks/useBotDifficulty'
import { BOT_LEVEL_IDS } from '../lib/botLevels'

// The CPU level is picked above the arena and remembered (useBotDifficulty).
// cfg.replanMs throttles how often the AI re-plans (its "reaction handicap");
// cfg.speedCap is baked permanently into the bot's own player via
// createState({ speedCaps }), so picking a level deals a fresh round.
function freshSim(level) {
  return createState({ speedCaps: { O: AI_DIFFICULTIES[level].speedCap } })
}

function viewOf(sim) {
  return { grid: sim.grid, players: sim.players, timeLeft: sim.timeLeft }
}

export default function PaintDemo() {
  const arenaRef = useRef(null)
  const [level, setLevel] = useBotDifficulty('paint', BOT_LEVEL_IDS)
  const cfg = AI_DIFFICULTIES[level]
  const [firstFrame] = useState(() => freshSim(level))
  const simRef = useRef(firstFrame)
  const [view, setView] = useState(() => viewOf(firstFrame))
  const [winner, setWinner] = useState(null)
  const { getDir } = usePaintControls(arenaRef, !winner)
  const { touched, hold, startProps } = useFirstTouch({ enabled: !winner })

  useEffect(() => {
    if (winner || !touched) return
    let raf, last = performance.now(), aiDir = 'left', aiAt = 0, paintCount = 0
    const loop = (now) => {
      raf = requestAnimationFrame(loop)
      let dt = (now - last) / 1000; last = now
      if (dt > 0.1) dt = 0.1
      const s = simRef.current
      if (now - aiAt >= cfg.replanMs) {
        aiAt = now
        aiDir = computeAI(s, 'O', level)
      }
      const inputs = { X: getDir(s.players.X.dir), O: aiDir }
      const { state: next, events } = step(s, inputs, dt)
      simRef.current = next
      for (const e of events) {
        if (e.type === 'cellPainted') {
          paintCount += 1
          if (paintCount % 20 === 0) sounds.move(e.by)
        } else if (e.type === 'warning10s') {
          sounds.bell()
        }
      }
      setView(viewOf(next))
      const w = getWinner(next)
      if (w) {
        setWinner(w)
        cancelAnimationFrame(raf)
      }
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [winner, touched, level]) // eslint-disable-line react-hooks/exhaustive-deps

  const reset = (lvl = level) => {
    simRef.current = freshSim(lvl)
    setView(viewOf(simRef.current))
    setWinner(null)
    hold()
  }
  const chooseLevel = (next) => {
    if (next === level) return
    setLevel(next)
    reset(next)
  }

  const resultMsg = winner === 'X' ? 'YOU WIN!' : winner === 'O' ? 'BOT WINS' : 'DRAW'

  return (
    <div className="arena-page space-y-3">
      <DifficultySlider levels={BOT_LEVEL_IDS} value={level} onChange={chooseLevel} />
      <div {...startProps} className="arena-start">
      <PaintArena
        ref={arenaRef}
        grid={view.grid}
        players={view.players}
        timeLeft={view.timeLeft}
        mySide="X"
        namesX="YOU"
        namesO="BOT"
        prompt={!touched && !winner ? <StartPrompt /> : null}
        overlay={winner ? (
          <div className="text-center space-y-2">
            <p className="font-pixel text-base text-retro-win text-glow-win">{resultMsg}</p>
            <button
              onClick={() => reset()}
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
