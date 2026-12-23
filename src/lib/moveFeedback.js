import { moveFeedbackPlan } from './motion'
import { sounds } from './sounds'

// A move's sound and haptic, timed to the piece: at once for pieces that
// appear in place, when the disc lands for boards that drop it (registry
// `landMs`). The mover's own finger gets a light tick at the touch.
export function playLanded(cfg, symbol, { touch = false } = {}) {
  for (const { at, kind } of moveFeedbackPlan(cfg?.landMs ?? 0, { touch })) {
    const play = kind === 'touch' ? () => sounds.touch() : () => sounds.move(symbol)
    if (at) setTimeout(play, at)
    else play()
  }
}
