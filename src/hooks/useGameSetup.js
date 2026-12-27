import { useEffect, useSyncExternalStore } from 'react'
import { gameSetupLoad, isGameSetupLoaded, onGameSetupLoaded } from '../lib/games'

/**
 * Whether `type`'s per-game setup (src/lib/gameSetup/, see loadGameSetup in
 * games.js) has loaded; starts the load and re-renders the caller when any load
 * of it lands, a later retry included. A failed load leaves it false:
 * GameSetupGate, rendered in place of the game area meanwhile, shows the error.
 * No type (no room yet) counts as ready.
 * @param {string | null | undefined} type
 */
export default function useGameSetup(type) {
  const ready = useSyncExternalStore(onGameSetupLoaded, () => !type || isGameSetupLoaded(type))
  useEffect(() => {
    if (!ready) gameSetupLoad(type).catch(() => {})
  }, [type, ready])
  return ready
}
