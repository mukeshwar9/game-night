import { useEffect, useState } from 'react'
import { isGameSetupLoaded, loadGameSetup } from '../lib/games'

/**
 * Whether `type`'s per-game setup (src/lib/gameSetup/, see loadGameSetup in
 * games.js) has loaded; starts the load and re-renders the caller when it
 * lands. A failed load leaves it false: GameSetupGate, rendered in place of the
 * game area meanwhile, shows the error. No type (no room yet) counts as ready.
 * @param {string | null | undefined} type
 */
export default function useGameSetup(type) {
  const [, setLoaded] = useState(null)
  const ready = !type || isGameSetupLoaded(type)
  useEffect(() => {
    if (ready) return
    let live = true
    loadGameSetup(type).then(() => { if (live) setLoaded(type) }, () => {})
    return () => { live = false }
  }, [type, ready])
  return ready
}
