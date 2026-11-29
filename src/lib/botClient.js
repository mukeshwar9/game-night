// The app's bot client: a module Web Worker with the main-thread search as the
// automatic fallback (see botWorkerLogic.js). The worker chunk is built by Vite
// from the literal `new Worker(new URL(...))` form below, so it never lands in
// the entry bundle.
import { pickBotMove } from './demoBots'
import { createBotClient } from './botWorkerLogic'

export function createDemoBotClient() {
  return createBotClient({
    spawn: () => {
      if (typeof Worker === 'undefined') throw new Error('no Worker')
      return new Worker(new URL('./demoBots.worker.js', import.meta.url), { type: 'module' })
    },
    run: ({ type, game, botSymbol, difficulty }) => pickBotMove(type, game, botSymbol, difficulty),
  })
}
