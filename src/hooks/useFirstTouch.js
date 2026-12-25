import { useState } from 'react'
import useGameKeys from './useGameKeys'

const START_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D', ' ', '/'])

// Whether this player has touched the current round: a press inside the element
// given `startProps`, or a steering key. It forgets when `enabled` drops (the
// round ended), so the next round waits again. The key press is not consumed:
// the game's own controls read it as the first move.
export default function useFirstTouch({ enabled = true } = {}) {
  const [touched, setTouched] = useState(false)
  if (touched && !enabled) setTouched(false)
  const start = () => { if (enabled) setTouched(true) }
  useGameKeys((e) => { if (START_KEYS.has(e.key)) start() }, { enabled: enabled && !touched })
  return { touched, hold: () => setTouched(false), startProps: { onPointerDownCapture: start } }
}
