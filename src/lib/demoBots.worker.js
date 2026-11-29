// Module worker: runs one Hard-bot search off the main thread. The search is
// pickBotMove itself, shared with the main-thread fallback, so the moves and
// the strength are identical. Started by botClient.js.
import { pickBotMove } from './demoBots'

self.onmessage = (e) => {
  const { id, type, game, botSymbol, difficulty } = e.data
  try {
    self.postMessage({ id, move: pickBotMove(type, game, botSymbol, difficulty) ?? null })
  } catch (err) {
    self.postMessage({ id, error: String(err?.message ?? err) })
  }
}
